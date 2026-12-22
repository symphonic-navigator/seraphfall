# Rig and animate a generated humanoid (Tripo GLB) with Blender + Rigify, export a skinned GLB.
#
#   blender -b -P tools/models/rig_humanoid.py -- <in.glb> <rig.json> <out.glb> [--blend out.blend] [--preview dir]
#
# Steps (see docs/adr/0004 and tools/models/README.md):
#   1. import, join, turn to face -Y, scale to `height`, feet on z=0, weld UV-split vertices
#   2. fit Rigify's basic-human metarig to the landmarks in rig.json (left side; right side mirrored)
#   3. generate the Rigify rig, flatten DEF bendy bones (glTF has no B-Bones)
#   4. weights: voxel-remeshed proxy gets automatic (heat) weights, transferred to the real mesh
#      (Tripo meshes are hundreds of loose islands, heat weighting on them fails); rigid parts
#      (a held weapon) are bound 100 % to one bone
#   5. keyframe the clips on Rigify's FK controls (anims_humanoid.py), push them to NLA
#   6. export only DEF bones + mesh, every action baked by sampling
import re
import numpy as np
import bpy, bmesh, sys, os, json, math, importlib.util
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, CFG, OUT = argv[0], argv[1], argv[2]
opt = {argv[i].lstrip('-'): argv[i + 1] for i in range(3, len(argv) - 1, 2)}
cfg = json.load(open(CFG))
HERE = os.path.dirname(os.path.abspath(__file__))

import addon_utils
addon_utils.enable('rigify', default_set=True)  # --factory-startup breaks rigify's register()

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
k = cfg['height'] / (zmax - zmin)
cx = (min(c.x for c in co) + max(c.x for c in co)) / 2
cy = (min(c.y for c in co) + max(c.y for c in co)) / 2 + cfg.get('recentre_y', 0) / k
for v in body.data.vertices:
    v.co = (v.co - Vector((cx, cy, zmin))) * k
bm = bmesh.new(); bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(body.data); bm.free()
body.name = cfg['name']

# ---------------------------------------------------------------- 2. metarig
bpy.ops.object.armature_basic_human_metarig_add()
meta = bpy.context.object
bpy.ops.object.mode_set(mode='EDIT')
eb = meta.data.edit_bones
def mirror(p): return Vector((-p[0], p[1], p[2]))
for name, (head, tail) in cfg['bones'].items():
    for side in ('L', 'R') if name.endswith('.L') else (None,):
        n = name[:-1] + side if side else name
        b = eb[n]
        f = (lambda p: mirror(p)) if side == 'R' else (lambda p: Vector(p))
        b.head = f(head) if head is not None else b.parent.tail.copy()  # null head = joint with the parent
        b.tail = f(tail)
bpy.ops.armature.select_all(action='SELECT')
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- 3. Rigify
activate(meta)
bpy.ops.pose.rigify_generate()
rig = next(o for o in scn.objects if o.type == 'ARMATURE' and o is not meta)
rig.name = cfg['name'] + '_rig'
for b in rig.data.bones:
    if b.name.startswith('DEF-'): b.bbone_segments = 1
# FK everywhere: the clips drive FK controls
for pb in rig.pose.bones:
    if 'IK_FK' in pb.keys(): pb['IK_FK'] = 1.0
meta.hide_set(True); meta.hide_render = True

# ---------------------------------------------------------------- 4. weights
def seg_t(P, a, b):
    ab = b - a; t = np.clip((P - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * ab), axis=1)
