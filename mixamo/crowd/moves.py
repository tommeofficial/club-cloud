# Step 3: write the shared moves file.  python3 moves.py <clips.npz...> <crowd_moves.glb>
# Rotations are the same for everyone; the hips' travel is stored for a 1 m leg and scaled to each person in club.js.
import sys
import numpy as np
from glb import *
d = {}
for f in sys.argv[1:-1]: d.update(np.load(f))
names = list(d['names']); ix = [names.index(n) for n in KEEP]; FPS = 24
g = Glb(); par = [None if parent(n) is None else KEEP.index(parent(n)) for n in KEEP]
rest = d['rest'][ix]; pos = d['rpos'][ix]; hip, ank = pos[0, 1], pos[KEEP.index('LeftFoot'), 1]
g.j['nodes'] = [{'name': 'moves', 'children': [1]}] + [{'name': 'mixamorig:' + n, **({'children': [k + 1 for k, p in enumerate(par) if p == i]} if i in par else {})} for i, n in enumerate(KEEP)]
for i in range(len(KEEP)): g.j['nodes'][i + 1]['rotation'] = [float(x) for x in quat((rest[i] if par[i] is None else rest[par[i]].T @ rest[i])[None])[0]]      # the standing pose, for fitting other skeletons (the DJ)
g.j['animations'] = []; times = {}
for name in [k[:-2] for k in d if k.endswith('_R')]:
    R, H = d[name + '_R'][:, ix], d[name + '_H'].copy(); pre, loop = d[name + '_pre']; Q = []
    for i in range(len(KEEP)):
        q = quat(R[:, i] if par[i] is None else np.swapaxes(R[:, par[i]], 1, 2) @ R[:, i])
        for k in range(1, len(q)):
            if (q[k] * q[k - 1]).sum() < 0: q[k] = -q[k]
        Q.append(q)
    n = len(H) - pre - 1
    if loop and pre:                                             # ease the last half second into the run-up, so the loop has no jump
        for k in range(pre + 1):
            w = k / pre; w = w * w * (3 - 2 * w); e = pre + n - pre + k
            for q in Q:
                a, b = q[e], q[k]; b = -b if (a * b).sum() < 0 else b; m = a * (1 - w) + b * w; q[e] = m / np.linalg.norm(m)
            H[e] = H[e] * (1 - w) + H[k] * w
    H = H[pre:]; H = np.stack([H[:, 0], H[:, 1] - ank, H[:, 2]], 1) / (hip - ank)
    # the body gets every pose, fingers a few a second, and people standing about need fewer than dancers
    def keys(step):
        if (n, step) not in times: ix = np.unique(np.r_[np.arange(0, n, step), n]); times[n, step] = ix, g.acc((ix / FPS).astype(np.float32), mm=True)
        return times[n, step]
    body = 1 if name.startswith('dance') or name in ('hype', 'clap', 'cheer') else 2
    an = {'name': name, 'samplers': [], 'channels': []}
    def ch(node, path, a, norm=False, step=1):
        ix, tm = keys(step); an['samplers'].append({'input': tm, 'output': g.acc(a[ix], norm=norm)}); an['channels'].append({'sampler': len(an['samplers']) - 1, 'target': {'node': node + 1, 'path': path}})
    ch(0, 'translation', H.astype(np.float32), step=body)
    for i, q in enumerate(Q): ch(i, 'rotation', np.round(q[pre:] * 32767).astype(np.int16), True, 8 if any(w in KEEP[i] for w in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')) else body)
    g.j['animations'].append(an)
g.save(sys.argv[-1]); print('moves', len(g.j['animations']), round(len(g.b) / 1e6, 2), 'MB')
