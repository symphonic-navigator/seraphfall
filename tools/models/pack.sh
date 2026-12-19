#!/usr/bin/env bash
# Usage: tools/models/pack.sh <in.glb> <name> [texture_size]
# Shrinks a generated GLB for the game (textures resized + JPEG, dedup, prune) and writes
#   assets/models/<name>.glb   (for viewers / Blender)
#   assets/models/<name>.json  ({"format":"glb-base64","data":...}; the claude.ai artifact sandbox does not serve .glb)
set -euo pipefail
in="$1"; name="$2"; size="${3:-512}"
dir="$(cd "$(dirname "$0")/../.." && pwd)/assets/models"
tmp="$(mktemp -d)"
node "$(dirname "$0")/strip_mr.cjs" "$in" "$tmp/0.glb"
gltf-transform resize "$tmp/0.glb" "$tmp/a.glb" --width "$size" --height "$size" >/dev/null
gltf-transform jpeg "$tmp/a.glb" "$tmp/b.glb" --quality 85 --slots "*" >/dev/null
gltf-transform dedup "$tmp/b.glb" "$tmp/c.glb" >/dev/null
# keep UVs on untextured primitives: the game paints its own textures on some (chest_wood)
gltf-transform prune "$tmp/c.glb" "$dir/$name.glb" --keep-attributes true >/dev/null
python3 -c "import base64,json,sys; json.dump({'format':'glb-base64','data':base64.b64encode(open(sys.argv[1],'rb').read()).decode()},open(sys.argv[2],'w'))" "$dir/$name.glb" "$dir/$name.json"
rm -rf "$tmp"
ls -la "$dir/$name.glb" "$dir/$name.json" | awk '{print $5, $9}'
