#!/usr/bin/env python3
"""Which gems does a Hunter carry into each Nightmare depth (or Judgement: --tier 2)? (nine sockets, five colours)

Starts where Normal ends (all sockets at IV) and plays the eight Nightmare depths with the drops the balance simulator
measured (drops-nightmare.json, times the pack size). Mother Wenna fuses up to V on Nightmare. Half of the dust goes to
other things (refining a legendary gem, gambling) with --share 0.5. Tier V needs 3 x IV and 900 dust, IV 3 x III and 340.

Judgement starts with V in every socket and fuses up to VI: 3 x V and 2400 dust.

Usage: uv run tools/curve/gemset_nm.py [--tier 2] [--runs 4000] [--precision 0.8] [--share 0.7]
"""
import argparse
import json
import random
from collections import Counter
from pathlib import Path

from gemset import COLOURS, FUSE, GEM_DUST, poisson

SOCKETS = {"sapphire": 1, "emerald": 2, "ruby": 2, "topaz": 1, "amethyst": 3}
PACK = [1.60, 1.50, 1.45, 1.45, 1.45, 1.45, 1.45, 1.50]  # DEPTH_TUNE pk of Nightmare
PACK_J = [1.30] * 7 + [1.35]  # and of Judgement


def run(drops, precision, share, rng, top=5, pack=PACK):
    bag, dust, snaps = Counter(), 0.0, []
    for c, n in SOCKETS.items():
        bag[(c, top - 1)] = n

    def full(c, tier):
        return sum(bag[(c, u)] for u in range(tier, 7)) >= SOCKETS[c]

    def best():
        out = []
        for c, n in SOCKETS.items():
            ts = sorted((t for (cc, t), k in bag.items() if cc == c for _ in range(k)), reverse=True)[:n]
            out += ts + [0] * (n - len(ts))
        return sorted(out, reverse=True)

    for depth in range(1, 9):
        snaps.append(best())
        d, pk = drops[str(depth)], pack[depth - 1]
        for _half in (1, 2):
            dust += d["dustItems"] * pk / 2 * share
            for t, mean in d["gems"].items():
                for _ in range(poisson(mean * pk / 2, rng) if mean else 0):
                    c = rng.choice(COLOURS)
                    # small gems and gems of a finished colour are worth more as dust
                    if rng.random() <= precision and int(t) >= 3 and not full(c, top):
                        bag[(c, int(t))] += 1
                    else:
                        dust += GEM_DUST[int(t)] * share
            while True:
                step = next(((c, t) for t in range(top - 1, 2, -1) for c in SOCKETS
                             if not full(c, top) and bag[(c, t)] >= 3 and dust >= FUSE[t]), None)
                if not step:
                    break
                c, t = step
                bag[(c, t)] -= 3
                dust -= FUSE[t]
                if rng.random() <= precision or t >= 4:
                    bag[(c, t + 1)] += 1
    snaps.append(best())
    return snaps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=4000)
    ap.add_argument("--precision", type=float, default=0.8)
    ap.add_argument("--share", type=float, default=0.7)
    ap.add_argument("--tier", type=int, default=1)
    a = ap.parse_args()
    top, pack, name = (6, PACK_J, "drops-judgement.json") if a.tier == 2 else (5, PACK, "drops-nightmare.json")
    drops, rng = json.loads((Path(__file__).parent / name).read_text()), random.Random(1)
    runs = [run(drops, a.precision, a.share, rng, top, pack) for _ in range(a.runs)]
    for i in range(9):
        vs = [r[i] for r in runs]
        med = [sorted(v[k] for v in vs)[len(vs) // 2] for k in range(9)]
        print(f"{'after 8' if i == 8 else f'depth {i + 1} on arrival'}: {med}  sockets at {'VI' if top == 6 else 'V'} {sum(sum(t >= top for t in v) for v in vs) / len(vs):.1f}")


if __name__ == "__main__":
    main()
