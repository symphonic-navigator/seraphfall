# Rig and animate a generated four-legged monster (Tripo GLB) in Blender, export a skinned GLB.
#
#   blender -b -P tools/models/rig_quadruped.py -- <in.glb> <rig.json> <out.glb> [--blend out.blend]
#
# The quadruped twin of rig_humanoid.py (same steps, same weighting, same export contract), but with a
# plain hand-built armature instead of a generated Rigify rig: Rigify's animal metarigs generate a large
# control rig with paw IK/FK switches, while the game only needs deform bones and baked clips. A small
# armature lets the clips (anims_quadruped.py) place the feet with their own two-bone IK, so feet plant.
#   1. import, join, turn to face -Y, scale to `height` (or `length`, nose to tail tip), feet on z=0, weld
#   2. build the armature from the landmarks in rig.json (left side; right side mirrored unless given)
#        spine (root, at the pelvis, pointing forward) > spine.001 > spine.002 > neck > head > jaw, head_top
#        spine > tail > tail.001 ...      spine > thigh > shin > foot > toe      spine.002 > upper_arm > forearm > hand > f_toe
#      head_top does not deform: it is the crown's mount (its local Y points up)
#   3. weights: voxel-remeshed proxy gets heat weights at 10x scale, transferred to the real mesh by nearest
#      face, rigid parts, at most 4 bones per vertex, orphans copy their nearest weighted neighbour
#   4. keyframe the clips (anims_quadruped.py), every frame, push them to NLA; death is dropped onto the floor
#   5. export armature + mesh, every action sampled
import bpy, bmesh, sys, os, json, math, importlib.util
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, CFG, OUT = argv[0], argv[1], argv[2]
opt = {argv[i].lstrip('-'): argv[i + 1] for i in range(3, len(argv) - 1, 2)}
cfg = json.load(open(CFG))
HERE = os.path.dirname(os.path.abspath(__file__))

bpy.ops.wm.read_homefile(use_empty=True)
scn = bpy.context.scene
scn.render.fps = 30


def activate(o, *others):
    bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
    bpy.ops.object.select_all(action='DESELECT')
    for x in (o,) + others: x.select_set(True)
    bpy.context.view_layer.objects.active = o


# ---------------------------------------------------------------- 1. mesh
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in scn.objects if o.type == 'MESH']
activate(*meshes)
if len(meshes) > 1: bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
for o in list(scn.objects):
    if o is not body: bpy.data.objects.remove(o)
body.matrix_world = Matrix.Rotation(math.radians(cfg.get('import_rotate_z', 0)), 4, 'Z') @ body.matrix_world
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
co = [v.co for v in body.data.vertices]
zmin, zmax = min(c.z for c in co), max(c.z for c in co)
ymin, ymax = min(c.y for c in co), max(c.y for c in co)
k = cfg['length'] / (ymax - ymin) if 'length' in cfg else cfg['height'] / (zmax - zmin)
cx = (min(c.x for c in co) + max(c.x for c in co)) / 2 + cfg.get('recentre_x', 0) / k
cy = (ymin + ymax) / 2 + cfg.get('recentre_y', 0) / k
for v in body.data.vertices:
    v.co = (v.co - Vector((cx, cy, zmin))) * k
bm = bmesh.new(); bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(body.data); bm.free()
body.name = cfg['name']

# ---------------------------------------------------------------- 2. armature
BIRD = cfg.get('skeleton') == 'bird'
if BIRD:
    # birds (rig file "skeleton": "bird"): an upright body, no neck, wings on the chest, short legs; the clips come
    # from anims_bird.py. Bones point up the body (spine), out along the wing's leading edge, down the legs.
    PARENT = {'spine': None, 'spine.001': 'spine', 'head': 'spine.001', 'head_top': 'head'}
    for s in ('L', 'R'):
        PARENT.update({f'upper_arm.{s}': 'spine.001', f'forearm.{s}': f'upper_arm.{s}', f'hand.{s}': f'forearm.{s}',
                       f'thigh.{s}': 'spine', f'foot.{s}': f'thigh.{s}'})
