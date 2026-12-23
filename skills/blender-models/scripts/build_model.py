"""Build a model headlessly with bpy and export it as GLB.

Usage:
  python3 build_model.py --spec spec.json --out model.glb

Spec format (JSON):
  {"parts": [
     {"type": "cube" | "cylinder" | "sphere" | "cone",
      "name": "body", "location": [x, y, z], "scale": [sx, sy, sz],
      "rotation_deg": [rx, ry, rz], "color": [r, g, b, a]}
  ]}
Missing fields use defaults. Output is a GLB you can load in three.js,
Unity, Unreal or Godot.
"""
import argparse
import json
import sys

import bpy

PRIMITIVES = {
    "cube": lambda: bpy.ops.mesh.primitive_cube_add(size=1),
    "cylinder": lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.5, depth=1),
    "sphere": lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.5),
    "cone": lambda: bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.5, depth=1),
}


def make_material(name, rgba):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
    return mat


def build(spec):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for i, part in enumerate(spec.get("parts", [])):
        kind = part.get("type", "cube")
        if kind not in PRIMITIVES:
            raise ValueError(f"unknown part type: {kind}")
        PRIMITIVES[kind]()
        obj = bpy.context.active_object
        obj.name = part.get("name", f"{kind}_{i}")
        obj.location = part.get("location", [0, 0, 0])
        obj.scale = part.get("scale", [1, 1, 1])
        rot = part.get("rotation_deg", [0, 0, 0])
        obj.rotation_euler = [r * 3.14159265 / 180 for r in rot]
        if "color" in part:
            obj.data.materials.append(make_material(obj.name + "_mat", part["color"]))
    return bpy.data.objects


def export_glb(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=False)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    with open(args.spec) as f:
        spec = json.load(f)
    build(spec)
    export_glb(args.out)
    print(f"exported {args.out} with {len(bpy.data.objects)} objects")


if __name__ == "__main__":
    main()
