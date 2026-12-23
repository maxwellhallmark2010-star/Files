---
name: blender-models
description: Build 3D models and game-ready assets headlessly with Blender's Python API (bpy) and export them as GLB. Use when the user wants to make, generate, or export a 3D model, prop, or simple game asset with Blender.
---

# Blender models (headless bpy)

Blender runs here as the `bpy` Python module (`pip install bpy`), so no Blender app or display is needed.

## Build a model from a spec
1. Write a JSON spec: a list of `parts`, each with `type` (cube, cylinder, sphere, cone), `name`, `location`, `scale`, `rotation_deg`, and optional `color` as RGBA 0-1.
2. Run:
   `python3 skills/blender-models/scripts/build_model.py --spec spec.json --out model.glb`
3. Check the output file exists and report its object count.

## Game-ready guidance
- Keep the total part count low. Prefer few primitives, or merge parts before export.
- Keep the origin at the base of the object (for characters and props) so it stands on the ground.
- Use one color per part through `color`. For textures, export them separately rather than embedding them.
- Units are metres. Use roughly 1 unit = 1 m so the asset scales correctly in engines.
- GLB works in three.js, Godot, Unity and Unreal.

## Extending
To add a new primitive or operation, add it to `PRIMITIVES` or `build()` in `scripts/build_model.py`. Keep the spec format stable.

## Limits
- Only primitives are built in. Sculpted or organic shapes need extra code using bmesh or a sculpt workflow.
- Mesh-level editing of an existing `.blend` file is not covered yet. Open `.blend` files with `bpy.ops.wm.open_mainfile` if you add that.

## Preview renders
To check a model visually, render a PNG headlessly and open it with the Read tool:
`python3 skills/blender-models/scripts/render_preview.py --glb model.glb --out preview.png`
It frames the model automatically and uses Cycles on the CPU.
