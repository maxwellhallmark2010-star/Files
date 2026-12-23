"""Evening balcony diorama. Usage: python3 balcony.py OUTDIR [hero|sweep]. Front faces -Y."""
import bpy, bmesh, math, random, os, sys
from mathutils import Vector, Matrix
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "."); MODE = sys.argv[2] if len(sys.argv) > 2 else "hero"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; col = scene.collection; random.seed(7)

def mat(name, c, rough=.7, metal=0, bump=0, bs=30, vary=0, emit=0, grain=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = emit
    if bump or vary:
        g = nt.nodes.new("ShaderNodeNewGeometry"); mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (.08, 1, 1) if grain else (1, 1, 1)
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = bs; n.inputs["Detail"].default_value = 8
        L(g.outputs["Position"], mp.inputs["Vector"]); L(mp.outputs[0], n.inputs["Vector"])
        if vary:
            r = nt.nodes.new("ShaderNodeValToRGB"); e = r.color_ramp.elements
            e[0].position = .38; e[0].color = (*[x * (1 - vary) for x in c], 1)
            e[1].position = .65; e[1].color = (*[min(1, x * (1 + vary)) for x in c], 1)
            L(n.outputs["Fac"], r.inputs["Fac"]); L(r.outputs["Color"], b.inputs["Base Color"])
        if bump:
            bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .03
            L(n.outputs["Fac"], bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    return m

brick = [mat(f"brick{i}", (.33 * k, .085 * k, .045 * k), .85, bump=.8, bs=40, vary=.35) for i, k in enumerate((.75, .9, 1.05, 1.2))]
mortar = mat("mortar", (.35, .3, .24), .95, bump=1, bs=60)
stone = mat("stone", (.42, .38, .32), .85, bump=.6, bs=25, vary=.2)
deck = [mat(f"deck{i}", (.25 * k, .12 * k, .05 * k), .6, bump=.4, bs=25, vary=.45, grain=True) for i, k in enumerate((.8, 1, 1.2))]
paint = mat("teal", (.02, .14, .15), .45, bump=.2, vary=.15)
iron = mat("iron", (.015, .015, .017), .4, .8, bump=.2)
glow = mat("window_glow", (1, .55, .2), emit=2.2, vary=.45, bs=3)
bulb = mat("bulb", (1, .62, .25), emit=18)
terra = mat("terracotta", (.45, .14, .05), .8, bump=.5, bs=50, vary=.2)
soil = mat("soil", (.04, .022, .012), 1, bump=1, bs=80)
leaf = [mat(f"leaf{i}", c, .5, vary=.3, bs=50) for i, c in enumerate(((.03, .14, .025), (.08, .24, .03), (.015, .09, .04)))]
petal = [mat(f"petal{i}", c, .5) for i, c in enumerate(((.7, .03, .08), (.8, .3, .02), (.6, .25, .6)))]
white = mat("ceramic", (.75, .72, .65), .2)
coffee = mat("coffee", (.06, .025, .008), .1)
fabric = mat("cushion", (.62, .36, .04), .95, bump=1, bs=120, vary=.12)
rug = mat("rug", (.38, .05, .04), 1, bump=1, bs=100, vary=.3)
cream = mat("cream", (.65, .55, .38), 1, bump=1, bs=100)
cat = mat("cat_fur", (.55, .23, .045), .9, bump=1, bs=140, vary=.45)
black = mat("black", (.005, .005, .005), .3)

def link(name, bm, m, smooth=False, bevel=0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2
    return o

def box(size, pos, m, rz=0, rx=0, ry=0, bevel=.012):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    o = link("box", bm, m, bevel=bevel); o.location = pos; o.rotation_euler = (rx, ry, rz); return o

def cone(pos, r1, r2, h, m, n=32, bevel=.008, cap=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=cap, segments=n, radius1=r1, radius2=r2, depth=h)
    o = link("cone", bm, m, bevel=bevel); o.location = pos; return o

def ball(pos, r, m, sc=(1, 1, 1), sub=3):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, vec=sc, verts=bm.verts)
    o = link("ball", bm, m, True); o.location = pos; return o

def tube(pts, r, m, res=8):
    c = bpy.data.curves.new("t", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 4; c.use_fill_caps = True
    s = c.splines.new("BEZIER"); s.bezier_points.add(len(pts) - 1)
    for bp, p in zip(s.bezier_points, pts):
        bp.co = p; bp.handle_left_type = bp.handle_right_type = "AUTO"
    c.resolution_u = res; c.materials.append(m)
    o = bpy.data.objects.new("t", c); col.objects.link(o); return o

def leafshape(pos, size, m):
    bm = bmesh.new()
    pts = [(0, 0, 0), (.3, .32, .09), (.65, .27, .08), (1, 0, -.04), (.65, -.27, .08), (.3, -.32, .09)]
    mid = bm.verts.new((.5, 0, 0)); vs = [bm.verts.new(p) for p in pts]
    for i in range(6): bm.faces.new((mid, vs[i], vs[(i + 1) % 6]))
    o = link("leaf", bm, m, True); o.location = pos; o.scale = (size,) * 3
    o.rotation_euler = (random.uniform(-.6, .6), random.uniform(-1, .3), random.uniform(0, math.tau)); return o

def plant(x, y, z, r, h, n, spread, flowers=None, tall=0):
    cone((x, y, z + h / 2), r * .72, r, h, terra)
    cone((x, y, z + h), r * 1.1, r * 1.1, h * .16, terra)
    cone((x, y, z + h + .012), r * .95, r * .95, .02, soil)
    top = z + h
    if tall:
        tube([(x, y, top), (x + .03, y, top + tall * .5), (x - .01, y + .02, top + tall)], .016, deck[0])
    for i in range(n):
        a = random.uniform(0, math.tau); d = random.random() ** .5 * spread
        lz = top + (tall * random.uniform(.55, 1.1) if tall else random.uniform(0, spread) * (1 - d / spread * .5))
        p = (x + math.cos(a) * d * .7, y + math.sin(a) * d * .7, lz)
        leafshape(p, random.uniform(.09, .17), random.choice(leaf))
    if flowers is not None:
        for i in range(14):
            a = random.uniform(0, math.tau); d = random.random() * spread * .75
            ball((x + math.cos(a) * d, y + math.sin(a) * d, top + spread * .75 + random.uniform(-.08, .08)), .033, petal[flowers], (1, 1, .6), 2)

# floating block: slab, stone lip and corbels
box((3.5, 1.9, .28), (0, 0, -.16), stone, bevel=.04)
box((3.62, 2.02, .07), (0, 0, -.02), stone, bevel=.02)
for x in (-1.3, 1.3):
    for i in range(3):
        box((.24, .34 - i * .09, .11), (x, -.72 + i * .045, -.35 - i * .1), stone, bevel=.03)
for i in range(13):                                      # decking
    x = -1.62 + i * .27
    box((.255, 1.78, .04), (x, 0, .035), random.choice(deck), bevel=.006)
# back wall of single bricks
box((3.5, .14, 2.55), (0, .99, 1.02), mortar)
DOOR = (-1.02, .06, 1.95)   # xmin, xmax, top
for row in range(25):
    z = -.2 + row * .102; x = -1.75 + (.12 if row % 2 else 0)
    if row % 2: box((.115, .08, .088), (-1.692, .9, z), random.choice(brick))
    while x < 1.75:
        x1 = min(x + .232, 1.75)
        spans = [(x, x1)]
        if .05 < z < DOOR[2] + .09: spans = [(x, min(x1, DOOR[0] - .07)), (max(x, DOOR[1] + .07), x1)]
        for a, b in spans:
            if b - a > .04:
                box((b - a - .014, .08, .088), ((a + b) / 2, .9 + random.uniform(-.008, .008), z), random.choice(brick), bevel=.01)
        x += .232
box((3.62, .3, .1), (0, .95, 2.34), stone, bevel=.025)
# french door with warm room behind
cx = (DOOR[0] + DOOR[1]) / 2; w = DOOR[1] - DOOR[0]
box((w, .02, DOOR[2] - .06), (cx, .915, (DOOR[2] + .06) / 2), glow, bevel=0)
for x in (DOOR[0] - .02, DOOR[1] + .02):
    box((.1, .17, DOOR[2]), (x, .87, DOOR[2] / 2 + .05), paint)
box((w + .2, .2, .11), (cx, .86, DOOR[2] + .05), paint, bevel=.02)
box((w + .3, .26, .07), (cx, .85, .085), stone)
for half in (-1, 1):
    c = cx + half * w / 4
    for dx in (-w / 4 + .032, w / 4 - .032):
        box((.064, .05, DOOR[2] - .08), (c + dx, .87, (DOOR[2] + .08) / 2), paint)
    for z in (.17, .66, 1.1, 1.52, 1.93):
        box((w / 2, .05, .05 if z not in (.17,) else .14), (c, .87, z), paint)
    box((.025, .035, 1.3), (c, .875, 1.28), paint)
    box((w / 2 - .12, .045, .44), (c, .875, .42), paint)
    ball((cx + half * .035, .835, 1.0), .024, mat("brass", (.6, .38, .1), .3, 1))
# curtains
for side, x0 in ((-1, DOOR[0] + .05), (1, DOOR[1] - .25)):
    for i in range(5): cone((x0 + i * .048, .9, 1.04), .035, .022, 1.74, cream, 16)
# wall lantern
box((.05, .05, .2), (.32, .84, 1.72), iron); box((.15, .15, .03), (.32, .78, 1.83), iron)
box((.095, .095, .15), (.32, .78, 1.73), bulb); box((.12, .12, .025), (.32, .78, 1.64), iron)
for dx in (-.052, .052):
    for dy in (-.052, .052): box((.012, .012, .17), (.32 + dx, .78 + dy, 1.735), iron, bevel=0)
# window shutters and small window
box((.62, .02, .72), (.98, .862, 1.38), glow, bevel=0)
for x in (.67, .98, 1.29): box((.045, .06, .76), (x, .85, 1.38), paint)
for z in (1.0, 1.38, 1.76): box((.66, .06, .045), (.98, .85, z), paint)
box((.78, .18, .06), (.98, .82, .96), stone)
box((.6, .15, .13), (.98, .78, 1.055), terra, bevel=.02)
for i in range(70): leafshape((.98 + random.uniform(-.27, .27), .77 + random.uniform(-.05, .03), 1.13 + random.uniform(-.02, .08)), random.uniform(.05, .09), random.choice(leaf))
for i in range(16): ball((.98 + random.uniform(-.28, .28), .72 + random.uniform(-.03, .04), 1.19 + random.uniform(-.03, .06)), .027, petal[i % 2], sub=2)
# wrought iron railing, front and sides
def rail(a, b):
    a, b = Vector(a), Vector(b); d = b - a; n = int(d.length / .13)
    for z, r in ((.14, .018), (.84, .015), (.99, .032)):
        tube([a + Vector((0, 0, z)), a + d * .5 + Vector((0, 0, z)), b + Vector((0, 0, z))], r, iron)
    for i in range(1, n):
        p = a + d * (i / n)
        tube([p + Vector((0, 0, .06)), p + Vector((0, 0, .98))], .009, iron, 2)
        if i % 2: ball(p + Vector((0, 0, .5)), .024, iron, (1, 1, 1.7), 2)
    u = d.normalized()
    for i in range(0, n - 1, 2):                        # scrolls under the handrail
        p = a + d * ((i + .5) / n)
        tube([p + u * (math.cos(t) * r) + Vector((0, 0, .915 + math.sin(t) * r))
              for t, r in ((k * .6, .058 - k * .0036) for k in range(14))], .006, iron, 4)
C = [(-1.7, .84, 0), (-1.7, -.91, 0), (1.7, -.91, 0), (1.7, .84, 0)]
for a, b in zip(C, C[1:]): rail(a, b)
for p in C:
    box((.075, .075, 1.06), (p[0], p[1], .53), iron); ball((p[0], p[1], 1.1), .055, iron)
# rug, table, mug, pot, book
box((1.35, 1.0, .016), (.55, -.2, .065), rug, rz=.06)
for k, s in enumerate((.82, .58)): box((1.35 * s, 1.0 * s, .004), (.55, -.2, .0735 + k * .002), cream if k == 0 else rug, rz=.06)
cone((.62, -.25, .57), .31, .31, .035, deck[1], 48); cone((.62, -.25, .32), .025, .025, .5, iron)
for i in range(3):
    a = i * math.tau / 3 + .3
    tube([(.62, -.25, .22), (.62 + math.cos(a) * .12, -.25 + math.sin(a) * .12, .14), (.62 + math.cos(a) * .24, -.25 + math.sin(a) * .24, .085)], .014, iron)
cone((.52, -.33, .63), .046, .05, .09, white); cone((.52, -.33, .676), .042, .042, .004, coffee)
tube([(.565, -.33, .655), (.6, -.33, .65), (.585, -.33, .61), (.562, -.33, .605)], .01, white)
ball((.74, -.16, .665), .085, white, (1, 1, .85)); cone((.74, -.16, .745), .03, .022, .03, white)
tube([(.80, -.18, .665), (.87, -.2, .685), (.90, -.215, .73)], .014, white)
box((.19, .14, .03), (.6, -.1, .603), paint, rz=.5); box((.175, .128, .02), (.6, -.1, .607), cream, rz=.5)
# chair with cushion
def chair(x, y, rz):
    M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rz, 4, "Z")
    P = lambda a, b, c: M @ Vector((a, b, c))
    for dx in (-.2, .2):
        tube([P(dx, -.19, .06), P(dx, -.17, .42)], .017, iron)
        tube([P(dx, .2, .06), P(dx, .17, .42), P(dx, .23, .9)], .017, iron)
        tube([P(dx, -.17, .42), P(dx, .17, .42)], .014, iron)
    tube([P(-.2, .23, .9), P(0, .25, .97), P(.2, .23, .9)], .017, iron)
    for dx in (-.1, 0, .1): tube([P(dx, .18, .45), P(dx, .235, .9 + .06 * (1 - abs(dx) * 5))], .009, iron)
    for c_, s, bv in (((0, 0, .455), (.44, .4, .08), .035), ((0, .14, .66), (.34, .09, .3), .04)):
        o = box(s, P(*c_), fabric, rz=rz, rx=-.14 if c_[1] else 0, bevel=bv); o.modifiers[0].segments = 4
chair(1.22, -.08, -1.15); chair(.22, .2, .55)
# sleeping cat on the floor by the door
o = (-.45, -.18, .07)
def at(x, y, z): return (o[0] + x, o[1] + y, o[2] + z)
cone(at(0, 0, .012), .3, .3, .03, cream, 48)
ball(at(0, 0, .13), .15, cat, (1.3, 1, .75), 4); ball(at(.09, .0, .14), .12, cat, (1, 1, .85), 4)
ball(at(-.17, -.07, .13), .095, cat, (1, .95, .88), 4)
for dx in (-.05, .048):
    e = cone(at(-.17 + dx, -.06, .22), .038, .003, .075, cat, 4); e.rotation_euler = (0, dx * 4, 0)
    tube([at(-.2 + dx * .7, -.155, .137), at(-.178 + dx * .7, -.165, .127), at(-.157 + dx * .7, -.157, .137)], .004, black)
ball(at(-.175, -.163, .11), .013, petal[2], sub=2); ball(at(-.15, -.12, .045), .045, white, (1.3, 1, .7))
tube([at(.17, .03, .08), at(.17, -.13, .06), at(.02, -.19, .055), at(-.11, -.17, .06)], .036, cat)
# plants
plant(-1.4, .5, .055, .19, .34, 130, .28, tall=.85)
plant(-1.42, -.55, .055, .15, .24, 110, .25, flowers=0)
plant(-1.05, -.66, .055, .09, .15, 45, .14, flowers=1)
plant(1.4, .55, .055, .17, .3, 170, .3, flowers=2)
plant(.35, .66, .055, .1, .18, 60, .17)
# ivy on the wall
p = Vector((1.62, .84, .1)); stem = [p.copy()]
for i in range(20):
    p += Vector((random.uniform(-.13, .07) - (.09 if i > 14 else 0), 0, .11 if i < 16 else .02)); stem.append(p.copy())
    for k in range(9): leafshape(p + Vector((random.uniform(-.09, .09), random.uniform(-.05, 0), random.uniform(-.08, .08))), random.uniform(.05, .1), random.choice(leaf))
tube(stem, .008, leaf[2])
# string lights
for x0, x1 in ((-1.68, 0), (0, 1.68)):
    pts = [Vector((x0 + (x1 - x0) * t, .8 - .06 * math.sin(math.pi * t), 2.28 - .2 * math.sin(math.pi * t))) for t in [i / 8 for i in range(9)]]
    tube(pts, .005, black)
    for q in pts[1:-1]:
        cone(q + Vector((0, 0, -.025)), .014, .014, .03, black, 10); ball(q + Vector((0, 0, -.06)), .028, bulb, (1, 1, 1.25), 2)

# ---------- evening lighting ----------
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (.14, .17, .32, 1); bg.inputs["Strength"].default_value = .75
def look(o, t): o.rotation_euler = (Vector(t) - o.location).to_track_quat("-Z", "Y").to_euler()
def light(kind, pos, energy, color, size, aim=(0, 0, .6)):
    l = bpy.data.lights.new("l", kind); l.energy = energy; l.color = color
    if kind == "AREA": l.size = size
    else: l.shadow_soft_size = size
    o = bpy.data.objects.new("l", l); o.location = pos; col.objects.link(o); look(o, aim); return o
light("AREA", (3, -3.2, 3.6), 130, (1, .66, .42), 1.6)          # low sunset key
light("AREA", (-3.5, -2, 2), 45, (.45, .55, 1), 2.5)
light("POINT", (.32, .68, 1.72), 14, (1, .62, .28), .05)
for x in (-1.1, -.3, .5, 1.2): light("POINT", (x, .62, 2.02), 4, (1, .6, .26), .04)
light("AREA", (cx, .78, 1.2), 9, (1, .55, .22), .8, (cx, 0, .2))
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); col.objects.link(cam); scene.camera = cam
cam.data.lens = 80
TGT = Vector((0, .1, .78))
def view(az):
    el = math.radians(20); d = 10.6
    cam.location = TGT + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d; look(cam, TGT)
scene.render.engine = "CYCLES"; scene.render.film_transparent = True
scene.cycles.use_denoising = True; scene.render.use_persistent_data = True

import numpy as np
from PIL import Image
def shoot(path):
    scene.render.filepath = path + ".png"; bpy.ops.render.render(write_still=True)
    im = np.asarray(Image.open(path + ".png").convert("RGBA"), np.float32) / 255
    h, w_ = im.shape[:2]; yy, xx = np.mgrid[0:h, 0:w_]
    d = np.sqrt((xx / w_ - .5) ** 2 + (yy / h - .45) ** 2)[..., None]
    back = np.clip(np.array([.20, .19, .29]) * (1.25 - d * 1.4), .03, 1)
    out = im[..., :3] * im[..., 3:] + back * (1 - im[..., 3:])
    res = Image.fromarray((out * 255).astype(np.uint8))
    if path.endswith("hero"): res.save(path + ".png")
    else: res.save(path + ".jpg", quality=87); os.remove(path + ".png")

if MODE == "hero":
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1300; scene.cycles.samples = 96
    view(math.radians(24)); shoot(os.path.join(OUT, "hero"))
else:
    scene.render.resolution_x, scene.render.resolution_y = 1000, 850; scene.cycles.samples = 32
    for i in range(17):
        view(math.radians(-56 + i * 7)); shoot(os.path.join(OUT, f"balcony_{i:02d}"))
