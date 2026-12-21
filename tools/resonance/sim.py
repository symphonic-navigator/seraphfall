"""Resonance strength Monte Carlo: best own-path amulet + 2 rings a Hunter wears at the end of each depth 1-24."""
import json, random, math
ITEMS = [42, 51, 72, 71, 84, 87, 101, 43]   # Hunter items per depth (tools/balance eight-levels report)
COUNT = [1.0, 1.2, 1.4]                       # DIFFICULTIES.count (more foes -> more drops, approx.)
OWN = 0.55 + 0.45 / 3                         # rollLoot school(): own path share
P_RING, P_AMU = 0.11, 0.06                    # rollLoot shares
ELITE_SHARE = 0.2                             # drops at il+1 (elites, secret rooms) - assumption
import sys
LO, HI = float(sys.argv[1]), float(sys.argv[2])
def pois(l, r):
    L, k, p = math.exp(-l), 0, 1.0
    while True:
        p *= r.random()
        if p <= L: return k
        k += 1
def ring(il, r): return round((6 + 2.5 * il) * r.uniform(LO, HI))
def amu(il, r): return round((10 + 4 * il) * r.uniform(LO, HI))
def run(r):
    rings, a, out = [], None, []
    for d in range(1, 25):
        tier, L = (d - 1) // 8, (d - 1) % 8
        n = ITEMS[L] * COUNT[tier]
        for _ in range(pois(n * P_RING * OWN, r)):
            il = d + (1 if r.random() < ELITE_SHARE else 0)
            rings = sorted(rings + [ring(il, r)], reverse=True)[:2]
        for _ in range(pois(n * P_AMU * OWN, r)):
            il = d + (1 if r.random() < ELITE_SHARE else 0)
            a = max(a or 0, amu(il, r))
        out.append(sum(rings) + a if (a and len(rings) == 2) else None)
    return out
r = random.Random(7); N = 20000
runs = [run(r) for _ in range(N)]
res = []
for d in range(24):
    v = sorted(x[d] for x in runs if x[d] is not None)
    q = lambda p: v[min(len(v) - 1, int(p * len(v)))]
    res.append({"d": d + 1, "resonant": round(len(v) / N, 3), "p10": q(.1), "p25": q(.25), "p50": q(.5), "p75": q(.75), "p90": q(.9), "p99": q(.99),
                "max": round((6 + 2.5 * (d + 2)) * HI) * 2 + round((10 + 4 * (d + 2)) * HI)})
json.dump(res, open(sys.argv[3], "w"))
for x in res: print(x)
