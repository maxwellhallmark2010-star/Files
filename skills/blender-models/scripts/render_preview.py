"""Render a PNG preview of a GLB or the current bpy scene, headlessly.

Usage:
  python3 render_preview.py --glb model.glb --out preview.png
"""
import argparse
import math
import sys

import bpy
from mathutils import Vector


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--size", type=int, default=512)
    args = ap.parse_args(argv)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args.glb)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector(map(min, zip(*corners)))
    hi = Vector(map(max, zip(*corners)))
    center = (lo + hi) / 2
    radius = max((hi - lo).length / 2, 0.5)

    bpy.ops.object.light_add(type="SUN", location=(3, -3, 6))
    bpy.context.active_object.data.energy = 3.0
    bpy.ops.object.camera_add(location=center + Vector((radius * 2.2, -radius * 2.2, radius * 1.2)))
    cam = bpy.context.active_object
    target = bpy.data.objects.new("target", None)
    target.location = center
    bpy.context.collection.objects.link(target)
    track = cam.constraints.new(type="TRACK_TO")
    track.target = target
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"
    bpy.context.scene.world = bpy.data.worlds.new("world")
    bpy.context.scene.world.use_nodes = True
    bg = bpy.context.scene.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.55, 0.6, 0.7, 1)
    bg.inputs["Strength"].default_value = 1.0
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in dict(
        bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.items()
    ) else "CYCLES"
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 32
        scene.cycles.device = "CPU"
    scene.render.resolution_x = args.size
    scene.render.resolution_y = args.size
    scene.render.filepath = args.out
    bpy.ops.render.render(write_still=True)
    print(f"rendered {args.out} with engine {scene.render.engine}")


if __name__ == "__main__":
    main()
