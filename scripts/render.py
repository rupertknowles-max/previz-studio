"""Render one shot or an ordered batch from the original Blender file in memory."""
import json
import math
import sys
import traceback
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

# glTF maps Blender (x, y, z) to (x, z, -y). Camera local -Z and +Y are shared.
basis = Matrix.Rotation(math.pi / 2, 4, 'X')


def set_camera(scene, shot, camera=None):
    render = scene.render
    x, y, z, w = shot["rotation"]
    pose = Matrix.LocRotScale(Vector(shot["position"]), Quaternion((w, x, y, z)), None)
    if camera is None:
        camera = bpy.data.objects.new("PreViz Studio", bpy.data.cameras.new("PreViz Studio"))
        scene.collection.objects.link(camera)
    data = camera.data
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


def configure_device(scene, job):
    scene.cycles.device = "CPU"
    device = job / "device.txt"
    if sys.platform == "darwin" and not (job / "force-cpu").exists():
        # Mark the attempt before probing, so the server can recover from a driver crash.
        device.write_text("METAL")
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "METAL"
            devices = prefs.get_devices_for_type("METAL")
            if any(d.type == "METAL" for d in devices):
                for d in devices:
                    d.use = d.type == "METAL"
                scene.cycles.device = "GPU"
                print("Cycles Metal:", [d.name for d in devices if d.use], flush=True)
                return
        except Exception as exc:
            print(f"Metal unavailable: {exc}", flush=True)
            scene.cycles.device = "CPU"
    device.write_text("CPU")
    print("Cycles CPU", flush=True)


def studio_lighting(scene, shot, temporary):
    if not shot.get("originalLighting"):
        # Replace the environment in memory. Keep practical lights and emissive materials.
        sun = bpy.data.lights.new("PreViz Studio sun", 'SUN')
        temporary.append(sun)
        sun.energy = shot["energy"]
        sun.color = shot["sunColor"]
        sun.angle = math.radians(0.55 + 12 * shot.get("cover", 0) ** 2)
        lamp = bpy.data.objects.new("PreViz Studio sun", sun)
        temporary.append(lamp)
        scene.collection.objects.link(lamp)
        lamp.rotation_euler = (basis.to_3x3() @ Vector(shot["direction"])).to_track_quat('Z', 'Y').to_euler()
        scene.world = bpy.data.worlds.new("PreViz Studio sky")
        temporary.append(scene.world)
        scene.world.use_nodes = True
        background = scene.world.node_tree.nodes.get("Background")
        background.inputs[0].default_value = (*shot["skyColor"], 1)
        background.inputs[1].default_value = shot["ambient"] / math.pi

        cloud_sky(scene.world, background, shot)


def render_shot(scene, job, shot):
    render = scene.render
    scene.cycles.samples = shot["samples"]
    scene.cycles.use_denoising = shot.get("denoise", False)
    if scene.cycles.use_denoising:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        if scene.cycles.device == "CPU" and hasattr(scene.cycles, "denoising_use_gpu"):
            scene.cycles.denoising_use_gpu = False
        for layer in scene.view_layers:
            layer.cycles.use_denoising = True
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
    if "FINISHED" not in bpy.ops.render.render(write_still=True):
        raise RuntimeError("Cycles render cancelled")


def main():
    folder = Path(sys.argv[-1])
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    configure_device(scene, folder)
    manifest = folder / "batch.json"
    batch = manifest.is_file()
    names = json.loads(manifest.read_text()) if batch else ["."]
    if batch:
        scene.render.use_persistent_data = True
    original_world = scene.world
    camera = None
    for name in names:
        job = folder / name
        temporary = []
        try:
            shot = json.loads((job / "shot.json").read_text())
            set_camera(scene, shot, camera)
            camera = scene.camera
            studio_lighting(scene, shot, temporary)
            render_shot(scene, job, shot)
        except Exception:
            if not batch or scene.cycles.device == "GPU":
                # A failed Metal context needs a fresh CPU process.
                raise
            traceback.print_exc()
            (job / "failed").touch()
        finally:
            scene.world = original_world
            for item in reversed(temporary):
                if isinstance(item, bpy.types.Object):
                    bpy.data.objects.remove(item, do_unlink=True)
                elif isinstance(item, bpy.types.Light):
                    bpy.data.lights.remove(item)
                else:
                    bpy.data.worlds.remove(item)
        if batch:
            # Last operation on this folder. The server can now publish and remove it.
            (job / "complete").touch()


if __name__ == "__main__":
    main()
