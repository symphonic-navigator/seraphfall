#!/usr/bin/env python3
"""Puts the difficulty curve (ADR 0067) into js/trialmul.js and js/trial.js of a checkout: DEPTH_CURVE + proposedFor,
trial defaults from it, a "Curve proposal" button, TRIAL.gems (80 % gem set) in defaultSet.
Idempotent; the curve values come from tools/curve/curve.json. Usage: python3 tools/curve/apply_ui.py [root]"""
import json
import re
import sys
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2])
curve = json.loads((Path(__file__).parent / "curve.json").read_text())


def fmt(m):
    keys = ["nd", "nh", "ed", "eh", "ud", "uh", "pk"]
    return "{ " + ", ".join(f"{k}: {m[k]:.2f}" for k in keys if k in m) + " }"


DEPTHS = sorted(curve["depths"].items(), key=lambda x: int(x[0]))
rows = "\n".join(f"    {d}: {fmt(v['m'])}, // {v['note']}" for d, v in DEPTHS)
ship_rows = "".join(f"    {d}: {fmt(v['ship'])}, // ADR 0067 curve, shipped for testing 2026-12-21\n" for d, v in DEPTHS)

# ---------------------------------------------------------------- trialmul.js
p = root / "js/trialmul.js"
s = p.read_text()
s = re.sub(r"\n// The difficulty curve \(ADR 0067.*?export const curveFor = .*?\n", "\n", s, flags=re.S)
# the shipped rows: depths 4-8 go into DEPTH_TUNE (Chris 2026-12-20 22:55 Vienna: "nimm das gleich ins Spiel rein",
# rather a bit harder than too easy)
s = re.sub(r"^    \d: \{[^\n]*// ADR 0067 curve[^\n]*\n", "", s, flags=re.M)
d3 = re.search(r"^    3: \{ nd:[^\n]*\n", s, flags=re.M)
assert d3, "DEPTH_TUNE depth 3 row not found"
s = s[: d3.end()] + ship_rows + s[d3.end():]
m = re.search(r"^export const shipFor = .*$", s, flags=re.M)
assert m, "shipFor not found"
block = f"""
// The difficulty curve (ADR 0067, 2026-12-21): the Normal depths 4-8 derived from the approved depths 1-3 with Balancing
// Lab simulations (tools/curve). Chris' goals: trash dies faster with every depth (the Rambo feeling back in hell), an
// elite fight lasts about as long as on depths 1-3, a hit hurts as much as on depth 3; Hunter with a fairly good gem
// set (80 % right keep / fuse calls, TRIAL.gems in trial.js). These are the raw fitted values; DEPTH_TUNE ships them
// a little harder (life and damage x HARDER in tools/curve/finish.mjs) for Chris' first test. "Curve proposal" in the
// Depth Trials panel resets a depth to these raw values.
export const DEPTH_CURVE = {{
  0: {{
{rows}
  }},
}};
// what a trial starts from: the shipped tuning where a depth has one, else the curve's proposal
export const proposedFor = (tier, depth) => (DEPTH_TUNE[tier]?.[depth] ? shipFor(tier, depth) : {{ ...shipFor(tier, depth), ...(DEPTH_CURVE[tier]?.[depth] || {{}}) }});
export const curveFor = (tier, depth) => DEPTH_CURVE[tier]?.[depth] || null;
"""
s = s[: m.end()] + "\n" + block.rstrip("\n") + s[m.end():]
p.write_text(s)

# ---------------------------------------------------------------- trial.js
p = root / "js/trial.js"
s = p.read_text()
s = re.sub(r"import \{ TM, trialFitHp, shipFor(?:, proposedFor, curveFor)? \} from './trialmul.js';",
           "import { TM, trialFitHp, shipFor, proposedFor, curveFor } from './trialmul.js';", s)
s = re.sub(r"// a depth's trial values: what Chris set, else what the game ships for it \(DEPTH_TUNE\), else 1\n"
           r"export function multsFor\(tier, depth\) \{ return \{ \.\.\.ONE\(\), \.\.\.shipFor\(tier, depth\), ",
           "// a depth's trial values: what Chris set, else what the game ships for it (DEPTH_TUNE), else the difficulty\n"
           "// curve's proposal (DEPTH_CURVE, ADR 0067), else 1\n"
           "export function multsFor(tier, depth) { return { ...ONE(), ...proposedFor(tier, depth), ", s)
