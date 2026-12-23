"""Pirate skeleton game asset. Usage: python3 skeleton.py OUTDIR [views]
Bones are signed distance fields meshed with marching cubes. Z up, faces -Y, metres."""
import math, os, sys
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix, noise
from skimage.measure import marching_cubes

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; col = scene.collection
V = lambda *a: np.array(a, float)
X = V(1, 0, 0)

def norm(v): return v / (np.linalg.norm(v) + 1e-12)

# ---------- materials ----------
def mat(name, color, metal=0.0, rough=0.5, bump=0.0, bscale=200, dark=None, mscale=18, ao=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    tc = nt.nodes.new("ShaderNodeNewGeometry")
    def nz(scale, detail=8):
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail; n.inputs["Roughness"].default_value = 0.65
        L(tc.outputs["Position"], n.inputs["Vector"]); return n.outputs["Fac"]
    def mix(fac, a, c):
        x = nt.nodes.new("ShaderNodeMix"); x.data_type = "RGBA"
        for sock, val in ((0, fac), (6, a), (7, c)):
            if isinstance(val, (float, tuple)): x.inputs[sock].default_value = val
            else: L(val, x.inputs[sock])
        return x.outputs[2]
    def ramp(src, lo, hi):
        r = nt.nodes.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value = lo; r.inputs["From Max"].default_value = hi
        L(src, r.inputs["Value"]); return r.outputs["Result"]
    if dark:
        out = mix(ramp(nz(mscale), 0.42, 0.66), (*color, 1), (*dark, 1))
        if ao:
            a = nt.nodes.new("ShaderNodeAmbientOcclusion"); a.inputs["Distance"].default_value = 0.025
            out = mix(ramp(a.outputs["AO"], 0.3, 0.95), (dark[0] * .25, dark[1] * .22, dark[2] * .2, 1), out)
        L(out, b.inputs["Base Color"])
    if bump:
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.0018
        L(nz(bscale), bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    return m

bone = mat("bone", (0.62, 0.52, 0.34), 0, 0.52, 0.7, 260, dark=(0.27, 0.17, 0.08), ao=True)
tooth = mat("tooth", (0.66, 0.56, 0.32), 0, 0.3, 0.3, 300, dark=(0.3, 0.18, 0.06), mscale=90, ao=True)
felt = mat("felt", (0.016, 0.013, 0.012), 0, 0.85, 0.8, 500)
gold = mat("gold", (0.65, 0.4, 0.09), 1, 0.33, 0.3, 300, dark=(0.25, 0.14, 0.03), mscale=60)
steel = mat("steel", (0.5, 0.5, 0.52), 1, 0.27, 0.15, 150, dark=(0.2, 0.15, 0.11), mscale=22)
leather = mat("leather", (0.1, 0.038, 0.015), 0, 0.55, 0.8, 220, dark=(0.03, 0.012, 0.006), mscale=50)
cloth = mat("red_cloth", (0.22, 0.008, 0.008), 0, 0.8, 0.8, 350)

# ---------- mesh helpers ----------
def mesh(name, verts, faces, m, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.update(); me.materials.append(m)
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me); col.objects.link(o); return o

# ---------- distance fields ----------
def cap(a, b, ra, rb=None):
    a, b = np.asarray(a, float), np.asarray(b, float); rb = ra if rb is None else rb
    ab = b - a; L2 = ab @ ab + 1e-12; r = max(ra, rb)
    def f(p):
        t = np.clip((p - a) @ ab / L2, 0, 1)
        return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
    return f, np.minimum(a, b) - r, np.maximum(a, b) + r

def ell(c, r, rot=None):
    c, r = np.asarray(c, float), np.asarray(r, float)
    R = np.eye(3) if rot is None else np.array(rot.to_3x3())
    def f(p):
        q = (p - c) @ R
        k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1)
        return k0 * (k0 - 1) / (k1 + 1e-12)
    return f, c - r.max(), c + r.max()

def path(pts, rads):
    return [cap(pts[i], pts[i + 1], rads[i], rads[i + 1]) for i in range(len(pts) - 1)]

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)

