# Frames of every clip in a skinned quadruped GLB (Blender workbench). Like preview_clips.py, but the camera
# fits the animal (bind-pose bounds, any size) and looks more from the side (front-left), so the legs read.
#   blender -b -P tools/models/preview_quad.py -- <in.glb> <out_dir> [frames_per_clip]
import bpy, sys, os
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
per = int(argv[2]) if len(argv) > 2 else 7
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x = 400; sc.render.resolution_y = 320
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in sc.objects:
    if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers):
        ev = o.evaluated_get(dg); m = ev.to_mesh()
        pts += [o.matrix_world @ v.co for v in m.vertices]; ev.to_mesh_clear()
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
size = max(hi.y - lo.y, (hi.z - lo.z) * 1.25)
mid = Vector((0, (lo.y + hi.y) / 2, (hi.z - lo.z) * 0.42))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * 1.2
d = Vector((1, -0.55, 0.45)).normalized()
cam.location = mid + d * size * 4
cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
cam.data.clip_end = size * 10
# a floor line helps to see planted feet and the death pose
bpy.ops.mesh.primitive_plane_add(size=size * 1.3, location=(0, mid.y, -0.002))
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
arm.animation_data_create()
for act in sorted(bpy.data.actions, key=lambda a: ['idle', 'walk', 'attack', 'hit', 'death'].index(a.name)
                  if a.name in ('idle', 'walk', 'attack', 'hit', 'death') else 9):
    arm.animation_data.action = act
    if hasattr(arm.animation_data, 'action_slot') and act.slots: arm.animation_data.action_slot = act.slots[0]
    a, b = act.frame_range
    for i in range(per):
        f = a + (b - a) * i / (per - 1)
        sc.frame_set(int(round(f)))
        sc.render.filepath = os.path.join(out, f'{act.name}_{i}.png')
        bpy.ops.render.render(write_still=True)
    print('clip', act.name, a, b)
