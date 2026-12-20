# The Fallen Archon's loose parts: wings and porcelain mask, in the rig's metre frame (rigs/archon.json:
# height 2.0, feet on z=0, facing -Y), so the game can hang them on bones by their rest-pose world position.
#
#   blender -b -P tools/models/archon_parts.py -- wings <tripo.glb> <out.glb>
#   blender -b -P tools/models/archon_parts.py -- mask  <tripo.glb> <out.glb>
#
# wings: the raw mesh is a flat pair seen from behind; turned so the eye side faces the front, scaled to
#        SPAN, cut at x=0 into wing.L / wing.R, each with its pivot on the root (they flap and are torn
#        off separately), plus empties eye.L.n / eye.R.n on the front surface where the game opens eyes.
# mask:  turned to face -Y, scaled to the face, cut at x=0 into mask.L / mask.R (it cracks down the
#        middle), pivots on the centre line.
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
KIND, SRC, OUT = a[0], a[1], a[2]

WINGS = dict(rot_z=-90, span=2.8, root=Vector((0, 0.2, 1.45)), tilt=0, eyes=7)
MASK = dict(rot_z=-90, height=0.22, centre=Vector((0, -0.095, 1.875)))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
meshes = [o for o in sc.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
for o in list(sc.objects):
    if o is not obj: bpy.data.objects.remove(o)
cfg = WINGS if KIND == 'wings' else MASK
obj.matrix_world = Matrix.Rotation(math.radians(cfg['rot_z']), 4, 'Z') @ obj.matrix_world
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
co = [v.co for v in obj.data.vertices]
lo = Vector([min(c[i] for c in co) for i in range(3)]); hi = Vector([max(c[i] for c in co) for i in range(3)])
mid = (lo + hi) / 2
if KIND == 'wings':
    k = cfg['span'] / (hi.x - lo.x)
    # the root: where the two wings meet (lowest |x| band), at its mean height
    near = [c for c in co if abs(c.x - mid.x) < (hi.x - lo.x) * 0.03]
    root = sum(near, Vector()) / len(near)
    T = Matrix.Translation(cfg['root']) @ Matrix.Rotation(math.radians(-cfg['tilt']), 4, 'X') @ Matrix.Scale(k, 4) @ Matrix.Translation(-root)
else:
    k = cfg['height'] / (hi.z - lo.z)
    T = Matrix.Translation(cfg['centre']) @ Matrix.Scale(k, 4) @ Matrix.Translation(-mid)
obj.data.transform(T)
obj.data.update()

def cut(src, side):
    """copy of src with only the faces on one side of x=0 (by face centre), origin at the pivot"""
    o = src.copy(); o.data = src.data.copy(); sc.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median().x > 0) != (side == 'L')], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free()
    piv = cfg['root'] if KIND == 'wings' else cfg['centre']
    o.data.transform(Matrix.Translation(-piv)); o.location = piv
    o.name = f'{KIND[:-1] if KIND == "wings" else KIND}.{side}'
    return o

parts = [cut(obj, 'L'), cut(obj, 'R')]
bpy.data.objects.remove(obj)

if KIND == 'wings':
    # eye anchors: farthest-point sampling over front-facing vertices of the inner part of each wing
    for w in parts:
        side = 1 if w.name.endswith('L') else -1
        M = w.matrix_world
        cand = [M @ v.co for v in w.data.vertices
                if (M.to_3x3() @ v.normal).y < -0.4 and 0.25 < abs((M @ v.co).x) < cfg['span'] * 0.36]
        if not cand: continue
        front = min(c.y for c in cand)
        cand = [c for c in cand if c.y < front + 0.12]
        picks = [max(cand, key=lambda c: -abs(c.x))]
        while len(picks) < cfg['eyes']:
            picks.append(max(cand, key=lambda c: min((c - p).length for p in picks)))
        for i, p in enumerate(picks):
            e = bpy.data.objects.new(f'eye.{w.name[-1]}.{i}', None); sc.collection.objects.link(e)
            e.parent = w; e.matrix_world = Matrix.Translation(p + Vector((0, -0.02, 0)))
        print(w.name, 'eyes at', [tuple(round(x, 2) for x in p) for p in picks])

for o in sc.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format='GLB', export_yup=True, export_extras=False)
print('exported', OUT, [o.name for o in sc.objects])