else:
    PARENT = {'spine': None, 'spine.001': 'spine', 'spine.002': 'spine.001', 'neck': 'spine.002', 'head': 'neck',
              'jaw': 'head', 'head_top': 'head'}
    for s in ('L', 'R'):
        PARENT.update({f'thigh.{s}': 'spine', f'shin.{s}': f'thigh.{s}', f'foot.{s}': f'shin.{s}', f'toe.{s}': f'foot.{s}',
                       f'upper_arm.{s}': 'spine.002', f'forearm.{s}': f'upper_arm.{s}', f'hand.{s}': f'forearm.{s}',
                       f'f_toe.{s}': f'hand.{s}'})
tails = sorted(n for n in cfg['bones'] if n.startswith('tail'))
for i, n in enumerate(tails): PARENT[n] = tails[i - 1] if i else 'spine'
NODEFORM = {'head_top'}


def mirror(p): return [-p[0], p[1], p[2]]


spec = {}  # name -> [head or None, tail]
for name, (head, tail) in cfg['bones'].items():
    if name.endswith('.L'):
        spec[name] = [head, tail]
        spec.setdefault(name[:-1] + 'R', [None if head is None else mirror(head), mirror(tail)])
    else:
        spec[name] = [head, tail]   # a '.R' entry overrides the mirror
missing = [n for n in PARENT if n not in spec and not n.startswith('tail')]
if missing: raise SystemExit('rig file lacks bones: %s' % missing)

arm = bpy.data.armatures.new(cfg['name'] + '_rig')
rig = bpy.data.objects.new(cfg['name'] + '_rig', arm)
scn.collection.objects.link(rig)
activate(rig)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.edit_bones
order = [n for n in PARENT if n in spec]
done = set()
while len(done) < len(order):   # parents first
    for n in order:
        if n in done or (PARENT[n] and PARENT[n] not in done): continue
        b = eb.new(n)
        head, tail = spec[n]
        b.head = Vector(head) if head is not None else eb[PARENT[n]].tail.copy()
        b.tail = Vector(tail)
        if PARENT[n]:
            b.parent = eb[PARENT[n]]
            b.use_connect = head is None
        # roll: bone Z as close to world up as possible (forward/backward bones), else to forward (-Y)
        d = (b.tail - b.head).normalized()
        b.align_roll(Vector((0, -1, 0)) if abs(d.z) > 0.7 else Vector((0, 0, 1)))
        b.use_deform = n not in NODEFORM
        done.add(n)
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- 3. weights
activate(body)
bpy.ops.object.duplicate()
proxy = bpy.context.object; proxy.name = 'weight_proxy'
for mat_slot in proxy.material_slots: mat_slot.material = None
rm = proxy.modifiers.new('remesh', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = cfg.get('voxel', 0.012)
bpy.ops.object.modifier_apply(modifier='remesh')
# thin bits (whiskers, spike tips) remesh into small loose blobs; heat weighting gives such a blob any bone
# (the rat's whiskers went to a front toe). Delete them: their vertices take the nearest body face instead.
bm = bmesh.new(); bm.from_mesh(proxy.data); bm.verts.ensure_lookup_table()
seen, islands = set(), []
for v0 in bm.verts:
    if v0.index in seen: continue
    isl, st = [], [v0]; seen.add(v0.index)
    while st:
        v = st.pop(); isl.append(v)
        for e in v.link_edges:
            w = e.other_vert(v)
            if w.index not in seen: seen.add(w.index); st.append(w)
    islands.append(isl)
big = max(len(i) for i in islands)
small = [v for i in islands if len(i) < 0.05 * big for v in i]
bmesh.ops.delete(bm, geom=small, context='VERTS')
bm.to_mesh(proxy.data); bm.free()
print('proxy: %d islands, %d small ones dropped' % (len(islands), sum(1 for i in islands if len(i) < 0.05 * big)))
if len(proxy.data.polygons) > 60000:
    dec = proxy.modifiers.new('dec', 'DECIMATE'); dec.ratio = 60000 / len(proxy.data.polygons)
    bpy.ops.object.modifier_apply(modifier='dec')
activate(proxy, rig)
bpy.context.view_layer.objects.active = rig
# Bone heat weighting is numerically fragile at metre scale: solve at 10x.
for o in (proxy, rig): o.scale = (10, 10, 10)
bpy.context.view_layer.update()
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
for o in (proxy, rig): o.scale = (1, 1, 1)
print('proxy: %d polys, %d of %d verts weighted' % (len(proxy.data.polygons), sum(1 for v in proxy.data.vertices if v.groups), len(proxy.data.vertices)))

activate(body)
dt = body.modifiers.new('xfer', 'DATA_TRANSFER')
dt.object = proxy; dt.use_object_transform = False; dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
dt.vert_mapping = 'POLYINTERP_NEAREST'
dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.datalayout_transfer(modifier='xfer')
bpy.ops.object.modifier_apply(modifier='xfer')
bpy.data.objects.remove(proxy)


def seg_dist(p, a, b):
    ab = b - a; t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


for r in cfg.get('rigid', []):
    a, b = Vector(r['a']), Vector(r['b'])
    vg = body.vertex_groups.get(r['bone']) or body.vertex_groups.new(name=r['bone'])
    hit = [v.index for v in body.data.vertices if seg_dist(v.co, a, b) < r['radius']]
    for g in body.vertex_groups:
        if g.name != r['bone']: g.remove(hit)
    vg.add(hit, 1.0, 'REPLACE')
    print('rigid', r['bone'], len(hit), 'verts')
# Heat weights on these meshes sometimes leak across the body (a snout vertex on a front toe): drop every
# weight of a bone much farther away than the vertex's nearest bone. Rigid parts are left alone.
segs = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.bones if b.use_deform}
gname = {g.index: g.name for g in body.vertex_groups}
U = arm.bones['spine'].head_local.z
rigid_v = set()
for r in cfg.get('rigid', []):
    a, b = Vector(r['a']), Vector(r['b'])
    rigid_v |= {v.index for v in body.data.vertices if seg_dist(v.co, a, b) < r['radius']}
