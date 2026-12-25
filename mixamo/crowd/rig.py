# Give an unrigged scan a skeleton.  Blender -b --python rig.py -- <name> <in.glb> <out.glb>
# Joint places were read off front and side views. Weights are worked out on a watertight copy of the body, then copied across to the scan.
import bpy, sys
import numpy as np
from mathutils import Vector
WHO = {
 'patrycja': dict(h=1.72, tris=26000, skip=[], arm_r=0.062, J=dict(Hips=(0, .02, .95), Spine=(0, 0, 1.05), Spine1=(0, 0, 1.15), Spine2=(0, .02, 1.26), Neck=(0, .04, 1.42), Head=(0, .02, 1.50), Shoulder=(.04, .04, 1.39), Arm=(.155, .06, 1.38),
   ForeArm=(.237, .05, 1.13), Hand=(.345, 0, .925), Middle1=(.37, -.02, .885), UpLeg=(.10, .02, .90), Leg=(.168, .015, .50), Foot=(.255, .05, .10), ToeBase=(.285, -.07, .03))),
 'mixed': dict(h=1.84, tris=26000, skip=['wetness', 'Gums'], arm_r=0.1, J=dict(Hips=(0, .03, .97), Spine=(0, .03, 1.07), Spine1=(0, .03, 1.19), Spine2=(0, .04, 1.33), Neck=(0, .04, 1.55), Head=(0, .01, 1.64), Shoulder=(.04, .04, 1.49), Arm=(.195, .06, 1.46),
   ForeArm=(.31, .08, 1.20), Hand=(.41, .03, .96), Middle1=(.435, .015, .88), UpLeg=(.10, .02, .92), Leg=(.16, .04, .50), Foot=(.17, .08, .11), ToeBase=(.19, -.08, .03)))}
name, src, out = sys.argv[sys.argv.index('--') + 1:]; w = WHO[name]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); bpy.context.view_layer.update()
ms = [o for o in bpy.data.objects if o.type == 'MESH' and not any(s in o.data.materials[0].name for s in w['skip'])]
for o in ms: o.data = o.data.copy(); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world.identity()
for o in list(bpy.data.objects):
    if o not in ms: bpy.data.objects.remove(o, do_unlink=True)
def pts(o): a = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
A = np.concatenate([pts(o) for o in ms]); lo, hi = A.min(0), A.max(0); s = w['h'] / (hi[2] - lo[2]); tot = sum(len(o.data.polygons) for o in ms); C = bpy.context
def sel(*os):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os: o.select_set(True)
    C.view_layer.objects.active = os[-1]
if len({o.data.materials[0].name for o in ms}) == 1 and len(ms) > 1: sel(*ms); bpy.ops.object.join(); ms = [C.view_layer.objects.active]
for o in ms:
    o.data.vertices.foreach_set('co', ((pts(o) - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * s).reshape(-1)); sel(o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0002); bpy.ops.object.mode_set(mode='OBJECT')
    if tot > w['tris'] and len(o.data.polygons) > 1500: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = w['tris'] / tot; bpy.ops.object.modifier_apply(modifier='d')
    for v in list(o.vertex_groups): o.vertex_groups.remove(v)
J = {}
for k, p in w['J'].items():
    p = np.array(p, float)
    if p[0] == 0: J[k] = p
    else:
        for sd, x in (('Left', 1), ('Right', -1)): J[sd + ('Hand' + k if k == 'Middle1' else k)] = p * [x, 1, 1]
for sd in ('Left', 'Right'):
    h, m = J[sd + 'Hand'], J[sd + 'HandMiddle1']; d = m - h; d /= np.linalg.norm(d); side = 1 if sd == 'Left' else -1
    for f, dy in (('Thumb', -.04), ('Index', -.022), ('Middle', 0), ('Ring', .018), ('Pinky', .036)):
        for n in (1, 2, 3): J[f'{sd}Hand{f}{n}'] = (h + d * .03 if f == 'Thumb' else m) + np.array([0, dy, 0]) + d * .028 * (n - 1)
sys.path.insert(0, __file__.rsplit('/', 1)[0]); from glb import KEEP, parent
arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); C.scene.collection.objects.link(arm); sel(arm); bpy.ops.object.mode_set(mode='EDIT'); main = {'Hips': 'Spine', 'Spine2': 'Neck'}
for n in KEEP:
    b = arm.data.edit_bones.new('mixamorig:' + n); b.head = J[n]
    kids = [k for k in KEEP if parent(k) == n]; c = main.get(n) or next((k for k in kids if 'Middle1' in k), kids[0] if kids else None)
    b.tail = J[c] if c else Vector(J[n]) + (Vector((0, 0, .18)) if n == 'Head' else Vector((0, -.06, 0)) if 'Toe' in n else Vector((0, 0, -.02)))
    if n.endswith('Hand'): b.tail = Vector(J[n]) + (Vector(J[c]) - Vector(J[n])) * 1.8
    p = parent(n)
    if p: b.parent = arm.data.edit_bones['mixamorig:' + p]
