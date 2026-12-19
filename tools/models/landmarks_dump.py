# Landmark helper: normalise a raw Tripo GLB exactly like rig_humanoid.py / rig_quadruped.py
# (rotate, scale to `height`, feet on z=0, centred) and dump its vertices to an .npy file,
# for landmarks_plot.py (front and side projections with a metre grid).
#   blender -b -P tools/models/landmarks_dump.py -- <in.glb> <rot_z_deg> <height> <out.npy> [recentre_y]
import bpy, sys, math
import numpy as np
from mathutils import Matrix
a = sys.argv[sys.argv.index('--') + 1:]
src, rot, height, out = a[0], float(a[1]), float(a[2]), a[3]
rec = float(a[4]) if len(a) > 4 else 0.0
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
pts = []
R = Matrix.Rotation(math.radians(rot), 4, 'Z')
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    M = R @ o.matrix_world
    pts += [tuple(M @ v.co) for v in o.data.vertices]
p = np.array(pts)
k = height / (p[:, 2].max() - p[:, 2].min())
c = np.array([(p[:, 0].min() + p[:, 0].max()) / 2, (p[:, 1].min() + p[:, 1].max()) / 2 + rec / k, p[:, 2].min()])
np.save(out, (p - c) * k)
print('verts', len(p), 'extent', ((p.max(0) - p.min(0)) * k).round(3))
