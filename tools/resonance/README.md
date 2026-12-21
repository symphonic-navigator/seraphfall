# Resonance strength simulator

Monte Carlo of the Resonance strength a Hunter can find over all 24 depths (Normal 1-8, Nightmare 9-16,
Judgement 17-24): the summed power of the best own-path amulet and two rings worn at the end of each depth.
It produced `RES_STRENGTH` in `js/resonance.js` (ADR 0076).

    uv run --no-project python tools/resonance/sim.py 0.85 1.15 out.json   # jewel roll range, output file

Inputs: items per depth from the balance simulator (tools/balance, Hunter), foe count of Nightmare (1.2) and
Judgement (1.4), rollLoot shares (rings 11 %, amulets 6 %, 70 % own path), makeJewel power formulas, 20 % of
drops one item level higher (elites, secret rooms; assumed). Output per depth: share with a full set and the
p10/p25/p50/p75/p90/p99 strength plus the best possible.
