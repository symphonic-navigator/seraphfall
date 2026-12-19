# Usage: blender -b --python tools/models/hollow_chest.py -- in.glb out.glb [wall]
# Gives a split chest (base + lid from split_chest.py) solid wood walls instead of a flat cap:
#   - drops the old flat cut caps, re-caps the seam, then carves a cavity into both halves
#     (a box into the base, a barrel vault into the domed lid), so the rim shows real plank
#     thickness (`wall`, model units; the chest is ~1.0 long, so 0.045 reads as a thumb-thick board)
#   - cavity and rim faces get material "chest_wood" with box-projected UVs in model units
#     (the game paints them with a procedural plank texture)
#   - iron corner brackets and a rim band inside the base get material "chest_metal"
# Blender is Z-up here: the chest is long along Y, the front (lock) faces +X, the lid hinge is
# on the back edge (min X), seam at the base/lid split height.
import bpy, bmesh, sys, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
WALL = float(argv[2]) if len(argv) > 2 else 0.045

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
base = bpy.data.objects['base']; lid = bpy.data.objects['lid']
for o in (base, lid):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

def world_verts(o):
    return [o.matrix_world @ v.co for v in o.data.vertices]

def mat(name, rgb, rough):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough
    return m
wood = mat('chest_wood', (0.30, 0.17, 0.08), 0.85)
metal = mat('chest_metal', (0.12, 0.11, 0.10), 0.45)

# seam = lowest point of the lid in world space
seam = min(v.z for v in world_verts(lid))

# ---- 1. strip the old flat caps and re-cap the seam cut with the wood material
def recap(o):
    me = o.data
    old = [i for i, m in enumerate(me.materials) if m and m.name.startswith('chest_inner')]
    if wood.name not in [m.name for m in me.materials if m]: me.materials.append(wood)
    wi = [m.name for m in me.materials].index(wood.name)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in old], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)   # glTF splits vertices on UV seams
    mw = o.matrix_world
    be = [e for e in bm.edges if e.is_boundary and all(abs((mw @ v.co).z - seam) < 3e-3 for v in e.verts)]
    res = bmesh.ops.holes_fill(bm, edges=be, sides=0)
    for f in res['faces']: f.material_index = wi
    bmesh.ops.triangulate(bm, faces=res['faces'])
    bm.to_mesh(me); bm.free()
    for i in sorted(old, reverse=True): me.materials.pop(index=i)
    print('recapped', o.name, len(res['faces']), 'of', len(be), 'seam edges')
recap(base); recap(lid)

# ---- 2. cavity extents from the base's plank faces. The outer surface is planks with metal
# straps and bands standing proud of them, so per wall take a low percentile of the outermost
# vertex over a grid of cells: that is the plank face, and the cavity sits WALL inside it.
bv = world_verts(base)
zmin = min(v.z for v in bv)
body = [v for v in bv if zmin + 0.12 < v.z < seam - 0.06]
def plank_face(axis, sign, u, w, q=0.15, cell=0.04):
    cells = {}
    for v in body:
        k = (round(v[u] / cell), round(v[w] / cell))
        d = v[axis] * sign
        if d > cells.get(k, -9): cells[k] = d
    # only cells that really face this way (outermost vertex near the extreme)
    vals = sorted(cells.values()); top = vals[-1]
    vals = [d for d in vals if d > top - 0.08]
    return sign * vals[int(len(vals) * q)]
fx0, fx1 = plank_face(0, -1, 1, 2), plank_face(0, 1, 1, 2)
fy0, fy1 = plank_face(1, -1, 0, 2), plank_face(1, 1, 0, 2)
print('plank faces x %.3f..%.3f y %.3f..%.3f' % (fx0, fx1, fy0, fy1))
x0, x1, y0, y1 = fx0 + WALL, fx1 - WALL, fy0 + WALL, fy1 - WALL
floor_z = zmin + 0.1           # board floor sits above the feet
print('cavity x %.3f..%.3f y %.3f..%.3f floor %.3f seam %.3f' % (x0, x1, y0, y1, floor_z, seam))

def cutter_from_profile(name, prof, ya, yb):
    """Extrude a closed XZ polygon (list of (x, z)) along Y from ya to yb."""
    bm = bmesh.new()
    a = [bm.verts.new((x, ya, z)) for x, z in prof]
    b = [bm.verts.new((x, yb, z)) for x, z in prof]
    n = len(prof)
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(wood)
    return o

def carve(target, cutter):
    m = target.modifiers.new('carve', 'BOOLEAN')
    m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = cutter
    m.use_hole_tolerant = True
    bpy.ops.object.select_all(action='DESELECT'); target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier='carve')
    bpy.data.objects.remove(cutter)

# base: open box from the floor to just above the seam
eps = 0.02
carve(base, cutter_from_profile('cut_base', [(x0, floor_z), (x1, floor_z), (x1, seam + eps), (x0, seam + eps)], y0, y1))

