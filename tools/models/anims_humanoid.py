# Procedural keyframe clips for a Rigify basic-human rig (used by rig_humanoid.py).
#
# Poses are written in armature space, which every rig of this pipeline shares: the character
# faces -Y, +X is its left, +Z is up. A rotation is (axis, degrees) about an armature axis and is
# converted to each control's own rest frame, so a clip works for any fitted metarig.
#   - a bone that points down (thigh, arm) swings FORWARD with a negative X rotation
#   - a bone that points up (spine, neck) leans FORWARD with a positive X rotation
#   - knees bend with +X on the shin, elbows with -X on the forearm
# Side-less names ('thigh_fk') are applied to .L and mirrored to .R; '.L'/'.R' names set one side.
#
# Clip timing is the game contract (js/rigged.js): attack's strike lands on ATTACK_HIT, death ends
# lying on the floor, idle and walk loop seamlessly.
import bpy, math
from mathutils import Vector, Quaternion, Matrix

FPS = 30
ATTACK_HIT = 14   # frame of the blow (game plays the windup to exactly this frame)

AX = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}
CTRL = ['root', 'torso', 'hips', 'chest', 'neck', 'head']
for s in ('L', 'R'):
    CTRL += [f'{n}.{s}' for n in ('shoulder', 'upper_arm_fk', 'forearm_fk', 'hand_fk', 'thigh_fk', 'shin_fk', 'foot_fk')]


def _mirror_axis(v): return Vector((v.x, -v.y, -v.z))


def _expand(pose):
    """{'thigh_fk': [...]} -> {'thigh_fk.L': [...], 'thigh_fk.R': mirrored}"""
    out = {}
    for name, ops in pose.items():
        if name in CTRL or name.endswith(('.L', '.R')):
            out.setdefault(name, []).extend(ops)
            continue
        out.setdefault(name + '.L', []).extend(ops)
        mir = []
        for op in ops:
            if op[0] == 'loc': mir.append(('loc', (-op[1][0], op[1][1], op[1][2])))
            else: mir.append((tuple(_mirror_axis(AX[op[0]])), op[1]))
        out.setdefault(name + '.R', []).extend(mir)
    return out


def _apply(rig, pose):
    for n in CTRL:
        pb = rig.pose.bones.get(n)
        if not pb: continue
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion(); pb.location = Vector()
    for n, ops in _expand(pose).items():
        pb = rig.pose.bones.get(n)
        if not pb: continue
        R = pb.bone.matrix_local.to_3x3()
        Ri = R.inverted()
        q = Quaternion()
        loc = Vector()
        for op in ops:
            if op[0] == 'loc':
                loc += Ri @ Vector(op[1])
                continue
            axis = AX[op[0]] if isinstance(op[0], str) else Vector(op[0])
            w = Quaternion(axis, math.radians(op[1])).to_matrix()
            q = (Ri @ w @ R).to_quaternion() @ q
        pb.rotation_quaternion = q
        pb.location = loc


def _key(rig, frame, pose):
    _apply(rig, pose)
    for n in CTRL:
        pb = rig.pose.bones.get(n)
        if not pb: continue
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        pb.keyframe_insert('location', frame=frame)


def merge(*poses):
    out = {}
    for p in poses:
        for k, v in p.items(): out.setdefault(k, []).extend(v)
    return out


