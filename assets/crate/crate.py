"""Wooden crate game asset. Usage: python3 crate.py  (writes crate.png and crate.glb here)"""
import bpy, random, math
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; random.seed(4)

def mat(name, color, metal=0, rough=0.65, grain=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    if grain is not None:
        tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = [1.5 if i == grain else 28 for i in range(3)]
        nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1; nz.inputs["Detail"].default_value = 9
        nz.inputs["Distortion"].default_value = 1.2
        rp = nt.nodes.new("ShaderNodeValToRGB")
        rp.color_ramp.elements[0].position = .38; rp.color_ramp.elements[0].color = (*[c * .42 for c in color], 1)
        rp.color_ramp.elements[1].position = .66; rp.color_ramp.elements[1].color = (*[c * 1.3 for c in color], 1)
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .6; bp.inputs["Distance"].default_value = .012
        L = nt.links.new
        L(tc.outputs["Object"], mp.inputs["Vector"]); L(mp.outputs[0], nz.inputs["Vector"])
        L(nz.outputs["Fac"], rp.inputs["Fac"]); L(rp.outputs["Color"], b.inputs["Base Color"])
        L(nz.outputs["Fac"], bp.inputs["Height"]); L(bp.outputs["Normal"], b.inputs["Normal"])
    return m

def box(name, size, pos, m, rot=(0, 0, 0), bevel=.012):
    x, y, z = [s / 2 for s in size]
    v = [(i * x, j * y, k * z) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    f = [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(m)
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    o.location = pos; o.rotation_euler = rot
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2
    return o

def wood(axis, dark=1.0):
    k = random.uniform(.82, 1.15) * dark
    return mat("wood", (.33 * k, .17 * k, .065 * k), grain=axis)

iron = mat("nail", (.09, .08, .075), 1, .45)
S, H = 1.0, .5   # crate size and half size

# each face: normal axis a, in-plane axes u (plank length) and w (stacking)
for a, u, w in ((0, 1, 2), (1, 0, 2), (2, 0, 1)):
    for s in (-1, 1):
        def P(pu, pw, depth):
            p = [0, 0, 0]; p[a] = s * depth; p[u] = pu; p[w] = pw; return p
        def D(du, dw, dn):
            d = [0, 0, 0]; d[u] = du; d[w] = dw; d[a] = dn; return d
        for i in range(5):                               # planks
            box("plank", D(.84, .165, .035), P(0, -.34 + i * .17, H - .045), wood(u, .8))
        for t in (-1, 1):                                # frame, offset per face to avoid overlaps
            box("frame_w", D(S, .11, .05), P(0, t * (H - .055), H - .02 - .0006 * a), wood(u))
            box("frame_u", D(.11, S - .22, .05), P(t * (H - .055), 0, H - .02 - .0006 * a), wood(w))
        # diagonal brace, built along u then turned in the face plane
        br = box("brace", D(1.07, .10, .032), P(0, 0, H - .022), wood(u, .95))
        rot = [0, 0, 0]; rot[a] = math.radians(45) * s * (-1 if a == 1 else 1); br.rotation_euler = rot
        for tu in (-1, 1):
            for tw in (-1, 1):
                for off in (0, .055):
                    p = P(tu * (H - .055 - off), tw * (H - .055 + (.0 if off else .0)), H + .006)
                    box("nail", D(.022, .022, .014), p, iron, bevel=.006)

model = list(scene.collection.objects)
floor = box("floor", (30, 30, .1), (0, 0, -.56), mat("floor", (.055, .05, .047), 0, .85), bevel=0)
w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True
bg = w.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (.05, .06, .085, 1); bg.inputs["Strength"].default_value = 1
def look(o, t=(0, 0, 0)): o.rotation_euler = (Vector(t) - o.location).to_track_quat("-Z", "Y").to_euler()
for p, e, sz, c in (((2.4, -1.6, 2.6), 130, 1.2, (1, .88, .7)), ((-2.6, -1.2, .8), 30, 2, (.65, .75, 1)), ((-1, 2.4, 2), 100, .8, (.6, .72, 1))):
    l = bpy.data.lights.new("a", "AREA"); l.energy = e; l.size = sz; l.color = c
    o = bpy.data.objects.new("a", l); o.location = p; scene.collection.objects.link(o); look(o)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam); scene.camera = cam
cam.location = (2.4, -3.0, 1.9); cam.data.lens = 75; look(cam, (0, 0, -.04))
scene.render.engine = "CYCLES"; scene.cycles.samples = 64; scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1400, 1100
import os
here = os.path.dirname(os.path.abspath(__file__))
scene.render.filepath = os.path.join(here, "crate.png"); bpy.ops.render.render(write_still=True)
# GLB: bake the wood grain into vertex colours so the model matches the render
import bmesh
bpy.data.objects.remove(floor)
dg = bpy.context.evaluated_depsgraph_get(); baked = []
for o in model:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    if me.materials[0].name.startswith("wood"):
        bm = bmesh.new(); bm.from_mesh(me)
        for _ in range(8):                        # fine enough to carry the grain
            long = [e for e in bm.edges if e.calc_length() > .022]
            if not long: break
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        bm.to_mesh(me); bm.free()
    n = bpy.data.objects.new(o.name + "_x", me); n.matrix_world = o.matrix_world; scene.collection.objects.link(n); baked.append(n)
    me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
for o in model: bpy.data.objects.remove(o)
finals = {}
for m in list(bpy.data.materials):
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]; inp = b.inputs["Base Color"]
    em = nt.nodes.new("ShaderNodeEmission")
    if inp.links: nt.links.new(inp.links[0].from_socket, em.inputs["Color"])
    else: em.inputs["Color"].default_value = inp.default_value
    nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    f = bpy.data.materials.new(m.name + "_baked"); f.use_nodes = True
    fb = f.node_tree.nodes["Principled BSDF"]
    for k in ("Metallic", "Roughness"): fb.inputs[k].default_value = b.inputs[k].default_value
    at = f.node_tree.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Col"
    f.node_tree.links.new(at.outputs["Color"], fb.inputs["Base Color"])
    finals[m.name] = f
for o in scene.collection.objects: o.select_set(o in baked)
bpy.context.view_layer.objects.active = baked[0]; scene.cycles.samples = 4
bpy.ops.object.bake(type="EMIT", target="VERTEX_COLORS")
for o in baked: o.data.materials[0] = finals[o.data.materials[0].name]
bpy.ops.export_scene.gltf(filepath=os.path.join(here, "crate.glb"), export_format="GLB", use_selection=True)