def envelope_weights(env):
    """Weights from distances instead of bone heat, for bodies that are mostly cloth, wings, wax or armour: every bone
    pulls with (distance / radius)^-power and reaches no farther than `reach` radii, so a wing or a robe hem always follows the
    torso and never the arm that happens to hang beside it, and no weight can leak through touching surfaces.
    {"torso": .4, "head": .2, "neck": .12, "arm": .12, "hand": .14, "leg": .15 (0 = no leg weights), "power": 5,
     "reach": 2.2, "body": "DEF-spine.003" (one stiff torso bone above the hips), "smooth": 6}"""
    pw, reach = env.get('power', 5), env.get('reach', 2.2)
    P = np.array([v.co[:] for v in body.data.vertices]); names, N = [], []
    kinds = [(r'DEF-spine(\.00[1-3])?$', 'torso'), (r'DEF-spine\.00[45]$', 'neck'), (r'DEF-spine\.006$', 'head'),
             (r'DEF-(upper_arm|forearm)', 'arm'), (r'DEF-hand\.', 'hand'), (r'DEF-(thigh|shin|foot|toe)', 'leg')]
    for bn in rig.data.bones:
        k = next((k for pat, k in kinds if re.match(pat, bn.name)), None)
        if not k or not env.get(k): continue
        d = seg_t(P, np.array((rig.matrix_world @ bn.head_local)[:]), np.array((rig.matrix_world @ bn.tail_local)[:])) / env[k]
        if k != 'torso': d = np.where(d > reach, np.inf, d)
        names.append(bn.name); N.append(d)
    W = 1.0 / (np.array(N).T + 0.05) ** pw
    if env.get('body'):  # a bell, a breastplate: one bone carries the whole trunk
        to = names.index(env['body'])
        for i, n in enumerate(names):
            if re.match(r'DEF-spine\.00[1-3]$', n) and i != to: W[:, to] += W[:, i]; W[:, i] = 0
    W /= W.sum(1, keepdims=True); W[W < 0.06] = 0; W /= W.sum(1, keepdims=True)
    E = np.array([e.vertices[:] for e in body.data.edges]); deg = np.bincount(E.ravel(), minlength=len(P)).astype(float)
    for _ in range(env.get('smooth', 6)):
        acc = np.zeros_like(W); np.add.at(acc, E[:, 0], W[E[:, 1]]); np.add.at(acc, E[:, 1], W[E[:, 0]])
        has = deg > 0; W[has] = 0.5 * W[has] + 0.5 * acc[has] / deg[has][:, None]
    for i, n in enumerate(names):
        g = body.vertex_groups.new(name=n)
        for vi in np.nonzero(W[:, i] > 1e-3)[0]: g.add([int(vi)], float(W[vi, i]), 'REPLACE')
    print('envelope weights:', len(names), 'bones,', len(P), 'verts')

