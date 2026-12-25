# Last step: make a .glb smaller to download, with nothing you can see changing.  python3 pack.py <in.glb> <out.glb> [animations to keep, comma separated]
# Positions become 16-bit (the scale goes into the bind matrices), texture places 16-bit, weights 8-bit, and unused animations go.
import sys, json, struct
import numpy as np
from glb import Glb, CT, TY
src, out = sys.argv[1:3]; keep = sys.argv[3].split(',') if len(sys.argv) > 3 else None
b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); o = 28 + n
DT = {v: k for k, v in CT.items()}; NC = {v: k for k, v in TY.items()}
def rd(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = DT[a['componentType']]; k = NC[a['type']]; st = v.get('byteStride') or t.itemsize * k; at = o + v.get('byteOffset', 0) + a.get('byteOffset', 0)
    r = np.frombuffer(b, np.uint8)[at:at + st * (a['count'] - 1) + t.itemsize * k]; r = np.concatenate([r, np.zeros(st - t.itemsize * k, np.uint8)]).reshape(a['count'], st)[:, :t.itemsize * k]
    return np.ascontiguousarray(r).view(t).reshape(a['count'], k)
g = Glb(); g.j = {**{k: v for k, v in j.items() if k not in ('buffers', 'bufferViews', 'accessors')}, 'bufferViews': [], 'accessors': []}; done = {}
def put(i, fix=lambda x: x, norm=None, target=None, mm=False):
    key = (i, norm)
    if key not in done:
        a = fix(rd(i)); nm = j['accessors'][i].get('normalized', False) if norm is None else norm; k = a.shape[1]; pad = -(a.itemsize * k) % 4 if target == 34962 else 0
        lo, hi = a.min(0), a.max(0)
        if pad: a = np.concatenate([a, np.zeros((len(a), pad // a.itemsize), a.dtype)], 1)
        x = g.acc(a if k > 1 or pad else a[:, 0], target, nm); g.j['accessors'][x]['type'] = TY[k]
        if pad: g.j['bufferViews'][-1]['byteStride'] = a.itemsize * a.shape[1]
        if mm: g.j['accessors'][x].update(min=lo.tolist(), max=hi.tolist())
        done[key] = x
    return done[key]
prims = [p for m in j['meshes'] for p in m['primitives']]; P = np.concatenate([rd(p['attributes']['POSITION']) for p in prims]).astype(float); c = (P.min(0) + P.max(0)) / 2; s = np.abs(P - c).max(); assert len(j['skins']) == 1
i8 = lambda x: np.round(x * 127).astype(np.int8) if x.dtype == np.float32 else x
def w8(x):
    if x.dtype != np.float32: return x
    q = np.round(x / x.sum(1, keepdims=True) * 255).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); return q.astype(np.uint8)
for p in prims:
    A = p['attributes']; uv = rd(A['TEXCOORD_0']); flat = uv.min() >= 0 and uv.max() <= 1
    p['attributes'] = {'POSITION': put(A['POSITION'], lambda x: np.round((x - c) / s * 32767).astype(np.int16), True, 34962, True), 'NORMAL': put(A['NORMAL'], i8, True, 34962),
        'TEXCOORD_0': put(A['TEXCOORD_0'], lambda x: np.round(x * 65535).astype(np.uint16), True, 34962) if flat else put(A['TEXCOORD_0'], target=34962),
        'JOINTS_0': put(A['JOINTS_0'], target=34962), 'WEIGHTS_0': put(A['WEIGHTS_0'], w8, True, 34962)}
    p['indices'] = put(p['indices'], lambda x: x.astype(np.uint16) if x.max() < 65535 else x, target=34963)
D = np.diag([s, s, s, 1.0]); D[:3, 3] = c; sk = j['skins'][0]
g.j['skins'][0]['inverseBindMatrices'] = put(sk['inverseBindMatrices'], lambda x: (x.reshape(-1, 4, 4).transpose(0, 2, 1) @ D).transpose(0, 2, 1).reshape(-1, 16).astype(np.float32))
g.j['animations'] = [a for a in j.get('animations', []) if not keep or a['name'] in keep]
for a in g.j['animations']:
    for x in a['samplers']: x['input'] = put(x['input'], mm=True); x['output'] = put(x['output'])
if not g.j['animations']: del g.j['animations']
for im in g.j.get('images', []): v = j['bufferViews'][im['bufferView']]; q = o + v.get('byteOffset', 0); im['bufferView'] = g.view(b[q:q + v['byteLength']])
for k in ('extensionsUsed', 'extensionsRequired'): g.j[k] = sorted({*g.j.get(k, []), 'KHR_mesh_quantization'})
g.save(out); print(out.split('/')[-1], len(b) // 1000, '->', (len(g.b) + len(json.dumps(g.j))) // 1000, 'KB', 'uv packed' if flat else 'uv as it was')
