# Fits a generated weapon/gear mesh into the game's gear frame (three.js coordinates, game units):
# the grip at the origin, the working end (blade, tip, head) along +Z, "up" (an axe's edge side, a book's
# spine top) along +Y. Rotation, size and grip come from tools/models/weapons.json.
#
#   blender -b -P tools/models/fit_weapon.py -- views <in.glb> <out_dir>
#       renders the raw mesh seen along three's +X, +Y and +Z (labelled) and prints its bounding box
#   blender -b -P tools/models/fit_weapon.py -- fit <in.glb> <out.glb> <name>
#       applies weapons.json[name] = { pca: square up along principal axes first (default true), rot: [x, y, z] degrees (three.js XYZ euler) or m: 3x3 rows,
#       size: largest dimension in game units, grip: [fx, fy, fz] fractions of the rotated bounding box
#       that land on the origin } and exports the result (pack it with pack.sh)
import bpy, sys, os, json, math
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
mode = argv[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=argv[1])
sc = bpy.context.scene
meshes = [o for o in sc.objects if o.type == 'MESH']

# three (x, y, z) = blender (x, z, -y)
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
Ci = C.inverted()


def bbox_three():
    pts = [C @ (o.matrix_world @ v.co) for o in meshes for v in o.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def apply(m_three):
    m = Ci @ m_three @ C
    for o in meshes:
        o.matrix_world = m @ o.matrix_world


if mode == 'views':
    out = argv[2]; os.makedirs(out, exist_ok=True)
    lo, hi = bbox_three()
    print('BBOX three lo', tuple(round(x, 3) for x in lo), 'hi', tuple(round(x, 3) for x in hi), 'size', tuple(round(x, 3) for x in hi - lo))
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = 360
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(hi - lo) * 1.15
    mid = (lo + hi) / 2
    # view along three's axis: (direction the camera looks from, three up vector for the image)
    for name, d, up in [('from+X', (1, 0, 0), (0, 1, 0)), ('from+Y_top', (0, 1, 0), (0, 0, -1)), ('from+Z_front', (0, 0, 1), (0, 1, 0))]:
        db = (Ci @ Vector(d).to_4d()).to_3d(); ub = (Ci @ Vector(up).to_4d()).to_3d()
        cam.location = (Ci @ mid.to_4d()).to_3d() + db * 6
        z = db.normalized(); y = ub.normalized(); x = y.cross(z)
        cam.matrix_world = Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Identity(4)
        cam.location = (Ci @ mid.to_4d()).to_3d() + db * 6
        sc.render.filepath = os.path.join(out, f'{name}.png')
        bpy.ops.render.render(write_still=True)
    sys.exit(0)

spec = json.load(open(os.path.join(os.path.dirname(__file__), 'weapons.json')))[argv[3]]
if spec.get('pca', True):
    # Tripo keeps the concept's diagonal pose: square it up first. Longest principal axis -> +Z,
    # the second -> +X, the thinnest -> +Y (a blade lies flat in XZ, a shield faces +Y).
    import numpy as np
    pts = np.array([tuple(C @ (o.matrix_world @ v.co)) for o in meshes for v in o.data.vertices])
    pts -= pts.mean(0)
    w, v = np.linalg.eigh(pts.T @ pts)
    e1, e2, e3 = v[:, 2], v[:, 1], v[:, 0]
    if np.dot(np.cross(e2, e3), e1) < 0: e3 = -e3
    R = Matrix((tuple(e2), tuple(e3), tuple(e1))).to_4x4()
    lo, hi = bbox_three()
    apply(R @ Matrix.Translation(-(lo + hi) / 2))
r = [math.radians(a) for a in spec.get('rot', (0, 0, 0))]
apply(Euler(r, 'XYZ').to_matrix().to_4x4())
if 'm' in spec:  # or an explicit 3x3 rotation (rows), when an euler is awkward to read
    apply(Matrix(spec['m']).to_4x4())
lo, hi = bbox_three()
s = spec['size'] / max(hi - lo)
grip = Vector([lo[i] + spec['grip'][i] * (hi[i] - lo[i]) for i in range(3)])
apply(Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation(-grip))
lo, hi = bbox_three()
print('FIT', argv[3], 'lo', tuple(round(x, 3) for x in lo), 'hi', tuple(round(x, 3) for x in hi))
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=argv[2], export_format='GLB', use_selection=True)
