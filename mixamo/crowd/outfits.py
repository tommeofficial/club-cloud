# Step 5: other outfits for each person, dyed from the real cloth so folds, seams and stitching stay.  python3 outfits.py <extracted dir> <name> <out dir> [size]
import sys, colorsys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
src, name, out = sys.argv[1:4]; SZ = int(sys.argv[4]) if len(sys.argv) > 4 else 2048
sys.path.insert(0, __file__.rsplit('/', 1)[0] if '/' in __file__ else '.'); from glb import KEEP
d = np.load(src + '/final.npz'); P, U, W, T = d['P'], d['U'], d['W'], d['T']; R = 1024
grp = {'head': ['Head', 'Neck'], 'hand': [k for k in KEEP if 'Hand' in k], 'foot': [k for k in KEEP if 'Foot' in k or 'Toe' in k], 'arm': [s + b for s in ('Left', 'Right') for b in ('Arm', 'ForeArm')], 'leg': [s + b for s in ('Left', 'Right') for b in ('UpLeg', 'Leg')]}
G = np.stack([W[:, [KEEP.index(k) for k in v]].sum(1) for v in grp.values()], 1); A = np.concatenate([P, G], 1)[T].mean(1)
idx = Image.new('I', (R, R), 0); dr = ImageDraw.Draw(idx)
for i, t in enumerate(T): dr.polygon([tuple(p) for p in U[t] * R], fill=i + 1, outline=i + 1)
idx = np.array(idx.resize((SZ, SZ), Image.NEAREST)); hit = idx > 0; F = np.zeros((SZ, SZ, A.shape[1]), np.float32); F[hit] = A[idx[hit] - 1]
y, head, hand, foot, arm, leg = [F[..., i] for i in (1, 3, 4, 5, 6, 7)]
sheet = Image.open(src + '/sheet.png'); cut = sheet.convert('RGBA').getchannel('A').resize((SZ, SZ), Image.LANCZOS)   # see-through parts (brows, lashes, hair) stay see-through
im = np.array(sheet.convert('RGB').resize((SZ, SZ), Image.LANCZOS)).astype(np.float32) / 255
h, s, v = np.moveaxis(np.array(Image.fromarray((im * 255).astype(np.uint8)).convert('HSV')).astype(np.float32), -1, 0); h *= 360 / 255; s /= 255; v /= 255
skin = ((h < 42) | (h > 345)) & (s > .22); body = hit & (head < .5) & (hand < .5); cuff = hit & (s < .17) & (v > .5) & (y < 1.56) & (hand < .97) & (head < .97); blue = (h > 180) & (h < 260) & (s > .3)
tie = body & (np.abs(F[..., 0]) < .12) & (y < 1.07) & (y > .7) & (F[..., 2] > .02)   # the bow on Carla's trousers
RULE = {  # which pixels are the top, the bottom, the hair
 'carla': (body & (y > .88) & (v < .3) & ~(skin & (v > .2)) & ~tie, (body & (foot < .5) & (y > .2) & (y < 1.12) & (v >= .3) & (s < .2)) | tie | (body & (arm < .5) & (foot < .5) & (y > .3) & (y <= .88) & (np.abs(F[..., 0]) < .1)), None),
 'claudia': ((body & (y > 1.03) & (s < .2)) | (cuff & (y > .9) & ((head > 0) | (arm > 0))), body & (foot < .5) & (y > .19) & (y <= 1.03), None),
 'sophia': (body & (y > .72) & (v > .45) & (s < .3), body & (foot < .5) & (y > .14) & (y < .98) & (((h > 170) & (h < 280)) | (v < .35)), None),
 'rumba': (body & blue & (y > 1.0), body & blue & (y <= 1.0), None),
 'patrycja': (body & (y > 1.14) & (y < 1.4) & (s < .16) & (v > .5), body & (foot < .5) & (y > .1) & (y < 1.12) & (arm < .5) & (h > 150) & (h < 300), 'hair'),
 'eric': ((body & (y > .98) & (v > .45) & (s < .25)) | (cuff & (y > .7)), body & (foot < .5) & (y > .1) & (v < .4) & (s < .5), None),
 'nathan': (body & (y > .98) & (h > 170) & (h < 290) & (v > .5) & (s < .4), body & (foot < .5) & (y > .1) & (y < 1.0) & (v <= .5) & ((h > 170) | (s < .15)), None),
 'manuel': (body & (y > .78) & (s < .17), body & (foot < .5) & (y > .1) & (y < .92) & (h > 170) & (h < 290) & (s >= .17), None),
 'mike': (body & (y > .84) & (v < .4) & ~(skin & (v > .25)), body & (y > .84) & (h > 180) & (h < 250) & (s > .3) & (v > .35), None),
 'mixed': (body & (y > .88) & (s < .16), body & (foot < .5) & (y > .1) & (y < .97) & (h > 90) & (h < 250) & (s >= .12), None)}
