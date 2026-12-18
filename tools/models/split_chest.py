# Usage: blender -b --python tools/models/split_chest.py -- in.glb out.glb <seam_z>
# Splits a single-mesh chest into "base" and "lid" (Blender Z-up), caps both cut faces
# with a dark interior material and puts the lid origin on its back edge (the hinge).
# Split a chest GLB into "base" and "lid" at height seam_z (Blender Z-up), lid pivot on the back edge (min X).
import bpy, bmesh, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index('--')+1:]
src, out, seam = argv[0], argv[1], float(argv[2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obj = [o for o in bpy.data.objects if o.type == 'MESH'][0]
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = obj.data
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, seam), plane_no=(0, 0, 1))
for f in bm.faces: f.select = f.calc_center_median().z > seam
bm.to_mesh(me); bm.free()
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.separate(type='SELECTED')
bpy.ops.object.mode_set(mode='OBJECT')
parts = [o for o in bpy.data.objects if o.type == 'MESH']
lid = [o for o in parts if o != obj][0]
obj.name = 'base'; lid.name = 'lid'
inner = bpy.data.materials.new('chest_inner'); inner.use_nodes = True
bsdf = inner.node_tree.nodes.get('Principled BSDF'); bsdf.inputs['Base Color'].default_value = (0.09, 0.05, 0.03, 1); bsdf.inputs['Roughness'].default_value = 0.9
for o in (obj, lid):
    o.data.materials.append(inner); mi = len(o.data.materials) - 1
    bm = bmesh.new(); bm.from_mesh(o.data)
    be = [e for e in bm.edges if e.is_boundary]
    edges = [e for e in be if all(abs(v.co.z - seam) < 2e-3 for v in e.verts)]
    res = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    for f in res['faces']: f.material_index = mi
    bmesh.ops.triangulate(bm, faces=res['faces'])
    print('capped', o.name, len(res['faces']))
    bm.to_mesh(o.data); bm.free()
# hinge: back edge of the lid at the seam
xs = [ (lid.matrix_world @ v.co).x for v in lid.data.vertices ]
hinge = Vector((min(xs) + 0.02, 0, seam))
bpy.context.scene.cursor.location = hinge
for o in (lid,):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
print('HINGE', tuple(round(v, 3) for v in hinge), 'lid faces', len(lid.data.polygons), 'base faces', len(obj.data.polygons))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
