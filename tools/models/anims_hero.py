# Procedural keyframe clips for the player heroes (Rigify basic human, used by rig_humanoid.py when the
# rig file says "anims": "hero"). Same pose language as anims_humanoid.py (armature axes: the hero faces
# -Y, +X is its left, +Z up; arms swing forward with -X, the spine leans forward with +X; an op list is
# applied in order, each about the armature axes). Side-less names are mirrored to both sides.
#
# Clip contract with the game (js/heroes.js):
#   idle 2 s loop, run 20 frames loop (two strides), slash1 / slash2 / slash3 (the three combo blows,
#   blow on SLASH_HIT / SLASH3_HIT; the game stretches them to the swing time), shoot (bow: draw and
#   release on frame 4), aim (crossbow / wand bolt: the weapon arm snaps forward on frame 3),
#   throw (the Mystic's spell: the free left hand hurls forward on frame 6), nova (gather and burst
#   out on frame 7), heal (arms open upward), hit, death.
import bpy, math, os, importlib.util

_spec = importlib.util.spec_from_file_location('anims_humanoid', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'anims_humanoid.py'))
H = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(H)
merge, _key, _fcurves = H.merge, H._key, H._fcurves

SLASH_HIT = 7     # of 15 frames (the game lands the blow at 45 % of the swing)
SLASH3_HIT = 8    # of 18 frames


