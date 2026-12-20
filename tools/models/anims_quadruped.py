# Procedural keyframe clips for the quadruped rig of rig_quadruped.py.
#
# Same contract as anims_humanoid.py (js/rigged.js): idle (loop, 2 s), walk (loop, 1 s = one gait cycle),
# attack (bite lands on ATTACK_HIT = frame 14), hit (13 frames), death (36 frames, ends lying on its side).
#
# Armature space is shared by every rig of this pipeline: the animal faces -Y, +X is its left, +Z is up.
#   - a rotation is (axis, degrees) about an armature axis, composed down the chain (a child's rotation is
#     applied in its parent's turned frame, like the humanoid clips)
#   - +X tips a forward-pointing bone (spine, neck, head, jaw, paw) DOWN, and lifts a backward-pointing tail
#   - +Z turns the head to the animal's left; +Y rolls the back over to its left side
# The legs are not keyframed by angle: every frame each paw gets a target and the clip solves a two-bone IK
# (upper + lower bone, knee bent the way it is in the rest pose), the paw bone keeps its own orientation
# (flat on the floor) plus a curl. A target is blended between the floor (planted feet) and the body
# (legs that ride along, e.g. while the body falls over), so stance feet stay put while the body moves.
# Options (rig file `anim`): stride (paw travel during stance, m), duty (stance share of the cycle),
# lift (swing height, m), crouch (scale of the attack's crouch and lunge), jaw (open angle of the bite).
import bpy, math
from mathutils import Vector, Quaternion, Matrix

FPS = 30
ATTACK_HIT = 14
LEGS = {'FL': ('upper_arm.L', 'forearm.L', 'hand.L', 'f_toe.L'), 'FR': ('upper_arm.R', 'forearm.R', 'hand.R', 'f_toe.R'),
        'HL': ('thigh.L', 'shin.L', 'foot.L', 'toe.L'), 'HR': ('thigh.R', 'shin.R', 'foot.R', 'toe.R')}
AXIS = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}


