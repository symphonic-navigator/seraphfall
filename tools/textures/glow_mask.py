# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow"]
# ///
"""Derive an emissive mask (`<name>_e.jpg`) from a colour texture: bright, saturated orange/red
pixels (lava seams, embers) become white, everything else black. Used for the animated glow
on hell depths (js/textures.js, `glow` option).

Usage:  uv run tools/textures/glow_mask.py assets/textures/hell/floor_a.jpg [...]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def mask(path: Path) -> Path:
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    heat = r * 0.6 + g * 0.4                      # lava is bright in red and green, low in blue
    sat = np.clip(r - b, 0, 1)
    m = np.clip((heat - 0.36) / 0.28, 0, 1) * np.clip((sat - 0.3) / 0.3, 0, 1)
    img = Image.fromarray((m * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(2.5))
    # a soft halo so the glow bleeds a little into the stone
    halo = img.filter(ImageFilter.GaussianBlur(10))
    out = np.maximum(np.asarray(img, np.float32), np.asarray(halo, np.float32) * 0.6)
    dst = path.with_name(path.stem + "_e.jpg")
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "L").save(dst, quality=88, optimize=True)
    return dst


if __name__ == "__main__":
    for p in sys.argv[1:]:
        print(mask(Path(p)))