def sculpt(name, add, sub=(), k=0.006, ks=0.003, h=0.0018, m=bone, rough=0.0006, extra=None):
    lo = np.min([s[1] for s in add], axis=0) - 0.006; hi = np.max([s[2] for s in add], axis=0) + 0.006
    n = np.ceil((hi - lo) / h).astype(int) + 1
    p = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing="ij"), -1)
    d = add[0][0](p)
    for s in add[1:]: d = smin(d, s[0](p), k)
    for s in sub: d = -smin(-d, s[0](p), ks)
    if extra: d = extra(p, d)
    if d.min() >= 0: return None
    v, f, _, _ = marching_cubes(d, 0.0, spacing=(h, h, h), gradient_direction="ascent")
    v = v + lo
    o = mesh(name, v, f, m)
    if rough:   # pitted, irregular surface
        nrm = [vv.normal.copy() for vv in o.data.vertices]
        for vv, nn in zip(o.data.vertices, nrm):
            vv.co += nn * (noise.fractal(vv.co * 90, 0.8, 2.0, 4) * rough)
    return o

# ---------- skull ----------
def skull():
    add = [ell((0, .012, 1.668), (.072, .090, .072)), ell((0, -.030, 1.672), (.064, .052, .056)),
           ell((0, .030, 1.648), (.062, .060, .055)),
           ell((0, -.052, 1.605), (.037, .030, .030)),                       # maxilla
           cap((-.033, -.076, 1.667), (.033, -.076, 1.667), .009)]           # brow
    for s in (-1, 1):
        add += [ell((s * .045, -.052, 1.622), (.018, .022, .016)),            # cheekbone
                *path([V(s * .052, -.055, 1.622), V(s * .070, -.020, 1.618), V(s * .060, .012, 1.620)], [.007, .0055, .007]),
                cap((s * .046, -.064, 1.660), (s * .048, -.058, 1.625), .007),
                ell((s * .048, .030, 1.610), (.012, .013, .017))]             # mastoid
    sub = []
    for s in (-1, 1):
        sub += [ell((s * .0275, -.082, 1.643), (.0215, .034, .0185), Matrix.Rotation(s * .16, 4, "Y")),
                ell((s * .086, -.012, 1.643), (.022, .040, .024)),            # temporal hollow
                ell((s * .0052, -.084, 1.613), (.0078, .024, .014), Matrix.Rotation(-s * .33, 4, "Y")),
                ell((s * .062, -.052, 1.592), (.017, .030, .017))]            # under cheek
    sub += [ell((0, -.010, 1.578), (.030, .050, .024)),                       # palate / throat
            ell((0, .028, 1.588), (.024, .026, .016))]
    def cracks(p, d):
        line = [(.012, 1.737), (.020, 1.722), (.015, 1.709), (.028, 1.697), (.024, 1.686), (.031, 1.680)]
        for (x0, z0), (x1, z1) in zip(line, line[1:]):
            a, b = V(x0, 0, z0), V(x1, 0, z1); q = p * V(1, 0, 1); ab = b - a
            t = np.clip((q - a) @ ab / (ab @ ab), 0, 1)
            dist = np.linalg.norm(q - a - t[..., None] * ab, axis=-1)
            d = np.where(p[..., 1] < -.03, np.maximum(d, .0011 - dist), d)
        return d
    sculpt("skull", add, sub, k=.009, ks=.004, h=.0014, extra=cracks)

def arc(t, w, y0, depth, z):
    """Dental arch, t in [-1,1]."""
    return V(w * math.sin(t * math.pi / 2), y0 + depth * (1 - math.cos(t * math.pi / 2)), z)

def teeth(name, upper, w, y0, depth, z, skip=()):
    out = []
    for i in range(14):
        if i in skip: continue
        t = -0.93 + 1.86 * i / 13
        c = arc(t, w, y0, depth, z); front = abs(t) < .42; canine = i in (4, 9)
        L = .0125 if canine else .0105 if front else .0082
        r = .0028 if front else .0036
        dz = -L if upper else L
        lean = V(0, -.0012 if front else 0, 0)
        o = sculpt(f"{name}{i}", [cap(c, c + V(0, 0, dz * .35) + lean, r * .85, r),
                                  cap(c + V(0, 0, dz * .35) + lean, c + V(0, 0, dz) + lean, r, r * (.35 if canine else .7))],
                   k=.002, h=.0007, m=tooth, rough=.00015)
        out.append(o)
    return out

