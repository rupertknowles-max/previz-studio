import json
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Quaternion, Vector
import math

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
scene = bpy.context.scene
for shot in json.loads(Path(sys.argv[-1]).read_text()):
    set_camera(scene, shot)
    bpy.context.view_layer.update()
    errors = []
    for point in shot["points"]:
        coords = world_to_camera_view(scene, scene.camera, Vector(point["xyz"]))
        assert coords.z > 0
        for i, expected in enumerate(point["uv"]):
            errors.append(abs(coords[i]-expected)*shot["size"][i])
    print(shot["size"], "max pixel error", max(errors))
    assert max(errors) < .5