def rot(*ops):
    """rot(('X', 10), ('Z', 5)) -> 3x3, applied in order"""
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
        self.tails = sorted(n for n in self.rest if n.startswith('tail'))
        self.U = self.rest['spine'].translation.z          # pelvis height: the clips' length unit
        self.leg = {}
        for k, (u, l, f, t) in LEGS.items():
            hip, knee, ankle = (self.rest[n].translation.copy() for n in (u, l, f))
            d = (ankle - hip).normalized()
            pole = (knee - hip) - d * (knee - hip).dot(d)
            self.leg[k] = dict(names=(u, l, f, t), ankle=ankle, a=(knee - hip).length, b=(ankle - knee).length,
                               pole=pole.normalized() if pole.length > 1e-5 else Vector((0, -1 if k[0] == 'H' else 1, 0)))

    def _head(self, n, pose, root_loc):
        p = self.parent[n]
        if p is None: return self.rest[n].translation + root_loc
        return pose[p] @ (self.rinv[p] @ self.rest[n].translation)

    def _set(self, n, head, A, acc, pose):
        acc[n] = A
        pose[n] = Matrix.Translation(head) @ (A @ self.rest[n].to_3x3()).to_4x4()

    def solve(self, P):
        """P: {'root': Vector, 'rot': {bone: 3x3}, 'legs': {FL: {...}}} -> {bone: armature-space pose matrix}"""
        acc, pose = {}, {}
        legbones = {n for L in self.leg.values() for n in L['names']}
        for n in self.order:
            if n in legbones: continue
            p = self.parent[n]
            A = (acc[p] if p else Matrix.Identity(3)) @ P['rot'].get(n, Matrix.Identity(3))
            self._set(n, self._head(n, pose, P['root']), A, acc, pose)
        for k, L in self.leg.items():
            u, l, f, t = L['names']
            o = P['legs'].get(k, {})
            p = self.parent[u]
            Ap = acc[p]
            hip = self._head(u, pose, P['root'])
            w = o.get('w', 0.0)
            tg = L['ankle'] + Vector((0, o.get('dy', 0), o.get('dz', 0)))
            tb = pose[p] @ self.rinv[p] @ (L['ankle'] + Vector((o.get('bdx', 0), o.get('bdy', 0), o.get('bdz', 0))))
            T = tg.lerp(tb, w)
            if not o.get('low'): T.z = max(T.z, L['ankle'].z)    # a paw never sinks below its standing height (unless sitting)
            a, b = L['a'], L['b']
            dv = T - hip
            d = min(max(dv.length, abs(a - b) + 1e-4), (a + b) * 0.9995)
            dr = dv.normalized()
            pole = Ap @ L['pole']
            pp = pole - dr * pole.dot(dr)
            pp = pp.normalized() if pp.length > 1e-6 else pole
            x = (a * a - b * b + d * d) / (2 * d)
            h = math.sqrt(max(a * a - x * x, 0))
            knee = hip + dr * x + pp * h
            ankle = hip + dr * d
            cur = Ap @ (self.rest[u].to_3x3() @ Vector((0, 1, 0)))
            Au = cur.rotation_difference(knee - hip).to_matrix() @ Ap
            self._set(u, hip, Au, acc, pose)
            cur = Au @ (self.rest[l].to_3x3() @ Vector((0, 1, 0)))
            Al = cur.rotation_difference(ankle - knee).to_matrix() @ Au
            self._set(l, knee, Al, acc, pose)
            Bw = Quaternion().slerp(Ap.to_quaternion(), w).to_matrix()
            Af = Bw @ rot(('X', o.get('foot', 0)), ('Z', o.get('footz', 0)))
            self._set(f, ankle, Af, acc, pose)
            self._set(t, self._head(t, pose, P['root']), Af @ rot(('X', o.get('toe', 0))), acc, pose)
        return pose

    def key(self, frame, P, prev):
        pose = self.solve(P)
        for n in self.order:
            pb = self.rig.pose.bones[n]
            p = self.parent[n]
            M = (self.rinv[n] @ pose[n]) if p is None else \
                (self.rinv[p] @ self.rest[n]).inverted() @ pose[p].inverted() @ pose[n]
            loc, q, _ = M.decompose()
            if n in prev: q.make_compatible(prev[n])
            prev[n] = q
            pb.rotation_mode = 'QUATERNION'
            pb.location = loc; pb.rotation_quaternion = q; pb.scale = (1, 1, 1)
            pb.keyframe_insert('location', frame=frame)
            pb.keyframe_insert('rotation_quaternion', frame=frame)


# ------------------------------------------------------------------ pose parameters
# A pose is a flat dict of numbers (missing = 0), so key poses can be blended:
#   bx by bz      root offset in units of U (pelvis height); +by = backwards, +bz = up
#   pitch roll yaw  root rotation (X, Y, Z degrees, about the pelvis)
#   s1 s2 s1z s2z   spine.001 / spine.002 bend (X) and sideways (Z)
#   neck head headz heady jaw     X unless named; jaw + = open
#   tail tz<i> tailz   tail lift (first bone full, the rest a third) and per-bone sideways swing
#   <LEG>_dy _dz   paw offset on the floor (U), <LEG>_w body attach 0..1, <LEG>_bdx/bdy/bdz offset in the
#                  body frame (U), <LEG>_foot _toe curl in degrees (+ = toes down)
def make(body, p):
    U = body.U
    g = lambda k: p.get(k, 0.0)
    R = {
        'spine': rot(('X', g('pitch')), ('Y', g('roll')), ('Z', g('yaw'))),
        'spine.001': rot(('X', g('s1')), ('Z', g('s1z'))),
        'spine.002': rot(('X', g('s2')), ('Z', g('s2z'))),
        'neck': rot(('X', g('neck')), ('Z', g('neckz'))),
        'head': rot(('X', g('head')), ('Y', g('heady')), ('Z', g('headz'))),
        'jaw': rot(('X', g('jaw'))),
    }
    for i, n in enumerate(body.tails):
        R[n] = rot(('X', g('tail') * (1 if i == 0 else 0.35)), ('Z', p.get('tz%d' % i, g('tailz'))))
    legs = {}
    for k in LEGS:
        legs[k] = {f: g(f'{k}_{f}') * (U if f in ('dy', 'dz', 'bdx', 'bdy', 'bdz') else 1)
                   for f in ('dy', 'dz', 'w', 'bdx', 'bdy', 'bdz', 'foot', 'toe', 'footz', 'low')}
    return {'root': Vector((g('bx'), g('by'), g('bz'))) * U, 'rot': R, 'legs': legs}