leaks = 0
for v in body.data.vertices:
    if v.index in rigid_v or not v.groups: continue
    dist = {g.group: seg_dist(v.co, *segs[gname[g.group]]) for g in v.groups if gname[g.group] in segs}
    if not dist: continue
    near = min(seg_dist(v.co, *ab) for ab in segs.values())
    for gi, dd in dist.items():
        if dd > 1.5 * near + cfg.get('leak', 0.15) * U:
            body.vertex_groups[gi].remove([v.index]); leaks += 1
def wt(g, v):
    return next((x.weight for x in v.groups if x.group == g.index), None)


BODYB = [n for n in segs if n.split('.')[0] in ('spine', 'neck', 'head') or n.startswith('tail')]


def give_body(v, w, skip=(), only=None):
    """weight taken from a limb or the jaw goes to the nearest bone of the body (spine, neck, head, tail)"""
    if w <= 1e-4: return
    n = min((n for n in (only or BODYB) if n not in skip), key=lambda n: seg_dist(v.co, *segs[n]))
    g = body.vertex_groups.get(n) or body.vertex_groups.new(name=n)
    w0 = wt(g, v) or 0.0
    g.add([v.index], w0 + w, 'REPLACE')


# the jaw and the tail swing from their root: neither may pull what lies behind it (the throat, the hips),
# so their weights fade out over the first 30 % of the bone and go to the body
for n in ['jaw'] + tails[:1]:
    jg = body.vertex_groups.get(n)
    if not jg: continue
    ja, jb = segs[n]
    jl2 = (jb - ja).length_squared
    for v in body.data.vertices:
        t = (v.co - ja).dot(jb - ja) / jl2   # 0 at the root, 1 at the tip
        wj = wt(jg, v)
        if t >= 0.3 or wj is None or v.index in rigid_v: continue
        f = max(0.0, t / 0.3); f = f * f * (3 - 2 * f)
        if f <= 0: jg.remove([v.index])
        else: jg.add([v.index], wj * f, 'REPLACE')
        give_body(v, wj * (1 - f), skip=(n,))
# leg bones only reach `limb_radius` (x pelvis height) from their segment, faded over the outer 40 %:
# otherwise a swinging upper arm drags the throat and a thigh the flank
lr = cfg.get('limb_radius', 0.3) * U
LEGB = ('upper_arm', 'forearm', 'hand', 'f_toe', 'thigh', 'shin', 'foot', 'toe')
for g in body.vertex_groups:
    if g.name.split('.')[0] not in LEGB or g.name not in segs: continue
    a, b = segs[g.name]
    for v in body.data.vertices:
        if v.index in rigid_v: continue
        dd = seg_dist(v.co, a, b)
        if dd < 0.6 * lr: continue
        wg = wt(g, v)
        if wg is None: continue
        f = max(0.0, (lr - dd) / (0.4 * lr)); f = f * f * (3 - 2 * f)
        if f <= 0: g.remove([v.index])
        else: g.add([v.index], wg * f, 'REPLACE')
        give_body(v, wg * (1 - f), only=('spine.001',) if BIRD else ('spine.001', 'spine.002') if g.name.split('.')[0] in LEGB[:4] else ('spine', 'spine.001'))