def build(rig, cfg):
    """Create every clip as its own action on an NLA track. Returns {name: frames}."""
    hunch = cfg.get('hunch', 8)          # forward lean of the chest
    # base stance: arms out of the A-pose and slightly bent, chest hunched, head forward
    BASE = {
        'upper_arm_fk': [('Y', cfg.get('arm_in', 24)), ('X', -6)],  # arm_in: how far the A-pose arms come down (0 for arms that already hang)
        'forearm_fk': [('X', -14)],
        'chest': [('X', hunch)],
        'head': [('X', 4)],
        'thigh_fk': [('X', -4)], 'shin_fk': [('X', 7)], 'foot_fk': [('X', -3)],
        'torso': [('loc', (0, 0, -0.015))],
        'upper_arm_fk.R': [('X', -14)],     # sword arm a little forward
    }
    if cfg.get('rest'):  # townsfolk: the mesh already stands as it should; keep the rest pose (arms, legs, chest)
        BASE = {'head': [('X', 2)]}
    clips = {}

    def clip(name, keys, loop=False):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data_create()
        rig.animation_data.action = act
        for f, pose in keys:
            _key(rig, f, merge(BASE, pose))
        if loop:  # cyclic, smooth seam
            for fc in _fcurves(act):
                for kp in fc.keyframe_points: kp.interpolation = 'BEZIER'
        tr = rig.animation_data.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, int(keys[0][0]), act); st.name = name
        tr.mute = True
        rig.animation_data.action = None
        clips[name] = keys[-1][0] - keys[0][0]

    # ---- idle: 2 s breathing sway, a creepy head twitch
    sway = lambda a: {'chest': [('X', 2 * a), ('Z', 1.5 * a)], 'head': [('Z', -3 * a), ('Y', 2 * a)],
                      'upper_arm_fk': [('X', -3 * a)], 'torso': [('loc', (0, 0, -0.01 * abs(a)))]}
    if cfg.get('rest'):  # calm breathing and a slow look around, arms still (they hold things)
        calm = lambda a, b=0: {'chest': [('X', 1.2 * a), ('Z', 1.0 * b)], 'head': [('Z', -4 * b), ('X', 1.5 * a)],
                               'torso': [('loc', (0, 0, -0.006 * abs(a)))]}
        clip('idle', [(0, calm(0, 0)), (15, calm(1, 0.5)), (30, calm(0, 1)), (45, calm(1, 0)), (60, calm(0, 0))], loop=True)
    else:
        clip('idle', [(0, sway(0)), (15, sway(1)), (30, sway(0)), (38, sway(-1)),
                      (41, merge(sway(-1), {'head': [('Y', 14), ('X', -6)]})),
                      (44, sway(-1)), (60, sway(0))], loop=True)

    # ---- walk: 1 s cycle (two steps), shambling
    def step(ph):
        s = math.sin(ph); c = math.cos(ph)
        return {
            'thigh_fk.L': [('X', -26 * s)], 'thigh_fk.R': [('X', 26 * s)],
            'shin_fk.L': [('X', 10 + 32 * max(0, math.sin(ph + 1.2)))],
            'shin_fk.R': [('X', 10 + 32 * max(0, math.sin(ph + 1.2 + math.pi)))],
            'foot_fk.L': [('X', -10 * s)], 'foot_fk.R': [('X', 10 * s)],
            'upper_arm_fk.L': [('X', 16 * s)], 'upper_arm_fk.R': [('X', -8 * s)],
            'forearm_fk.L': [('X', -8 * max(0, -s))],
            'torso': [('loc', (0, 0, -0.03 + 0.025 * abs(c))), ('Z', 5 * s)],
            'chest': [('Z', -7 * s), ('X', 4)],
            'head': [('Z', 4 * s), ('Y', 3 * c)],
        }
    if cfg.get('style') == 'float':
        # ---- floaters (ghosts without legs): no steps; the body leans into the glide, arms trail,
        # the hem (leg bones) drifts behind and waves
        def step(ph):
            s = math.sin(ph); c = math.cos(ph)
            return {
                'thigh_fk': [('X', 14 + 6 * s)], 'shin_fk': [('X', 16 + 8 * c)], 'foot_fk': [('X', 10)],
                'upper_arm_fk': [('X', 22 + 6 * s)], 'forearm_fk': [('X', -10 - 6 * c)],
                'chest': [('X', 12), ('Z', 3 * s)], 'head': [('X', -4), ('Z', -3 * s)],
                'torso': [('loc', (0, 0, 0.03 * s))],
            }
    clip('walk', [(i * 3.75, step(i / 8 * 2 * math.pi)) for i in range(9)], loop=True)

    # ---- attack: overhead chop, blow on ATTACK_HIT
    wind = {'upper_arm_fk.R': [('Y', -60), ('X', -125)], 'forearm_fk.R': [('X', -75)],
            'hand_fk.R': [('X', -30)], 'chest': [('Z', -24), ('X', -12)], 'hips': [('Z', 8)],
            'upper_arm_fk.L': [('X', -30), ('Y', -10)], 'head': [('X', -6)],
            'thigh_fk.R': [('X', 14)], 'thigh_fk.L': [('X', -16)], 'shin_fk.L': [('X', 14)]}
    hit = {'upper_arm_fk.R': [('Y', -10), ('X', -38)], 'forearm_fk.R': [('X', -10)],
           'hand_fk.R': [('X', 25)], 'chest': [('Z', 20), ('X', 24)], 'hips': [('Z', -6)],
           'upper_arm_fk.L': [('X', 20)], 'head': [('X', 10)],
           'thigh_fk.L': [('X', -30)], 'shin_fk.L': [('X', 28)], 'thigh_fk.R': [('X', 16)],
           'torso': [('loc', (0, -0.12, -0.08))]}
    if cfg.get('attack', 'chop') == 'slam':
        # ---- slam (brutes): both fists high over the head, then down into the floor with a crouch;
        # impact on ATTACK_HIT (the game's ground ring)
        wind = {'upper_arm_fk': [('X', -150), ('Y', 8)], 'forearm_fk': [('X', -45)], 'hand_fk': [('X', -20)],
                'chest': [('X', -16)], 'head': [('X', -12)], 'hips': [('X', -4)],
                'torso': [('loc', (0, 0.04, 0.03))], 'thigh_fk': [('X', -6)], 'shin_fk': [('X', 8)]}
        hit = {'upper_arm_fk': [('X', -42), ('Y', 4)], 'forearm_fk': [('X', -8)], 'hand_fk': [('X', 15)],
               'chest': [('X', 38)], 'head': [('X', 12)], 'hips': [('X', 10)],
               'torso': [('loc', (0, -0.12, -0.2))], 'thigh_fk': [('X', -34)], 'shin_fk': [('X', 50)], 'foot_fk': [('X', -16)]}
    elif cfg.get('attack', 'chop') == 'cast':
        # ---- cast: the left (free) hand draws back over the shoulder and thrusts the spell forward;
        # the projectile leaves on ATTACK_HIT. The right hand (staff, sceptre) lifts along.
        wind = {'upper_arm_fk.L': [('X', -105), ('Y', 18)], 'forearm_fk.L': [('X', -85)], 'hand_fk.L': [('X', -25)],
                'upper_arm_fk.R': [('X', -34)], 'forearm_fk.R': [('X', -20)],
                'chest': [('X', -12), ('Z', 16)], 'hips': [('Z', -6)], 'head': [('X', -8)],
                'thigh_fk.L': [('X', 10)], 'thigh_fk.R': [('X', -8)]}
        hit = {'upper_arm_fk.L': [('X', -82), ('Y', 4)], 'forearm_fk.L': [('X', -4)], 'hand_fk.L': [('X', 18)],
               'upper_arm_fk.R': [('X', -12)], 'chest': [('X', 18), ('Z', -12)], 'hips': [('Z', 5)],
               'head': [('X', 8)], 'thigh_fk.L': [('X', -22)], 'shin_fk.L': [('X', 18)], 'thigh_fk.R': [('X', 10)],
               'torso': [('loc', (0, -0.08, -0.04))]}
    clip('attack', [(0, {}), (10, wind), (ATTACK_HIT - 2, wind), (ATTACK_HIT, merge(hit, {'chest': [('X', -8)]})),
                    (ATTACK_HIT + 2, hit), (ATTACK_HIT + 8, merge(hit, {'chest': [('X', -6)]})), (30, {})])

    # ---- hit: knocked back, flails, recovers
    rec = {'chest': [('X', -18)], 'head': [('X', -26), ('Z', 10)], 'upper_arm_fk': [('Y', -12), ('X', -8)],
           'forearm_fk': [('X', -22)], 'torso': [('loc', (0, 0.06, 0))], 'hips': [('X', -6)]}
    clip('hit', [(0, {}), (3, rec), (6, merge(rec, {'head': [('X', 8)]})), (13, {})])

    # ---- death: recoil, stagger, topples backwards and lies still with the arms flung out
    recoil = {'chest': [('X', -22)], 'head': [('X', -38)], 'upper_arm_fk': [('Y', -20)], 'torso': [('loc', (0, 0.06, 0))]}
    stagger = {'chest': [('X', -14), ('Z', 10)], 'head': [('X', -20), ('Z', 14)], 'upper_arm_fk': [('Y', -30)],
               'thigh_fk.R': [('X', 22)], 'shin_fk.R': [('X', 20)], 'thigh_fk.L': [('X', -12)], 'shin_fk.L': [('X', 25)],
               'torso': [('loc', (0, 0.1, -0.06))]}
    fall = {'root': [('X', -84)], 'thigh_fk': [('X', -32)], 'shin_fk': [('X', 46)], 'foot_fk': [('X', 20)],
            'chest': [('X', -6), ('Z', 12)], 'head': [('X', -10), ('Z', 36), ('Y', 14)],
            'upper_arm_fk': [('Y', -40), ('X', 40)], 'forearm_fk': [('X', -10)], 'torso': [('loc', (0, 0.1, -0.1))]}
    clip('death', [(0, {}), (4, recoil), (11, stagger), (22, fall),
                   (25, merge(fall, {'root': [('X', 6)], 'head': [('X', 10)]})), (30, fall), (36, fall)])
    return clips


def _fcurves(act):
    try:
        return list(act.fcurves)
    except AttributeError:  # slotted actions (Blender 4.4+ / 5)
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags: out += list(cb.fcurves)
        return out
