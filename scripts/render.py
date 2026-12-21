"""Render the submitted Three.js shot from the original Blender file in memory."""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

# glTF maps Blender (x, y, z) to (x, z, -y). Camera local -Z and +Y are shared.
basis = Matrix.Rotation(math.pi / 2, 4, 'X')


def set_camera(scene, shot):
    render = scene.render
    x, y, z, w = shot["rotation"]
    pose = Matrix.LocRotScale(Vector(shot["position"]), Quaternion((w, x, y, z)), None)
    data = bpy.data.cameras.new("PreViz Studio")
    camera = bpy.data.objects.new("PreViz Studio", data)
    scene.collection.objects.link(camera)
    camera.matrix_world = basis @ pose
    scene.camera = camera
    for marker in scene.timeline_markers:
        marker.camera = None
    data.sensor_fit = 'HORIZONTAL'
    data.sensor_width = 36
    data.lens = shot["lens"]
    data.clip_start = .035 / shot["scale"]
    data.clip_end = 850 / shot["scale"]

    render.resolution_percentage = 100
    render.pixel_aspect_x = render.pixel_aspect_y = 1
    render.resolution_x, render.resolution_y = shot["size"]


def cloud_sky(world, background, shot):
    """Vary the environment with cloud cover while preserving the sky light level."""
    cover = shot.get("cover", 0)
    if cover <= 0:
        return
    nodes = world.node_tree.nodes
    link = world.node_tree.links.new
    coordinates = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4
    noise.inputs["Detail"].default_value = 5
    link(coordinates.outputs["Normal"], noise.inputs["Vector"])
    gradient = nodes.new("ShaderNodeValToRGB")
    clear, cloud = gradient.color_ramp.elements
    clear.position = .73 - .55 * cover
    cloud.position = clear.position + .22
    clear.color = (*shot["skyColor"], 1)
    cloud.color = (.96, .97, 1, 1)
    link(noise.outputs["Fac"], gradient.inputs["Fac"])
    link(gradient.outputs["Color"], background.inputs["Color"])


def main():
    job = Path(sys.argv[-1])
    shot = json.loads((job / "shot.json").read_text())
    scene = bpy.context.scene
    render = scene.render
    set_camera(scene, shot)
    if not shot.get("originalLighting"):
        # Replace the environment in memory. Keep practical lights and emissive materials.
        sun = bpy.data.lights.new("PreViz Studio sun", 'SUN')
        sun.energy = shot["energy"]
        sun.color = shot["sunColor"]
        sun.angle = math.radians(0.55 + 12 * shot.get("cover", 0) ** 2)
        lamp = bpy.data.objects.new("PreViz Studio sun", sun)
        scene.collection.objects.link(lamp)
        lamp.rotation_euler = (basis.to_3x3() @ Vector(shot["direction"])).to_track_quat('Z', 'Y').to_euler()
        scene.world = bpy.data.worlds.new("PreViz Studio sky")
        scene.world.use_nodes = True
        background = scene.world.node_tree.nodes.get("Background")
        background.inputs[0].default_value = (*shot["skyColor"], 1)
        background.inputs[1].default_value = shot["ambient"] / math.pi

        cloud_sky(scene.world, background, shot)

    render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = shot["samples"]
    scene.cycles.use_denoising = False
    scene.cycles.time_limit = 0
    render.use_border = render.use_compositing = render.use_sequencer = False
    render.use_multiview = False
    render.film_transparent = False
    render.image_settings.file_format = 'PNG'
    render.image_settings.color_mode = 'RGB'
    render.image_settings.color_depth = '8'
    render.filepath = str(job / "still.png")
    view = scene.view_settings
    (job / "colour.json").write_text(json.dumps({
        "toneMapping": view.view_transform, "look": view.look,
        "exposureEV": view.exposure, "gamma": view.gamma,
    }))
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