def blend(keys, f):
    """keys [(frame, pose dict)], eased (cosine) blend at frame f"""
    for (f0, a), (f1, b) in zip(keys, keys[1:]):
        if f0 <= f <= f1:
            s = 0.5 - 0.5 * math.cos(math.pi * (f - f0) / (f1 - f0)) if f1 > f0 else 1
            return {k: a.get(k, 0) * (1 - s) + b.get(k, 0) * s for k in set(a) | set(b)}
    return dict(keys[-1][1])


def legs_all(**kw):
    """legs_all(w=1, bdz=.2) -> {'FL_w': 1, 'FL_bdz': .2, ...} for all four legs"""
    return {f'{k}_{f}': v for k in LEGS for f, v in kw.items()}


def legs_of(which, **kw):
    return {f'{k}_{f}': v for k in which for f, v in kw.items()}


def build(rig, cfg, floor_z=None):
    """Create every clip as its own action on an NLA track. Returns {name: frames}."""
    body = Body(rig)
    U = body.U
    stride = cfg.get('stride', 0.6 * U) / U    # in U
    duty = cfg.get('duty', 0.4)
    lift = cfg.get('lift', 0.2 * U) / U
    crouch = cfg.get('crouch', 1.0)
    jaw_open = cfg.get('jaw', 40)
    clips = {}
    nt = len(body.tails)

    def clip(name, frames, fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data_create()
        rig.animation_data.action = act
        prev = {}
        for f in range(frames + 1):
            body.key(f, make(body, fn(f)), prev)
        tr = rig.animation_data.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, 0, act); st.name = name
        tr.mute = True
        rig.animation_data.action = None
        clips[name] = frames
        return act

    # ---- idle (2 s): breathing, a slow look around, a burst of sniffing, tail sway
    def idle(f):
        u = f / 60
        tw = 2 * math.pi * u
        env = math.sin(math.pi * (u - 0.3) / 0.25) if 0.3 < u < 0.55 else 0
        p = {'s1': 1.5 * math.sin(2 * tw), 's2': -1.0 * math.sin(2 * tw), 'bz': 0.012 * math.sin(2 * tw),
             'headz': 10 * math.sin(tw), 'neck': 3 * math.sin(tw + 1), 'head': 4 * math.sin(tw * 2 + 1) + 2.5 * env * math.sin(tw * 10),
             'heady': 4 * math.sin(tw), 'jaw': 2 + 3 * env * max(0, math.sin(tw * 10)), 'tail': 4}
        for i in range(nt): p['tz%d' % i] = 7 * math.sin(tw - 0.6 * i)
        return p
    clip('idle', 60, idle)

    # ---- walk (1 s = one trot cycle): diagonal pairs (FL+HR, FR+HL), duty < 0.5 gives a short flight
    PH = {'FL': 0.0, 'HR': 0.0, 'FR': 0.5, 'HL': 0.5}

    def walk(f):
        t = f / 30
        tw = 2 * math.pi * t
        p = {'bz': -0.05 * (0.5 + 0.5 * math.cos(2 * tw - 2 * math.pi * duty)), 'pitch': 1.5 * math.sin(2 * tw),
             'roll': 3 * math.sin(tw), 'yaw': 2 * math.sin(tw), 's1z': -3 * math.sin(tw), 's2z': -3 * math.sin(tw),
             'neck': -2 * math.cos(2 * tw - 2 * math.pi * duty), 'headz': 3 * math.sin(tw), 'jaw': 4, 'tail': 6}
        for i in range(nt): p['tz%d' % i] = 12 * math.sin(tw - 0.7 * i)
        for k, off in PH.items():
            ph = (t + off) % 1
            if ph < duty:
                y, z, c = -stride / 2 + stride * ph / duty, 0, 0
            else:
                s = (ph - duty) / (1 - duty)
                y = stride / 2 - stride * (3 * s * s - 2 * s ** 3)
                z = lift * math.sin(math.pi * s)
                c = math.sin(math.pi * s)
            p[k + '_dy'], p[k + '_dz'] = y, z
            p[k + '_foot'] = 35 * c
            p[k + '_toe'] = 25 * c
        return p
    clip('walk', 30, walk)

    # ---- attack: crouch back, spring, the jaw snaps shut on ATTACK_HIT, a shake, back to the stance
    c = crouch
    crouched = {'by': 0.16 * c, 'bz': -0.14 * c, 'pitch': -5, 's2': -4, 'neck': -14, 'head': -10, 'jaw': 0.35 * jaw_open,
                'tail': 14, 'tz0': 6}
    spring = {'by': -0.32 * c, 'bz': 0.05 * c, 'pitch': 5, 's2': 3, 'neck': 8, 'head': 6, 'jaw': jaw_open, 'tail': -4,
              **legs_of(('FL', 'FR'), dy=-0.30 * c, dz=0.14, foot=35, toe=20), **legs_of(('HL', 'HR'), dy=-0.06 * c)}
    bite = {'by': -0.42 * c, 'bz': -0.05 * c, 'pitch': 8, 's2': 6, 'neck': 16, 'head': 20, 'jaw': 0, 'tail': 2,
            **legs_of(('FL', 'FR'), dy=-0.38 * c), **legs_of(('HL', 'HR'), dy=-0.10 * c)}
    shake_l = {**bite, 'headz': 12, 'heady': 10, 'jaw': 4, 'neckz': 4}
    shake_r = {**bite, 'headz': -10, 'heady': -8, 'jaw': 4, 'neckz': -4}
    back = {'by': -0.18 * c, 'bz': 0.0, 'pitch': 2, 'neck': 4, 'head': 4, 'jaw': 6,
            **legs_of(('FL', 'FR'), dy=-0.16 * c, dz=0.10, foot=25, toe=15), **legs_of(('HL', 'HR'), dy=-0.04 * c, dz=0.06)}
    akeys = [(0, {}), (7, crouched), (9, crouched), (11, spring), (ATTACK_HIT, bite), (17, shake_l), (20, shake_r),
             (24, back), (30, {})]
    clip('attack', 30, lambda f: blend(akeys, f))

    # ---- hit: knocked back, head thrown up, recovers
    hkeys = [(0, {}), (3, {'by': 0.12, 'bz': 0.03, 'pitch': -8, 'roll': 6, 'yaw': -6, 's2': -6, 'neck': -10, 'head': -18,
                          'headz': 8, 'jaw': 25, 'tail': 20}),
             (6, {'by': 0.08, 'pitch': -3, 'roll': 2, 'head': 6, 'jaw': 10, 'tail': 10}), (13, {})]
    clip('hit', 13, lambda f: blend(hkeys, f))

    # ---- death: recoil, the legs give way, it rolls onto its left flank and lies still, legs out
    def death_keys(drop):
        recoil = {'by': 0.10, 'bz': 0.04, 'pitch': -10, 'roll': 4, 'neck': -12, 'head': -28, 'jaw': 0.8 * jaw_open, 'tail': 25}
        buckle = {'by': 0.06, 'bz': -0.16, 'pitch': 4, 'roll': 14, 'neck': 6, 'head': -4, 'jaw': 20, 'tail': 6,
                  **legs_all(w=0.35, bdz=0.10)}
        falling = {'by': 0.04, 'bz': -0.2 * drop, 'roll': 60, 'neck': 8, 'head': 6, 'headz': 8, 'jaw': 22,
                   **legs_all(w=0.85, bdz=0.20, foot=20), **legs_of(('FL', 'HL'), bdx=-0.15)}
        down = {'by': 0.02, 'bz': -drop, 'roll': 88, 'neck': 10, 'head': 12, 'headz': 18, 'jaw': 26, 'tail': -2,
                **{'tz%d' % i: -6 for i in range(nt)}, **legs_all(w=1, bdz=0.22, foot=25, toe=10),
                **legs_of(('FL', 'HL'), bdx=-0.05)}
        bounce = {**down, 'bz': -drop + 0.05, 'roll': 82, 'head': 4, 'headz': 8}
        return [(0, {}), (4, recoil), (11, buckle), (19, falling), (24, down), (27, bounce), (31, down), (36, down)]
    drop = cfg.get('drop', 0.55)
    act = clip('death', 36, lambda f: blend(death_keys(drop), f))
    if floor_z:  # land the flank exactly on the floor: one correction, the final pose is rigid
        z = floor_z(act, 36)
        for tr in list(rig.animation_data.nla_tracks):
            if tr.name == 'death': rig.animation_data.nla_tracks.remove(tr)
        bpy.data.actions.remove(act)
        drop += z / U
        clip('death', 36, lambda f: blend(death_keys(drop), f))
        print('death drop %.3f U (floor was %.3f)' % (drop, z))
    if cfg.get('companion'): companion_clips(clip, body, cfg, nt)
    return clips


