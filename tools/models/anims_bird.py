# Procedural keyframe clips for the bird rig of rig_quadruped.py ("skeleton": "bird"): the Mystic's owl.
#
# The rig: spine (pelvis, pointing up the body) > spine.001 (chest) > head > head_top; spine.001 > upper_arm >
# forearm > hand (each wing along its leading edge, spread in the rest pose); spine > thigh > foot; spine > tail.
# Armature space as for the quadrupeds: the bird faces -Y, +X is its left, +Z is up. A rotation is
# (axis, degrees) about an armature axis, composed down the chain (a child turns in its parent's turned frame).
#   - +X on the body pitches it forward (the head goes down, towards -Y)
#   - +Y on the left wing (+X side) swings the wing tip DOWN; the right wing is mirrored by the clips
#   - +Z on the left wing sweeps it back (towards +Y); +Z on the head turns it to the bird's left
# Wings fold by rotation plus scale: the upper arm turns down and back along the flank and the forearm
# and hand shrink, so the flight feathers tuck in under it instead of crumpling through the body.
#
# Clips (30 fps): fly (16, loop: one flap), glide (60, loop), idle (60, loop: perched, wings folded),
# hop (20), swivel (60: the owl's head turn), tilt (45), preen (75), ruffle (36).
import bpy, math
from mathutils import Vector, Quaternion, Matrix

AXIS = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}


def rot(*ops):
    m = Matrix.Identity(3)
    for ax, deg in ops:
        if deg: m = Quaternion(AXIS[ax], math.radians(deg)).to_matrix() @ m
    return m


class Body:
    def __init__(self, rig):
        self.rig = rig
        bones = rig.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.rinv = {n: m.inverted() for n, m in self.rest.items()}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        depth = lambda n: 0 if self.parent[n] is None else 1 + depth(self.parent[n])
        self.order = sorted(self.rest, key=depth)
        self.U = self.rest['spine'].translation.z

    def solve(self, P):
        """P: {'root': Vector, 'rot': {bone: 3x3}, 'scale': {bone: s}} -> armature-space pose matrices"""
        acc, pose = {}, {}
        for n in self.order:
            p = self.parent[n]
            A = (acc[p] if p else Matrix.Identity(3)) @ P['rot'].get(n, Matrix.Identity(3))
            acc[n] = A
            head = self.rest[n].translation + P['root'] if p is None else pose[p] @ (self.rinv[p] @ self.rest[n].translation)
            s = P['scale'].get(n, 1.0)
            ps = pose[p].to_scale()[0] if p else 1.0  # uniform scale inherited down the chain
            pose[n] = Matrix.Translation(head) @ (A @ self.rest[n].to_3x3()).to_4x4() @ Matrix.Scale(ps * s, 4)
        return pose

    def key(self, frame, P, prev):
        pose = self.solve(P)
        for n in self.order:
            pb = self.rig.pose.bones[n]
            p = self.parent[n]
            M = (self.rinv[n] @ pose[n]) if p is None else \
                (self.rinv[p] @ self.rest[n]).inverted() @ pose[p].inverted() @ pose[n]
            loc, q, sc = M.decompose()
            if n in prev: q.make_compatible(prev[n])
            prev[n] = q
            pb.rotation_mode = 'QUATERNION'
            pb.location = loc; pb.rotation_quaternion = q; pb.scale = sc
            for k in ('location', 'rotation_quaternion', 'scale'): pb.keyframe_insert(k, frame=frame)


# A pose is a flat dict of numbers (missing = 0) so key poses blend:
#   bx by bz      root offset (units of U = pelvis height); pitch roll yaw (body, degrees)
#   chest chestz  spine.001 bend (X) / turn (Z);  head headz heady (X tilt down, Z turn left, Y roll)
#   wu wd wb      upper arm: up/down (+ = tip down), sweep back; we wf: forearm down, sweep back; wh: hand down
#   fold          0 spread .. 1 folded (rotation + shrink, see fold_pose); the right wing mirrors the left
#   lx ly         leg swing (X forward/back, both legs), tail tailz (tail lift / sideways)
def make(body, p, cfg):
    U = body.U
    g = lambda k: p.get(k, 0.0)
    f = g('fold')
    fd = cfg.get('fold', {})
    wu = g('wu') + f * fd.get('down', 105)
    wb = g('wb') + f * fd.get('back', 30)
    wroll = f * fd.get('roll', 20)
    sf = 1 - f * (1 - fd.get('fore', 0.45))
    sh = 1 - f * (1 - fd.get('hand', 0.55))
    R = {
        'spine': rot(('X', g('pitch')), ('Y', g('roll')), ('Z', g('yaw'))),
        'spine.001': rot(('X', g('chest')), ('Z', g('chestz'))),
        'head': rot(('X', g('head')), ('Y', g('heady')), ('Z', g('headz'))),
        'tail': rot(('X', g('tail')), ('Z', g('tailz'))),
    }
    for side, m in (('L', 1), ('R', -1)):
        R[f'upper_arm.{side}'] = rot(('X', wroll), ('Y', m * wu), ('Z', m * wb))
        R[f'forearm.{side}'] = rot(('Y', m * (g('wd') + f * fd.get('fdown', 20))), ('Z', m * (g('wf') + f * fd.get('fback', 25))))
        R[f'hand.{side}'] = rot(('Y', m * g('wh')), ('Z', m * f * fd.get('hback', 10)))
        R[f'thigh.{side}'] = rot(('X', g('lx')))
        R[f'foot.{side}'] = rot(('X', g('ly')))
    S = {'forearm.L': sf, 'forearm.R': sf, 'hand.L': sh, 'hand.R': sh}
    return {'root': Vector((g('bx'), g('by'), g('bz'))) * U, 'rot': R, 'scale': S}


