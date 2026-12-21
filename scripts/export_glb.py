"""Run with Blender in background mode. See README for usage."""
from pathlib import Path
import sys
import json
import math
from mathutils import Matrix

import bpy

destination = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
if destination.suffix.lower() != ".glb":
    raise ValueError("Expected a .glb destination")
if destination.exists() or destination.with_suffix(".json").exists():
    raise FileExistsError(destination)
# Only the disposable preview process resamples large textures. Cycles
# reopens the untouched source, including packed full-resolution images.
for image in bpy.data.images:
    if image.source == "FILE" and image.type == "IMAGE":
        width, height = image.size
        if max(width, height) > 2048:
            factor = 2048 / max(width, height)
            image.scale(max(1, round(width * factor)), max(1, round(height * factor)))

# glTF cannot carry procedural Blender node graphs. Use the viewport swatch
# (or a representative ramp colour when the swatch is untouched) on this copy.
transparent = []
for material in bpy.data.materials:
    tree = material.node_tree
    if not tree:
        continue
    output = tree.get_output_node('ALL')
    if output and output.inputs['Surface'].is_linked:
        if output.inputs['Surface'].links[0].from_node.type == 'BSDF_TRANSPARENT':
            transparent.append(material.name)
    for shader in tree.nodes:
        if shader.type != "BSDF_PRINCIPLED":
            continue
        base = shader.inputs["Base Color"]
        if not base.is_linked:
            continue
        link = base.links[0]
        node = link.from_node
        if node.type in {"TEX_IMAGE", "VERTEX_COLOR", "ATTRIBUTE"}:
            continue
        # Preserve image-based graphs that the glTF exporter may understand.
        pending, seen = [node], set()
        while pending:
            current = pending.pop()
            if current in seen:
                continue
            seen.add(current)
            pending.extend(edge.from_node for socket in current.inputs for edge in socket.links)
        if any(n.type in {"TEX_IMAGE", "VERTEX_COLOR", "ATTRIBUTE"} for n in seen):
            continue
        colour = material.diffuse_color
        if node.type == "VALTORGB" and all(abs(c - .8) < .001 for c in colour[:3]):
            colour = node.color_ramp.evaluate(.5)
        tree.links.remove(link)
        base.default_value = (*colour[:3], 1)

result = bpy.ops.export_scene.gltf(
    filepath=str(destination),
    export_format="GLB",
    use_visible=True,
    export_apply=True,
    export_animations=False,
    export_cameras=False,
    export_lights=False,
)
if "FINISHED" not in result:
    raise RuntimeError(result)

# Supply a useful starting shot for static perspective cameras.

cam = bpy.context.scene.camera
basis = Matrix.Rotation(-math.pi / 2, 4, 'X')
lights = []
for obj in bpy.context.scene.objects:
    if obj.type != 'LIGHT' or obj.hide_render or not obj.visible_get():
        continue
    data = obj.data
    pose = basis @ obj.matrix_world
    spec = dict(kind=data.type, position=list(pose.translation),
                rotation=list(pose.to_quaternion()), colour=list(data.color),
                energy=data.energy * 2 ** getattr(data, 'exposure', 0))
    if data.type == 'AREA':
        spec.update(width=data.size * obj.scale.x,
                    height=(data.size_y if data.shape in {'RECTANGLE', 'ELLIPSE'}
                            else data.size) * obj.scale.y)
    if data.type == 'SPOT':
        spec.update(angle=data.spot_size / 2, blend=data.spot_blend)
    lights.append(spec)
metadata = {"lights": lights, "transparent": transparent}
if cam and cam.type == 'CAMERA' and cam.data.type == 'PERSP':
    pose = Matrix.Rotation(-math.pi / 2, 4, 'X') @ cam.matrix_world
    q = pose.to_quaternion()
    metadata.update(position=list(pose.translation), rotation=[q.x, q.y, q.z, q.w])
destination.with_suffix(".json").write_text(json.dumps(metadata))