# ---------- jaw, open with the left (+X) hinge snapped ----------
def jaw():
    zc = 1.563
    pts = [arc(t, .041, -.071, .050, zc) for t in np.linspace(-1, 1, 15)]
    add = path(pts, [.0095 + (.0025 if i == 7 else 0) for i in range(15)])
    add.append(ell((0, -.072, 1.555), (.020, .011, .012)))                    # chin
    for s in (-1, 1):
        ang = V(s * .048, -.014, 1.558); con = V(s * .056, .008, 1.610); cor = V(s * .049, -.028, 1.608)
        add += [*path([arc(s, .041, -.071, .050, zc), ang], [.0095, .0105]),
                cap(ang, con, .0095, .0065), cap(ang + V(0, -.012, .004), cor, .009, .0028),
                cap(con, con + V(0, -.016, -.016), .0065, .007), ell(con + V(0, 0, .003), (.0095, .0065, .0055))]
    sub = [ell((s * .0565, -.006, 1.584), (.0035, .012, .016)) for s in (-1, 1)]
    def breakline(p):
        nz = np.vectorize(lambda x, y, z: noise.noise(Vector((x, y, z)) * 260))(p[..., 0], p[..., 1], p[..., 2])
        return p[..., 2] - (1.585 + .20 * p[..., 1] + nz * .0055)             # >0 above the break
    def lower(p, d):
        return np.where((p[..., 0] > .03) & (p[..., 1] > -.02), np.maximum(d, breakline(p) + .0015), d)
    def upper(p, d):
        return np.maximum(d, -np.where((p[..., 0] > .03) & (p[..., 1] > -.02), breakline(p) - .0015, -1.0))
    j = sculpt("jaw", add, sub, k=.006, h=.0015, extra=lower)
    parts = [j] + teeth("lt", False, .0385, -.0745, .045, zc + .0075, skip=(2, 11))
    stub = sculpt("jaw_broken_stub", add, sub, k=.006, h=.0012, extra=upper)
    hinge = Vector((-.056, .008, 1.610))                                      # intact right hinge
    M = (Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(11), 4, "Y")
         @ Matrix.Rotation(math.radians(23), 4, "X") @ Matrix.Translation(-hinge))
    for o in parts: o.data.transform(M)
    return parts

# ---------- spine, ribs, girdles ----------
def spine_pt(z):
    zs = [.98, 1.08, 1.20, 1.34, 1.45, 1.52, 1.60]; ys = [.045, .012, .040, .070, .050, .030, .025]
    return V(0, float(np.interp(z, zs, ys)), z)

def vertebrae():
    zs = []; z = 1.028
    for i in range(24):           # lumbar up to neck
        s = .030 if i < 5 else .0245 - (i - 5) * .00045 if i < 17 else .0165
        zs.append((z, s)); z += s
    for i, (z, s) in enumerate(zs):
        c = spine_pt(z); r = .022 if i < 5 else .016 if i < 17 else .0115
        body = [cap(c + V(0, 0, -s * .25), c + V(0, 0, s * .25), r),
                ell(c + V(0, 0, -s * .29), (r * 1.13, r * 1.08, s * .13)), ell(c + V(0, 0, s * .29), (r * 1.13, r * 1.08, s * .13))]
        back = c + V(0, r + .010, 0)
        body += [cap(back, back + V(0, .022 if i < 17 else .014, -.012 if 5 <= i < 17 else -.003), .0062, .004)]
        for sd in (-1, 1):
            body += [cap(c + V(sd * r * .7, r * .5, 0), back, .0045), cap(back, back + V(sd * (r + .010), -.004, .002), .0052, .0042)]
        sculpt(f"vertebra{i}", body, [cap(c + V(0, r + .003, -.03), c + V(0, r + .003, .03), .0062)], k=.004, h=.0016)

def bez(p, n=20):
    P = [V(*q) for q in p]
    for _ in range(0): pass
    out = []
    for t in np.linspace(0, 1, n):
        a = P
        while len(a) > 1: a = [a[i] * (1 - t) + a[i + 1] * t for i in range(len(a) - 1)]
        out.append(a[0])
    return out