def blend(keys, f):
    for (f0, a), (f1, b) in zip(keys, keys[1:]):
        if f0 <= f <= f1:
            s = 0.5 - 0.5 * math.cos(math.pi * (f - f0) / (f1 - f0)) if f1 > f0 else 1
            return {k: a.get(k, 0) * (1 - s) + b.get(k, 0) * s for k in set(a) | set(b)}
    return dict(keys[-1][1])


def build(rig, cfg, floor_z=None):
    body = Body(rig)
    clips = {}
    perch = cfg.get('perch', {})

    def clip(name, frames, fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data_create()
        rig.animation_data.action = act
        prev = {}
        for f in range(frames + 1):
            body.key(f, make(body, fn(f), cfg), prev)
        tr = rig.animation_data.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, 0, act); st.name = name
        tr.mute = True
        rig.animation_data.action = None
        clips[name] = frames
        return act

    # ---- fly (16 frames, loop): body pitched forward into the flight, a full flap; the down stroke is the
    # strong, quicker one, the hand lags behind the arm, the body bobs against the stroke
    FP = cfg.get('fly_pitch', 38)

    def fly(f):
        t = 2 * math.pi * f / 16
        s = math.sin(t)                  # + = wings up
        return {'pitch': FP + 3 * s, 'bz': 0.04 * s, 'head': -FP * 0.8, 'wu': -38 * s + 8, 'wd': -14 * math.sin(t - 0.7),
                'wh': -22 * math.sin(t - 1.2), 'wb': 6 + 6 * math.cos(t), 'lx': -75, 'ly': -20, 'tail': 10}
    clip('fly', 16, fly)

    # ---- glide (2 s loop): wings out and still, slow soaring bob, a little bank
    def glide(f):
        t = 2 * math.pi * f / 60
        return {'pitch': FP, 'roll': 6 * math.sin(t), 'bz': 0.03 * math.sin(t), 'head': -FP * 0.8, 'headz': 8 * math.sin(t),
                'wu': -6 + 3 * math.sin(t), 'wh': 4, 'wb': 4, 'lx': -75, 'ly': -20, 'tail': 6}
    clip('glide', 60, glide)

    # ---- idle (2 s loop): perched upright, wings folded, slow breath, the head looks around now and then
    PERCH = {'fold': 1, 'pitch': perch.get('pitch', 4), 'tail': perch.get('tail', 30), 'lx': perch.get('lx', 0)}

    def idle(f):
        t = 2 * math.pi * f / 60
        look = math.sin(math.pi * (f - 20) / 30) if 20 < f < 50 else 0
        return {**PERCH, 'chest': 1.5 * math.sin(2 * t), 'bz': 0.01 * math.sin(2 * t), 'headz': 35 * look, 'heady': 4 * math.sin(t)}
    clip('idle', 60, idle)

    # ---- hop (20): a little two-footed bounce with the wings flicking open
    hk = [(0, PERCH), (5, {**PERCH, 'bz': -0.06, 'pitch': 12}), (9, {**PERCH, 'bz': 0.22, 'fold': 0.5, 'wu': -20}),
          (14, {**PERCH, 'bz': 0.05, 'fold': 0.8}), (17, {**PERCH, 'bz': -0.03}), (20, PERCH)]
    clip('hop', 20, lambda f: blend(hk, f))

    # ---- swivel (2 s): the owl turns its head far round to one side, holds, snaps to the other side, back
    sw = [(0, PERCH), (12, {**PERCH, 'headz': 150}), (24, {**PERCH, 'headz': 150, 'heady': 10}), (30, {**PERCH, 'headz': -140}),
          (44, {**PERCH, 'headz': -140, 'heady': -8}), (60, PERCH)]
    clip('swivel', 60, lambda f: blend(sw, f))

    # ---- tilt (1.5 s): the curious sideways head tilt, twice, with a bob
    tl = [(0, PERCH), (8, {**PERCH, 'heady': 32, 'head': -6}), (18, {**PERCH, 'heady': 32, 'head': -6}),
          (26, {**PERCH, 'heady': -30, 'head': -4}), (36, {**PERCH, 'heady': -30}), (45, PERCH)]
    clip('tilt', 45, lambda f: blend(tl, f))

    # ---- preen (2.5 s): one wing lifts a little, the head dips under it and nibbles, then the other side
    PL = {**PERCH, 'headz': 70, 'head': 30, 'heady': 10, 'fold': 0.85}
    PR = {**PERCH, 'headz': -70, 'head': 30, 'heady': -10, 'fold': 0.85}
    pk = [(0, PERCH), (10, PL), (16, {**PL, 'head': 38}), (22, PL), (28, {**PL, 'head': 38}), (36, PERCH),
          (46, PR), (52, {**PR, 'head': 38}), (58, PR), (64, {**PR, 'head': 38}), (75, PERCH)]
    clip('preen', 75, lambda f: blend(pk, f))

    # ---- ruffle (1.2 s): puffs up and shakes the feathers out, a quick shiver of the wings
    def ruffle(f):
        e = math.sin(math.pi * f / 36)
        sh = math.sin(f * 2.6) * e
        return {**PERCH, 'roll': 9 * sh, 'headz': 18 * sh, 'heady': 10 * sh, 'fold': 1 - 0.25 * e, 'wu': -8 * e,
                'chest': -4 * e, 'tail': PERCH['tail'] + 10 * sh}
    clip('ruffle', 36, ruffle)
    return clips
