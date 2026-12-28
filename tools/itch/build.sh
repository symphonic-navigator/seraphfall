#!/usr/bin/env bash
# The game as a zip for itch.io (upload it as "This file will be played in the browser"): index.html at the top, only what the
# page loads. The .glb sources stay out, the game reads the .json beside them. Checks itch.io's limits: 1000 files, 500 MB unpacked,
# 200 MB a file (as reported in its forum).
#   tools/itch/build.sh [out.zip]
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(realpath -m "${1:-seraphfall-itch.zip}")
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
tar cf - --exclude='*.glb' --exclude='assets/props' --exclude='assets/textures/README.md' index.html js assets music sfx LICENSE | tar xf - -C "$dir"
files=$(find "$dir" -type f | wc -l); mb=$(du -sm "$dir" | cut -f1)
big=$(find "$dir" -type f -size +200M | wc -l)
if ((files > 1000 || mb > 500 || big > 0)); then echo "too large for itch.io: $files files, $mb MB, $big over 200 MB" >&2; exit 1; fi
rm -f "$out"
if command -v zip >/dev/null; then (cd "$dir" && zip -qr "$out" .); else python3 -c 'import shutil,sys; shutil.make_archive(sys.argv[1][:-4], "zip", sys.argv[2])' "$out" "$dir"; fi
echo "$out: $files files, $mb MB unpacked, $(du -m "$out" | cut -f1) MB zipped"
