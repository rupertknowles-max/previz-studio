"""Generate the self-contained PreViz Studio test set. Coordinates here are Y up."""
import math
import sys
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = (0.35, 0.5, 0.75)


def material(name, color, roughness=.75, metal=0, plaster=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metal
    if plaster:
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 75
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .35
        bump.inputs["Distance"].default_value = .025
        m.node_tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        m.node_tree.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


clay = material("Burnt sienna", (.59, .167, .078), plaster=True)
cream = material("Limestone", (.84, .7, .51), plaster=True)
sand = material("Travertine", (.58, .4, .28))
brass = material("Brushed brass", (.78, .45, .14), .22, .85)
blue = material("Glazed teal", (.018, .16, .17), .065, .45)
cedar = material("Cedar", (.19, .064, .022))
dark = material("Bronze", (.064, .035, .02), .35, .5)


def finish(obj, mat, bevel=0):
    obj.data.materials.append(mat)
    if bevel:
        edge = obj.modifiers.new("Soft edges", "BEVEL")
        edge.width = bevel
        edge.segments = 2
        edge.harden_normals = True
        obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return obj


def box(mat, x, y, z, w, h, d, bevel=.012):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, y))
    obj = bpy.context.object
    obj.dimensions = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, mat, bevel)


def arcade(x, z, count, mat):
    width, r, spring, top = 3.6, 1.36, 2.55, 5.1
    for i in range(count):
        cx = x + i * width
        wall = box(mat, cx, top/2, z, width+.0001, top, .76, 0)
        cutter = box(mat, cx, spring/2-.05, z, r*2, spring+.1, 2, 0)
        for tool in [cutter, None]:
            if not tool:
                bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r, depth=2,
                    location=(cx, -z, spring), rotation=(math.pi/2, 0, 0))
                tool = bpy.context.object
            cut = wall.modifiers.new("Opening", "BOOLEAN")
            cut.object = tool
            cut.operation = "DIFFERENCE"
            bpy.context.view_layer.objects.active = wall
            bpy.ops.object.modifier_apply(modifier=cut.name)
            bpy.data.objects.remove(tool, do_unlink=True)
    box(mat, x+(count-1)*width/2, top+.05, z, count*width+.08, .1, .84)


box(sand, 0, -.33, 0, 26, .4, 30)
for i in range(-6, 6):
    for j in range(-5, 7):
        if -2 <= i < 2 and -1 <= j < 4:
            continue
        box(cream, (i+.5)*1.5, -.07, (j+.5)*1.5, 1.493, .14, 1.493, .004)
box(blue, 0, -.045, 2.25, 6, .1, 7.5)
for x in [-3, 3]:
    box(sand, x, .04, 2.25, .18, .1, 7.7)
for z in [-1.5, 6]:
    box(sand, 0, .04, z, 6, .1, .18)
arcade(-7.2, -3.8, 5, clay)
box(cream, 0, 2.7, -8, 22, 5.4, .4)
box(cream, -5.9, 3, 0, .4, 6, 16)
box(clay, 7, 2.8, -1, .5, 5.6, 14)
for i in range(32):
    box(cedar, -5.6, 4.7, -3.2+i*.36, 4.6, .28, .115)
for i in range(10):
    box(sand, -4.6, .09*(i+1), 1.95-i*.37, 2.15, .18*(i+1), .37)
for i in range(42):
    box(cedar, -6+i*.3, 2, -7.65, .09, 4, .2)
for x in [-3.6, 3.6]:
    for z in [-2.8, 2.65, 6.6]:
        box(dark, x, .37, z, .24, .74, .24)
        box(brass, x, .745, z, .26, .04, .26)
box(clay, -.65, .19, .25, 2.45, .46, 1.4)
box(cream, -.65, .48, .25, 2.35, .12, 1.3)
bpy.ops.mesh.primitive_torus_add(major_radius=.99, minor_radius=.16,
    major_segments=96, minor_segments=32, location=(-.65, -.25, 1.68),
    rotation=(math.pi/2, 0, .42))
finish(bpy.context.object, brass)
bpy.ops.object.shade_smooth()
bpy.ops.object.camera_add(location=(3, -11, 1.65))
scene.camera = bpy.context.object
from mathutils import Vector
scene.camera.rotation_euler = (Vector((-.45, 2, 2.05))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
scene.camera.data.lens = 35
bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).resolve()), compress=True)
