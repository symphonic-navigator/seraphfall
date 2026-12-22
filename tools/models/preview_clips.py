# Frames of every clip in a skinned GLB, rendered by Blender (workbench), 3/4 front view.
# A GLB without an armature (a raw Tripo mesh) gets four views instead: front/right/back/left,
# seen from -Y/+X/+Y/-X, to find out which way it faces before rigging.
#   blender -b -P tools/models/preview_clips.py -- <in.glb> <out_dir> [frames_per_clip]
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
per = int(argv[2]) if len(argv) > 2 else 6
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x = 320; sc.render.resolution_y = 400
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.6
d = Vector((0.7, -1, 0.45)).normalized()
cam.location = Vector((0, 0, 0.9)) + d * 6
cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
arm = next((o for o in sc.objects if o.type == 'ARMATURE'), None)
if arm is None:
    pts = [o.matrix_world @ Vector(c) for o in sc.objects if o.type == 'MESH' for c in o.bound_box]
    mid = sum(pts, Vector()) / len(pts)
    cam.data.ortho_scale = max(max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)) * 1.15
    for name, d in [('front', (0, -1, 0)), ('right', (1, 0, 0)), ('back', (0, 1, 0)), ('left', (-1, 0, 0))]:
        d = Vector(d); cam.location = mid + d * 6
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f'view_{name}.png')
        bpy.ops.render.render(write_still=True)
    sys.exit(0)
# taller than a common foe (the 2.6 m frame): step back until the whole body and a held tool fit
top = max((o.matrix_world @ Vector(c)).z for o in sc.objects if o.type == 'MESH' for c in o.bound_box)
if top > 2.3: cam.data.ortho_scale = top * 1.5; cam.location = Vector((0, 0, top * 0.48)) + d * 9
arm.animation_data_create()
for act in bpy.data.actions:
    arm.animation_data.action = act
    if hasattr(arm.animation_data, 'action_slot') and act.slots: arm.animation_data.action_slot = act.slots[0]
    a, b = act.frame_range
    for i in range(per):
        f = a + (b - a) * i / (per - 1)
        sc.frame_set(int(round(f)))
        sc.render.filepath = os.path.join(out, f'{act.name}_{i}.png')
        bpy.ops.render.render(write_still=True)
    print('clip', act.name, a, b)
