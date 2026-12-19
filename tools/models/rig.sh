#!/usr/bin/env bash
# Usage: tools/models/rig.sh <tripo.glb> <rig.json> [texture_size]
# Rig + animate a generated humanoid in Blender/Rigify, pack it for the game, render a clip sheet.
#   assets/models/<name>.{glb,json}       the skinned model with its clips (name from rig.json)
#   /tmp/rig-<name>/sheet.png             idle / walk / attack / hit / death, 7 frames each
set -euo pipefail
src="$1"; cfg="$2"; size="${3:-1024}"
here="$(cd "$(dirname "$0")" && pwd)"
name="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['name'])" "$cfg")"
work="/tmp/rig-$name"; mkdir -p "$work"
blender -b -P "$here/rig_humanoid.py" -- "$src" "$cfg" "$work/$name.glb" --blend "$work/$name.blend" 2>&1 \
  | grep -E "rigid|proxy|unweighted|smooth|clips|Error|error" || true
"$here/pack.sh" "$work/$name.glb" "$name" "$size"
rm -rf "$work/frames"
blender -b -P "$here/preview_clips.py" -- "$here/../../assets/models/$name.glb" "$work/frames" 7 >/dev/null 2>&1
ffmpeg -loglevel error -y -pattern_type glob -i "$work/frames/*.png" -vf "tile=7x5" -frames:v 1 "$work/sheet.png" 2>/dev/null \
  || echo "(ffmpeg tile failed; frames are in $work/frames)"
echo "clip sheet: $work/sheet.png   blend: $work/$name.blend"
