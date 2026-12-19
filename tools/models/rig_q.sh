#!/usr/bin/env bash
# Usage: tools/models/rig_q.sh <tripo.glb> <rig.json> [texture_size]
# rig.sh for four-legged monsters: rig + animate in Blender (rig_quadruped.py, anims_quadruped.py),
# pack it for the game, render a clip sheet.
#   assets/models/<name>.{glb,json}       the skinned model with its clips (name from rig.json)
#   /tmp/rig-<name>/sheet.png             idle / walk / attack / hit / death, 7 frames each
#   /tmp/rig-<name>/<name>.blend          for hand-tuning; quad_check.py measures stretch on it
set -euo pipefail
src="$1"; cfg="$2"; size="${3:-1024}"
here="$(cd "$(dirname "$0")" && pwd)"
name="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['name'])" "$cfg")"
work="/tmp/rig-$name"; mkdir -p "$work"
blender -b -P "$here/rig_quadruped.py" -- "$src" "$cfg" "$work/$name.glb" --blend "$work/$name.blend" 2>&1 \
  | grep -E "rigid|proxy|unweighted|leak|clips|floor|drop|Error|error" || true
"$here/pack.sh" "$work/$name.glb" "$name" "$size"
rm -rf "$work/frames"
blender -b -P "$here/preview_quad.py" -- "$here/../../assets/models/$name.glb" "$work/frames" 7 >/dev/null 2>&1
for c in idle walk attack hit death; do ls "$work"/frames/${c}_*.png; done > "$work/frames.txt"
ffmpeg -loglevel error -y -f concat -safe 0 -i <(sed "s|^|file '|; s|$|'|" "$work/frames.txt") \
  -vf "tile=7x5" -frames:v 1 "$work/sheet.png" 2>/dev/null || echo "(ffmpeg tile failed; frames are in $work/frames)"
echo "clip sheet: $work/sheet.png   blend: $work/$name.blend"
