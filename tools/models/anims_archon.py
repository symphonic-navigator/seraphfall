# Clips for the Fallen Archon's robed form (rig file "anims": "archon").
# The five standard clips come from anims_humanoid.py (float style, cast attack); on top:
#   hymn    (loop, 2 s)  arms thrown wide and up, head back, the chest pushed out: the Hymn channel
#   ascend  (40 frames)  the death: it straightens, opens its arms and tips its head back, serene,
#                        held on the last frame while the game lifts it and dissolves it in gold
import importlib.util, os, math

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('anims_humanoid', os.path.join(HERE, 'anims_humanoid.py'))
H = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(H)


def add_clip(rig, clips, name, keys, base, loop=False):
    import bpy
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act
    for f, pose in keys:
        H._key(rig, f, H.merge(base, pose))
    if loop:
        for fc in H._fcurves(act):
            for kp in fc.keyframe_points: kp.interpolation = 'BEZIER'
    tr = rig.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, int(keys[0][0]), act); st.name = name
    tr.mute = True
    rig.animation_data.action = None
    clips[name] = keys[-1][0] - keys[0][0]


def build(rig, cfg):
    clips = H.build(rig, cfg)
    # the float stance of anims_humanoid (legs trail under the robe)
    base = {
        'thigh_fk': [('X', 14)], 'shin_fk': [('X', 16)], 'foot_fk': [('X', 10)],
        'torso': [('loc', (0, 0, -0.015))],
    }

    def hymn(a):
        return {
            'upper_arm_fk': [('Y', -48 - 6 * a), ('X', -22)], 'forearm_fk': [('X', -6 - 4 * a)], 'hand_fk': [('X', 24)],
            'chest': [('X', -14 - 2 * a), ('Z', 2 * a)], 'head': [('X', -28), ('Z', -4 * a), ('Y', 3 * a)],
            'hips': [('X', -4)],
        }
    add_clip(rig, clips, 'hymn', [(0, hymn(0)), (15, hymn(1)), (30, hymn(0)), (45, hymn(-1)), (60, hymn(0))], base, loop=True)

    hunched = {'chest': [('X', 30)], 'head': [('X', 24)], 'upper_arm_fk': [('Y', 30), ('X', -20)], 'forearm_fk': [('X', -40)],
               'torso': [('loc', (0, 0, -0.08))]}
    opened = {'upper_arm_fk': [('Y', -62), ('X', -8)], 'forearm_fk': [('X', -4)], 'hand_fk': [('X', 10)],
              'chest': [('X', -10)], 'head': [('X', -34)], 'thigh_fk': [('X', -10)], 'shin_fk': [('X', -10)],
              'foot_fk': [('X', 20)]}
    add_clip(rig, clips, 'ascend', [(0, hunched), (8, hunched), (26, opened), (40, opened)], base)
    return clips
