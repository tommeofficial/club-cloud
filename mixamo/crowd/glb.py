# Tiny glTF (.glb) writer shared by moves.py and person.py
import json, struct
import numpy as np
CT = {np.dtype(np.float32): 5126, np.dtype(np.uint16): 5123, np.dtype(np.uint32): 5125, np.dtype(np.uint8): 5121, np.dtype(np.int16): 5122, np.dtype(np.int8): 5120}
TY = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}
class Glb:
    def __init__(s): s.b = bytearray(); s.j = dict(asset={'version': '2.0', 'generator': 'club cloud crowd'}, bufferViews=[], accessors=[], nodes=[], scenes=[{'nodes': [0]}], scene=0)
    def view(s, raw, target=None):
        while len(s.b) % 4: s.b.append(0)
        v = {'buffer': 0, 'byteOffset': len(s.b), 'byteLength': len(raw)}
        if target: v['target'] = target
        s.b += raw; s.j['bufferViews'].append(v); return len(s.j['bufferViews']) - 1
    def acc(s, a, target=None, norm=False, mm=False):
        a = np.ascontiguousarray(a); k = 1 if a.ndim == 1 else a.shape[1]
        d = {'bufferView': s.view(a.tobytes(), target), 'componentType': CT[a.dtype], 'count': len(a), 'type': TY[k]}
        if norm: d['normalized'] = True
        if mm: d['min'] = np.atleast_1d(a.min(0)).tolist(); d['max'] = np.atleast_1d(a.max(0)).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors']) - 1
    def save(s, path):
        while len(s.b) % 4: s.b.append(0)
        s.j['buffers'] = [{'byteLength': len(s.b)}]; j = json.dumps(s.j, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))
def quat(R):                                                     # rotation matrices (n,3,3) to quaternions x,y,z,w
    R = np.asarray(R); K = np.zeros((len(R), 4, 4)); a = R
    K[:, 0, 0] = a[:, 0, 0] - a[:, 1, 1] - a[:, 2, 2]; K[:, 1, 1] = a[:, 1, 1] - a[:, 0, 0] - a[:, 2, 2]; K[:, 2, 2] = a[:, 2, 2] - a[:, 0, 0] - a[:, 1, 1]; K[:, 3, 3] = a[:, 0, 0] + a[:, 1, 1] + a[:, 2, 2]
    for i, j, v in ((0, 1, a[:, 0, 1] + a[:, 1, 0]), (0, 2, a[:, 0, 2] + a[:, 2, 0]), (1, 2, a[:, 1, 2] + a[:, 2, 1]), (0, 3, a[:, 2, 1] - a[:, 1, 2]), (1, 3, a[:, 0, 2] - a[:, 2, 0]), (2, 3, a[:, 1, 0] - a[:, 0, 1])): K[:, i, j] = K[:, j, i] = v
    return np.linalg.eigh(K / 3)[1][:, :, 3]
def rot(q):
    x, y, z, w = np.asarray(q).T
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)
KEEP = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [s + b for s in ('Left', 'Right') for b in ['Shoulder', 'Arm', 'ForeArm', 'Hand'] + ['Hand' + f + n for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky') for n in '123'] + ['UpLeg', 'Leg', 'Foot', 'ToeBase']]
def parent(n):
    if n == 'Hips': return None
    c = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
    if n in c: return c[n]
    s, b = ('Left', n[4:]) if n.startswith('Left') else ('Right', n[5:])
    if b in ('Shoulder', 'UpLeg'): return 'Spine2' if b == 'Shoulder' else 'Hips'
    c = {'Arm': 'Shoulder', 'ForeArm': 'Arm', 'Hand': 'ForeArm', 'Leg': 'UpLeg', 'Foot': 'Leg', 'ToeBase': 'Foot'}
    if b in c: return s + c[b]
    return s + 'Hand' if b.endswith('1') else s + b[:-1] + str(int(b[-1]) - 1)
