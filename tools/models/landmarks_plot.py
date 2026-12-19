# /// script
# dependencies = ["numpy", "matplotlib"]
# ///
"""Front (x,z) and side (y,z) and top (x,y) projections of a dumped mesh with a 10 cm grid, plus optional
landmark points from a rig json, to read joint positions.  uv run tools/models/landmarks_plot.py <verts.npy> <out.png> [rig.json]"""
import sys, json
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
p = np.load(sys.argv[1]); out = sys.argv[2]
bones = json.load(open(sys.argv[3]))['bones'] if len(sys.argv) > 3 else {}
fig, ax = plt.subplots(1, 3, figsize=(21, 9))
for a, (i, j, t) in zip(ax, [(0, 2, 'front x-z (left of char = +x)'), (1, 2, 'side y-z (face -y)'), (0, 1, 'top x-y')]):
    a.scatter(p[:, i], p[:, j], s=0.2, c='k', alpha=0.25)
    a.set_title(t); a.set_aspect('equal'); a.grid(True, which='both', lw=0.4)
    a.set_xticks(np.arange(np.floor(p[:, i].min() * 10) / 10, p[:, i].max() + 0.1, 0.1))
    a.set_yticks(np.arange(np.floor(p[:, j].min() * 10) / 10, p[:, j].max() + 0.1, 0.1))
    a.tick_params(labelsize=6)
    if i == 0 and j == 2: a.invert_xaxis()  # seen from the front: the character's left (+x) on the right of the image
    last = None
    for n, (h, tl) in bones.items():
        h = h if h is not None else last
        if h is None: continue
        a.plot([h[i], tl[i]], [h[j], tl[j]], 'r-', lw=1.5); a.plot(tl[i], tl[j], 'ro', ms=3); last = tl
fig.tight_layout(); fig.savefig(out, dpi=110)