assert "...proposedFor(tier, depth)" in s, "multsFor not patched"
btn = """<button data-act="reset" title="the values the game ships for this depth">As shipped</button>"""
add = """${curveFor(tier, depth) ? `<button data-act="curve" title="the difficulty curve's proposal for this depth (ADR 0067)">Curve proposal</button>` : ''}"""
if add not in s:
    assert btn in s
    s = s.replace(btn, btn + add, 1)
case = re.search(r"^    case 'reset': .*$", s, flags=re.M)
assert case
curve_case = "    case 'curve': { const tt = ui.view === 'setup' ? s : T; if (tt) setMults(tt.tier, tt.depth, { ...ONE(), ...shipFor(tt.tier, tt.depth), ...(curveFor(tt.tier, tt.depth) || {}) }); break; }"
if curve_case not in s:
    s = s[: case.end()] + "\n" + curve_case + s[case.end():]
gems = """  // Gem tiers per socket a fairly good player carries into each Normal depth (index = depth - 1; 0 = empty socket):
  // tools/curve/gemset.py (ADR 0067), the median of 20,000 simulated runs where the player keeps the gear
  // simulator's colours and gets 80 % of the keep / sacrifice / fuse calls right, fusing by the Rule of Three up to
  // the altar's cap (II on depths 1-2, III on 3-6, IV on 7-8). The colours still come from the gear simulator.
  gems: [
    null,
    { main: [2], off: [2, 1], armor: [2, 1, 0] },
    { main: [2], off: [2, 2], armor: [2, 2, 1] },
    { main: [3], off: [3, 2], armor: [3, 2, 1] },
    { main: [3], off: [3, 3], armor: [3, 3, 2] },
    { main: [3], off: [3, 3], armor: [3, 3, 3] },
    { main: [3], off: [3, 3], armor: [3, 3, 3] },
    { main: [4], off: [4, 4], armor: [4, 4, 4] },
  ],
"""
if "  gems: [\n    null," not in s:
    anchor = re.search(r"^  picks: \{ sword: .*\},\n", s, flags=re.M)
    assert anchor
    s = s[: anchor.end()] + gems + s[anchor.end():]
old_fill = "  const fill = (n, c) => (c ? Array.from({ length: n }, () => ({ c, t })) : []);\n  ch.gear.main.gems = fill(1, best.main); ch.gear.off.gems = fill(2, best.off); ch.gear.armor.gems = fill(3, best.armor);"
new_fill = """  // tiers: the 80 % gem model on Normal (TRIAL.gems), else the best tier the depth before drops, in every socket
  const tiers = tier === 0 ? TRIAL.gems[depth - 1] : null;
  const fill = (g, n, c) => (c ? Array.from({ length: n }, (_, i) => ({ c, t: tiers ? tiers[g][i] : t })).filter((x) => x.t > 0) : []);
  ch.gear.main.gems = fill('main', 1, best.main); ch.gear.off.gems = fill('off', 2, best.off); ch.gear.armor.gems = fill('armor', 3, best.armor);"""
if new_fill not in s:
    assert old_fill in s, "defaultSet fill not found"
    s = s.replace(old_fill, new_fill, 1)
s = s.replace("  ch.from = `Default for depth ${depth}: end of depth ${depth - 1}`;",
              "  ch.from = `Default for depth ${depth}: end of depth ${depth - 1}${tiers ? ', 80 % gem set' : ''}`;", 1)
p.write_text(s)
print("patched", root)

# the trial knobs must reach the curve's values (elite life x6.75 on depth 8)
p = root / "js/trial.js"
s = p.read_text()
s = s.replace("  min: 0.25, max: 6,             // multiplier range", "  min: 0.25, max: 10,            // multiplier range (ADR 0067: the curve's elite life reaches x6.75)", 1)
p.write_text(s)
