# Step 4: write one person for the club, on the shared skeleton.  python3 person.py <clips.npz> <extracted dir> <out.glb> [picture size]
import sys, json, io, os, hashlib
import numpy as np
from PIL import Image
from glb import *
clips, src, out = sys.argv[1:4]; SZ = int(sys.argv[4]) if len(sys.argv) > 4 else 2048
d = np.load(clips); dn = list(d['names']); S0 = d['rest'][[dn.index(n) for n in KEEP]]; SP = d['rpos'][[dn.index(n) for n in KEEP]]
m = np.load(src + '/mesh.npz'); mats = json.load(open(src + '/mats.json')); jn = list(m['names']); J = m['J'][[jn.index(n) for n in KEEP]]
K = {n: i for i, n in enumerate(KEEP)}; par = [None if parent(n) is None else K[parent(n)] for n in KEEP]
unit = lambda v: v / (np.linalg.norm(v) + 1e-9)
def swing(a, b):                                                 # the smallest turn that takes direction a to direction b
    a, b = unit(a), unit(b); v = np.cross(a, b); c = a @ b; X = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + X + X @ X / (1 + c)
def frame(a, b): x = unit(a); z = unit(np.cross(a, b)); return np.stack([x, np.cross(z, x), z], 1)
# F: how far each bone's scan pose is from Mixamo's T-pose. It is put into the bind matrices, so the mesh itself is never bent.
F = [np.eye(3)] * len(KEEP)
for s in ('Left', 'Right'):
    for b, c in (('Arm', 'ForeArm'), ('ForeArm', 'Hand'), ('UpLeg', 'Leg'), ('Leg', 'Foot')): F[K[s + b]] = swing(J[K[s + c]] - J[K[s + b]], SP[K[s + c]] - SP[K[s + b]])
    q = lambda P: frame(P[K[s + 'HandMiddle1']] - P[K[s + 'Hand']], P[K[s + 'HandIndex1']] - P[K[s + 'HandPinky1']])
    F[K[s + 'Hand']] = q(SP) @ q(J).T
    for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
        for n in '12':
            i, k = K[f'{s}Hand{f}{n}'], K[f'{s}Hand{f}{int(n) + 1}']; F[i] = swing(F[K[s + 'Hand']] @ (J[k] - J[i]), SP[k] - SP[i]) @ F[K[s + 'Hand']]
        F[K[f'{s}Hand{f}3']] = F[K[f'{s}Hand{f}2']]
    t = J[K[s + 'ToeBase']] - J[K[s + 'Foot']]; o = SP[K[s + 'ToeBase']] - SP[K[s + 'Foot']]; F[K[s + 'Foot']] = F[K[s + 'ToeBase']] = swing(t * [1, 0, 1], o * [1, 0, 1])
B = [f.T @ r for f, r in zip(F, S0)]
g = Glb(); nodes = []
for i, n in enumerate(KEEP):
    p = par[i]; loc = J[i] if p is None else B[p].T @ (J[i] - J[p]); r = S0[i] if p is None else S0[p].T @ S0[i]
    nodes.append({'name': 'mixamorig:' + n, 'translation': loc.round(5).tolist(), 'rotation': quat(r[None])[0].round(6).tolist(), **({'children': [k + 2 for k, x in enumerate(par) if x == i]} if i in par else {})})
ank = (J[K['LeftFoot'], 1] + J[K['RightFoot'], 1]) / 2
g.j['nodes'] = [{'name': 'person', 'children': [2, 1], 'extras': {'leg': round(float(J[0, 1] - ank), 4), 'ankle': round(float(ank), 4)}}, {'name': 'body', 'mesh': 0, 'skin': 0}] + nodes
ibm = np.zeros((len(KEEP), 4, 4))
for i in range(len(KEEP)): X = np.eye(4); X[:3, :3] = B[i]; X[:3, 3] = J[i]; ibm[i] = np.linalg.inv(X).T
# pictures: one sheet per person
P, N, U, T, M = m['P'], m['N'], m['U'].copy(), m['T'], m['M']; ims = {}; slot = {}
for i, a in enumerate(mats):
    if a['img']:
        im = Image.open(f"{src}/{a['img']}").convert('RGBA'); key = hashlib.md5(im.tobytes()).hexdigest()
    else: key = str(a['tint']); im = Image.new('RGBA', (64, 64), tuple(int(255 * min(1, max(0, c)) ** (1 / 2.2)) for c in a['tint']) + (255,))
    if not a['alpha']: im.putalpha(255)
    ims.setdefault(key, im); slot[i] = key