# ------------------------------------------------------------------ companion clips (js/companion.js)
# Pets need no attack, hit or death but a few endearing idles for when the hero stands still: they sit, lie
# down, tilt the head, bow to play, stretch and yawn; the wolf howls, the cat grooms. All keyed in the same
# pose language as above. `sit`, `lie` and `wag` loop; the rest play once and blend back to idle or sit.
def companion_clips(clip, body, cfg, nt):
    U = body.U
    hock = {k: body.leg[k]['ankle'].z / U for k in ('HL', 'HR')}
    sk = cfg.get('sit', {})

    def wagging(p, f, amp=22, rate=4, lift=24):
        p['tail'] = p.get('tail', 0) + lift
        for i in range(nt): p['tz%d' % i] = amp * math.sin(2 * math.pi * rate * f / 30 - 0.6 * i)
        return p

    def sitpose():
        p = {'pitch': sk.get('pitch', -34), 'bz': sk.get('bz', -0.40), 'by': sk.get('by', 0.10), 's1': -4, 's2': -6,
             'neck': sk.get('neck', 20), 'head': sk.get('head', 16), 'tail': sk.get('tail', 34),
             **legs_of(('FL', 'FR'), dy=sk.get('fdy', 0.16)),
             **{f'{k}_dz': -hock[k] for k in ('HL', 'HR')}, **legs_of(('HL', 'HR'), dy=sk.get('hdy', 0.02), low=1,
                                                                         foot=sk.get('hfoot', -62), toe=10)}
        for i in range(nt): p['tz%d' % i] = 18 + 6 * i     # the tail curls round the haunch
        return p
    SIT = sitpose()

    def breathe(p, f, n=60, depth=1.0):
        tw = 2 * math.pi * f / n
        p = dict(p)
        p['s1'] = p.get('s1', 0) + 1.5 * depth * math.sin(2 * tw)
        p['bz'] = p.get('bz', 0) + 0.008 * depth * math.sin(2 * tw)
        return p

    # sit (2 s loop): breathing, a slow look around, the tail tip sweeps the floor
    def sit(f):
        tw = 2 * math.pi * f / 60
        p = breathe(SIT, f)
        p['headz'] = 12 * math.sin(tw); p['heady'] = 5 * math.sin(tw)
        for i in range(nt): p['tz%d' % i] = SIT['tz%d' % i] + (8 * math.sin(tw * 2 - i) if i >= nt - 2 else 0)
        return p
    clip('sit', 60, sit)

    # lie (3 s loop): down on the belly, front paws stretched out, head up, slow breath, the tail flicks
    LIE = {'bz': -(1 - cfg.get('lie_z', 0.42)), 'by': 0.02, 'pitch': 2, 'neck': 10, 'head': 4, 'tail': 10,
           **legs_of(('FL', 'FR'), dy=-0.34, w=0.0), **legs_all(low=1),
           **{f'{k}_dz': -hock[k] for k in ('HL', 'HR')}, **legs_of(('HL', 'HR'), dy=0.12, foot=-70),
           **legs_of(('FL', 'FR'), foot=-60, toe=-10)}
    for i in range(nt): LIE['tz%d' % i] = 14 + 4 * i

    def lie(f):
        tw = 2 * math.pi * f / 90
        p = breathe(LIE, f, 90, 1.6)
        p['headz'] = 8 * math.sin(tw); p['heady'] = -6 * math.sin(tw)
        flick = math.sin(math.pi * (f - 55) / 20) if 55 < f < 75 else 0
        p['tz%d' % (nt - 1)] = LIE['tz%d' % (nt - 1)] + 30 * flick
        return p
    clip('lie', 90, lie)

    # tilt (2 s): the curious head tilt, one way, a pause, the other way
    TL = {'heady': 26, 'headz': 6, 'neck': 6, 'head': -4}
    TR = {'heady': -26, 'headz': -6, 'neck': 6, 'head': -4}
    tk = [(0, {}), (8, TL), (24, TL), (32, TR), (48, TR), (60, {})]
    clip('tilt', 60, lambda f: wagging(blend(tk, f), f, amp=10, rate=2, lift=8))

    # wag (1 s loop): standing happy, tail up and going, a little wiggle of the hips
    def wag(f):
        tw = 2 * math.pi * f / 30
        p = {'yaw': 4 * math.sin(2 * tw), 's1z': -3 * math.sin(2 * tw), 'neck': -6, 'head': -6, 'jaw': 10 * (0.5 + 0.5 * math.sin(4 * tw)),
             'headz': 4 * math.sin(tw)}
        return wagging(p, f, amp=26, rate=2, lift=30)
    clip('wag', 30, wag)

    # bow (2 s): the play bow, chest down, rump up, front paws out, tail wagging, two little bounces
    BOW = {'pitch': 22, 'bz': -0.16, 'by': -0.10, 's2': 6, 'neck': -24, 'head': -16, 'jaw': 14,
           **legs_of(('FL', 'FR'), dy=-0.34, low=1, foot=-55), **legs_of(('HL', 'HR'), dy=0.02)}
    UP = {**BOW, 'bz': -0.08, 'pitch': 16}
    bk = [(0, {}), (12, BOW), (20, UP), (26, BOW), (34, UP), (40, BOW), (48, BOW), (60, {})]
    clip('bow', 60, lambda f: wagging(blend(bk, f), f, amp=26, rate=2.5, lift=36))

    # stretch (2.5 s): reach far forward and down, a big yawn, a shake of the head, back up
    ST = {'pitch': 18, 'bz': -0.12, 'by': 0.08, 's2': 8, 'neck': -10, 'head': -12, 'tail': 30,
          **legs_of(('FL', 'FR'), dy=-0.42, low=1, foot=-60, toe=-10), **legs_of(('HL', 'HR'), dy=0.04)}
    YAWN = {**ST, 'neck': -26, 'head': -34, 'jaw': cfg.get('jaw', 40) * 1.2}
    sk_ = [(0, {}), (16, ST), (28, YAWN), (44, YAWN), (52, ST), (58, {'headz': 14, 'heady': 18}), (62, {'headz': -14, 'heady': -18}),
           (66, {'headz': 8, 'heady': 10}), (75, {})]
    clip('stretch', 75, lambda f: blend(sk_, f))

    if cfg.get('howl'):
        # howl (3 s, from sit): the head goes up, the jaw opens, held, a little waver, back down
        H = {**SIT, 'neck': -30, 'head': -24, 'jaw': 22}
        Hw = {**H, 'jaw': 30, 'head': -28}
        hk = [(0, SIT), (14, H), (30, Hw), (50, H), (66, Hw), (78, SIT), (90, SIT)]
        clip('howl', 90, lambda f: dict(blend(hk, f), headz=3 * math.sin(f * 0.9)))
    if cfg.get('groom'):
        # groom (3 s, from sit): a front paw comes up to the mouth, the head licks it, then wipes over the face
        PAW = {**SIT, 'neck': 30, 'head': 20, 'headz': 18, 'heady': 10,
               'FL_w': 1, 'FL_bdx': 0.02, 'FL_bdy': -0.30, 'FL_bdz': 0.45, 'FL_foot': 60, 'FL_low': 1}
        LICK = {**PAW, 'jaw': 14, 'head': 28}
        WIPE = {**PAW, 'FL_bdz': 0.62, 'FL_bdy': -0.38, 'head': 10, 'headz': 26}
        gk = [(0, SIT), (12, PAW), (18, LICK), (24, PAW), (30, LICK), (36, PAW), (42, LICK), (52, WIPE), (60, PAW), (66, WIPE),
              (78, SIT), (90, SIT)]
        clip('groom', 90, lambda f: blend(gk, f))