SETS = {  # each outfit: top, bottom, hair (None keeps the original)
 'carla': [((.55, .08, .13), (.09, .09, .11), None), ((.86, .84, .80), (.10, .13, .24), None)],
 'claudia': [((.07, .07, .085), (.07, .07, .085), None), ((.62, .10, .20), (.10, .10, .13), None)],
 'sophia': [((.08, .08, .10), None, None), ((.10, .36, .30), (.08, .08, .10), None)],
 'rumba': [((.62, .05, .09), (.62, .05, .09), None), ((.08, .08, .095), (.08, .08, .095), None)],
 'patrycja': [((.07, .07, .085), None, None), ((.80, .32, .50), None, None)],
 'eric': [((.09, .09, .11), None, None)], 'nathan': [((.08, .08, .095), None, None)], 'manuel': [((.86, .86, .85), (.10, .10, .125), None)],
 'mike': [((.36, .37, .40), (.85, .85, .84), None)], 'mixed': [((.09, .09, .11), (.13, .19, .34), None), ((.85, .85, .84), (.11, .11, .13), None)]}
L = im @ [.2126, .7152, .0722]; top, bot, hair = RULE[name]
def tidy(m):                                                      # drop stray specks that are another garment, and fill pinholes in this one
    from scipy.ndimage import label
    if m is None or not m.any(): return m
    k, n = label(m); c = np.bincount(k.ravel()); c[0] = 0; m = (c > max(60, .012 * c.sum()))[k]
    k, n = label(hit & ~m); c = np.bincount(k.ravel()); c[0] = 1 << 30; return m | (hit & (c < SZ * SZ * 1.2e-4)[k])
if name == 'patrycja': bot = bot | (hit & (foot < .5) & (y > .13) & (y < 1.085) & ((leg > .35) | (body & (arm < .25))))   # her picture is cut into hundreds of little pieces, so go by place on the body
else: top, bot = tidy(top), tidy(bot)
if hair is not None: hair = hit & (y > 1.1) & (hand < .4) & (arm < .75) & (h > 25) & (h < 75) & (s > .06) & (s < .5) & ((y > 1.62) | (np.abs(F[..., 0]) > .065) | (F[..., 2] < -.0))
from scipy.ndimage import distance_transform_edt, binary_erosion
far, near = distance_transform_edt(~binary_erosion(hit, iterations=3), return_indices=True); own = (far > (0 if name == 'patrycja' else 7)) & hit; near[0][own], near[1][own] = np.nonzero(own)   # the nearest pixel well inside a piece of cloth: edges and gaps copy it, so no pale lines at the seams (tiny pieces, like eyes, keep their own)
def soft(m):
    k = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    return np.array(Image.fromarray(np.array(k)[near[0], near[1]]).filter(ImageFilter.GaussianBlur(1.0))).astype(np.float32)[..., None] / 255
def dye(x, m, c):
    if c is None or m is None or m.sum() < 200: return x
    med = np.median(L[m]); q = L / med if med > .3 else 1 + (L - med) / .16 * .8; q = np.clip(.12 + .88 * q, .25, 1.75 if max(c) < .5 else 1.12)[..., None]
    a = soft(m); return x * (1 - a) + np.clip(np.array(c) * q + (.02 if max(c) < .15 else 0), 0, 1) * a
for k, (a, b, c) in enumerate(SETS[name]):
    edge = ~binary_erosion(hit, iterations=2)
    x = dye(dye(dye(im, top, a), bot, b), hair, c); x[edge] = x[near[0], near[1]][edge]; pic = Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8))
    if cut.getextrema()[0] < 250: pic.putalpha(cut)
    pic.save(f'{out}/p_{name}_{k + 1}.webp', quality=84, method=6)
print(name, 'top', round(float(top.mean()), 3), 'bottom', round(float(bot.mean()), 3), 'hair', None if hair is None else round(float(hair.mean()), 3))
