"""Game-asset pistol (visual model only). Usage: python3 pistol.py OUTDIR"""
import math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

def mat(name, color, metal, rough, bump=0.0, bscale=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if bump:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = bscale
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.08
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
        nt.links.new(n.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m

steel = mat("slide_steel", (0.045, 0.047, 0.052), 0.9, 0.34, 0.08, 14)
barrelm = mat("barrel_steel", (0.22, 0.22, 0.23), 1.0, 0.24)
poly = mat("frame_polymer", (0.018, 0.018, 0.019), 0.0, 0.48, 0.15, 9)
grip = mat("grip_stipple", (0.013, 0.013, 0.014), 0.0, 0.62, 0.9, 6)
part = mat("controls", (0.03, 0.031, 0.034), 0.8, 0.42)
dot = mat("sight_dot", (0.75, 0.8, 0.7), 0.0, 0.4)

def obj(name, bm, m):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    me.materials.append(m)
    return o

def prism(name, pts, width, m, y=0.0, bevel=0.06):
    """Extrude a side profile (x,z) to the given width along Y."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y - width / 2, z)) for x, z in pts]
    f = bm.faces.new(vs)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])["geom"]
    bmesh.ops.translate(bm, vec=(0, width, 0), verts=[v for v in ex if isinstance(v, bmesh.types.BMVert)])
    o = obj(name, bm, m)
    if bevel: add_bevel(o, bevel)
    return o

def add_bevel(o, w, seg=3):
    b = o.modifiers.new("bevel", "BEVEL")
    b.width = w; b.segments = seg; b.limit_method = "ANGLE"; b.angle_limit = math.radians(35)

def cyl(name, p, r, depth, axis, m, bevel=0.03, n=48):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r, depth=depth)
    rot = {"x": Matrix.Rotation(math.pi / 2, 4, "Y"), "y": Matrix.Rotation(math.pi / 2, 4, "X"), "z": Matrix()}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(p) @ rot, verts=bm.verts)
    o = obj(name, bm, m)
    if bevel: add_bevel(o, bevel, 2)
    return o

def cut(target, cutter):
    md = target.modifiers.new("cut", "BOOLEAN")
    md.operation = "DIFFERENCE"; md.object = cutter; md.solver = "EXACT"
    # booleans must run before the bevel
    i = next((k for k, x in enumerate(target.modifiers) if x.type == "BEVEL"), None)
    if i is not None:
        target.modifiers.move(len(target.modifiers) - 1, i)
    cutter.hide_render = True; cutter.hide_viewport = True
    cutter["cutter"] = True

# ---- slide (muzzle at +X) ----
slide = prism("slide", [(-9.2, 0.15), (9.3, 0.15), (9.3, 2.1), (8.8, 2.75), (-8.9, 2.75), (-9.2, 2.45)], 2.7, steel, bevel=0.16)
# chamfered top corners
for s in (-1, 1):
    bm = bmesh.new()
    pts = [(s * 1.36, 2.25), (s * 1.6, 2.25), (s * 1.6, 3.0), (s * 0.75, 3.0)]
    vs = [bm.verts.new((-10, y, z)) for y, z in pts]
    ex = bmesh.ops.extrude_face_region(bm, geom=[bm.faces.new(vs)])["geom"]
    bmesh.ops.translate(bm, vec=(20, 0, 0), verts=[v for v in ex if isinstance(v, bmesh.types.BMVert)])
    cut(slide, obj("chamfer", bm, steel))
# serrations, both sides
for i in range(7):
    for x0 in (-8.55, 5.55):
        if x0 > 0 and i > 4: continue
        for s in (-1, 1):
            x = x0 + i * 0.44
            cut(slide, prism("serr", [(x, 0.42), (x + 0.19, 0.42), (x + 0.55, 2.2), (x + 0.36, 2.2)], 0.3, steel, y=s * 1.38, bevel=0))
# ejection port, visible barrel hood
cut(slide, prism("port", [(-1.9, 1.35), (2.3, 1.35), (2.3, 3.2), (-1.9, 3.2)], 2.2, steel, y=-0.75, bevel=0.1))
prism("hood", [(-1.82, 1.0), (2.22, 1.0), (2.22, 2.58), (-1.82, 2.58)], 1.8, barrelm, y=-0.28, bevel=0.22)
# muzzle: barrel and guide rod
cut(slide, cyl("muzzle_hole", (9.0, 0, 1.6), 0.74, 2.0, "x", steel, 0))
barrel = cyl("barrel", (8.55, 0, 1.6), 0.68, 2.0, "x", barrelm, 0.08)
cut(barrel, cyl("bore", (9.3, 0, 1.6), 0.45, 1.6, "x", part, 0))
cyl("bore_dark", (8.75, 0, 1.6), 0.445, 0.05, "x", mat("bore_black", (0.002, 0.002, 0.002), 0, 1), 0)
cyl("guide_rod", (9.28, 0, 0.55), 0.3, 0.12, "x", part, 0.04)
# sights
prism("front_sight", [(7.9, 2.68), (8.75, 2.68), (8.6, 3.28), (8.15, 3.28)], 0.42, part, bevel=0.05)
rear = prism("rear_sight", [(-8.6, 2.68), (-7.0, 2.68), (-7.5, 3.38), (-8.5, 3.38)], 1.7, part, bevel=0.08)
cut(rear, prism("notch", [(-9, 2.98), (-6.5, 2.98), (-6.5, 4), (-9, 4)], 0.55, part, bevel=0))
cyl("front_dot", (8.16, 0, 3.05), 0.11, 0.08, "x", dot, 0)
for s in (-1, 1): cyl("rear_dot", (-8.53, s * 0.55, 3.08), 0.11, 0.08, "x", dot, 0)
# slide back plate and extractor
prism("back_plate", [(-9.28, 0.45), (-9.15, 0.45), (-9.15, 2.3), (-9.28, 2.3)], 1.7, part, bevel=0.05)
prism("extractor", [(-4.0, 1.55), (-1.98, 1.55), (-1.98, 2.0), (-4.0, 2.0)], 0.12, part, y=-1.36, bevel=0.04)

# ---- frame, dust cover, grip ----
frame = prism("frame", [(-9.0, 0.12), (9.05, 0.12), (9.05, -0.55), (8.4, -1.25), (2.3, -1.25), (1.6, -1.55),
    (-3.2, -1.7), (-4.3, -2.7), (-7.0, -2.2), (-8.0, -0.95), (-9.55, -0.55), (-9.75, -0.1)], 2.55, poly, bevel=0.22)
for x in (4.3, 5.5, 6.7):  # accessory rail slots
    cut(frame, prism("rail_slot", [(x, -0.9), (x + 0.5, -0.9), (x + 0.5, -2), (x, -2)], 3.2, poly, bevel=0.03))
for s in (-1, 1):
    cut(frame, prism("frame_groove", [(3.6, -0.55), (8.3, -0.55), (8.3, -0.3), (3.6, -0.3)], 0.25, poly, y=s * 1.29, bevel=0.05))
gpts = [(-3.0, -1.3), (-3.55, -3.0), (-3.55, -3.45), (-3.95, -4.0), (-4.1, -5.2), (-4.65, -5.75), (-4.8, -7.0),
        (-5.35, -7.55), (-6.3, -11.0), (-10.4, -10.55), (-10.05, -9.0), (-9.2, -6.8), (-8.55, -4.7), (-8.45, -2.6), (-9.45, -0.7), (-7.0, -0.6)]
prism("grip", gpts, 2.75, poly, bevel=0.5)
panel = [(-4.45, -3.35), (-4.85, -5.3), (-6.6, -10.25), (-9.55, -9.95), (-8.55, -7.0), (-7.75, -4.6), (-7.6, -2.9), (-6.2, -2.45)]
for s in (-1, 1):
    prism("grip_panel", panel, 0.16, grip, y=s * 1.39, bevel=0.07)
def edge_x(z, line):
    for (x0, z0), (x1, z1) in zip(line, line[1:]):
        if z1 <= z <= z0:
            return x0 + (x1 - x0) * (z - z0) / (z1 - z0)
    return line[-1][0]

front_edge = gpts[1:9]                      # top to bottom
back_edge = sorted(gpts[9:15], key=lambda p: -p[1])
for i in range(9):                          # front and back strap ridges
    z = -5.9 - i * 0.5
    cyl("front_ridge", (edge_x(z, front_edge) - 0.03, 0, z), 0.09, 1.7, "y", grip, 0.02, 12)
    cyl("back_ridge", (edge_x(z, back_edge) + 0.03, 0, z), 0.09, 1.7, "y", grip, 0.02, 12)
prism("mag_base", [(-6.05, -10.92), (-10.5, -10.45), (-10.75, -11.45), (-10.45, -11.75), (-6.2, -11.75), (-5.85, -11.4)], 2.9, poly, bevel=0.22)

# ---- trigger guard and trigger ----
guard = prism("guard", [(-3.9, -1.2), (2.35, -1.15), (2.15, -3.7), (1.75, -4.3), (0.9, -4.6), (-3.5, -4.6), (-4.2, -4.1)], 1.35, poly, bevel=0.2)
cut(guard, prism("guard_hole", [(-3.45, -1.5), (1.45, -1.5), (1.35, -3.4), (1.05, -3.85), (0.4, -4.05), (-3.0, -4.05), (-3.5, -3.55)], 3, poly, bevel=0.3))
prism("trigger", [(-1.55, -1.45), (-0.7, -1.45), (-0.95, -2.2), (-0.9, -2.9), (-0.45, -3.6), (-0.85, -3.75), (-1.45, -3.05), (-1.7, -2.2)], 0.72, part, bevel=0.14)
prism("trigger_blade", [(-0.98, -1.9), (-0.72, -2.0), (-0.72, -2.9), (-0.5, -3.3), (-0.82, -3.2), (-1.0, -2.8)], 0.2, barrelm, bevel=0.04)

# ---- controls and pins ----
for s in (-1, 1):
    y = s * 1.32
    prism("slide_stop", [(-3.9, -0.55), (-1.4, -0.35), (-0.6, -0.6), (-1.5, -0.85), (-3.9, -0.95)], 0.22, part, y=y, bevel=0.07)
    for i in range(4):
        cyl("stop_rib", (-3.55 + i * 0.3, s * 1.45, -0.74), 0.07, 0.08, "y", part, 0.01, 12)
    prism("takedown", [(1.0, -0.45), (2.0, -0.45), (2.0, -0.78), (1.0, -0.78)], 0.2, part, y=y, bevel=0.08)
    for x, z in ((0.3, -0.65), (-5.5, -1.0), (-8.0, -0.35)):
        cyl("pin", (x, s * 1.28, z), 0.26, 0.12, "y", part)
        cyl("pin_center", (x, s * 1.35, z), 0.12, 0.05, "y", barrelm, 0.01)
    cyl("mag_release", (-3.75, s * 1.38, -3.15), 0.42, 0.34, "y", part, 0.08)

# ---- studio ----
model = [o for o in col.objects if o.type == "MESH" and not o.get("cutter")]
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.22, 0.24, 0.27, 1); bg.inputs["Strength"].default_value = 0.8

def track(o, t):
    o.rotation_euler = (Vector(t) - o.location).to_track_quat("-Z", "Y").to_euler()

def area(p, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new("a", "AREA"); l.energy = energy; l.size = size; l.color = color
    o = bpy.data.objects.new("a", l); o.location = p; col.objects.link(o); track(o, (0, 0, -3))

area((14, -24, 20), 11000, 10)
area((-26, -10, 6), 3500, 14, (0.8, 0.87, 1))
area((-8, 22, 16), 12000, 7, (1, 0.92, 0.82))
area((24, 12, 2), 4000, 5)

def composite(path):
    """Place the transparent render over a soft studio gradient."""
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx - w / 2) / w) ** 2 + ((yy - h * 0.55) / h) ** 2)
    back = np.clip(0.56 - d * 0.55, 0.14, 1)[..., None] * np.array([0.96, 0.99, 1.04], np.float32)
    al = px[..., 3:]
    px[..., :3] = px[..., :3] * al + back * (1 - al); px[..., 3] = 1
    img.pixels.foreach_set(px.ravel()); img.filepath_raw = path; img.file_format = "PNG"; img.save()
    bpy.data.images.remove(img)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); col.objects.link(cam); scene.camera = cam
scene.render.engine = "CYCLES"
scene.render.film_transparent = True
scene.cycles.samples = 96; scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1600, 1100
target = (-0.4, 0, -4.2)
only = sys.argv[2].split(",") if len(sys.argv) > 2 else None
for name, pos, lens in (("side", (0, -90, -1), 135), ("hero", (44, -54, 22), 100),
                        ("left", (-34, 62, 16), 100), ("detail", (30, -26, 12), 110)):
    if only and name not in only: continue
    cam.location = pos; cam.data.lens = lens
    track(cam, (3.5, 0, 0) if name == "detail" else target)
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    composite(scene.render.filepath)

# export in metres
for o in list(col.objects):
    o.select_set(False)
dg = bpy.context.evaluated_depsgraph_get()
baked = []
for o in model:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(Matrix.Scale(0.01, 4) @ o.matrix_world)
    n = bpy.data.objects.new(o.name + "_x", me); col.objects.link(n); n.select_set(True); baked.append(n)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "pistol.glb"), export_format="GLB", use_selection=True)
print("tris", sum(len(p.vertices) - 2 for o in baked for p in o.data.polygons))
