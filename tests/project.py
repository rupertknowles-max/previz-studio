import json
import runpy
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

set_camera = runpy.run_path("scripts/render.py")["set_camera"]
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
