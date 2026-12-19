# Clips for the Seraphfall (rig file "anims": "seraphfall"): the Archon's last form, an upright biped
# rig bent into a four-limbed crawl. Same clip contract as anims_humanoid.py (idle, walk, attack with
# the blow on frame 14, hit, death), all in the crawl.
#
# Poses are written for the upright body (see anims_humanoid.py for the axis rules) and then the whole
# body is tipped forward by `torso` X: arms that point forward in the upright frame point down to the
# floor in the crawl, legs that hang down point back. Elbows and knees splay outward and up, so the
# limbs read as bent the wrong way round, like a spider's.
import importlib.util, os, math

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('anims_humanoid', os.path.join(HERE, 'anims_humanoid.py'))
H = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(H)
ATTACK_HIT = H.ATTACK_HIT


def build(rig, cfg):
    import bpy
    tip = cfg.get('tip', 68)          # forward tip of the whole body
    drop = cfg.get('drop', 0.64)      # how far the hips come down (m, rig scale)
    clips = {}

    def stance(lift=0.0, reach=0.0):
        """the crawl, tuned by lift (hips up, m) and reach (arms further forward, degrees)"""
        return {
            'torso': [('X', tip), ('loc', (0, 0, -drop + lift))],
            'neck': [('X', -30)], 'head': [('X', -38)],
            # arms: forward (down to the floor once tipped) and out, elbows bent up and out
            'upper_arm_fk': [('X', -55 - reach), ('Y', -30)], 'forearm_fk': [('X', -45)], 'hand_fk': [('X', 30)],
            # legs: thighs straight out to the sides, knees high, shins down to the floor
            'thigh_fk': [('Y', -70), ('X', 15)], 'shin_fk': [('X', -100)],
        }

    def clip(name, keys, loop=False):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data_create()
        rig.animation_data.action = act
        for f, pose in keys:
            H._key(rig, f, pose)
        if loop:
            for fc in H._fcurves(act):
                for kp in fc.keyframe_points: kp.interpolation = 'BEZIER'
        tr = rig.animation_data.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, int(keys[0][0]), act); st.name = name
        tr.mute = True
        rig.animation_data.action = None
        clips[name] = keys[-1][0] - keys[0][0]

    M = H.merge

    # ---- idle: 2 s, heaving breath, the head jerks sideways twice
    def breathe(a, jerk=0):
        return M(stance(lift=0.03 * a), {'chest': [('X', -3 * a)], 'head': [('Z', jerk), ('Y', jerk * 0.6)]})
    clip('idle', [(0, breathe(0)), (14, breathe(1)), (22, breathe(1, 28)), (25, breathe(1)), (30, breathe(0)),
                  (44, breathe(-1)), (47, breathe(-1, -22)), (50, breathe(-1)), (60, breathe(0))], loop=True)

    # ---- walk: 1 s, diagonal pairs (left hand + right foot, then the other pair), the body rolls
    def gait(ph):
        # thigh Z swings a leg fore (-Z on the left) and aft; thigh X lifts the knee; the arm reaches with X
        s, c = math.sin(ph), math.cos(ph)
        up = lambda x: max(0.0, x)
        return M(stance(lift=0.02 * abs(c)), {
            'upper_arm_fk.L': [('X', -16 * s - 10 * up(c))], 'upper_arm_fk.R': [('X', 16 * s - 10 * up(-c))],
            'forearm_fk.L': [('X', -14 * up(c))], 'forearm_fk.R': [('X', -14 * up(-c))],
            'thigh_fk.L': [('Z', 22 * s), ('X', 18 * up(-c))], 'thigh_fk.R': [('Z', 22 * s), ('X', 18 * up(c))],
            'chest': [('Z', 8 * s)], 'hips': [('Z', -6 * s)], 'head': [('Z', -6 * s)],
        })
    clip('walk', [(i * 3.75, gait(i / 8 * 2 * math.pi)) for i in range(9)], loop=True)

    # ---- attack: rears up on the legs, the right claw goes high, then rakes down on ATTACK_HIT
    rear = M(stance(lift=0.16), {'torso': [('X', -34)], 'chest': [('X', -10)], 'head': [('X', -6)],
                                 'upper_arm_fk.R': [('X', -70), ('Y', -30)], 'forearm_fk.R': [('X', -50)],
                                 'upper_arm_fk.L': [('X', -20)]})
    rake = M(stance(lift=-0.04), {'torso': [('X', 8)], 'chest': [('X', 14)],
                                  'upper_arm_fk.R': [('X', -40), ('Y', 30)], 'forearm_fk.R': [('X', 30)],
                                  'hand_fk.R': [('X', 30)]})
    clip('attack', [(0, stance()), (10, rear), (ATTACK_HIT - 2, M(rear, {'head': [('X', -10)]})), (ATTACK_HIT, rake),
                    (ATTACK_HIT + 4, rake), (30, stance())])

    # ---- hit: the body jerks back and flattens, recovers
    flinch = M(stance(lift=-0.06), {'torso': [('X', -10)], 'head': [('X', -20), ('Z', 18)], 'chest': [('Z', -10)]})
    clip('hit', [(0, stance()), (3, flinch), (6, M(flinch, {'head': [('Z', -14)]})), (13, stance())])

    # ---- death: the limbs give way and it falls flat on its belly, spasms once
    flat = M(stance(lift=-0.3), {'torso': [('X', 16)], 'head': [('X', 30), ('Z', 30)],
                                 'upper_arm_fk': [('Y', -50), ('X', -10)], 'forearm_fk': [('X', -10)],
                                 'thigh_fk': [('X', -20)], 'shin_fk': [('X', -50)]})
    clip('death', [(0, stance()), (5, M(stance(lift=0.1), {'head': [('X', -40)]})), (16, flat),
                   (20, M(flat, {'head': [('X', -6)], 'upper_arm_fk.R': [('X', -20)]})), (26, flat), (36, flat)])
    return clips
