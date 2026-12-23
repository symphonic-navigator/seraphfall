#!/usr/bin/env python3
"""When does a Hunter have tier IV gems in all NINE sockets? (ADR 0093, update for depths 6-8)

gemset.py covers the six weapon and armor sockets and three colours. A real hero also fills the rings and the amulet
(three sockets once Resonance is complete), and Chris wears all five colours. This model uses the same drops, dust and
fusion costs, keeps only what his sockets still need, sacrifices the rest and does not gamble while a socket can still
improve. Tier IV can be fused as soon as depth 7 has been reached, so it also looks inside depth 7.

Usage: uv run tools/curve/gemset9.py [--runs 4000] [--precision 0.8]
"""
import argparse
import json
import random
from collections import Counter
from pathlib import Path

from gemset import COLOURS, FUSE, GEM_DUST, HERE, fuse_cap, poisson

SOCKETS = {"sapphire": 1, "emerald": 2, "ruby": 2, "topaz": 1, "amethyst": 3}  # what Chris wore on depth 5


def best(bag):
    out = []
    for c, n in SOCKETS.items():
        ts = sorted((t for (cc, t), k in bag.items() if cc == c for _ in range(k)), reverse=True)[:n]
        out += ts + [0] * (n - len(ts))
    return sorted(out, reverse=True)


def town(bag, dust, cap, precision, rng, depth):
    def full(c, tier):  # are all sockets of this colour at `tier` or better?
        return sum(bag[(c, u)] for u in range(tier, 7)) >= SOCKETS[c]

    while True:
        # small gems are worth more as dust once every socket of their colour holds a III (then the III -> IV step is
        # what the dust is for), and nothing of a colour is needed once its sockets are at the cap
        for c in SOCKETS:
            for t in range(1, 4):
                if (t == 1 and full(c, 3)) or (cap == 4 and full(c, 4)) or (t == 2 and depth >= 7 and full(c, 3)):
                    dust += bag[(c, t)] * GEM_DUST[t]
                    bag[(c, t)] = 0
        # the highest step first
        step = next(((c, t) for t in range(cap - 1, 0, -1) for c in sorted(SOCKETS, key=lambda c: -SOCKETS[c])
                     if bag[(c, t)] >= 3 and dust >= FUSE[t] and not full(c, cap)), None)
        if not step:
            return dust
        c, t = step
        bag[(c, t)] -= 3
        dust -= FUSE[t]
        if rng.random() <= precision:
            bag[(c, t + 1)] += 1


def run(drops, precision, rng):
    bag, dust, snaps = Counter(), 0.0, {}

    def loot(depth, share):
        nonlocal dust
        d = drops[str(depth)]
        dust += d["dustItems"] * share
        for t, mean in d["gems"].items():
            for _ in range(poisson(mean * share, rng)):
                c = rng.choice(COLOURS)
                if rng.random() <= precision:
                    bag[(c, int(t))] += 1
                else:
                    dust += GEM_DUST[int(t)]

    for depth in range(1, 9):
        if depth == 7:
            snaps["7 on arrival"] = best(bag)
            dust = town(bag, dust, 4, precision, rng, depth)
            snaps["7 after the first town visit"] = best(bag)
        else:
            snaps[f"{depth} on arrival"] = best(bag)
        for half in (1, 2):
            loot(depth, 0.5)
            dust = town(bag, dust, fuse_cap(depth), precision, rng, depth)
            if depth >= 7 and half == 1:
                snaps[f"{depth} halfway"] = best(bag)
    snaps["8 done"] = best(bag)
    return snaps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=4000)
    ap.add_argument("--precision", type=float, default=0.8)
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    drops, rng, acc = json.loads((Path(HERE) / "drops.json").read_text()), random.Random(a.seed), {}
    for _ in range(a.runs):
        for k, v in run(drops, a.precision, rng).items():
            acc.setdefault(k, []).append(v)
    print(f"precision {a.precision}, {a.runs} runs: median tier per socket, sockets at IV, runs with all nine at IV")
    for k, vs in acc.items():
        med = [sorted(v[i] for v in vs)[len(vs) // 2] for i in range(9)]
        print(f"depth {k:30s} {med}  {sum(sum(t >= 4 for t in v) for v in vs) / len(vs):.1f}  {sum(min(v) >= 4 for v in vs) / len(vs):.0%}")


if __name__ == "__main__":
    main()