print('leaked weights removed:', leaks)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
# soften the borders of the heat weights and of the cuts above along the mesh edges (Laplacian, rigid parts kept)
import numpy as np
nv, gl = len(body.data.vertices), list(body.vertex_groups)
W = np.zeros((nv, len(gl)))
for v in body.data.vertices:
    for x in v.groups: W[v.index, x.group] = x.weight
E = np.array([e.vertices[:] for e in body.data.edges])
deg = np.bincount(E.ravel(), minlength=nv).astype(float)[:, None]
keep = np.zeros(nv, bool); keep[list(rigid_v)] = True
for _ in range(cfg.get('smooth', 4)):
    S = np.zeros_like(W); np.add.at(S, E[:, 0], W[E[:, 1]]); np.add.at(S, E[:, 1], W[E[:, 0]])
    Wn = np.where(deg > 0, 0.5 * W + 0.5 * S / np.maximum(deg, 1), W)
    W = np.where(keep[:, None], W, Wn)
for gi, g in enumerate(gl):
    col = W[:, gi]
    on = np.nonzero(col > 0.005)[0]; off = np.nonzero(col <= 0.005)[0]
    if len(off): g.remove(off.tolist())
    for i in on: g.add([int(i)], float(col[i]), 'REPLACE')
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
wv = [v for v in body.data.vertices if v.groups]
kd = KDTree(len(wv))
for i, v in enumerate(wv): kd.insert(v.co, i)
kd.balance()
orphans = [v for v in body.data.vertices if not v.groups]
for v in orphans:
    src = wv[kd.find(v.co)[1]]
    for g in src.groups: body.vertex_groups[g.group].add([v.index], g.weight, 'REPLACE')
print('unweighted verts fixed:', len(orphans))
activate(body, rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_NAME')  # keeps the groups, adds the modifier
deform = {b.name for b in arm.bones if b.use_deform}
for g in [g for g in body.vertex_groups if g.name not in deform]:
    body.vertex_groups.remove(g)

# ---------------------------------------------------------------- 4. clips
spec_a = importlib.util.spec_from_file_location('anims_q', os.path.join(HERE, 'anims_bird.py' if BIRD else 'anims_quadruped.py'))
anims = importlib.util.module_from_spec(spec_a); spec_a.loader.exec_module(anims)


def floor_z(act, frame):
    """lowest point of the skinned mesh at a frame of an action (rig space = world here)"""
    rig.animation_data.action = act
    if hasattr(rig.animation_data, 'action_slot') and act.slots: rig.animation_data.action_slot = act.slots[0]
    scn.frame_set(frame)
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m = ev.to_mesh()
    z = min((body.matrix_world @ v.co).z for v in m.vertices)
    ev.to_mesh_clear()
    return z


activate(rig)
bpy.ops.object.mode_set(mode='POSE')
clips = anims.build(rig, cfg.get('anim', {}), floor_z)
bpy.ops.object.mode_set(mode='OBJECT')
print('clips:', clips)
for act in bpy.data.actions:
    a, b = (int(x) for x in act.frame_range)
    lows = [floor_z(act, f) for f in range(a, b + 1)]
    print('floor %-7s min z %.3f (frame %d), end z %.3f' % (act.name, min(lows), a + lows.index(min(lows)), lows[-1]))
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.location = Vector(); pb.rotation_quaternion = (1, 0, 0, 0)
scn.frame_set(0)

if 'blend' in opt: bpy.ops.wm.save_as_mainfile(filepath=opt['blend'])

# ---------------------------------------------------------------- 5. export
activate(rig, body)
bpy.ops.export_scene.gltf(
    filepath=OUT, use_selection=True, export_format='GLB',
    export_def_bones=False, export_animations=True, export_animation_mode='ACTIONS',
    export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True,
    export_anim_single_armature=True, export_reset_pose_bones=True, export_skins=True,
    export_morph=False, export_yup=True)
print('exported', OUT)