def build(rig, cfg):
    hunch = cfg.get('hunch', 2)
    arm_in = cfg.get('arm_in', 22)
    # heroic stance: upright chest, weight a little forward, weapon hand slightly forward
    BASE = {
        'upper_arm_fk': [('Y', arm_in), ('X', -6)],
        'forearm_fk': [('X', -16)],
        'chest': [('X', hunch)],
        'thigh_fk': [('X', -3)], 'shin_fk': [('X', 6)], 'foot_fk': [('X', -3)],
        'torso': [('loc', (0, 0, -0.01))],
        'upper_arm_fk.R': [('X', -12)], 'forearm_fk.R': [('X', -20)],
    }
    clips = {}

    def clip(name, keys, loop=False):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data_create()
        rig.animation_data.action = act
        for f, pose in keys:
            _key(rig, f, merge(BASE, pose))
        tr = rig.animation_data.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, int(keys[0][0]), act); st.name = name
        tr.mute = True
        rig.animation_data.action = None
        clips[name] = keys[-1][0] - keys[0][0]

    # ---- idle: calm breathing, a slow look around
    br = lambda a, l=0: {'chest': [('X', -1.5 * a)], 'upper_arm_fk': [('X', -2 * a)],
                         'torso': [('loc', (0, 0, 0.006 * a))], 'head': [('Z', l), ('X', -1 * a)]}
    clip('idle', [(0, br(0)), (15, br(1, 4)), (30, br(0, 6)), (45, br(1, 2)), (60, br(0))], loop=True)

    # ---- run: 20 frames = two strides, leaning in, arms pumping
    def stride(ph):
        s = math.sin(ph); c = math.cos(ph)
        return {
            'thigh_fk.L': [('X', -38 * s - 6)], 'thigh_fk.R': [('X', 38 * s - 6)],
            'shin_fk.L': [('X', 14 + 50 * max(0, math.sin(ph + 1.3)))],
            'shin_fk.R': [('X', 14 + 50 * max(0, math.sin(ph + 1.3 + math.pi)))],
            'foot_fk.L': [('X', -14 * s)], 'foot_fk.R': [('X', 14 * s)],
            'upper_arm_fk.L': [('X', 34 * s)], 'upper_arm_fk.R': [('X', -22 * s)],
            'forearm_fk': [('X', -40)],
            'torso': [('loc', (0, 0, -0.04 + 0.04 * abs(c))), ('Z', 6 * s)],
            'chest': [('X', 9), ('Z', -9 * s)],
            'head': [('X', -5), ('Z', 5 * s)],
        }
    clip('run', [(i * 2.5, stride(i / 8 * 2 * math.pi)) for i in range(9)], loop=True)

    # ---- the three combo blows (weapon in the right hand)
    # 1: forehand, from the right side across to the left
    w1 = {'upper_arm_fk.R': [('X', -80), ('Z', -70)], 'forearm_fk.R': [('X', -40)], 'hand_fk.R': [('X', -20)],
          'chest': [('Z', -28)], 'hips': [('Z', -8)], 'upper_arm_fk.L': [('X', -20)],
          'thigh_fk.R': [('X', 10)], 'thigh_fk.L': [('X', -18)], 'shin_fk.L': [('X', 12)]}
    h1 = {'upper_arm_fk.R': [('X', -85), ('Z', 55)], 'forearm_fk.R': [('X', -12)], 'hand_fk.R': [('X', 10)],
          'chest': [('Z', 26), ('X', 8)], 'hips': [('Z', 8)], 'upper_arm_fk.L': [('X', 15)],
          'thigh_fk.L': [('X', -28)], 'shin_fk.L': [('X', 26)], 'thigh_fk.R': [('X', 14)],
          'torso': [('loc', (0, -0.08, -0.05))]}
    f1 = merge(h1, {'upper_arm_fk.R': [('Z', 12)], 'chest': [('Z', 6)]})
    clip('slash1', [(0, {}), (3, w1), (SLASH_HIT, h1), (10, f1), (15, merge(h1, {'chest': [('Z', -14)]}))])
    # 2: backhand, from the left shoulder back out to the right
    w2 = {'upper_arm_fk.R': [('X', -95), ('Z', 60)], 'forearm_fk.R': [('X', -95)], 'hand_fk.R': [('X', -10)],
          'chest': [('Z', 30)], 'hips': [('Z', 8)], 'upper_arm_fk.L': [('X', 10)],
          'thigh_fk.L': [('X', -14)], 'shin_fk.L': [('X', 12)]}
    h2 = {'upper_arm_fk.R': [('X', -80), ('Z', -65)], 'forearm_fk.R': [('X', -8)], 'hand_fk.R': [('X', 8)],
          'chest': [('Z', -24), ('X', 6)], 'hips': [('Z', -8)], 'upper_arm_fk.L': [('X', -25)],
          'thigh_fk.R': [('X', -24)], 'shin_fk.R': [('X', 22)], 'thigh_fk.L': [('X', 12)],
          'torso': [('loc', (0, -0.07, -0.05))]}
    clip('slash2', [(0, {}), (3, w2), (SLASH_HIT, h2), (10, merge(h2, {'upper_arm_fk.R': [('Z', -10)]})), (15, merge(h2, {'chest': [('Z', 12)]}))])
    # 3: finisher, overhead with the whole body, a step in
    w3 = {'upper_arm_fk.R': [('X', -165), ('Y', -10)], 'forearm_fk.R': [('X', -70)], 'hand_fk.R': [('X', -35)],
          'upper_arm_fk.L': [('X', -150), ('Y', 10)], 'forearm_fk.L': [('X', -60)],
          'chest': [('X', -16), ('Z', -10)], 'head': [('X', -8)], 'torso': [('loc', (0, 0.04, 0.03))],
          'thigh_fk.R': [('X', 12)], 'thigh_fk.L': [('X', -10)]}
    h3 = {'upper_arm_fk.R': [('X', -40)], 'forearm_fk.R': [('X', -6)], 'hand_fk.R': [('X', 20)],
          'upper_arm_fk.L': [('X', -38)], 'forearm_fk.L': [('X', -20)],
          'chest': [('X', 30)], 'head': [('X', 8)], 'hips': [('X', 6)],
          'thigh_fk.L': [('X', -40)], 'shin_fk.L': [('X', 40)], 'thigh_fk.R': [('X', 22)], 'shin_fk.R': [('X', 20)],
          'torso': [('loc', (0, -0.14, -0.14))]}
    clip('slash3', [(0, {}), (4, w3), (6, w3), (SLASH3_HIT, h3), (12, h3), (18, merge(h3, {'chest': [('X', -14)]}))])

    # ---- bow: left arm holds the bow out, right hand draws to the chin and lets go on frame 4
    bowL = {'upper_arm_fk.L': [('X', -88), ('Z', -12)], 'forearm_fk.L': [('X', 0)], 'hand_fk.L': [('X', 0)],
            'chest': [('Z', -30)], 'head': [('Z', 28)], 'hips': [('Z', -10)],
            'thigh_fk.L': [('X', -12)], 'thigh_fk.R': [('X', 10)]}
    draw = merge(bowL, {'upper_arm_fk.R': [('X', -82), ('Z', 40)], 'forearm_fk.R': [('X', -130)]})
    rel = merge(bowL, {'upper_arm_fk.R': [('X', -78), ('Z', -20)], 'forearm_fk.R': [('X', -100)], 'hand_fk.R': [('X', 10)]})
    clip('shoot', [(0, {}), (2, merge(bowL, {'upper_arm_fk.R': [('X', -70), ('Z', 30)], 'forearm_fk.R': [('X', -90)]})),
                   (4, draw), (5, rel), (10, rel), (14, merge(rel, {'chest': [('Z', 10)]}))])

    # ---- aim: the weapon arm snaps forward (crossbow shot, wand bolt), recoil on frame 4
    point = {'upper_arm_fk.R': [('X', -86), ('Z', 10)], 'forearm_fk.R': [('X', -4)], 'hand_fk.R': [('X', 0)],
             'chest': [('Z', 16)], 'head': [('Z', -10)], 'upper_arm_fk.L': [('X', -14)],
             'thigh_fk.L': [('X', -12)], 'shin_fk.L': [('X', 10)]}
    clip('aim', [(0, {}), (3, point), (4, merge(point, {'upper_arm_fk.R': [('X', 8)], 'hand_fk.R': [('X', -14)]})),
                 (8, point), (12, merge(point, {'upper_arm_fk.R': [('X', 30)]}))])

    # ---- throw: the free left hand draws back over the shoulder and hurls the spell forward (frame 6)
    back = {'upper_arm_fk.L': [('X', -120), ('Y', 20)], 'forearm_fk.L': [('X', -95)], 'hand_fk.L': [('X', -25)],
            'chest': [('X', -10), ('Z', 22)], 'hips': [('Z', 6)], 'head': [('X', -4)],
            'thigh_fk.L': [('X', 10)], 'thigh_fk.R': [('X', -10)]}
    hurl = {'upper_arm_fk.L': [('X', -92), ('Z', -6)], 'forearm_fk.L': [('X', -2)], 'hand_fk.L': [('X', 22)],
            'chest': [('X', 14), ('Z', -20)], 'hips': [('Z', -6)], 'head': [('X', 6)],
            'upper_arm_fk.R': [('X', 12)],
            'thigh_fk.L': [('X', -26)], 'shin_fk.L': [('X', 22)], 'thigh_fk.R': [('X', 12)],
            'torso': [('loc', (0, -0.08, -0.04))]}
    clip('throw', [(0, {}), (3, back), (6, hurl), (11, hurl), (16, merge(hurl, {'chest': [('X', -8)]}))])

    # ---- nova: gather both hands at the chest, crouch, then fling them out and down as the ring bursts (frame 7)
    gather = {'upper_arm_fk': [('X', -60), ('Z', 0)], 'forearm_fk': [('X', -110)], 'hand_fk': [('X', -20)],
              'chest': [('X', 18)], 'head': [('X', 14)], 'torso': [('loc', (0, 0, -0.1))],
              'thigh_fk': [('X', -24)], 'shin_fk': [('X', 40)], 'foot_fk': [('X', -16)]}
    # side-less arm ops are mirrored, so ('Y', -x) opens both arms outward
    burst = {'upper_arm_fk': [('Y', -58), ('X', -24)], 'forearm_fk': [('X', -4)], 'hand_fk': [('X', 30)],
             'chest': [('X', -14)], 'head': [('X', -16)], 'torso': [('loc', (0, 0, 0.04))]}
    clip('nova', [(0, {}), (4, gather), (5, gather), (7, burst), (14, burst), (20, merge(burst, {'upper_arm_fk': [('Y', 20)]}))])

    # ---- heal: arms open upward, face to the sky, a breath
    up = {'upper_arm_fk': [('Y', -50), ('X', -70)], 'forearm_fk': [('X', -20)], 'hand_fk': [('X', 20)],
          'chest': [('X', -10)], 'head': [('X', -22)], 'torso': [('loc', (0, 0, 0.02))]}
    clip('heal', [(0, {}), (6, up), (14, up), (20, {})])

    # ---- hit: knocked back, recovers
    rec = {'chest': [('X', -16)], 'head': [('X', -20), ('Z', 8)], 'upper_arm_fk': [('Y', -10), ('X', -6)],
           'forearm_fk': [('X', -24)], 'torso': [('loc', (0, 0.06, 0))], 'hips': [('X', -5)]}
    clip('hit', [(0, {}), (3, rec), (6, merge(rec, {'head': [('X', 6)]})), (12, {})])

    # ---- death: sinks to the knees, then falls forward onto the floor
    knees = {'thigh_fk': [('X', -80)], 'shin_fk': [('X', 120)], 'foot_fk': [('X', 30)],
             'torso': [('loc', (0, 0.05, -0.45))], 'chest': [('X', 22)], 'head': [('X', 20)],
             'upper_arm_fk': [('X', 8), ('Y', -8)], 'forearm_fk': [('X', -10)]}
    fall = {'root': [('X', 84)], 'thigh_fk': [('X', 2)], 'shin_fk': [('X', 8)], 'foot_fk': [('X', 24)],
            'chest': [('Z', -8)], 'head': [('X', -20), ('Z', -55)],
            'upper_arm_fk': [('X', -150), ('Y', -25)], 'forearm_fk': [('X', -15)]}
    clip('death', [(0, {}), (4, {'chest': [('X', -18)], 'head': [('X', -24)], 'torso': [('loc', (0, 0.05, 0))]}),
                   (12, knees), (18, knees), (28, fall), (31, merge(fall, {'root': [('X', -4)]})), (36, fall)])
    return clips