if cfg.get('envelope'): envelope_weights(cfg['envelope']); activate(body)
else:
    activate(body)
    bpy.ops.object.duplicate()
    proxy = bpy.context.object; proxy.name = 'weight_proxy'
    for mat_slot in proxy.material_slots: mat_slot.material = None
    rm = proxy.modifiers.new('remesh', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = cfg.get('voxel', 0.012)
    bpy.ops.object.modifier_apply(modifier='remesh')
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
# a rigid part is a capsule (a, b, radius) or a box ("box": [min, max]); "move" shifts its vertices first (a tool the
# generator stood beside the fist goes into it)
def bind_rigid(r):
    vg = body.vertex_groups.get(r['bone']) or body.vertex_groups.new(name=r['bone'])
    if 'hit' in r: hit = r['hit']
    elif 'box' in r:
        lo, hi = r['box']; hit = [v.index for v in body.data.vertices if all(lo[i] <= v.co[i] <= hi[i] for i in range(3))]
    else:
        a, b = Vector(r['a']), Vector(r['b']); hit = [v.index for v in body.data.vertices if seg_dist(v.co, a, b) < r['radius']]
    if r.get('move') and 'hit' not in r:
        for i in hit: body.data.vertices[i].co += Vector(r['move'])
    r['hit'] = hit  # bound again after smoothing: the same vertices
    for g in body.vertex_groups:
        if g.name != r['bone']: g.remove(hit)
    vg.add(hit, 1.0, 'REPLACE')
    return hit
for r in cfg.get('rigid', []):
    print('rigid', r['bone'], len(bind_rigid(r)), 'verts')
# optional smoothing along mesh edges: softens the seams where a rigid capsule meets heat weights
# (hair or tatters welded to a moving arm tear apart otherwise); "smooth": {"repeat": 4, "factor": 0.5}
if cfg.get('smooth'):
    import numpy as np
    sm = cfg['smooth']; f = sm.get('factor', 0.5)
    me = body.data; nv = len(me.vertices); ng = len(body.vertex_groups)
    W = np.zeros((nv, ng))
    for v in me.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    E = np.array([e.vertices[:] for e in me.edges])
    deg = np.bincount(E.ravel(), minlength=nv).astype(float)[:, None]
    for _ in range(sm.get('repeat', 4)):
        acc = np.zeros_like(W); np.add.at(acc, E[:, 0], W[E[:, 1]]); np.add.at(acc, E[:, 1], W[E[:, 0]])
        has = deg[:, 0] > 0
        W[has] = (1 - f) * W[has] + f * acc[has] / deg[has]
    for gi, g in enumerate(body.vertex_groups):
        col = W[:, gi]; nz = np.nonzero(col > 1e-4)[0]
        g.remove(list(range(nv)))
        for vi in nz: g.add([int(vi)], float(col[vi]), 'REPLACE')
    print('weights smoothed', sm)
    # "hard" capsules (a held weapon) are bound again after smoothing so they stay perfectly rigid
    for r in cfg.get('rigid', []):
        if r.get('hard'): bind_rigid(r)
# optional cap: bones matching a pattern lose their weight on vertices farther than `radius` from the bone
# (a hand weight that leaked onto the robe hem stretches a 0.7 m spike in the cast);
# "strip_far": [{"bones": "DEF-(upper_arm|forearm|hand)", "radius": 0.16}]
if cfg.get('strip_far'):
    import re
    for sf in cfg['strip_far']:
        pat = re.compile(sf['bones']); n = 0
        for g in body.vertex_groups:
            if not pat.match(g.name) or g.name not in rig.data.bones: continue
            bb = rig.data.bones[g.name]
            a, b = rig.matrix_world @ bb.head_local, rig.matrix_world @ bb.tail_local
            far = [v.index for v in body.data.vertices
                   if any(x.group == g.index for x in v.groups) and seg_dist(v.co, a, b) > sf['radius']]
            g.remove(far); n += len(far)
        print('strip_far', sf['bones'], n, 'weights dropped')
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
# vertices the transfer missed (tiny loose bits) copy the weights of their nearest weighted neighbour;
# an unweighted vertex would stay behind in the bind pose and stretch into a spike
from mathutils.kdtree import KDTree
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
for g in [g for g in body.vertex_groups if not g.name.startswith('DEF-')]:
    body.vertex_groups.remove(g)

# ---------------------------------------------------------------- 5. clips
# "anims": "hero" picks anims_hero.py (the player heroes' clip set); monsters use anims_humanoid.py
spec = importlib.util.spec_from_file_location('anims', os.path.join(HERE, 'anims_%s.py' % cfg.get('anims', 'humanoid')))
anims = importlib.util.module_from_spec(spec); spec.loader.exec_module(anims)
activate(rig)
bpy.ops.object.mode_set(mode='POSE')
clips = anims.build(rig, cfg.get('anim', {}))
bpy.ops.object.mode_set(mode='OBJECT')
print('clips:', clips)

# ---------------------------------------------------------------- previews / blend
if 'blend' in opt: bpy.ops.wm.save_as_mainfile(filepath=opt['blend'])

# ---------------------------------------------------------------- 6. export
activate(rig, body)
bpy.ops.export_scene.gltf(
    filepath=OUT, use_selection=True, export_format='GLB',
    export_def_bones=True, export_animations=True, export_animation_mode='ACTIONS',
    export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True,
    export_anim_single_armature=True, export_reset_pose_bones=True, export_skins=True,
    export_morph=False, export_yup=True)
print('exported', OUT)