if len(ims) == 1: sheet = list(ims.values())[0].resize((SZ, SZ), Image.LANCZOS); place = {k: (0, 0, SZ) for k in ims}
else:
    want = {k: 0 for k in ims}; flat = lambda a: not a['img'] or 'Base' in a['name']
    for i, a in enumerate(mats): want[slot[i]] = max(want[slot[i]], SZ // 2 if any(w in a['name'] for w in ('Head', 'shirt', 'Hair')) else SZ // 4 if any(w in a['name'] for w in ('Arm', 'Leg')) else SZ // 32 if flat(a) else SZ // 8)
    sheet = Image.new('RGBA', (SZ, SZ), (128, 128, 128, 255)); free = [(0, 0, SZ)]; place = {}
    for k in sorted(want, key=lambda k: -want[k]):
        while True:
            free.sort(key=lambda f: f[2]); f = next(f for f in free if f[2] >= want[k]); free.remove(f)
            if f[2] == want[k]: break
            h = f[2] // 2; free += [(f[0] + x * h, f[1] + y * h, h) for x in (0, 1) for y in (0, 1)]
        place[k] = f; sheet.paste(ims[k].resize((f[2], f[2]), Image.LANCZOS), f[:2])
for i in range(len(mats)):
    v = np.unique(T[M == i]); u = U[v]; u = u - np.floor(np.median(u, 0)); x, y, z = place[slot[i]]; pad = 1.5 / z if len(ims) > 1 else 0
    U[v] = (np.clip(u, pad, 1 - pad) * z + [x, y]) / SZ if len(ims) > 1 else u
W = np.zeros((len(P), len(KEEP)))
for i, n in enumerate(jn):
    if n in K: W[:, K[n]] += m['W'][:, i]
    elif m['W'][:, i].max() > 0: W[:, K['Head' if 'Head' in n else 'LeftToeBase' if n.startswith('Left') else 'RightToeBase']] += m['W'][:, i]
W[W.sum(1) < 1e-6, 0] = 1; top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); w /= w.sum(1, keepdims=True); wi = np.round(w * 255).astype(int); wi[:, 0] += 255 - wi.sum(1)
top[wi == 0] = 0
at = {'POSITION': g.acc(P.astype(np.float32), 34962, mm=True), 'NORMAL': g.acc(np.concatenate([np.round(N * 127), np.zeros((len(N), 1))], 1).astype(np.int8)[:, :4], 34962, True), 'TEXCOORD_0': g.acc(U.astype(np.float32), 34962),
      'JOINTS_0': g.acc(top.astype(np.uint8), 34962), 'WEIGHTS_0': g.acc(wi.astype(np.uint8), 34962, True)}
g.j['accessors'][at['NORMAL']]['type'] = 'VEC3'; g.j['bufferViews'][g.j['accessors'][at['NORMAL']]['bufferView']]['byteStride'] = 4
al = np.array([a['alpha'] for a in mats])[M]; prims = []; g.j['materials'] = []
hasa = al.any(); buf = io.BytesIO(); (sheet if hasa else sheet.convert('RGB')).save(buf, 'WEBP', quality=84, method=6)
for f, mode in ((T[~al], 'OPAQUE'), (T[al], 'MASK')):
    if not len(f): continue
    prims.append({'attributes': at, 'indices': g.acc(f.reshape(-1).astype(np.uint16 if len(P) < 65536 else np.uint32), 34963), 'material': len(prims)})
    g.j['materials'].append({'name': mode.lower(), 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 0.82}, **({'alphaMode': 'MASK', 'alphaCutoff': 0.45, 'doubleSided': True} if mode == 'MASK' else {})})
g.j['meshes'] = [{'primitives': prims}]; g.j['skins'] = [{'joints': [i + 2 for i in range(len(KEEP))], 'skeleton': 2, 'inverseBindMatrices': g.acc(ibm.reshape(-1, 16).astype(np.float32))}]
g.j['images'] = [{'bufferView': g.view(buf.getvalue()), 'mimeType': 'image/webp'}]; g.j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987}]
g.j['textures'] = [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}]; g.j['extensionsUsed'] = g.j['extensionsRequired'] = ['EXT_texture_webp']
g.save(out); np.savez_compressed(src + '/final.npz', P=P, U=U, W=W, T=T); sheet.save(src + '/sheet.png')
print(os.path.basename(out), 'tris', len(T), 'MB', round(len(g.b) / 1e6, 2), 'pic', round(len(buf.getvalue()) / 1e6, 2), 'leg', g.j['nodes'][0]['extras'])