def ribs():
    widths = [.062, .089, .108, .121, .130, .136, .140, .142, .138, .128, .105, .085]
    for i in range(12):
        zb = 1.455 - i * .0238; w = widths[i]; drop = .045 + i * .0035
        back = spine_pt(zb) 
        for s in (-1, 1):
            start = (s * .016, back[1] + .012, zb)
            if i < 10:
                zf = 1.405 - i * .0215 - (max(0, i - 6) * .001)
                end = (s * (.016 if i < 7 else .030 + (i - 6) * .021), -.085 + max(0, i - 6) * .006, zf - (0 if i < 7 else .012 * (i - 6)))
                pts = bez([start, (s * w * .95, back[1] + .070, zb - .004), (s * w * 1.33, back[1] - .040, zb - drop * .7),
                           (s * w * .95, -.108, zb - drop * 1.45), end], 26)
            else:
                pts = bez([start, (s * w, back[1] + .06, zb - .01), (s * w * 1.1, .01, zb - .06)], 16)
            rad = [.0058 if k < len(pts) * .75 else .0048 for k in range(len(pts))]
            sculpt(f"rib{i}{s}", path(pts, rad), k=.003, h=.0018, rough=.0004)
    sculpt("sternum", [ell((0, -.087, 1.385), (.027, .008, .028)), cap((0, -.090, 1.375), (0, -.093, 1.262), .0125, .011),
                       cap((0, -.092, 1.262), (0, -.088, 1.228), .007, .003)],
           [ell((0, -.087, 1.418), (.010, .02, .008))], k=.008, h=.0016)

SHOULDER = {s: V(s * .175, .028, 1.425) for s in (-1, 1)}

def girdle():
    for s in (-1, 1):
        sculpt(f"clavicle{s}", path(bez([(s * .018, -.086, 1.415), (s * .07, -.105, 1.428), (s * .11, .0, 1.440), (s * .162, .022, 1.448)], 18),
                                     np.linspace(.0095, .0075, 18)), h=.0018)
        tri = [V(s * .155, .075, 1.425), V(s * .055, .118, 1.415), V(s * .075, .112, 1.285)]
        rows = []
        for u in np.linspace(0, 1, 12):
            a = tri[0] * (1 - u) + tri[2] * u; b = tri[1] * (1 - u) + tri[2] * u
            rows.append(cap(a, b, .0048))
        for a, b in ((0, 1), (1, 2), (2, 0)): rows.append(cap(tri[a], tri[b], .0072))
        rows += [*path([V(s * .07, .128, 1.40), V(s * .13, .115, 1.425), V(s * .178, .045, 1.452)], [.005, .008, .009]),
                 cap(tri[0], SHOULDER[s] + V(-s * .022, .012, 0), .011, .014)]
        sculpt(f"scapula{s}", rows, k=.012, h=.0018)

def pelvis():
    add = [ell((0, .048, .985), (.038, .020, .045)), cap((0, .052, .97), (0, .062, .905), .022, .006)]
    sub = [ell((s * .017, .030, z), (.006, .03, .005)) for s in (-1, 1) for z in (.952, .972, .993)]
    for s in (-1, 1):
        crest = bez([(s * .030, .070, 1.000), (s * .085, .085, 1.070), (s * .150, .030, 1.065), (s * .128, -.052, 1.012)], 14)
        hip = V(s * .088, .000, .925)
        add += path(crest, [.009] * 14)
        for q in crest:
            add.append(cap(q, (q + hip + V(s * .006, .012, .01)) / 2, .0062, .0075))
            add.append(cap((q + hip + V(s * .006, .012, .01)) / 2, hip, .0075, .012))
        add += [ell(hip, (.030, .030, .030)), *path([hip, V(s * .045, -.062, .893), V(s * .006, -.070, .888)], [.014, .009, .011]),
                *path([hip, V(s * .060, .040, .855), V(s * .040, .000, .848), V(s * .008, -.066, .868)], [.014, .016, .0075, .009])]
        sub.append(ell(hip + V(s * .026, -.004, -.004), (.027, .026, .026)))
    sculpt("pelvis", add, sub, k=.010, ks=.005, h=.0019)

# ---------- limbs ----------
def long_bone(name, a, b, r, top=(), bot=()):
    a, b = V(*a), V(*b)
    pts = [a + (b - a) * t for t in (0, .09, .25, .5, .75, .91, 1)]
    rads = [r * 1.75, r * 1.35, r * 1.04, r * .9, r * .98, r * 1.35, r * 1.7]
    sculpt(name, path(pts, rads) + list(top) + list(bot), k=.010, h=.0018)

