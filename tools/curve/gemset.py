#!/usr/bin/env python3
"""Gem economy model for the difficulty curve (ADR 0067): which gems a fairly good Hunter carries into each depth.

Monte Carlo over whole Normal runs. Per depth, gems drop as the balance simulator measured them
(tools/balance, Hunter, average skill, thorough route: drops.json = mean gems per tier, dust from items),
in one of the five colours at random. In town at the end of each depth the player

  * keeps the colours the gear simulator calls best for the Hunter (bow: sapphire, quiver: topaz,
    armor: ruby; trial.js defaultSet) and sacrifices the other two colours for dust,
  * fuses three of a kind into the next tier (Rule of Three, TOWN.fuse costs, capped at altarGemCap:
    tier II on depths 1-2, III on 3-6, IV on 7-8), lowest tier first, while the dust lasts,
  * spends dust beyond a reserve on the Grand offering (rollGambleTier odds),
  * sockets the best gem of the right colour in every socket.

"80 % precision" (Chris, 2026-12-20): every keep/sacrifice and every fusion decision is right with p = 0.8.
A wrong keep sacrifices a gem of a kept colour; a wrong fusion burns its dust and three gems for a gem
nobody sockets (the wrong colour). Legendary gems are left out (about 0.25 per depth, not plannable).

Usage: uv run tools/curve/gemset.py [--runs 20000] [--precision 0.8]
Prints, per depth, the tier in each socket at the START of that depth (= end of the depth before).
"""
import argparse
import json
import random
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
COLOURS = ["ruby", "emerald", "topaz", "amethyst", "sapphire"]
WANT = {"main": ("sapphire", 1), "off": ("topaz", 2), "armor": ("ruby", 3)}  # gearsim's pick per socket group
KEEP = {c for c, _ in WANT.values()}
FUSE = [0, 30, 130, 340, 900, 2400]  # data.js TOWN.fuse: cost of fusing three of tier t into t+1
GEM_DUST = [0, 12, 30, 70, 160, 360, 800]  # TOWN.dust.gem
GRAND = 260  # Grand offering
RESERVE = 400  # dust kept for fusions before gambling


def drop_tier(depth):  # dropTierFor(lootLevel) on Normal
    return 1 if depth <= 2 else 2 if depth <= 6 else 3


def fuse_cap(depth):  # altarGemCap(deepest) = min(4, top + 1)
    return min(4, drop_tier(depth) + 1)


def gamble_tier(depth, rng):  # rollGambleTier with the Grand offering (cap 5 %, top 75 %)
    r, top = rng.random(), drop_tier(depth)
    if r < 0.05:
        return fuse_cap(depth)
    if r < 0.80:
        return top
    return max(1, top - 1)


def poisson(lam, rng):
    # Knuth; lam is small (< 40)
    import math
    L, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= L:
            return k
        k += 1


def run(drops, precision, rng):
    bag = Counter()  # (colour, tier) -> count, socketed gems included
    dust = 0.0
    starts = {}
    for depth in range(1, 9):
        # what the hero carries into this depth: the best kept gems in their sockets
        starts[depth] = socket(bag)
        d = drops[str(depth)]
        dust += d["dustItems"]
        for t_str, mean in d["gems"].items():
            for _ in range(poisson(mean, rng)):
                c = rng.choice(COLOURS)
                right = c in KEEP
                if rng.random() > precision:
                    right = not right  # a wrong call: keeps junk or sacrifices a good one
                if right and c in KEEP:
                    bag[(c, int(t_str))] += 1
                else:
                    dust += GEM_DUST[int(t_str)]
        # town at the end of the depth: fuse lowest tier first, then gamble the surplus
        cap = fuse_cap(depth)
        changed = True
        while changed:
            changed = False
            for t in range(1, cap):
                for c in sorted(KEEP, key=lambda c: -need(c)):  # the colour with most sockets first
                    while bag[(c, t)] >= 3 + reserved(bag, c, t) and dust >= FUSE[t]:
                        bag[(c, t)] -= 3
                        dust -= FUSE[t]
                        if rng.random() <= precision:
                            bag[(c, t + 1)] += 1
                        changed = True
        while dust >= GRAND + RESERVE:
            dust -= GRAND
            c, t = rng.choice(COLOURS), gamble_tier(depth, rng)
            if c in KEEP:
                bag[(c, t)] += 1
            else:
                dust += GEM_DUST[t]
    starts[9] = socket(bag)
    return starts


def need(c):
    return sum(n for (cc, n) in WANT.values() if cc == c)


def reserved(bag, c, t):
    """Gems of tier t a player keeps out of the fusion: none. One gem of the next tier is worth more than three of
    this one in the sockets (tier scales the stats linearly), so fusing every full stack is the right call."""
    return 0


def socket(bag):
    out = {}
    for g, (c, n) in WANT.items():
        tiers = sorted((t for (cc, t), k in bag.items() if cc == c for _ in range(k)), reverse=True)[:n]
        out[g] = tiers + [0] * (n - len(tiers))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=20000)
    ap.add_argument("--precision", type=float, default=0.8)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", default=str(HERE / "gemset.json"))
    a = ap.parse_args()
    drops = json.loads((HERE / "drops.json").read_text())
    rng = random.Random(a.seed)
    acc = {d: {g: [Counter() for _ in range(n)] for g, (_, n) in WANT.items()} for d in range(1, 10)}
    for _ in range(a.runs):
        s = run(drops, a.precision, rng)
        for d, socks in s.items():
            for g, tiers in socks.items():
                for i, t in enumerate(tiers):
                    acc[d][g][i][t] += 1
    result = {}
    for d in range(1, 10):
        row = {}
        for g, slots in acc[d].items():
            row[g] = []
            for cnt in slots:
                tot = sum(cnt.values())
                mean = sum(t * k for t, k in cnt.items()) / tot
                med = sorted(cnt.elements())[tot // 2]
                row[g].append({"median": med, "mean": round(mean, 2), "dist": {t: round(k / tot, 3) for t, k in sorted(cnt.items())}})
        result[d] = row
        label = "start of depth" if d <= 8 else "after depth 8"
        print(f"{label} {d if d <= 8 else ''}: " + "  ".join(
            f"{g}({WANT[g][0]}) " + ",".join(f"{x['median']}~{x['mean']}" for x in row[g]) for g in WANT))
    Path(a.out).write_text(json.dumps({"precision": a.precision, "runs": a.runs, "want": WANT, "depths": result}, indent=1))


if __name__ == "__main__":
    main()