bpy.ops.object.mode_set(mode='OBJECT')
for b in arm.data.bones: b.use_deform = not any(f in b.name for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'))
cp = [o.copy() for o in ms]
for o, q in zip(ms, cp): q.data = o.data.copy(); C.scene.collection.objects.link(q)
sel(*cp)
if len(cp) > 1: bpy.ops.object.join()
px = C.view_layer.objects.active; m = px.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .012; bpy.ops.object.modifier_apply(modifier='r')
sel(px, arm); bpy.ops.object.parent_set(type='ARMATURE_AUTO'); print('PROXY', len(px.data.vertices), 'weighted', sum(1 for v in px.data.vertices if v.groups))
from mathutils.kdtree import KDTree
V = pts(px); kd = KDTree(len(V)); WT = [any(g.weight > 1e-4 for g in v.groups) for v in px.data.vertices]; [kd.insert(Vector(p), i) for i, p in enumerate(V) if WT[i]]; kd.balance()
gn = [g.name.replace('mixamorig:', '') for g in px.vertex_groups]; PW = np.zeros((len(V), len(gn)))
for v in px.data.vertices:
    for g in v.groups: PW[v.index, g.group] = g.weight
bad = PW.sum(1) < 1e-4; print('UNWEIGHTED', int(bad.sum()))
def seg(p, a, b): t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(p - (a + t[:, None] * (b - a)), axis=1)
for o in ms:
    Q = pts(o); W = np.zeros((len(Q), len(gn)))
    for i, p in enumerate(Q):
        for co, k, d in kd.find_n(Vector(p), 5): W[i] += PW[k] / (d + .002)
    W[W.sum(1) < 1e-6, gn.index('Hips')] = 1; W /= W.sum(1, keepdims=True)
    for sd in ('Left', 'Right'):                                # hair and clothes that hang near an arm must not follow it
        a, f, h = J[sd + 'Arm'], J[sd + 'ForeArm'], J[sd + 'Hand']; k = np.clip((seg(Q, a, f) - w['arm_r']) / .03, 0, 1) * (Q[:, 2] > f[2] + .03)
        for g in ('Arm', 'ForeArm'): i = gn.index(sd + g); W[:, gn.index('Spine2')] += W[:, i] * k; W[:, i] *= 1 - k
    up = np.clip((Q[:, 2] - J['Head'][2] + .02) / .05, 0, 1); hi_ = np.zeros(len(gn)); hi_[gn.index('Head')] = 1; W = W * (1 - up[:, None]) + hi_ * up[:, None]
    for j, g in enumerate(gn):
        vg = o.vertex_groups.new(name='mixamorig:' + g)
        for i in np.nonzero(W[:, j] > .004)[0]: vg.add([int(i)], float(W[i, j]), 'REPLACE')
    o.parent = arm; o.modifiers.new('a', 'ARMATURE').object = arm
bpy.data.objects.remove(px, do_unlink=True); sel(*ms, arm)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=False, export_all_influences=True, export_def_bones=False); print('RIGGED', name, sum(len(o.data.polygons) for o in ms))