def legs():
    for s in (-1, 1):
        head = V(s * .098, -.004, .920); troc = V(s * .145, .006, .885); knee = V(s * .100, -.008, .505)
        neck = V(s * .137, .004, .878)
        long_bone(f"femur{s}", neck, knee + V(0, 0, .020), .0135,
                  top=[ell(head, (.023,) * 3), cap(head, neck, .012, .017), ell(troc, (.016, .018, .024))],
                  bot=[ell(knee + V(d * .021, .004, .006), (.021, .028, .022)) for d in (-1, 1)])
        sculpt(f"patella{s}", [ell(knee + V(0, -.040, .010), (.020, .010, .023))], h=.0015)
        kt = knee + V(0, 0, -.022); ank = V(s * .108, .012, .085)
        long_bone(f"tibia{s}", kt, ank, .0128, top=[ell(kt, (.037, .028, .015)), ell(kt + V(0, -.020, -.040), (.012, .010, .018))],
                  bot=[ell(ank + V(-s * .016, 0, -.012), (.010, .014, .018))])
        long_bone(f"fibula{s}", kt + V(s * .034, .020, -.020), ank + V(s * .026, .010, -.008), .0056)
        sculpt(f"heel{s}", [ell(ank + V(0, -.004, -.030), (.023, .030, .018)), ell(ank + V(s * .004, .038, -.055), (.019, .034, .022)),
                            ell(ank + V(-s * .008, -.035, -.042), (.026, .022, .016))], k=.008, h=.0018)
        for i in range(5):
            u = i - 2
            a = ank + V(s * u * .0115, -.050, -.047 - abs(u) * .002); b = a + V(s * u * .008, -.058 + abs(u) * .004, -.026)
            toe = [b + V(0, -.004, 0), b + V(s * u * .002, -.027 if i else -.032, -.006), b + V(s * u * .003, -.045 if i else -.055, -.008)]
            th = 1.45 if i == 0 else 1.0
            long_bone(f"metatarsal{s}{i}", a, b, .0042 * th)
            for j in range(2): long_bone(f"toe{s}{i}{j}", toe[j] + V(0, -.002, 0), toe[j + 1] + V(0, .002, 0), .0031 * th)

def arm(s, elbow, wrist):
    sh = SHOULDER[s]
    long_bone(f"humerus{s}", sh + V(s * .006, 0, -.01), elbow + norm(sh - elbow) * .012, .0108, top=[ell(sh, (.022,) * 3)],
              bot=[cap(elbow + V(-.022, 0, 0), elbow + V(.022, 0, 0), .0095)])
    f = norm(wrist - elbow); side = norm(np.cross(f, V(0, 1, 0)))
    for n_, off, r in (("radius", -1, .0073), ("ulna", 1, .0067)):
        extra = [ell(elbow + side * .012 * s - f * .014, (.010, .012, .012))] if n_ == "ulna" else []
        long_bone(f"{n_}{s}", elbow + side * off * s * .011 + f * .012, wrist + side * off * s * .012 - f * .004, r, top=extra)

