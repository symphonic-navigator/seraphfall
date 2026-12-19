# Usage: blender -b -P tools/models/rigs/demon_hell_fix_blade.py -- /tmp/monsters/demon_hell.glb /tmp/monsters/demon_hell_fixed.glb
# then: tools/models/rig.sh /tmp/monsters/demon_hell_fixed.glb tools/models/rigs/demon_hell.json
# Pre-fix for demon_hell: Tripo put the cleaver blade as a loose island diagonally behind the right hip,
# not in the hand. Normalise like rig_humanoid step 1 (rotate -90, height 2.0, centre), then move the blade
# island so its hilt sits at the grip stub of the right fist, pointing forward-down; export a GLB.
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--')+1:]
SRC, OUT = argv[0], argv[1]
FLIP = len(argv) > 2 and argv[2] == 'flip'
H, ROT, S = 2.0, -90, 0.68
HILT = np.array([-0.74, -0.33, 0.74]); D = np.array([-0.05, -0.70, -0.71])
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
ms=[o for o in bpy.context.scene.objects if o.type=='MESH']
assert len(ms)==1, len(ms)
o=ms[0]
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
for x in list(bpy.context.scene.objects):
    if x is not o: bpy.data.objects.remove(x)
o.matrix_world = Matrix.Rotation(math.radians(ROT),4,'Z') @ o.matrix_world
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
co=[v.co for v in o.data.vertices]
zmin,zmax=min(c.z for c in co),max(c.z for c in co); k=H/(zmax-zmin)
cx=(min(c.x for c in co)+max(c.x for c in co))/2; cy=(min(c.y for c in co)+max(c.y for c in co))/2
for v in o.data.vertices: v.co=(v.co-Vector((cx,cy,zmin)))*k
# islands (welded, so UV seams do not split them)
bm=bmesh.new(); bm.from_mesh(o.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.verts.ensure_lookup_table()
seen=set(); isl=[]
for v in bm.verts:
    if v.index in seen: continue
    st=[v]; seen.add(v.index); comp=[]
    while st:
        x=st.pop(); comp.append(x)
        for e in x.link_edges:
            y=e.other_vert(x)
            if y.index not in seen: seen.add(y.index); st.append(y)
    isl.append(comp)
isl.sort(key=len, reverse=True)
blade=isl[1]; print('blade verts', len(blade))
P=np.array([tuple(v.co) for v in blade]); m=P.mean(0)
u,s,vt=np.linalg.svd(P-m); ax=vt[0]
if ax[2] < 0: ax=-ax           # ax points to the upper (hilt) end
t=(P-m)@ax
hilt_old=m+ax*t.max()
e1=-ax; e3=vt[2]; e2=np.cross(e3,e1)
if FLIP: e2=-e2; e3=-e3
E1=D/np.linalg.norm(D); n=np.array([1.0,0,0]); E3=n-E1*(n@E1); E3/=np.linalg.norm(E3); E2=np.cross(E3,E1)
R=np.stack([E1,E2,E3],1)@np.stack([e1,e2,e3],0)
for v in blade:
    p=np.array(tuple(v.co)); v.co=Vector(R@(p-hilt_old)*S+HILT)
Q=np.array([tuple(v.co) for v in blade])
print('blade new bounds', Q.min(0).round(3), Q.max(0).round(3), 'tip', (HILT+E1*S*(t.max()-t.min())).round(3))
bm.to_mesh(o.data); bm.free()
co=np.array([tuple(v.co) for v in o.data.vertices])
print('all bounds', co.min(0).round(3), co.max(0).round(3))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False)