# lid: barrel vault following the dome (circle through the outer profile, shrunk by the wall)
lv = world_verts(lid)
# dome: per x bin, a low percentile of the topmost vertex over y cells (planks, not bands),
# then a least-squares circle through those points (Kasa fit), shrunk by the wall
cols = {}
for v in lv:
    if abs(v.y) > fy1 - 0.05: continue
    k = (round(v.x / 0.03), round(v.y / 0.04))
    if v.z > cols.get(k, -9): cols[k] = v.z
bins = {}
for (kx, ky), z in cols.items(): bins.setdefault(kx, []).append(z)
pts = []
for kx, zs in bins.items():
    zs.sort(); x = kx * 0.03
    if x0 + 0.02 < x < x1 - 0.02 and len(zs) > 4: pts.append((x, zs[int(len(zs) * 0.15)]))
n = len(pts)
sx = sum(p[0] for p in pts); sz = sum(p[1] for p in pts)
sxx = sum(p[0] ** 2 for p in pts); szz = sum(p[1] ** 2 for p in pts); sxz = sum(p[0] * p[1] for p in pts)
sr = [p[0] ** 2 + p[1] ** 2 for p in pts]
b1 = sum(r_ * p[0] for r_, p in zip(sr, pts)); b2 = sum(r_ * p[1] for r_, p in zip(sr, pts)); b3 = sum(sr)
import numpy as np
A = np.array([[sxx, sxz, sx], [sxz, szz, sz], [sx, sz, n]]); B = np.array([b1, b2, b3])
D, E, F = np.linalg.solve(A, B)
xc, c = D / 2, E / 2
r_out = math.sqrt(F + xc ** 2 + c ** 2)
r = r_out - WALL
print('lid dome centre x %.3f z %.3f r_out %.3f r_in %.3f from %d bins' % (xc, c, r_out, r, n))
prof = [(x0, seam - eps), (x1, seam - eps)]
steps = 24
for i in range(steps + 1):
    x = x1 - (x1 - x0) * i / steps
    zz = c + math.sqrt(max(r * r - (x - xc) ** 2, 0))
    prof.append((x, max(zz, seam + 0.03)))
# drop duplicate consecutive points
clean = [prof[0]]
for p in prof[1:]:
    if abs(p[0] - clean[-1][0]) > 1e-4 or abs(p[1] - clean[-1][1]) > 1e-4: clean.append(p)
carve(lid, cutter_from_profile('cut_lid', clean, y0, y1))

# ---- 3. box-projected UVs (model units) for every wood face
def box_uv(o):
    me = o.data
    wi = [m.name for m in me.materials].index(wood.name)
    if not me.uv_layers: me.uv_layers.new()
    bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.active
    mw = o.matrix_world
    for f in bm.faces:
        if f.material_index != wi: continue
        f.smooth = False   # hard edge between rim and outer shell (no smeared shading)
        n = f.normal; ax = max(range(3), key=lambda k: abs(n[k]))
        for l in f.loops:
            p = mw @ l.vert.co
            # planks run along Y (the long side) on walls and floor; across X on the end walls
            if ax == 2: l[uv].uv = (p.y, p.x)
            elif ax == 0: l[uv].uv = (p.y, p.z)
            else: l[uv].uv = (p.x, p.z)
    bm.to_mesh(me); bm.free()
box_uv(base); box_uv(lid)

# ---- 4. iron fittings inside the base: corner brackets and a thin band under the rim
def add_box(bm, lo, hi):
    v = [bm.verts.new((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    idx = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return [bm.faces.new([v[i] for i in q]) for q in idx]
def fittings(o, ztop, zbot, rim_band):
    bm = bmesh.new()
    t, w = 0.006, 0.05     # strap thickness and width
    for (cx, sx) in ((x0, 1), (x1, -1)):
        for (cy, sy) in ((y0, 1), (y1, -1)):
            # an L of two straps hugging the inner corner
            add_box(bm, (min(cx, cx + sx * t), min(cy, cy + sy * w), zbot), (max(cx, cx + sx * t), max(cy, cy + sy * w), ztop))
            add_box(bm, (min(cx, cx + sx * w), min(cy, cy + sy * t), zbot), (max(cx, cx + sx * w), max(cy, cy + sy * t), ztop))
    if rim_band:
        zb0, zb1 = ztop - 0.035, ztop - 0.012
        add_box(bm, (x0, y0, zb0), (x0 + t, y1, zb1)); add_box(bm, (x1 - t, y0, zb0), (x1, y1, zb1))
        add_box(bm, (x0, y0, zb0), (x1, y0 + t, zb1)); add_box(bm, (x0, y1 - t, zb0), (x1, y1, zb1))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for fc in bm.faces: fc.smooth = False
    me = bpy.data.meshes.new(o.name + '_metal'); bm.to_mesh(me); bm.free()
    f = bpy.data.objects.new(o.name + '_metal', me); bpy.context.scene.collection.objects.link(f)
    me.materials.append(metal)
    # join into the target so it moves with it (lid fittings swing with the lid)
    bpy.ops.object.select_all(action='DESELECT'); f.select_set(True); o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
fittings(base, seam - 0.004, seam - 0.12, True)
fittings(lid, seam + 0.08, seam + 0.004, False)

print('faces base', len(base.data.polygons), 'lid', len(lid.data.polygons))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