def carpals(name, c, a, b):
    for i in range(8):
        sculpt(f"{name}{i}", [ell(c + a * ((i % 4) - 1.5) * .011 + b * (i // 4 - .5) * .012, (.0066, .0062, .0064))], h=.0013, rough=.0005)

def digit(name, pts, r):
    for j in range(len(pts) - 1):
        a, b = pts[j], pts[j + 1]; d = norm(b - a)
        long_bone(f"{name}_{j}", a + d * .0032, b - d * .0032, r * (1 - j * .1))

arm(-1, V(-.285, -.030, 1.180), V(-.300, -.225, 1.125))      # sword arm
arm(1, V(.245, .040, 1.145), V(.285, -.008, .895))           # relaxed arm

# relaxed left hand
w = V(.285, -.008, .895)
carpals("carpal_l", w + V(.003, -.002, -.020), V(0, 1, 0), V(0, 0, -1))
for i in range(4):
    y = -.026 + i * .017; a = w + V(.004, y * .6, -.032); b = w + V(.012, y * 1.05, -.098)
    L = [1.0, 1.08, 1.0, .82][i]
    digit(f"finger_l{i}", [a, b, b + V(-.004, y * .1, -.040 * L), b + V(-.014, y * .15, -.066 * L), b + V(-.026, y * .18, -.084 * L)], .0043)
digit("thumb_l", [w + V(0, -.016, -.022), w + V(-.006, -.048, -.055), w + V(-.010, -.060, -.085), w + V(-.015, -.064, -.106)], .0047)

# right hand wrapped around the grip
AXIS = norm(V(-.30, -.28, .91))                              # sword direction
wr = V(-.300, -.225, 1.125)
C = wr + V(.004, -.062, -.004)                               # grip centre
fwd = norm(np.cross(AXIS, V(1, 0, 0))); fwd = fwd if fwd[1] < 0 else -fwd
out = norm(np.cross(AXIS, fwd)); out = out if out[0] < 0 else -out
def around(deg, r, along):
    t = math.radians(deg); return C + out * math.cos(t) * r + fwd * math.sin(t) * r + AXIS * along
carpals("carpal_r", wr + norm(C - wr) * .020, AXIS, out)
for i in range(4):
    h = .036 - i * .0215
    digit(f"finger_r{i}", [wr + norm(C - wr) * .030 + AXIS * h * .5, around(-5, .033, h), around(70, .029, h), around(135, .027, h), around(182, .024, h)], .0044)
digit("thumb_r", [wr + norm(C - wr) * .022 + AXIS * .014, around(-118, .032, .040), around(-170, .025, .052), around(-212, .023, .058)], .005)

skull(); teeth("ut", True, .0375, -.0745, .045, 1.589, skip=(9,)); jaw()
vertebrae(); ribs(); girdle(); pelvis(); legs()

# ---------- cutlass ----------
T = np.column_stack([fwd, np.cross(AXIS, fwd), AXIS])        # local x = edge side, z = blade
def W(p): return C + T @ np.asarray(p, float)

def tube(name, pts, rad, m, n=12, closed=False):
    pts = [np.asarray(p, float) for p in pts]; rad = np.broadcast_to(rad, len(pts)); vs = []; fs = []; N = len(pts)
    up = None
    for i, p in enumerate(pts):
        d = norm(pts[(i + 1) % N if closed else min(i + 1, N - 1)] - pts[(i - 1) % N if closed else max(i - 1, 0)])
        if up is None: up = norm(np.cross(d, V(.3, .5, .8)))
        up = norm(up - d * (up @ d)); side = np.cross(d, up)
        vs += [p + (up * math.cos(a) + side * math.sin(a)) * rad[i] for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    for i in range(N if closed else N - 1):
        j = (i + 1) % N
        fs += [(i * n + k, i * n + (k + 1) % n, j * n + (k + 1) % n, j * n + k) for k in range(n)]
    if not closed: fs += [tuple(range(n - 1, -1, -1)), tuple(range((N - 1) * n, N * n))]
    return mesh(name, vs, fs, m)

ang = math.radians(62)
BT = T @ np.array(Matrix.Rotation(ang, 3, 'Z'))
if (BT @ V(1, 0, 0))[0] > 0: BT = T @ np.array(Matrix.Rotation(-ang, 3, 'Z'))
def blade():
    N = 60; vs = []; fs = []
    for i in range(N):
        t = i / (N - 1); z = .062 + t * .62
        curve = -.085 * t * t
        wid = .023 + .008 * math.sin(max(0, t - .35) * 2.4)
        tip = max(0, (t - .84) / .16)
        spine = curve - wid * .75 + tip ** 2 * wid * 1.1; edge = curve + wid - tip ** 2 * wid * .62
        th = .0042 * (1 - .65 * t)
        nick = .006 if i in (29, 30, 44) else 0
        e = edge - nick
        ring = [(spine, th * .7, z), (spine + (e - spine) * .22, th, z), (spine + (e - spine) * .34, th * .45, z),
                (spine + (e - spine) * .48, th, z), (e, 0, z), (spine + (e - spine) * .48, -th, z),
                (spine + (e - spine) * .34, -th * .45, z), (spine + (e - spine) * .22, -th, z), (spine, -th * .7, z)]
        vs += [C + BT @ np.array((q[0] * 1.35, q[1], q[2])) for q in ring]
    n = 9
    for i in range(N - 1):
        fs += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
    fs += [tuple(range(n)), tuple(range((N - 1) * n, N * n))]
    mesh("blade", vs, fs, steel, smooth=False)

blade()
tube("grip", [W((0, 0, z)) for z in np.linspace(-.062, .056, 8)], .0125, leather, 20)
tube("wrap", [W((.0135 * math.cos(a), .0135 * math.sin(a), -.058 + a * .0026)) for a in np.linspace(0, 42, 300)], .0024, leather, 6)
tube("pommel", [W((0, 0, z)) for z in (-.086, -.082, -.072, -.062)], [.006, .017, .019, .012], gold, 24)
tube("collar", [W((0, 0, z)) for z in (.050, .056, .066, .070)], [.013, .020, .020, .012], gold, 24)
tube("guard_plate", [W((.040 * math.cos(a), .030 * math.sin(a), .060)) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)], .0048, gold, 10, True)
for a in np.linspace(0, math.pi * 2, 6, endpoint=False):
    tube("spoke", [W((0, 0, .058)), W((.040 * math.cos(a), .030 * math.sin(a), .060))], .0035, gold, 8)
# knuckle bow sweeps in front of the fingers
tube("knuckle_bow", [W((q[0], 0, q[2])) for q in bez([(.036, 0, .060), (.078, 0, .03), (.070, 0, -.085), (.012, 0, -.082)], 30)], .0048, gold, 10)
tube("quillon", [W((q[0], 0, q[2])) for q in bez([(-.030, 0, .060), (-.062, 0, .060), (-.064, 0, .085)], 14)], np.linspace(.006, .0035, 14), gold, 10)

# ---------- tricorn hat ----------
HM = Matrix.Translation((0, .010, 1.697)) @ Matrix.Rotation(math.radians(-7), 4, "X") @ Matrix.Rotation(math.radians(8), 4, "Y")
def H(p): return np.array(HM @ Vector(tuple(p)))

def surface(name, fn, nu, nv, m, thick=0.0):
    vs = [H(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu)]
    fs = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv) for i in range(nu)]
    o = mesh(name, vs, fs, m)
    if thick:
        md = o.modifiers.new("solid", "SOLIDIFY"); md.thickness = thick; md.offset = 0
    return o

def crown(u, v):
    a = u * 2 * math.pi; th = v * math.pi / 2
    r = math.cos(th) ** .55 if v < 1 else 0.001
    wr_ = 1 + .012 * math.sin(a * 5 + v * 9)
    return (.085 * r * math.cos(a) * wr_, .103 * r * math.sin(a) * wr_, .078 * math.sin(th))

def brim(u, v):
    a = u * 2 * math.pi
    lift = (0.5 - 0.5 * math.cos(3 * (a + math.pi / 2))) ** .8     # 0 at the three points (front first)
    R = .185 - .062 * lift
    r = 0 + v
    rx = .083 + (R - .083) * r; ry = .101 + (R * 1.04 - .101) * r
    return (rx * math.cos(a), ry * math.sin(a), .004 + .092 * lift * r ** 1.8 + .004 * math.sin(a * 7) * r)

surface("hat_crown", crown, 96, 20, felt, .004)
surface("hat_brim", brim, 144, 12, felt, .005)
tube("hat_trim", [H(brim(i / 144, 1)) for i in range(144)], .0046, gold, 10, True)
tube("hat_band", [H((.0875 * math.cos(a), .1055 * math.sin(a), .022)) for a in np.linspace(0, 2 * math.pi, 96, endpoint=False)], .0085, cloth, 10, True)
# emblem on the front of the crown
def front(x, z, off=.004):
    s = min(.99, z / .078); th = math.asin(s); r = math.cos(th) ** .55
    a = -math.pi / 2 + math.asin(max(-.9, min(.9, x / (.085 * r))))
    return H((.085 * r * math.cos(a), .103 * r * math.sin(a) - off, z))
for sg in (-1, 1):
    tube("crossbone", [front(sg * x, .044 + x * .55) for x in np.linspace(-.030, .030, 12)], .0028, gold, 8)
    for e in (-.030, .030):
        tube("knob", [front(sg * e * f, .044 + e * .55) for f in (.94, 1.06)], .0044, gold, 8)
c0 = front(0, .056, .007)
for n_, c, r, m_ in (("emblem_skull", c0, (.013, .008, .012), gold), ("emblem_jaw", c0 + V(0, 0, -.012), (.0085, .006, .006), gold),
                     ("eye1", c0 + V(-.0048, -.0078, 0), (.0033, .002, .0033), felt), ("eye2", c0 + V(.0048, -.0078, 0), (.0033, .002, .0033), felt)):
    sculpt(n_, [ell(c, r)], h=.0008, m=m_, rough=0)

# ---------- studio, render, export ----------
model = [o for o in col.objects if o.type == "MESH"]
floor = mesh("floor", [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)], cloth, False)
floor.is_shadow_catcher = True
floor.location.z = min((o.matrix_world @ v.co).z for o in model for v in o.data.vertices) - .001
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (.16, .2, .28, 1); bg.inputs["Strength"].default_value = .55

def look(o, t): o.rotation_euler = (Vector(t) - o.location).to_track_quat("-Z", "Y").to_euler()
def area(p, energy, size, color):
    l = bpy.data.lights.new("a", "AREA"); l.energy = energy; l.size = size; l.color = color
    o = bpy.data.objects.new("a", l); o.location = p; col.objects.link(o); look(o, (0, 0, 1.2))
area((1.6, -2.0, 2.7), 85, .9, (1, .9, .76))
area((-2.4, -1.2, 1.0), 16, 2.0, (.6, .72, 1))
area((-1.3, 1.7, 2.3), 110, .5, (.55, .7, 1))
area((1.7, 1.4, 1.2), 55, .5, (1, .6, .3))

def composite(path_):
    img = bpy.data.images.load(path_); w_, h_ = img.size
    px = np.empty(w_ * h_ * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h_, w_, 4)
    yy, xx = np.mgrid[0:h_, 0:w_].astype(np.float32)
    d = np.sqrt(((xx - w_ / 2) / w_) ** 2 + ((yy - h_ * .58) / h_) ** 2)
    back = np.clip(.27 - d * .36, .025, 1)[..., None] * np.array([.82, 1.0, 1.18], np.float32)
    al = px[..., 3:]; px[..., :3] = px[..., :3] * al + back * (1 - al); px[..., 3] = 1
    img.pixels.foreach_set(px.ravel()); img.filepath_raw = path_; img.file_format = "PNG"; img.save()
    bpy.data.images.remove(img)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); col.objects.link(cam); scene.camera = cam
