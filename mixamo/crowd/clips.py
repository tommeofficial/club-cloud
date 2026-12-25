# Step 1 of the real-people crowd: sample the Mixamo dances into one set of moves that every person in the club shares.
# Blender -b --python clips.py -- <clips.npz> [club names...]     (several can run at once, each with its own names; moves.py joins the files)
# Each bone's turn is measured in world space against Mixamo's own T-pose, so nothing depends on how a rig's bones were drawn.
import bpy, sys, os
import numpy as np
SRC = '/Users/tomconroy/Documents/Club Cloud'
FPS = 24
B = 60 / 125
CLIPS = [  # club name, Mixamo file, seconds wanted, loops (blend the end into the start)
    ('idle', 'Breathing Idle', 9.0, 1), ('dance', 'Hip Hop Dancing', 16 * B, 1), ('dance2', 'House Dancing', 14 * B, 1), ('dance3', 'Shuffling', 14 * B, 1),
    ('dance4', 'Hip Hop Dancing (2)', 32 * B, 1), ('dance5', 'Hip Hop Dancing (4)', 24 * B, 1), ('dance6', 'Hip Hop Dancing (3)', 28 * B, 1),
    ('hype', 'Arms Hip Hop Dance', 32 * B, 1), ('cheer', 'Cheering', 9, 0), ('clap', 'Clapping', 9, 0), ('handsup', 'Rallying', 3.4, 0), ('boo', 'Offensive Idle', 5, 0),
    ('lookaround', 'Neutral Idle', 8.0, 1), ('sing', 'Excited', 6, 0), ('laugh', 'Happy', 6, 0), ('talk', 'Happy Idle', 9, 0),
    ('dance7', 'New Models/Girl Dance 2', 10 * B, 1), ('dance8', 'New Models/Girl Dance', 28 * B, 1), ('dance9', 'New Models/Girl Dance 3', 16 * B, 1)]
args = sys.argv[sys.argv.index('--') + 1:]; out, only = args[0], args[1:]
CLIPS = CLIPS[:1] + [c for c in CLIPS[1:] if not only or c[0] in only]      # the first is always read: its T-pose is the reference
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)      # Blender's z-up to the web's y-up
data = {}; ref = None
def m3(m): return np.array(m.to_3x3().normalized())
for name, f, secs, loop in CLIPS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, (f if '/' in f else '3D Models/' + f) + '.fbx'))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); sc = bpy.context.scene
    for o in bpy.data.objects:
        if o.type == 'MESH': o.hide_viewport = True
    names = [b.name.replace('mixamorig:', '') for b in arm.data.bones]
    mw = arm.matrix_world
    rest = np.array([C @ m3(mw @ b.matrix_local) for b in arm.data.bones])
    rpos = np.array([C @ np.array(mw @ b.head_local) for b in arm.data.bones])
    if ref is None:
        ref = names; data['names'] = np.array(names); data['rest'] = rest; data['rpos'] = rpos
        data['parent'] = np.array([names.index(b.parent.name.replace('mixamorig:', '')) if b.parent else -1 for b in arm.data.bones])
    assert names == ref
    k = names.index('Hips'); size = data['rpos'][k, 1] / rpos[k, 1]      # dances recorded on a taller or shorter body
    r0, r1 = arm.animation_data.action.frame_range; fps = sc.render.fps; total = (r1 - r0) / fps
    n = int(round(min(secs, total) * FPS)); F = int(total * FPS) + 1; pre = min(FPS // 2, F - 1 - n) if loop else 0
    R = np.zeros((F, len(names), 3, 3)); H = np.zeros((F, 3))
    for i in range(F):
        t = min(r0 + i * fps / FPS, r1); sc.frame_set(int(t), subframe=t - int(t))
        for j, b in enumerate(arm.data.bones):
            W = C @ m3(mw @ arm.pose.bones[b.name].matrix)
            R[i, j] = W @ rest[j].T @ data['rest'][j]        # the same turn, on the reference skeleton
        H[i] = size * C @ np.array((mw @ arm.pose.bones['mixamorig:Hips'].matrix).translation)
    # the best stretch: stays on the spot, never drops to the floor, and (for loops) ends in the pose it began in
    big = [k for k, x in enumerate(names) if not any(w in x for w in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky', '_End', 'Toe'))]
    def cost(s):
        h = H[s:s + n + 1]; c = np.linalg.norm(np.ptp(h[:, [0, 2]], 0)) * 2 + max(0, 0.78 - h[:, 1].min()) * 12
        if loop: c += np.abs(R[s, big] - R[min(s + n, F - 1), big]).mean() * 3 + np.linalg.norm((H[s] - H[min(s + n, F - 1)])[[0, 2]]) * 2
        return c
    s0 = min(range(pre, max(pre, F - 1 - n) + 1), key=cost); n = min(n, F - 1 - s0)
    R, H = R[s0 - pre:s0 + n + 1], H[s0 - pre:s0 + n + 1]
    H = H - [np.median(H[:, 0]), 0, np.median(H[:, 2])]; s_at = s0 / FPS
    data[name + '_R'] = R; data[name + '_H'] = H; data[name + '_pre'] = np.array([pre, loop])
    print('CLIP', name, f, 'frames', n, 'pre', pre, 'from', round(s_at, 1), 'of', round(total, 1), 's hips', H.min(0).round(2), H.max(0).round(2))
np.savez_compressed(out, **data)
