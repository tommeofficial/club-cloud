# Step 2: take one downloaded person apart: joints, skin weights (moved onto Mixamo's bone names), mesh and pictures.
# Blender -b --python extract.py -- <person.glb> <out dir> <height in metres> [skip,material,names]
import bpy, sys, os, re, json
import numpy as np
a = sys.argv[sys.argv.index('--') + 1:]
src, out, height = a[0], a[1], float(a[2]); skip = [x for x in (a[3].split(',') if len(a) > 3 else []) if x]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); bpy.context.view_layer.update()
posed = {b.name: C @ np.array((arm.matrix_world @ b.matrix).translation) for b in arm.pose.bones}
arm.data.pose_position = 'REST'; bpy.context.view_layer.update()
SIDE = {'l': 'Left', 'r': 'Right', 'L': 'Left', 'R': 'Right'}
FING = {'thumb': 'Thumb', 'index': 'Index', 'middle': 'Middle', 'mid': 'Middle', 'ring': 'Ring', 'pinky': 'Pinky'}
def mix(n):
    n = re.sub(r'_0?\d+$', '', n) if not re.search(r'_\d+_\d$', n) else 'none'
    m = re.match(r'mixamorig[:_](.+)$', n)
    if m: return m[1] if not re.search(r'Eye|4$', m[1]) else None
    m = re.match(r'CC_Base_(.+)$', n)
    if m:
        k = m[1]; c = {'Hip': 'Hips', 'Waist': 'Spine', 'Spine01': 'Spine1', 'Spine02': 'Spine2', 'NeckTwist01': 'Neck', 'Head': 'Head'}
        if k in c: return c[k]
        q = re.match(r'([LR])_(Clavicle|Upperarm|Forearm|Hand|Thigh|Calf|Foot|ToeBase)$', k)
        if q: return SIDE[q[1]] + {'Clavicle': 'Shoulder', 'Upperarm': 'Arm', 'Forearm': 'ForeArm', 'Hand': 'Hand', 'Thigh': 'UpLeg', 'Calf': 'Leg', 'Foot': 'Foot', 'ToeBase': 'ToeBase'}[q[2]]
        q = re.match(r'([LR])_(Thumb|Index|Mid|Ring|Pinky)([123])$', k)
        return SIDE[q[1]] + 'Hand' + FING[q[2].lower()] + q[3] if q else None
    n = re.sub(r'^rp_.*?(?=(root|hip|spine_0\d|neck|head|jaw|eye|mouth|shoulder|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|upperleg|lowerleg|foot|ball)(_|$))', '', n)
    c = {'hip': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck': 'Neck', 'head': 'Head'}
    if n in c: return c[n]
    q = re.match(r'(shoulder|upperarm|lowerarm|hand|upperleg|lowerleg|foot|ball)_([lr])$', n)
    if q: return SIDE[q[2]] + {'shoulder': 'Shoulder', 'upperarm': 'Arm', 'lowerarm': 'ForeArm', 'hand': 'Hand', 'upperleg': 'UpLeg', 'lowerleg': 'Leg', 'foot': 'Foot', 'ball': 'ToeBase'}[q[1]]
    q = re.match(r'(thumb|index|middle|ring|pinky)_0([123])_([lr])$', n)
    return SIDE[q[3]] + 'Hand' + FING[q[1]] + q[2] if q else None
bones = {b.name: mix(b.name) for b in arm.data.bones}; joints = {}
for b in arm.data.bones:
    if bones[b.name]: joints.setdefault(bones[b.name], C @ np.array(arm.matrix_world @ b.head_local) if np.linalg.norm(b.head_local) > 1e-4 or bones[b.name] == 'x' else posed[b.name])   # a bone no mesh hangs from has no rest place of its own
def owner(b):                                                    # twist bones, eyes, jaw, toes: their weight goes to the nearest bone we keep
    while b and not bones[b.name]: b = b.parent
    return bones[b.name] if b else 'Hips'
own = {b.name: owner(b) for b in arm.data.bones}; names = sorted(joints)
print('JOINTS', os.path.basename(src), len(names), 'missing', [x for x in ('Hips Spine Spine1 Spine2 Neck Head ' + ' '.join(s + p for s in ('Left', 'Right') for p in 'Shoulder Arm ForeArm Hand UpLeg Leg Foot ToeBase HandThumb1 HandIndex1 HandMiddle1 HandRing1 HandPinky1 HandPinky3'.split())).split() if x not in joints])
P, N, U, W, T, M, mats, base = [], [], [], [], [], [], [], 0
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.vertex_groups or o.name.startswith('Ico'): continue
    mn = o.data.materials[0].name if o.data.materials else 'none'
    if any(x in mn for x in skip): continue
    if o.data.shape_keys: o.shape_key_clear()
    me = o.data; me.calc_loop_triangles(); mw = np.array(o.matrix_world); nm = np.linalg.inv(mw[:3, :3]).T
    nv = len(me.vertices); co = np.zeros(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
    nl = len(me.loops); vi = np.zeros(nl, int); me.loops.foreach_get('vertex_index', vi)
    no = np.zeros(nl * 3); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3) @ nm.T; no /= np.linalg.norm(no, axis=1, keepdims=True) + 1e-9
    uv = np.zeros(nl * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    w = np.zeros((nv, len(names))); gi = {g.index: names.index(own[g.name]) for g in o.vertex_groups if g.name in own}
    for v in me.vertices:
        for g in v.groups:
            if g.group in gi: w[v.index, gi[g.group]] += g.weight
    tri = np.zeros(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', tri)
    key = np.concatenate([vi[:, None], np.round(uv * 8192), np.round(no * 32)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
    P.append(co[vi[first]] @ C.T); N.append(no[first] @ C.T); U.append(np.stack([uv[first, 0], 1 - uv[first, 1]], 1)); W.append(w[vi[first]])
    T.append(inv[tri].reshape(-1, 3) + base); M.append(np.full(len(tri) // 3, len(mats))); base += len(first)
    mt = me.materials[0]; img = None; alpha = False; tint = [1, 1, 1]
    bs = next((x for x in mt.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None) if mt.use_nodes else None
    def find(sock, d=0):
        for l in sock.links:
            if l.from_node.type == 'TEX_IMAGE': return l.from_node.image
            if d < 5:
                for s in l.from_node.inputs:
                    r = find(s, d + 1)
                    if r: return r
    if bs:
        img = find(bs.inputs['Base Color']); alpha = bool(bs.inputs['Alpha'].links)
        if not img: tint = list(bs.inputs['Base Color'].default_value)[:3]
    fn = None
    if img:
        fn = f'{len(mats)}.png'; img.filepath_raw = os.path.join(out, fn); img.file_format = 'PNG'; img.save()
    mats.append(dict(name=mn, img=fn, alpha=alpha, tint=tint)); print('MESH', mn, len(first), len(tri) // 3, 'img', tuple(img.size) if img else tint, 'alpha', alpha)
P, N, U, W, T, M = (np.concatenate(x) for x in (P, N, U, W, T, M))
lo, hi = P.min(0), P.max(0); s = height / (hi[1] - lo[1]); J = np.array([joints[n] for n in names]); hx = J[names.index('Hips')]
off = np.array([hx[0], lo[1], hx[2]]); P = (P - off) * s; J = (J - off) * s
np.savez_compressed(os.path.join(out, 'mesh.npz'), P=P, N=N, U=U, W=W, T=T, M=M, J=J, names=np.array(names)); json.dump(mats, open(os.path.join(out, 'mats.json'), 'w'))
print('DONE', os.path.basename(src), 'verts', len(P), 'tris', len(T), 'faces +z' if J[names.index('LeftToeBase')][2] > J[names.index('LeftFoot')][2] else 'FACES BACK', 'left is +x' if J[names.index('LeftArm')][0] > 0 else 'LEFT IS -X')
