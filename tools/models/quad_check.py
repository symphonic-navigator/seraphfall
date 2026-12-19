# Stretch check over every frame of every clip in a rigged .blend (from rig.sh / rig_q.sh --blend).
# For each clip: the worst edge stretch (posed length / rest length) with its frame, where it is (rest
# position) and the bones that weight it; and the lowest point of the mesh (below 0 = through the floor).
#   blender -b <name>.blend -P tools/models/quad_check.py [-- min_rest_edge_m]
import bpy, sys
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
min_edge = float(argv[0]) if argv else 0.002
sc = bpy.context.scene
rig = next(o for o in sc.objects if o.type == 'ARMATURE' and not o.hide_get())
body = next(o for o in sc.objects if o.type == 'MESH' and o.parent is rig)
me = body.data
rest = [v.co.copy() for v in me.vertices]
edges = [(e.vertices[0], e.vertices[1]) for e in me.edges if (rest[e.vertices[0]] - rest[e.vertices[1]]).length > min_edge]
L0 = [(rest[a] - rest[b]).length for a, b in edges]
names = {g.index: g.name for g in body.vertex_groups}
def bones_of(i):
    return ', '.join('%s %.2f' % (names[g.group], g.weight) for g in sorted(me.vertices[i].groups, key=lambda g: -g.weight))
for tr in rig.animation_data.nla_tracks: tr.mute = True
for act in bpy.data.actions:
    rig.animation_data.action = act
    if hasattr(rig.animation_data, 'action_slot') and act.slots: rig.animation_data.action_slot = act.slots[0]
    a, b = (int(x) for x in act.frame_range)
    worst = (0, 0, 0); low = (9, 0); grow = (0, 0)
    for f in range(a, b + 1):
        sc.frame_set(f)
        ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = ev.to_mesh()
        co = [v.co.copy() for v in m.vertices]; ev.to_mesh_clear()
        for k, (i, j) in enumerate(edges):
            r = (co[i] - co[j]).length / L0[k]
            if r > worst[0]: worst = (r, f, k)
            if r * L0[k] - L0[k] > grow[0]: grow = (r * L0[k] - L0[k], f)
        z = min(c.z for c in co)
        if z < low[0]: low = (z, f)
    i, j = edges[worst[2]]
    print('CHECK %-7s +%.3f m (frame %d) stretch %.2f (frame %d) at (%.2f %.2f %.2f) [%s] | [%s]   floor %.3f (frame %d)' % (
        act.name, grow[0], grow[1], worst[0], worst[1], *rest[i], bones_of(i), bones_of(j), low[0], low[1]))
