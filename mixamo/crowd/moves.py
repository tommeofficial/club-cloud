# Step 3: write the shared moves file.  python3 moves.py <clips.npz> <crowd_moves.glb>
# Rotations are the same for everyone; the hips' travel is stored for a 1 m leg and scaled to each person in club.js.
import sys
import numpy as np
from glb import *
d = np.load(sys.argv[1]); names = list(d['names']); ix = [names.index(n) for n in KEEP]; FPS = 15
g = Glb(); par = [None if parent(n) is None else KEEP.index(parent(n)) for n in KEEP]
rest = d['rest'][ix]; pos = d['rpos'][ix]; hip, ank = pos[0, 1], pos[KEEP.index('LeftFoot'), 1]
g.j['nodes'] = [{'name': 'moves', 'children': [1]}] + [{'name': 'mixamorig:' + n, **({'children': [k + 1 for k, p in enumerate(par) if p == i]} if i in par else {})} for i, n in enumerate(KEEP)]
g.j['animations'] = []; times = {}
for name in [k[:-2] for k in d.files if k.endswith('_R')]:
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
    if n not in times: times[n] = g.acc((np.arange(n + 1) / FPS).astype(np.float32), mm=True)
    an = {'name': name, 'samplers': [], 'channels': []}
    def ch(node, path, a, norm=False):
        an['samplers'].append({'input': times[n], 'output': g.acc(a, norm=norm)}); an['channels'].append({'sampler': len(an['samplers']) - 1, 'target': {'node': node + 1, 'path': path}})
    ch(0, 'translation', H.astype(np.float32))
    for i, q in enumerate(Q): ch(i, 'rotation', np.round(q[pre:] * 32767).astype(np.int16), True)
    g.j['animations'].append(an)
g.save(sys.argv[2]); print('moves', len(g.j['animations']), round(len(g.b) / 1e6, 2), 'MB')