scene.render.engine = "CYCLES"; scene.render.film_transparent = True
scene.cycles.use_denoising = True; scene.cycles.samples = 64
only = sys.argv[2].split(",") if len(sys.argv) > 2 else None
VIEWS = {"full": ((.9, -4.4, 1.35), (-.08, 0, .94), 85, (1100, 1500)),
         "face": ((.28, -1.05, 1.64), (0, -.03, 1.645), 100, (1200, 1300)),
         "jaw": ((.85, -.62, 1.54), (.01, -.04, 1.59), 110, (1400, 1100)),
         "sword": ((-.75, -2.75, 1.45), (-.30, -.25, 1.38), 85, (1200, 1400))}
for name, (pos, tgt, lens, res) in VIEWS.items():
    if only and name not in only: continue
    cam.location = pos; cam.data.lens = lens; look(cam, tgt)
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True); composite(scene.render.filepath)

# export: decimated copy for games
dg = bpy.context.evaluated_depsgraph_get(); baked = []
for o in model:
    heavy = len(o.data.polygons) > 600
    if heavy and not o.modifiers:
        o.modifiers.new("dec", "DECIMATE").ratio = max(.07, min(1, 600 / len(o.data.polygons) + .06))
dg.update()
for o in model:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    n = bpy.data.objects.new(o.name + "_x", me); col.objects.link(n); baked.append(n)
# bake the procedural colours and crevice shading into vertex colours, so the GLB matches the renders
for o in model + [floor]: bpy.data.objects.remove(o)
finals = {}
for m_ in list(bpy.data.materials):
    nt = m_.node_tree; b = nt.nodes["Principled BSDF"]; inp = b.inputs["Base Color"]
    em = nt.nodes.new("ShaderNodeEmission")
    if inp.links:
        src = inp.links[0].from_socket
        if any(n.type == "AMBIENT_OCCLUSION" for n in nt.nodes):   # vertex-baked AO blotches thin bones
            src = src.node.inputs[7].links[0].from_socket
        nt.links.new(src, em.inputs["Color"])
    else: em.inputs["Color"].default_value = inp.default_value
    nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    f = bpy.data.materials.new(m_.name + "_baked"); f.use_nodes = True
    fb = f.node_tree.nodes["Principled BSDF"]
    for k in ("Metallic", "Roughness"): fb.inputs[k].default_value = b.inputs[k].default_value
    at = f.node_tree.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Col"
    f.node_tree.links.new(at.outputs["Color"], fb.inputs["Base Color"])
    finals[m_.name] = f
for o in col.objects: o.select_set(o in baked)
for o in baked:
    ca = o.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT"); o.data.color_attributes.active_color = ca
bpy.context.view_layer.objects.active = baked[0]
scene.cycles.samples = 24
bpy.ops.object.bake(type="EMIT", target="VERTEX_COLORS")
for o in baked: o.data.materials[0] = finals[o.data.materials[0].name]
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "skeleton.glb"), export_format="GLB", use_selection=True)
print("tris", sum(len(p.vertices) - 2 for o in baked for p in o.data.polygons))
