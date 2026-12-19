# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow"]
# ///
"""Turn raw Higgsfield texture renders into game-ready tiles.

For each raw PNG (2048x2048) this:
  1. hides the wrap-around seams by blending a narrow band across each edge,
  2. downsizes to 1024x1024 and writes `<name>.jpg` (colour, sRGB),
  3. derives a tangent-space normal map from luminance and writes `<name>_n.jpg`.

Usage:  uv run tools/textures/process.py <raw_dir> <out_dir>
Raw files are named `<set>_<kind>_<variant>.png`, e.g. `cellar_floor_a.png` or `props_crate_a.png`.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SIZE = 1024
BAND = 40          # px (at 2048) blended across each wrap seam
NORMAL_STRENGTH = 3.2
NO_SEAM_FIX = {"crate"}  # whole-face textures, not tiles


def fix_seams(a: np.ndarray) -> np.ndarray:
    """Roll the seam to the centre, blur it away across a narrow band, roll back."""
    out = a.astype(np.float32)
    for axis in (0, 1):
        n = out.shape[axis]
        rolled = np.roll(out, n // 2, axis=axis)
        # box-average across the seam with a growing-then-shrinking window
        blurred = rolled.copy()
        c = n // 2
        for i in range(-BAND, BAND):
            w = 1.0 - abs(i + 0.5) / BAND          # 1 at the seam, 0 at band edge
            k = max(1, int(round(w * BAND * 0.6)))
            idx = c + i
            lo, hi = idx - k, idx + k + 1
            sl = [slice(None)] * 3
            sl[axis] = slice(lo, hi)
            mean = rolled[tuple(sl)].mean(axis=axis)
            dst = [slice(None)] * 3
            dst[axis] = idx
            blurred[tuple(dst)] = rolled[tuple(dst)] * (1 - w) + mean * w
        out = np.roll(blurred, -(n // 2), axis=axis)
    return np.clip(out, 0, 255).astype(np.uint8)


def normal_map(img: Image.Image) -> Image.Image:
    """Height from luminance (lightly blurred), Sobel gradients with wrap-around."""
    h = np.asarray(img.convert("L").filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float32) / 255.0
    # large-scale shape: mortar/cracks are dark -> low
    def sh(dy, dx):
        return np.roll(np.roll(h, dy, 0), dx, 1)
    gx = (sh(-1, -1) + 2 * sh(0, -1) + sh(1, -1)) - (sh(-1, 1) + 2 * sh(0, 1) + sh(1, 1))
    gy = (sh(-1, -1) + 2 * sh(-1, 0) + sh(-1, 1)) - (sh(1, -1) + 2 * sh(1, 0) + sh(1, 1))
    nx, ny, nz = -gx * NORMAL_STRENGTH, gy * NORMAL_STRENGTH, np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], axis=-1)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8), "RGB")


def main(raw_dir: Path, out_dir: Path) -> None:
    for f in sorted(raw_dir.glob("*_*_*.png")):
        biome, kind, variant = f.stem.split("_")
        dst = out_dir / biome
        dst.mkdir(parents=True, exist_ok=True)
        a = np.asarray(Image.open(f).convert("RGB"))
        if kind not in NO_SEAM_FIX:
            a = fix_seams(a)
        tile = Image.fromarray(a).resize((SIZE, SIZE), Image.LANCZOS)
        name = f"{kind}_{variant}"
        tile.save(dst / f"{name}.jpg", quality=88, optimize=True)
        normal_map(tile).save(dst / f"{name}_n.jpg", quality=90, optimize=True)
        print(f"{f.name} -> {biome}/{name}.jpg + _n.jpg")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
