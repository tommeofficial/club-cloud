// Club Cloud: the club seen from the DJ booth, with a crowd that reacts to the music and the mixing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { cTubeGeometry } from './logo3d.js?v=1';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { screenMaterial, ledCopyMaterial } from './screen.js?v=10';
import { createBeatTracker } from './beattrack.js?v=5';
import { createEars } from './ears.js?v=1';

const el = document.getElementById('club');
const canvas = document.getElementById('clubcv');
const hudBar = document.querySelector('#clubhud .bar i');
const hudMood = document.querySelector('#clubhud .mood');
const loadMsg = document.getElementById('clubload');
loadMsg.setAttribute('aria-live', 'polite');
const splash = document.getElementById('splash');
const blackoutLayer = document.createElement('div');
blackoutLayer.id = 'clubblackout'; blackoutLayer.hidden = true; blackoutLayer.setAttribute('aria-hidden', 'true');
el.appendChild(blackoutLayer);

const LITE_EARLY = /[?&]lite\b/.test(location.search) || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
const PX_CAP = +new URLSearchParams(location.search).get('px') || 1.75;   // ?px=1 renders at 1x (for capturing smooth footage)
const HOUSE = new URLSearchParams(location.search).get('house');   // ?house=<id>: the 24/7 Club Cloud room, where the robot is the DJ
const FRIENDS = [[1, 2, 3, 4], [0, 5], [6, 8], [7, 9], [10, 11], [12, 13, 14], [15, 16], [17, 18], [19, 20], [21, 22, 23], [24, 25], [26, 27], [28, 29]]; // spot 0 and 5 are a pair
const STYLES = ['raver', 'chill', 'social', 'filmer'];
const DANCES = ['dance', 'dance2', 'dance3', 'dance4', 'dance5', 'dance6', 'dance7', 'dance8', 'dance9'];
const RESTS = ['idle', 'bored', 'nails', 'fan', 'offensive'];
// the dance floor's repertoire. Measured from the mocap: dance4 and dance5 are the small, low two-step grooves (feet
// close and open, little arm), dance3 a shuffle, dance the wide hip-hop bounce, dance2 the big hip-swinging house move.
// The two-step is what most people do most of the time; the wide hip-hop is kept to the lads and the hip-swinging one to the girls.
// dance7 sways with the arms up, dance8 and dance9 are two girls' routines. Each list says what suits the mood; who gets which is shared out so neighbours differ (chooseDance).
const TIERS = {
  calm: { m: ['dance4', 'dance5', 'dance6', 'dance3'], f: ['dance4', 'dance5', 'dance6', 'dance8', 'dance9'] },
  mid:  { m: ['dance4', 'dance6', 'dance3', 'dance5', 'dance'], f: ['dance4', 'dance6', 'dance3', 'dance2', 'dance8', 'dance9', 'dance7'] },
  high: { m: ['dance4', 'dance6', 'dance3', 'dance', 'dance7', 'hype'], f: ['dance2', 'dance6', 'dance3', 'dance7', 'dance8', 'dance9', 'hype'] },
};
// Mixamo clips have different lengths and should play at their authored speed.
const BEAT_LOOPS = new Set();
// the tempo each dance was performed at, and when (in seconds) the knees dip on the beat: used to put every step on the kick
const CLIP_BEAT = { dance: [99.4, 0.203], dance2: [127, 0.93], dance3: [94.2, 0.64], dance4: [99.2, 0.458], dance5: [96.3, 0.552], dance6: [85.8, 0.189], dance7: [97, 0.51], dance8: [95.2, 0.491], dance9: [134.4, 0.493], hype: [95.5, 0.602] };
// where the crowd stands (x, z) — the DJ looks down -Z from the booth at z = 0
// kept on the open floor: clear of the counter between the columns (z < -4.3) and the side tables (|x| > 2.2)
const SPOTS = [[-1.2, -2.6], [0.1, -2.4], [1.25, -2.7], [-0.55, -3.3], [0.7, -3.35], [-2.1, -4.4], [1.9, -4.6], [-0.9, -5.4], [0.8, -5.9], [-2.0, -6.0],
  // 20 more places for the new built characters (10 girls and 10 guys)
  [1.91, -3.64], [1.72, -5.92], [-0.13, -5.35], [0.19, -3.96], [-2.14, -2.7], [2.07, -2.69], [-2.14, -3.52], [-0.79, -4.35], [0.81, -2.16], [-1.77, -5.24], [1.21, -3.93], [0.71, -4.61], [-1.21, -3.48], [-1.32, -6.25], [-0.54, -6.25], [1.21, -5.36], [2.01, -5.28], [-1.4, -4.65], [-0.57, -2.22], [0.32, -6.39]];
// Twenty people, standing in the twenty places that are furthest apart from each other (each new place is the one with the most room round it),
// so the crowd is spread across the floor instead of packed into a block. Fourteen women and six men, each with their own look.
const SPREAD = (() => {
  const chosen = [1];
  while (chosen.length < 20) {
    let best = -1, bestD = -1;
    SPOTS.forEach(([x, z], i) => { if (chosen.includes(i)) return; const d = Math.min(...chosen.map((j) => Math.hypot(x - SPOTS[j][0], z - SPOTS[j][1]))); if (d > bestD) { bestD = d; best = i; } });
    chosen.push(best);
  }
  return chosen;
})();
// Real people (3D scans, see mixamo/crowd/CREDITS.md): twelve women and eight men. The number is the outfit (0 is what they were scanned in).
const LOOKS = [['sophia', 0], ['nathan', 1], ['rumba', 0], ['manuel', 0], ['patrycja', 0], ['carla', 2], ['mike', 0], ['claudia', 1], ['mixed', 1], ['sophia', 1], ['eric', 1], ['rumba', 2],
  ['manuel', 1], ['carla', 0], ['nathan', 0], ['patrycja', 2], ['mike', 1], ['claudia', 2], ['sophia', 2], ['rumba', 1]];
const MEN = new Set(['nathan', 'manuel', 'mike', 'mixed', 'eric']);
// each look takes the free place that is furthest from anyone with the same face
const FEATURED = (() => {
  const free = SPREAD.slice(), out = [];
  LOOKS.forEach(([who, outfit], k) => {
    const same = out.filter((f) => f.who === who);
    const room = (i) => same.length ? Math.min(...same.map((f) => Math.hypot(SPOTS[i][0] - SPOTS[f.spot][0], SPOTS[i][1] - SPOTS[f.spot][1]))) : 0;
    const spot = same.length ? free.reduce((a, i) => (room(i) > room(a) ? i : a)) : free[0];
    free.splice(free.indexOf(spot), 1);
    out.push({ who, outfit, sex: MEN.has(who) ? 'm' : 'f', spot, scale: [1, 0.97, 1.02][same.length % 3], style: ['raver', 'chill', 'social'][k % 3] });
  });
  return out;
})();
// the venue is a gaussian splat; it is scaled to metres and placed so the floor is y = 0
// the scanned venue is kept behind a switch; the built room below lets the light show actually light the space
const USE_SPLAT = false;
const VENUE = 'models/club.spz', VENUE_SCALE = 2.5, VENUE_OFFSET = [0, 0.8625, -1.15];
// the deck UI under the view is the DJ booth, so there's no 3D table: thrown things land at the bottom edge of the view.
// The sofa pit and counter between the camera and the bar are cut out for a dance floor.
const TABLE_Y = 1.25, TABLE_Z = -0.55; // the booth table
const CAMELOT = { Abm: '1A', Ebm: '2A', Bbm: '3A', Fm: '4A', Cm: '5A', Gm: '6A', Dm: '7A', Am: '8A', Em: '9A', Bm: '10A', 'F#m': '11A', Dbm: '12A',
  B: '1B', 'F#': '2B', Db: '3B', Ab: '4B', Eb: '5B', Bb: '6B', F: '7B', C: '8B', G: '9B', D: '10B', A: '11B', E: '12B' };

let composer, bloom, renderer, scene, camera, clock, started = false, running = false, mode = 'off';
const people = [];
const flying = [];
const texts = [];
let beams = [], washes = [], ledMat, signMat;
// light show state, driven by the controls under the club view
// effects are switched on or off here; when on they fire by themselves with the music
const light = { on: true, colours: [true, true, true, true, true, true], intensity: 0.5, style: 'energetic', room: 0.45, fx: { laser: true, co2: true, blackout: true, blinders: true }, sfx: {} }; // sfx: name -> elapsed time it ends
const SFX_LENGTH = { co2: 3 };
const DROP_CHEERS = ['sounds/cheer_big.m4a', 'sounds/cheer_small.m4a', 'sounds/cheer_teens.m4a'];
const CO2_SOUND = 'sounds/co2.m4a';
// crowd voices: 'let's go' on drops; 'come on' and a boo, used sparingly and only when the crowd is really angry
const VOICES = { letsgo: ['sounds/letsgo1.m4a', 'sounds/letsgo2.m4a'], comeon: ['sounds/comeon1.m4a', 'sounds/comeon2.m4a', 'sounds/comeon3.m4a', 'sounds/comeon4.m4a'], boo: ['sounds/boo1.m4a'] };
// recorded crowd chatter, looped under everything; one of the two is picked each time the club opens
const MURMUR = ['sounds/murmur.m4a', 'sounds/murmur2.m4a'][Math.floor(Math.random() * 2)];
const auto = { blindUntil: -99, blind: 0, drop: -99, phrase: -1, laser: null, laserEnd: -1, lastPlay: -99 }; // laser: 'drop' | 'slow' | 'kick'
const PALETTE = [0x41e7ff, 0x6285ff, 0x9b5cff, 0xff3da5, 0xffb03d, 0x3dff8a];
const WHITE = new THREE.Color(0xffffff);
let veil;
function setVeil(v) {
  const on = v > 0.001;
  veil.visible = on; veil.material.opacity = Math.min(1, v);
  const solid = v >= 0.999; // fully black: nothing in the room exists yet, so the backdrop draws through the crowd and DJ
  for (const m of screen.parts) { m.renderOrder = on ? 1000 : 0; m.material.depthTest = !solid; if (m.material.transparent !== on) { m.material.transparent = on; m.material.needsUpdate = true; } }
}
let fx; // beams and CO2, drawn after the venue splat so they sit on top of it

const cc = () => window.__cc;
const rnd = (a, b) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ crowd brain
// hype runs 0-100 around a bored middle of 50: below is angry, above is happy
const brain = { hype: 50, lastHeard: -99, clash: 0, dead: 0, blend: 0, keyBad: 0, clip: 0, bassFast: 0, bassSlow: 0, lowSince: 0, lastDrop: -99, lastBra: -99, lastDrink: -99, lastFall: -99, lastMixCheer: -99, lastBoo: -99, wrecking: false, mood: 'Waiting for music', specBuf: null, timeBuf: null };

function keyOk(a, b) {
  const x = CAMELOT[a], y = CAMELOT[b];
  if (!x || !y) return true;
  const nx = parseInt(x), ny = parseInt(y), lx = x.slice(-1), ly = y.slice(-1);
  if (x === y) return true;
  if (nx === ny) return true; // relative major/minor
  return lx === ly && (Math.abs(nx - ny) === 1 || Math.abs(nx - ny) === 11);
}

// ------------------------------------------------------------------ external input
// Lets the crowd react to a microphone or a line-in (for example a USB audio interface
// connected to real decks). Only loudness, dead air and clipping are measured here.
// Beat sync and mix quality need the app's own decks, so the crowd doesn't judge those.
let inputMode = false;
// the ears: one pair on the app's own mix, one on the mic or stream. `hear` is whichever carries the music right now.
const deckEars = createEars(), extEars = createEars(); let hear = deckEars, deckTap = null;
const earTap = (ctx, node) => { const an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0; node.connect(an); return { an, spec: new Float32Array(an.frequencyBinCount), buf: new Float32Array(an.fftSize), hz: ctx.sampleRate / 1024 }; };
function useEars(E, tap, dt) { tap.an.getFloatFrequencyData(tap.spec); tap.an.getFloatTimeDomainData(tap.buf); let pk = 0; for (const v of tap.buf) { const a = Math.abs(v); if (a > pk) pk = a; } return E.update(tap.spec, tap.hz, dt, pk); }
// with a mic open and the app's decks playing, the decks are the music and the mic is the DJ's voice
const micOnly = () => inputMode && !(ext.mic && cc() && cc().decks.some((d, i) => d.loaded && d.playing && cc().chanGain(i) > 0.05));
const isLull = () => brain.playing && brain.lowSince > 9 && !brain.rising;   // a long quiet stretch, unless a riser is climbing through it
const ext = { ctx: null, analyser: null, stream: null, bufT: null, specBuf: null };
// A listener of a live broadcast follows the DJ's own club: the DJ sends the beat clock and the light and effect state, so the lights, camera cuts,
// crowd and screen agree with the DJ's exactly. The listener's own beat tracker only measures the small network delay (when the kicks that arrive
// in the sound land against the DJ's clock), so the lights fall on the kicks the listener actually hears.
const remote = { on: false, p: null, rx: 0, line: null, off: 0, samples: 0, prevDrop: null, co2: false };
const wrap = (x) => x - Math.round(x);
const lineBeat = (now) => remote.line.b + (now - remote.line.rx0) / 1000 * remote.p.bpm / 60;
const remoteBeat = (now = performance.now()) => lineBeat(now) + remote.off;
function applySync(p) {
  const now = performance.now(); remote.p = p; remote.rx = now;
  if (!remote.line || !remote.on) { remote.line = { b: p.beat, rx0: now }; remote.on = true; remote.samples = 0; remote.off = 0; remote.prevDrop = null; return; }
  const pred = lineBeat(now), eps = p.beat - pred;
  remote.line = Math.abs(eps) > 0.4 ? { b: p.beat, rx0: now } : { b: pred + eps * 0.12, rx0: now }; // smooth out network jitter; jump if the DJ's clock leapt
}
function endSync() { remote.on = false; remote.line = null; }
const live = createBeatTracker();
live.hook = (now, at) => { // a kick has been heard: where did it land on the DJ's clock?
  if (!remote.on || !remote.line) return;
  const perf = performance.now() - (now - at) * 1000, e = Math.round(lineBeat(perf)) - lineBeat(perf);
  if (remote.samples === 0) remote.off = e;
  else { const d = wrap(e - remote.off); if (Math.abs(d) < 0.3) remote.off += d * 0.1; }
  remote.samples++;
}; // finds the tempo and keeps the beat for a mic / line-in, where there is no beat grid

async function useInput(deviceId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  return useStream(stream, true);
}
// a stream from anywhere: a mic, or a DJ's live broadcast that this listener is hearing (owned: we may stop its tracks)
async function useStream(stream, owned = false) {
  stopInput();
  ext.mic = owned;   // true for a mic or line input the person chose; false for a stream or mix the club is only following
  const ctx = new AudioContext(); ctx.resume().catch(() => {});
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.55;
  const src = ctx.createMediaStreamSource(stream); src.connect(analyser);
  let node = null; // kicks are found on the audio thread, where no sample can be skipped
  try {
    await ctx.audioWorklet.addModule('onset-worklet.js?v=4');
    node = new AudioWorkletNode(ctx, 'onset');
    node.port.onmessage = (e) => live.kickAt(ctx.currentTime, e.data.at);
    const mute = ctx.createGain(); mute.gain.value = 0; src.connect(node); node.connect(mute).connect(ctx.destination);
  } catch (e) { console.warn('worklet unavailable, timing kicks per frame', e); }
  extEars.reset(); ext.tap = earTap(ctx, src);
  Object.assign(ext, { owned, node, ctx, analyser, stream, bufT: new Float32Array(analyser.fftSize), specBuf: new Float32Array(analyser.frequencyBinCount) });
  live.reset();
  inputMode = true;
}

function stopInput() {
  if (ext.stream && ext.owned) ext.stream.getTracks().forEach((t) => t.stop());
  if (ext.ctx) ext.ctx.close();
  Object.assign(ext, { node: null, ctx: null, analyser: null, stream: null });
  live.reset(); extEars.reset();
  inputMode = false;
}

function listenInput() {
  ext.analyser.getFloatFrequencyData(ext.specBuf);
  const binHz = ext.ctx.sampleRate / ext.analyser.fftSize;
  let s = 0, n = 0;
  for (let i = Math.max(1, Math.floor(40 / binHz)); i <= Math.ceil(150 / binHz); i++) { s += ext.specBuf[i]; n++; }
  const db = n ? s / n : -100;
  ext.analyser.getFloatTimeDomainData(ext.bufT);
  let pk = 0; for (const v of ext.bufT) { const a = Math.abs(v); if (a > pk) pk = a; }
  return { bass: THREE.MathUtils.clamp((db + 62) / 42, 0, 1), peak: pk };
}

// the device picker: list the inputs, then start the one picked (or back to the app's own mix)
async function openInputPicker() {
  const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
  tmp.getTracks().forEach((t) => t.stop()); // asks for permission so device names are visible
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  inputSel.innerHTML = '<option value="">Club mix (app decks)</option>';
  for (const d of inputs) inputSel.append(new Option(d.label || 'Audio input', d.deviceId));
  inputSel.hidden = false;
}

const inputSel = document.getElementById('inputSel');
document.getElementById('inputBtn')?.addEventListener('click', () => openInputPicker().catch((e) => console.warn('no input access', e)));
if (inputSel) {
  inputSel.addEventListener('change', async () => {
    if (!inputSel.value) { stopInput(); return; }
    try { await useInput(inputSel.value); } catch (e) { console.warn('input not started', e); inputSel.value = ''; stopInput(); }
  });
}

function listen() {
  if (micOnly()) return listenInput();
  const m = cc().master;
  if (!m || !m.spec) return { bass: 0, peak: 0 };
  if (!brain.specBuf) { brain.specBuf = new Float32Array(m.spec.frequencyBinCount); brain.timeBuf = new Float32Array(m.spec.fftSize); }
  m.spec.getFloatFrequencyData(brain.specBuf);
  const binHz = cc().ctx.sampleRate / m.spec.fftSize;
  let s = 0, n = 0;
  for (let i = Math.max(1, Math.floor(40 / binHz)); i <= Math.ceil(150 / binHz); i++) { s += brain.specBuf[i]; n++; }
  const db = n ? s / n : -100;
  m.spec.getFloatTimeDomainData(brain.timeBuf);
  let pk = 0; for (let i = 0; i < brain.timeBuf.length; i += 2) { const v = Math.abs(brain.timeBuf[i]); if (v > pk) pk = v; }
  return { bass: THREE.MathUtils.clamp((db + 62) / 42, 0, 1), peak: pk };
}

// the DJ has said something on the mic and stopped: hands go up and a few people shout back (no sound effect, or the mic would hear its own crowd)
function answer(secs) {
  const n = Math.min(people.length, Math.round(4 + secs * 2));
  [...people].sort(() => Math.random() - 0.5).slice(0, n).forEach((p, i) => setTimeout(() => { raise(p, Math.random() < 0.5 ? 'both' : 'one', rnd(1.6, 3.2)); if (i < 3) say(p, pick(['YEAHHH!', 'WOOO!', 'YES DJ!', 'LET\'S GO!'])); }, rnd(0, 700)));
}

function think(dt, t) {
  const c = cc() || { decks: [], chanGain: () => 0 };
  if (!cc() && !inputMode) return;
  const [a, b] = c.decks;
  const solo = micOnly();
  const aud = solo ? [0, 0] : c.decks.map((d, i) => (d.loaded && d.playing ? c.chanGain(i) : 0));
  let { bass, peak } = listen();
  if (ext.tap && inputMode) useEars(extEars, ext.tap, dt);
  if (!solo && cc()?.master?.lim) { if (!deckTap) deckTap = earTap(cc().ctx, cc().master.lim); useEars(deckEars, deckTap, dt); }
  hear = solo ? extEars : deckEars;
  // One mic carrying a whole set can't tell a sung breakdown from a DJ talking, so for 40 seconds after a beat it is taken as music, unless the sound stops for a moment first.
  if (hear.groove > 0.6) brain.setT = t;
  brain.hush = hear.heard ? 0 : (brain.hush || 0) + dt; if (brain.hush > 2) brain.setT = -99;
  const micTalk = ext.mic && inputMode && !(solo && t - (brain.setT ?? -99) < 40) ? extEars.talk : 0, talking = micTalk > 0.4;
  if (solo && ext.mic) bass = Math.min(1, hear.bass * 1.4);          // a mic is judged against itself, not against a fixed volume
  const quiet = solo && ext.mic ? !(hear.heard && peak > 0.004) : peak < 0.015;
  if (!remote.on) {
    brain.talk = micTalk; brain.rise = hear.rise;
    if (brain.rise > 0.45) brain.rising = true; else if (brain.rise < 0.2) brain.rising = false;
    if (extEars.talkEnd && micTalk > 0.2 && t - (brain.lastShout ?? -99) > 12) { brain.lastShout = t; answer(extEars.talkEnd); }
  }
  brain.level = Math.max(peak, (brain.level || 0) * 0.88);   // for the mic meter
  if (inputMode) { if (ext.node) live.advance(ext.ctx.currentTime); else live.updateWave(dt, t, ext.bufT, ext.ctx.sampleRate); } // kicks are timed from the raw samples
  brain.bassFast += (bass - brain.bassFast) * Math.min(1, dt * 12);
  brain.bassSlow += (bass - brain.bassSlow) * Math.min(1, dt * 0.35);
  // dead air
  // silence only counts as dead air once a set has started
  if (quiet && !talking && t - brain.lastHeard < 60) brain.dead += dt; else brain.dead = Math.max(0, brain.dead - dt * 3);
  if (!quiet) brain.lastHeard = t;
  // the mix: both decks audible at once
  const both = !solo && aud[0] > 0.2 && aud[1] > 0.2;
  let wreck = false, inSync = false;
  if (both) {
    let r = a.effBpm / b.effBpm; while (r > 1.42) r /= 2; while (r < 0.7) r *= 2;
    const bpmErr = Math.abs(r - 1), ph = Math.abs(b.phaseDiff(a));
    wreck = bpmErr > 0.012 || ph > 0.1;
    inSync = bpmErr < 0.004 && ph < 0.045;
    if (wreck) brain.clash += dt * (bpmErr > 0.03 || ph > 0.25 ? 1.6 : 1); else brain.clash = Math.max(0, brain.clash - dt * 1.5);
    if (inSync) brain.blend += dt; else brain.blend = Math.max(0, brain.blend - dt * 2.5);
    if (!keyOk(a.t.key, b.t.key)) brain.keyBad += dt; else brain.keyBad = Math.max(0, brain.keyBad - dt);
  } else { brain.clash = Math.max(0, brain.clash - dt * 2); brain.blend = Math.max(0, brain.blend - dt * 1.5); brain.keyBad = Math.max(0, brain.keyBad - dt); }
  if (peak > 0.97) brain.clip += dt; else brain.clip = Math.max(0, brain.clip - dt * 2);
  // external input counts as playing when it is loud enough to hear over the room
  if (solo && ext.mic ? !quiet && !talking : peak > 0.02) brain.lastLoud = t;   // someone talking is not music
  const playing = solo ? t - (brain.lastLoud ?? -9) < 0.6 : aud[0] > 0.05 || aud[1] > 0.05; // a mic is playing while it was loud a moment ago
  brain.playing = playing && brain.dead < 0.25;
  if (brain.playing) auto.lastPlay = t;
  // hype drifts toward the energy of the music, pushed by good blends and dragged by mistakes
  const target = playing ? 64 + 34 * brain.bassSlow : 55;   // a happy room: it settles well above 'bored' while music plays
  let d = (target - brain.hype) * 0.18;
  if (brain.blend > 4) d += 2.5;
  d -= Math.min(brain.clash, 6) * 1.8;
  if (brain.dead > 1.5) d -= 7;
  if (brain.keyBad > 6) d -= 1.5;
  if (brain.clip > 1) d -= 1.5;
  brain.hype = THREE.MathUtils.clamp(brain.hype + d * dt, 0, 100);

  // big drop: bass slams back after a quiet stretch
  if (remote.on) { /* the DJ's club says when builds and drops happen */ } else if (!playing) brain.lowSince = 0; else if (brain.bassFast < 0.28) brain.lowSince += dt; else if ((brain.bassFast > 0.55 && (!hear.heard || hear.kick > 0.05)) || (hear.kickNow && bass > 0.6)) {   // it takes a real kick: a roaring riser fills the low end too   // the drop is called on its first kick, not once the average has caught up
    if (brain.lowSince > 3.5 && t - brain.lastDrop > 8) { brain.lastDrop = t; brain.hype = Math.min(100, brain.hype + (light.style === 'chill' ? 10 : 22)); }
    brain.lowSince = 0;
  }
  // a clean blend gets noticed straight away; a sustained one gets a bigger reaction
  if (brain.blend > 3 && t - brain.lastMixCheer > 12) { brain.lastMixCheer = t; someone('point', ['TUNE!', 'SMOOTH!']); const fan = pick(people.filter((q) => !q.busy && q.actions.thumbsup)); if (fan) react(fan, 'thumbsup'); }
  if (brain.blend > 8 && t - brain.lastMixCheer > 12) { brain.lastMixCheer = t; someone('cheer', ['YES DJ!']); }
  // the moment a mix goes wrong, the nearest people boo, without waiting for the clash to build
  const wreckingNow = brain.clash > 0.6;
  if (wreckingNow && !brain.wrecking && t - brain.lastBoo > 2) {
    brain.lastBoo = t;
    someone('boo', ['BOOO!', 'SYNC IT!']);
    someone('boo', ['WHAT IS THAT?']);
  }
  brain.wrecking = wreckingNow;
  // perfect, in-key blend at high hype: very rarely a bra hits the booth
  if (brain.blend > 16 && keyOk(a.t && a.t.key, b.t && b.t.key) && brain.hype > 70 && t - brain.lastBra > 45 && Math.random() < dt * 0.15) { brain.lastBra = t; throwAt('bra'); }
  // train-wrecks, clashing keys, silence
  if (brain.clash > 0.6) for (const p of people) if (Math.random() < dt * 0.35) react(p, 'boo', Math.random() < 0.5 ? ['BOOO!', 'SYNC IT!', 'BOOO'] : null);
  if (brain.keyBad > 8) for (const p of people) if (Math.random() < dt * 0.05) react(p, 'boo', ['OFF KEY!']);
  if (brain.dead > 3) for (const p of people) if (Math.random() < dt * 0.4) react(p, 'boo', ['HELLO??', 'BOOO!', 'MUSIC!']);
  if ((brain.clash > 5 || brain.dead > 5) && t - brain.lastDrink > 9 && Math.random() < dt * 0.35) { brain.lastDrink = t; throwAt('drink'); }
  if ((brain.clash > 7 || brain.dead > 8) && t - brain.lastFall > 20 && Math.random() < dt * 0.08) { brain.lastFall = t; const p = pick(people.filter((q) => !q.busy)); if (p) react(p, 'fall', ['…'], true); }
  if (brain.clip > 2) for (const p of people) if (Math.random() < dt * 0.06) say(p, 'TOO LOUD!');

  brain.mood = !playing ? (brain.dead > 3 ? 'Dead air! The crowd is turning' : 'Waiting for music')
    : brain.clash > 0.6 ? 'Train-wreck! Fix the sync'
    : brain.hype > 85 ? 'Going wild' : brain.hype > 70 ? 'Loving it' : brain.hype > 50 ? 'Dancing' : brain.hype > 38 ? 'Bored' : brain.hype > 22 ? 'Restless' : 'Angry';
}

// ------------------------------------------------------------------ people
function pick(a) { return a.length ? a[Math.floor(Math.random() * a.length)] : null; }
function someone(clip, lines) { const p = pick(people.filter((q) => !q.busy)); if (p) react(p, clip, lines); }
// the whole crowd reacts, but not in one frame: the move rolls through the room, and only some people shout, each at their own moment
function everyone(clip, chance, lines) {
  for (const p of people) {
    setTimeout(() => react(p, clip, null), rnd(0, 1800));
    if (lines && Math.random() < chance) setTimeout(() => say(p, pick(lines)), rnd(300, 3800));
  }
}

// One move melts into another: the new move starts straight away, the body keeps the difference from where it was, and that difference dies away.
// (Averaging two dances instead can flip an arm right round when they disagree, and jumps if you change your mind halfway.)
function blendTo(o, act, secs) {
  if (o.mixTo === act) { act.paused = false; return true; }          // already doing it: leave it where it is in the move
  if (o.mixTo) { o.mixTo.stop(); o.melt = { age: 0, secs, fresh: true }; }
  o.mixTo = act; act.reset().setEffectiveWeight(1).play();
  return false;
}
const _meltQ = new THREE.Quaternion(), _meltI = new THREE.Quaternion();
const poseOf = (o) => { if (!o.pose) { o.pose = []; o.root.traverse((b) => { if (b.isBone) o.pose.push({ b, raw: b.quaternion.clone(), out: b.quaternion.clone(), off: new THREE.Quaternion() }); }); o.hipOut = new THREE.Vector3(); o.hipOff = new THREE.Vector3(); } return o.pose; };
function poseBefore(o) { for (const e of poseOf(o)) e.b.quaternion.copy(e.raw); if (o.hipRaw && o.rig.hips) o.rig.hips.position.copy(o.hipRaw); }
function poseAfter(o, dt) {
  const P = poseOf(o), m = o.melt, hips = o.rig.hips; for (const e of P) e.raw.copy(e.b.quaternion); if (hips) (o.hipRaw ||= new THREE.Vector3()).copy(hips.position);
  if (m) {
    if (m.fresh) { m.fresh = false; for (const e of P) { e.off.copy(e.out).multiply(_meltI.copy(e.raw).invert()); if (e.off.w < 0) e.off.set(-e.off.x, -e.off.y, -e.off.z, -e.off.w); } if (hips) o.hipOff.copy(o.hipOut).sub(hips.position); }
    m.age += dt; const x = Math.min(1, m.age / m.secs), k = 1 - x * x * x * (x * (x * 6 - 15) + 10);
    if (x >= 1) o.melt = null; else { for (const e of P) { _meltQ.identity().slerp(e.off, k); e.b.quaternion.premultiply(_meltQ); } if (hips) hips.position.addScaledVector(o.hipOff, k); }
  }
  for (const e of P) e.out.copy(e.b.quaternion); if (hips) o.hipOut.copy(hips.position);
}
function react(p, clip, lines, force) {
  if (!p || (p.busy && !force)) return;
  if (clip === 'cheer') clip = p.actions.hype ? 'hype' : 'clap';
  if (clip === 'fall' && p.actions.talk) clip = 'boo'; // scanned people don't keel over
  if (clip === 'laugh') return; // the laugh's lean looked wrong, so nobody does it
  const act = p.actions[clip]; if (!act || act === p.mixTo) return;   // already doing it
  p.busy = true;
  sfx.react(clip);
  blendTo(p, act, 0.5); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.timeScale = p.rate || 1;
  const dur = act.getClip().duration * 1000 + (clip === 'fall' ? 3200 : 0);
  if (lines) say(p, pick(lines));
  if (clip === 'throw') setTimeout(() => launch(p, p.throwing || 'drink'), 380);
  clearTimeout(p.timer);
  p.timer = setTimeout(() => { p.busy = false; p.loopName = null; }, dur);
}

function throwAt(kind) {
  const p = pick(people.filter((q) => !q.busy)); if (!p) return;
  p.throwing = kind;
  react(p, 'throw', kind === 'bra' ? ['FOR YOU DJ!', '😍'] : ['TERRIBLE!', 'BOOO!', 'GET OFF!']);
}

function launch(p, kind) {
  const hand = p.hand ? p.hand.getWorldPosition(new THREE.Vector3()) : p.root.position.clone().add(new THREE.Vector3(0, 1.7, 0));
  const target = kind === 'drink' ? new THREE.Vector3(rnd(-0.25, 0.25), 1.55, -0.25) : new THREE.Vector3(rnd(-0.4, 0.4), TABLE_Y, TABLE_Z);
  const T = kind === 'drink' ? 0.75 : 0.95;
  const g = -9.8;
  const v = new THREE.Vector3((target.x - hand.x) / T, (target.y - hand.y - 0.5 * g * T * T) / T, (target.z - hand.z) / T);
  const mesh = kind === 'drink' ? makeCup() : makeBra();
  mesh.position.copy(hand);
  scene.add(mesh);
  flying.push({ mesh, v, kind, t: 0, T, spin: new THREE.Vector3(rnd(-8, 8), rnd(-6, 6), rnd(-8, 8)), done: false });
}

function makeCup() {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.12, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xff2a3a, roughness: 0.5, side: THREE.DoubleSide }));
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.042, 14), new THREE.MeshStandardMaterial({ color: 0xffb53c, emissive: 0x6a3a00, roughness: 0.2 }));
  liquid.rotation.x = -Math.PI / 2; liquid.position.y = 0.04;
  g.add(cup, liquid);
  return g;
}
function makeBra() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xff4fa3, roughness: 0.45, side: THREE.DoubleSide });
  for (const x of [-0.07, 0.07]) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m); c.position.x = x; c.rotation.x = Math.PI / 2; g.add(c); }
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.007, 6, 30, Math.PI), m); strap.rotation.z = Math.PI; strap.position.y = 0.02; g.add(strap);
  return g;
}

function updateFlying(dt) {
  for (const f of flying) {
    if (f.done) { f.life -= dt; if (f.life <= 0) { scene.remove(f.mesh); f.dead = true; } continue; }
    f.t += dt;
    f.v.y += -9.8 * dt;
    f.mesh.position.addScaledVector(f.v, dt);
    f.mesh.rotation.x += f.spin.x * dt; f.mesh.rotation.y += f.spin.y * dt; f.mesh.rotation.z += f.spin.z * dt;
    if (f.t >= f.T) {
      f.done = true;
      if (f.kind === 'drink') { splashHit(); scene.remove(f.mesh); f.dead = true; }
      else { f.mesh.position.set(f.mesh.position.x, TABLE_Y + 0.01, TABLE_Z); f.mesh.rotation.set(-Math.PI / 2.4, rnd(-0.6, 0.6), 0); f.life = 9; toast('A bra landed on the decks. Perfect mix!'); }
    }
  }
  for (let i = flying.length - 1; i >= 0; i--) if (flying[i].dead) flying.splice(i, 1);
}

function splashHit() {
  splash.style.setProperty('--sx', rnd(35, 65) + '%'); splash.style.setProperty('--sy', rnd(30, 55) + '%');
  splash.innerHTML = Array.from({ length: 26 }, () => { const s = rnd(4, 18); return `<i style="left:${rnd(15, 85)}%;top:${rnd(10, 80)}%;width:${s}px;height:${s * rnd(1, 1.8)}px"></i>`; }).join('');
  splash.classList.add('hit');
  requestAnimationFrame(() => requestAnimationFrame(() => splash.classList.remove('hit')));
  toast('Drink to the face. The crowd hates this mix.');
}
function toast(msg) { const t = document.getElementById('toast'); if (!t) return; t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }

// floating speech text above heads
function say(p, line) {
  if (!line) return;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
  const g = cv.getContext('2d');
  g.font = "800 46px 'Barlow Semi Condensed', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(line, 128, 48);
  const bad = /BOO|SYNC|TERRIBLE|GET OFF|HELLO|MUSIC|OFF KEY|LOUD/.test(line);
  g.fillStyle = bad ? '#ff5a5a' : '#ffe14a'; g.fillText(line, 128, 48);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(0.9, 0.34, 1);
  sp.position.copy(p.root.position).add(new THREE.Vector3(rnd(-0.1, 0.1), 2.05, 0));
  scene.add(sp);
  texts.push({ sp, life: 1.6 });
}
function updateTexts(dt) {
  for (const x of texts) { x.life -= dt; x.sp.position.y += dt * 0.35; x.sp.material.opacity = Math.min(1, x.life / 0.5); if (x.life <= 0) { scene.remove(x.sp); x.sp.material.map.dispose(); x.sp.material.dispose(); } }
  for (let i = texts.length - 1; i >= 0; i--) if (texts[i].life <= 0) texts.splice(i, 1);
}

// keep each person on the right loop, locked to the master deck's beat
// ------------------------------------------------------------------ crowd behaviour
// Everyone has a style and a mood (the crowd meter). Every few seconds each person decides what to do:
// dance (switching between their dance styles every phrase), talk to a friend, film on their phone, have a drink,
// look around, or a one-off move. The music's big moments (drops, build-ups, the DJ's kiss) trigger reactions.
const has = (p, c) => !!p.actions[c];
function holdFor(p, clip, secs, yawTo) {
  if (!has(p, clip) || p.busy) return false;
  p.hold = { name: clip, until: clock.elapsedTime + secs };
  if (yawTo) p.yawTarget = yawTo; return true;
}
function turnTo(p, q) { // yaw (relative to facing the booth) that points p at q
  const d = q.root.position.clone().sub(p.root.position);
  let a = Math.atan2(d.x, d.z) - p.face; a = Math.atan2(Math.sin(a), Math.cos(a));
  return THREE.MathUtils.clamp(a, -1.6, 1.6);
}
function chat(p, t) { // two friends turn in, one talks into the other's ear, then a laugh
  const f = (p.friends || []).find((q) => !q.busy && !q.hold);
  if (!f || !has(p, 'talk')) return false;
  const secs = rnd(4, 7);
  holdFor(p, 'talk', secs, turnTo(p, f)); p.look = f;
  if (!holdFor(f, has(f, 'listen') ? 'listen' : 'idle', secs, turnTo(f, p))) f.yawTarget = turnTo(f, p);
  f.look = p;
  setTimeout(() => { if (has(f, 'laugh') && Math.random() < 0.6) react(f, 'laugh'); else if (has(p, 'laugh') && Math.random() < 0.3) react(p, 'laugh'); }, secs * 1000 + 200);
  return true;
}
function think1(p, t, playing) {
  if (p.busy || p.hold) return;
  if (p.robot) { // the robot dances, scans the room and does the odd stiff gesture, but doesn't chat or drink
    const once = ['wave', 'point', 'handsup'].filter((c) => has(p, c));
    if (playing && brain.hype > 60 && Math.random() < 0.2 && once.length) react(p, pick(once));
    return;
  }
  const mood = brain.hype + p.bias, r = Math.random();
  const social = p.style === 'social' ? 0.45 : p.style === 'chill' ? 0.25 : 0.12;
  if (!playing) { // waiting for music: chat, drink, look about
    if (r < 0.4 + social && chat(p, t)) return;
    if (r < 0.75 && holdFor(p, pick(['drink', 'phone_check'].filter((c) => has(p, c))) || 'idle', rnd(6, 12))) return;
    if (has(p, 'lookaround')) react(p, 'lookaround');
    return;
  }
  if (mood < 44) { // bored: phones out, drinks, chatting
    if (r < 0.35 && holdFor(p, 'phone_check', rnd(5, 10))) return;
    if (r < 0.6 && holdFor(p, 'drink', rnd(6, 10))) return;
    if (r < 0.8 && chat(p, t)) return;
    if (has(p, 'lookaround')) react(p, 'lookaround');
    return;
  }
  // into it: mostly dancing, with the odd moment
  if (r < social * 0.4 && chat(p, t)) return;
  if (p.style === 'filmer' && r < 0.3 && holdFor(p, 'phone_film', rnd(4, 7))) return;
  if (r < 0.12 && holdFor(p, 'drink', rnd(4, 6))) return;
  if (r > 0.62 && r < 0.62 + (mood > 72 ? 0.3 : 0.14)) { raise(p, pick(['pump', 'pump', 'point', 'both']), rnd(2.5, 6)); return; }   // a fist pump, a point at the DJ
  const once = ['hairflip', 'clap', 'sing', 'wave', 'handsup'].filter((c) => has(p, c));
  if (r < 0.35 && once.length) react(p, pick(once));
}
const crowdEvents = { drop: -99, djKiss: -99, build: false, lasers: false };
function crowdMoments(t, playing) {
  // A drop uses moves present on the new rigs: a few clap or rally, while the
  // rest change into a stronger dance at slightly different moments.
  if (brain.lastDrop !== crowdEvents.drop) {
    crowdEvents.drop = brain.lastDrop;
    for (const p of people) {
      if (!playing) continue;
      if (Math.random() < 0.6) p.swapAt = t + rnd(0.05, 1.6);   // most people change up, each in their own moment
      p.hold = null; p.nextThink = Math.max(p.nextThink, t + rnd(4, 8));
      const chance = light.style === 'chill' ? 0.12 : p.style === 'chill' ? 0.2 : 0.35;
      if (!p.busy && Math.random() < chance) setTimeout(() => react(p, p.actions.hype && Math.random() < 0.45 ? 'hype' : 'clap'), rnd(100, 800));
      // the room goes off: hands in the air, people jumping on the beat and pressing towards the booth
      if (light.style !== 'chill' || Math.random() < 0.25) {
        const wild = p.style === 'raver' ? 0.85 : p.style === 'chill' ? 0.4 : 0.65;
        if (Math.random() < wild) setTimeout(() => raise(p, pick(['both', 'both', 'both', 'pump', 'pump', 'phone']), rnd(5, 11)), rnd(0, 900));
        if (Math.random() < wild * 0.8) p.jumpUntil = t + rnd(4, 9);
        p.surgeUntil = t + rnd(8, 16);
      }
    }
  }
  // Use a smaller groove during a breakdown; these rigs have no hands-up clip.
  const build = playing && brain.lowSince > 2.5;
  if (build && !crowdEvents.build) for (const p of people) {
    if (Math.random() < 0.4) setTimeout(() => { if (brain.lowSince > 2) p.dance = p.dances.includes('dance5') && Math.random() < 0.5 ? 'dance5' : 'dance4'; }, rnd(0, 4000));   // some people ease off into a smaller groove, at different times
    if (light.style !== 'chill' && Math.random() < 0.4) setTimeout(() => { if (brain.lowSince > 2) raise(p, 'both', rnd(4, 8)); }, rnd(200, 3000));   // hands creep up as it builds
  }
  crowdEvents.build = build;
  // the lasers come in: hands go up across the floor, a few at a time, and stay up for a while
  const lasersOn = playing && !!auto.laser;
  if (lasersOn && !crowdEvents.lasers) {
    for (const p of people) {
      if (p.robot) continue;
      if (!has(p, 'handsup')) { if (Math.random() < (p.style === 'chill' ? 0.25 : 0.55)) setTimeout(() => { if (auto.laser) raise(p, pick(['both', 'both', 'point', 'phone']), rnd(4, 9)); }, rnd(150, 1400)); continue; }
      const chance = p.style === 'chill' ? 0.3 : p.style === 'filmer' ? 0.35 : 0.75;
      if (Math.random() < chance) setTimeout(() => { if (auto.laser) holdFor(p, 'handsup', rnd(4, 9)); }, rnd(150, 1400));
    }
  }
  crowdEvents.lasers = lasersOn;
  // the DJ blew a kiss: some blow one back, others wave
  if (dj && dj.kissAt && dj.kissAt !== crowdEvents.djKiss) {
    crowdEvents.djKiss = dj.kissAt;
    for (const p of people) if (Math.random() < 0.5) setTimeout(() => react(p, has(p, 'kiss') && Math.random() < 0.5 ? 'kiss' : has(p, 'wave') ? 'wave' : 'cheer'), rnd(900, 2000));
  }
}
const _v = new THREE.Vector3(), DJ_HEAD = new THREE.Vector3(0, 1.85, 0);
// pick a move that fits the music: energy (and tempo) set how big, the dancer's own sex which of the big ones they use
// Shares the dances out: whatever the fewest people are doing, and never what somebody close by is doing, so no two neighbours look like copies.
function chooseDance(p, bpm) {
  const e = brain.hype + p.bias + (bpm > 138 ? 8 : bpm < 108 ? -10 : 0) + (light.style === 'chill' ? -30 : 0);
  const tier = e > 72 ? 'high' : e > 56 ? 'mid' : 'calm';
  const pool = (TIERS[tier][p.sex] || TIERS[tier].m).filter((d) => (p.dances.includes(d) || (d === 'hype' && has(p, d) && p.style !== 'chill')) && d !== p.dance);
  let best = p.dance, low = 1e9;
  for (const d of pool) {
    let c = Math.random() * 1.6;
    for (const q of people) if (q !== p && q.dance === d) { const dist = Math.hypot(q.home.x - p.home.x, q.home.z - p.home.z); c += 1 + (dist < 1.9 ? 2.5 : 0) + (q.mir === p.mir ? 0.4 : 0); }
    if (c < low) { low = c; best = d; }
  }
  return best;
}
// where in the dance to come in: on the beat, but as far as possible from anyone else doing the same one
function danceStart(p, name, beats) {
  const cb = CLIP_BEAT[name], dur = p.actions[name].getClip().duration, step = cb ? 60 / cb[0] : 0.5, n = Math.max(1, Math.floor(dur / step));
  const others = people.filter((q) => q !== p && q.loopName === name && q.loop).map((q) => q.loop.time);
  const pos = beats != null ? fr((beats + p.lag + p.off) / (p.half || 1)) * step : Math.random() * step; let best = 0, far = -1;
  for (let k = 0; k < 6; k++) {
    const at = (((cb ? cb[1] : 0) + pos + Math.floor(Math.random() * n) * step) % dur + dur) % dur;
    let d = dur; for (const o of others) { const x = Math.abs(o - at); d = Math.min(d, x, dur - x); }
    if (d > far) { far = d; best = at; }
  }
  return best;
}
function applyRemote(t) {
  if (remote.on && performance.now() - remote.rx > 1500) endSync(); // the DJ's packets stopped: back to following the sound
  if (!remote.on) return;
  const p = remote.p, el = (performance.now() - remote.rx) / 1000, beat = remoteBeat(), perBeat = p.bpm / 60;
  brain.playing = p.playing; brain.hype = p.hype; brain.bassFast = p.bf; brain.bassSlow = p.bs; brain.lowSince = p.low + el;
  brain.talk = Number.isFinite(p.talk) ? p.talk : 0; brain.rise = Number.isFinite(p.rise) ? p.rise : 0; brain.rising = brain.rise > 0.35;
  const dropAge = p.drop + el;
  if (brain.playing) auto.lastPlay = t;
  light.style = p.style; light.intensity = p.k; light.on = p.on; Object.assign(light.fx, p.fx);
  for (let i = 0; i < light.colours.length; i++) light.colours[i] = !!p.col[i];
  look.name = p.look; look.block = Math.floor(beat / 8);
  auto.laser = p.laser; auto.laserEnd = beat + p.laserLeft - el * perBeat; auto.blindUntil = beat + p.blindLeft - el * perBeat;
  // A timestamp recomputed every frame drifts slightly and looks like a new
  // event to the crowd. Keep it stable, changing it only on a genuine new drop.
  if (remote.prevDrop != null && dropAge < remote.prevDrop - 0.5 && dropAge < 3) { brain.lastDrop = t - dropAge; auto.drop = brain.lastDrop; sfx.drop(); }
  remote.prevDrop = dropAge;
  if (p.co2 - el > 0.3) { if (!remote.co2) { remote.co2 = true; light.sfx.co2 = t + p.co2 - el; sfx.co2(); } } else remote.co2 = false;
}
// what the DJ sends: everything a listener's club needs to do the same show
function syncPacket() {
  const t = clock.elapsedTime;
  return { beat: curBeat, bpm: curBpm, playing: brain.playing, hype: brain.hype, bf: brain.bassFast, bs: brain.bassSlow, low: brain.lowSince, drop: t - brain.lastDrop,
    style: light.style, k: light.intensity, col: light.colours.map(Boolean), on: light.on, fx: { ...light.fx }, look: look.name,
    laser: auto.laser || null, laserLeft: auto.laser ? Math.max(0, auto.laserEnd - curBeat) : 0, blindLeft: Math.max(0, auto.blindUntil - curBeat), co2: Math.max(0, (light.sfx.co2 || 0) - t),
    talk: +(brain.talk || 0).toFixed(2), rise: +(brain.rise || 0).toFixed(2), scene: scn.name, sceneStart: scn.start, sceneUntil: scn.until, preDrop: !!light.preDrop };
}
// In the standing poses (idle, look around, talk) the scanned bodies let their hands drift in and overlap in front of the
// body, which reads as crossed arms. Swing both upper arms a little out from the sides, eased in and out so nothing pops.
const SPREAD_CLIPS = new Set(['idle', 'lookaround', 'talk']);
const _sq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _ax = new THREE.Vector3(), _lv = new THREE.Vector3(), _rv = new THREE.Vector3();
function spreadArms(p, dt) {
  if (!p.armL || !p.armR) return;
  p.spread += ((SPREAD_CLIPS.has(p.loopName) && !p.busy ? 1 : 0) - p.spread) * Math.min(1, dt * 4);
  if (p.spread < 0.01) return;
  if (p.armSide == null) {
    p.root.updateMatrixWorld(true); p.armL.getWorldPosition(_lv); p.armR.getWorldPosition(_rv);
    p.armSide = p.root.worldToLocal(_lv).x > p.root.worldToLocal(_rv).x ? 1 : -1;
    p.foreL = p.armL.children.find((c) => c.isBone); p.foreR = p.armR.children.find((c) => c.isBone); p.armAng = 0.26;
  }
  _ax.set(0, 0, 1).applyQuaternion(p.root.quaternion);
  const swing = (bone, side, ang) => {
    _sq.setFromAxisAngle(_ax, side * ang);
    bone.parent.getWorldQuaternion(_pq);
    bone.quaternion.premultiply(_pq.clone().invert().multiply(_sq).multiply(_pq));
  };
  const apply = () => {
    const ang = p.armAng * p.spread;
    swing(p.armL, p.armSide, ang); swing(p.armR, -p.armSide, ang);
    if (p.foreL && p.foreR) { swing(p.foreL, p.armSide, ang * 0.6); swing(p.foreR, -p.armSide, ang * 0.6); }
  };
  apply();
  // if the hands still end up together, open the arms a little more until they clear; relax again when they do
  if (p.hand && p.handL) {
    p.root.updateMatrixWorld(true); p.hand.getWorldPosition(_lv); p.handL.getWorldPosition(_rv);
    const gap = _lv.distanceTo(_rv);
    if (gap < 0.22) p.armAng = Math.min(0.8, p.armAng + dt * 1.2);
    else if (gap > 0.32) p.armAng = Math.max(0.26, p.armAng - dt * 0.4);
  }
}

// ------------------------------------------------------------------ body mechanics
// Hand-made movement laid over the mocap: aim a limb along a direction, reach a hand to a point in the room,
// and remember the bones that were touched so every frame starts from the clip's own pose.
const Q_ID = new THREE.Quaternion();
const _m1 = new THREE.Vector3(), _m2 = new THREE.Vector3(), _m3 = new THREE.Vector3(), _mq = new THREE.Quaternion(), _mp = new THREE.Quaternion();
const _r1 = new THREE.Vector3(), _r2 = new THREE.Vector3(), _r3 = new THREE.Vector3(), _r4 = new THREE.Vector3(), _r5 = new THREE.Vector3();
const _u1 = new THREE.Vector3();
const fr = (x) => x - Math.floor(x);
function rigBones(root) {
  const by = {}; root.traverse((o) => { if (o.isBone) by[o.name.replace(/^mixamorig:?/, '')] = o; });
  const g = { hips: by.Hips, spine: by.Spine, chest: by.Spine2, neck: by.Neck, head: by.Head, armL: by.LeftArm, armR: by.RightArm, foreL: by.LeftForeArm, foreR: by.RightForeArm,
    handL: by.LeftHand, handR: by.RightHand, midL: by.LeftHandMiddle1, midR: by.RightHandMiddle1,
    legL: by.LeftUpLeg, legR: by.RightUpLeg, shinL: by.LeftLeg, shinR: by.RightLeg, footL: by.LeftFoot, footR: by.RightFoot };
  g.list = Object.values(g).filter(Boolean); g.saved = null;
  return g;
}
function rigRestore(g) { if (g && g.hipsAt) { g.hips.position.copy(g.hipsAt); g.hipsAt = null; } if (g && g.saved) for (let i = 0; i < g.list.length; i++) g.list[i].quaternion.copy(g.saved[i]); }
function rigSave(g) { if (!g) return; g.saved ||= g.list.map(() => new THREE.Quaternion()); for (let i = 0; i < g.list.length; i++) g.saved[i].copy(g.list[i].quaternion); }
// swing a bone so the line from it to its child points along dir (room space), by weight w
function aimBone(bone, child, dir, w) {
  bone.getWorldPosition(_m1); child.getWorldPosition(_m2);
  swingBone(bone, _m2.sub(_m1), dir, w);
}
// turn a bone so its own forward (z) axis points along dir: used to point a head where it should look
function faceBone(bone, dir, w) {
  bone.updateWorldMatrix(true, false); const e = bone.matrixWorld.elements;
  swingBone(bone, _m2.set(e[8], e[9], e[10]), dir, w);
}
function swingBone(bone, from, dir, w) {
  from.normalize(); _m3.copy(dir).normalize();
  _mq.setFromUnitVectors(from, _m3); if (w < 1) _mq.slerp(Q_ID, 1 - w);
  bone.parent.getWorldQuaternion(_mp);
  bone.quaternion.premultiply(_mp).premultiply(_mq).premultiply(_mp.invert());
}
// two-bone reach: put the hand on a point, with the elbow pushed towards the pole direction
function reach(arm, fore, hand, target, pole, w) {
  arm.getWorldPosition(_r1); fore.getWorldPosition(_r2); hand.getWorldPosition(_r3);
  const l1 = _r1.distanceTo(_r2), l2 = _r2.distanceTo(_r3);
  _r4.copy(target).sub(_r1); const d = THREE.MathUtils.clamp(_r4.length(), Math.abs(l1 - l2) + 0.001, (l1 + l2) * 0.999); _r4.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _r5.copy(pole).addScaledVector(_r4, -pole.dot(_r4)).normalize();
  _r2.copy(_r4).multiplyScalar(a).addScaledVector(_r5, h);          // shoulder to elbow
  _r3.copy(_r4).multiplyScalar(d).sub(_r2);                          // elbow to hand
  aimBone(arm, fore, _r2, w); aimBone(fore, hand, _r3, w);
}
// arms in the air: a fist pump on the beat, both hands up and waving, or a point at the booth
function raise(p, kind, secs) {
  if (p.robot || !p.rig || !p.rig.armL || !p.rig.armR) return;
  const now = clock.elapsedTime;
  if (p.raise && p.up > 0.1) {   // an arm is already up: keep it there, or bring it down before doing something else with it
    if (p.raise.kind === kind) p.raise.until = Math.max(p.raise.until, now + secs); else { p.raise.until = Math.min(p.raise.until, now); p.nextRaise = [kind, secs]; }
    return;
  }
  p.nextRaise = null;
  p.raise = { until: now + secs, kind, side: kind === 'both' ? 0 : Math.random() < 0.5 ? 1 : -1 };
}
function raiseArms(p, hit, side, b) {
  const o = p.own, sw = (sgn) => Math.sin((b * (o.hopHalf ? 0.5 : 1) + o.ph + sgn * o.uneven * 0.4) * Math.PI) * o.wave;   // hands wave on their own, not as a pair
  const g = p.rig, kind = p.raise.kind, w = p.up * p.up * (3 - 2 * p.up), yaw = p.root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
  const room = (x, y, z) => _u1.set(x * c + z * s, y, -x * s + z * c);   // body space (x: their left, z: forwards) to the room
  const arm = (sgn, a, f, h) => {
    if (!a || !f || !h) return;
    if (kind === 'point') { aimBone(a, f, room(sgn * 0.25, 0.5, 1), w); aimBone(f, h, room(sgn * 0.08, 0.55 + 0.3 * hit, 1), w); }
    else if (kind === 'phone') { aimBone(a, f, room(sgn * 0.12, 0.05, 1), w); aimBone(f, h, room(-sgn * 0.22, 1, 0.42), w); }
    else if (kind === 'both') { aimBone(a, f, room(sgn * 0.42 * o.wide + sw(sgn) * 0.25, o.high * (1 + sgn * o.uneven), 0.2 + o.bend), w); aimBone(f, h, room(sgn * (0.12 - 0.3 * o.bend) + sw(sgn) * 0.45, 1, 0.1 + 0.25 * hit * o.bend), w); }
    else { aimBone(a, f, room(sgn * 0.3 * o.wide, o.high, 0.3 + o.bend * 0.5), w); aimBone(f, h, room(sgn * 0.05 + 0.15 * sw(sgn), 1, 0.1 + (0.5 + 0.6 * o.wave) * hit), w); }
  };
  if (p.raise.side >= 0) arm(1, g.armL, g.foreL, g.handL);
  if (p.raise.side <= 0) arm(-1, g.armR, g.foreR, g.handR);
}
// Everyone on the floor moves with the kick, each in their own way: a dip through the knees, a lean from foot to foot, a chest hit and a
// head nod that lands a touch late. Drops send people jumping and pressing towards the booth, with hands going up.
function grooveBody(p, dt, t, beats, playing) {
  const g = p.rig, chill = light.style === 'chill', rave = light.style === 'rave';
  const dancing = playing && !p.busy && !p.hold && (DANCES.includes(p.loopName) || p.loopName === 'hype');
  const ez = (cur, to, rate) => cur + (to - cur) * Math.min(1, dt * rate);
  p.groove = ez(p.groove, dancing ? 1 : 0, 3);
  p.jump = ez(p.jump, dancing && t < p.jumpUntil ? 1 : 0, 4);
  p.surge = ez(p.surge, playing && t < p.surgeUntil ? 1 : 0, 1.1);
  const raising = playing && !p.busy && !!p.raise && t < p.raise.until;
  p.up = ez(p.up, raising ? 1 : 0, (raising ? 4.5 : 3) * p.own.quick);
  const o = p.own, b = (beats != null ? beats : t * 2.07) + ownLag(p, t), rate = chill || p.half === 2 ? 0.5 : 1;
  // each person leans their own way, some every beat and some every other, and puts more in at some moments than others
  const hit = thump(b * rate, 2), late = thump(b * rate * (o.slow < 1 ? 0.5 : 1) - o.late, 2), side = o.way * Math.sin((b * rate * o.slow + o.ph * 0.3) * Math.PI);
  const amp = p.groove * p.energy * (0.5 + brain.hype / 120) * (chill ? 0.6 : rave ? 1.2 : 1) * (0.8 + 0.4 * wob(p, t, 0.37, 2));
  const hx = -p.home.x, hz = -p.home.z, hl = Math.hypot(hx, hz) || 1, push = 0.32 * p.surge;
  const yaw = p.face + p.yaw + 0.16 * wob(p, t, 0.17, 3), sx = side * 0.035 * amp * o.side;
  p.root.rotation.set(0, yaw, 0);
  const hop = Math.max(0, Math.sin(fr(b * (o.hopHalf ? 0.5 : 1)) * Math.PI * (o.hopHalf ? 2 : 1))) * 0.11 * o.hop * p.jump;
  p.root.position.set(p.home.x + Math.sin(t * 0.13 + p.seed) * 0.1 + hx / hl * push, hop,
    p.home.z + Math.cos(t * 0.11 + p.seed * 1.7) * 0.1 + hz / hl * push);
  if (!g) return;
  if (amp > 0.01 && g.hips && g.footL && g.footR) plantFeet(p, sx, -0.04 * hit * amp * o.dip * (1 - p.jump), side * 0.035 * amp * o.side);
  const w1 = wob(p, t, 0.5, 4), w2 = wob(p, t, 0.43, 5), w3 = wob(p, t, 0.61, 6);
  if (g.spine) { g.spine.rotateX(o.stoop + 0.02 * w1 + (amp > 0.01 ? 0.035 * hit * amp * o.dip : 0)); g.spine.rotateZ(o.roll + 0.018 * w2); }
  if (amp > 0.01) {
    if (g.chest) { g.chest.rotateX(0.06 * hit * amp * o.dip); g.chest.rotateY(side * 0.07 * amp * o.twist); }
    if (g.neck) g.neck.rotateX(0.05 * late * amp * o.nod);
    if (g.head) { g.head.rotateX(0.09 * late * amp * o.nod); g.head.rotateZ(side * -0.05 * amp * o.side); }
  }
  // arms carried their own way, never quite the same twice
  if (p.groove > 0.02) { const k = p.groove * o.loose;
    if (g.armL) { g.armL.rotateX(o.arms + 0.1 * k * w2); g.armL.rotateZ(0.09 * k * w3); } if (g.armR) { g.armR.rotateX(o.arms + 0.1 * k * w3); g.armR.rotateZ(0.09 * k * w1); }
    if (g.foreL) g.foreL.rotateZ(0.13 * k * w1); if (g.foreR) g.foreR.rotateZ(0.13 * k * w2); }
  if (p.nextRaise && p.up <= 0.1) raise(p, ...p.nextRaise);
  if (p.up > 0.01 && p.raise) raiseArms(p, hit, side, b * rate);
}

// move the hips (sideways, down, and a little tilt) and bend the knees to suit, so the shoes stay exactly where the dance put them
const _pf = [0, 1].map(() => ({ at: new THREE.Vector3(), q: new THREE.Quaternion(), pole: new THREE.Vector3() })), _kn = new THREE.Vector3(), _hp = new THREE.Vector3(), _fq = new THREE.Quaternion();
function plantFeet(p, dx, dy, tilt) {
  const g = p.rig, legs = [[g.legL, g.shinL, g.footL], [g.legR, g.shinR, g.footR]];
  p.root.updateMatrixWorld(true);
  legs.forEach(([up, shin, foot], i) => {
    const f = _pf[i]; f.at.setFromMatrixPosition(foot.matrixWorld); foot.getWorldQuaternion(f.q);
    _hp.setFromMatrixPosition(up.matrixWorld); _kn.setFromMatrixPosition(shin.matrixWorld);
    f.pole.copy(_kn).sub(_hp.add(f.at).multiplyScalar(0.5)).multiplyScalar(6).add(_kn.set(Math.sin(p.root.rotation.y), 0, Math.cos(p.root.rotation.y)).multiplyScalar(0.35));   // the knee keeps bending the way it already bends
  });
  const s = p.root.scale.x;
  g.hipsAt = (g.hipsAt || new THREE.Vector3()).copy(g.hips.position);
  g.hips.parent.getWorldQuaternion(_fq); _kn.set(dx / s, dy / s, 0).applyQuaternion(p.root.quaternion).applyQuaternion(_fq.invert());   // body space to whatever the hips hang from
  g.hips.position.add(_kn); g.hips.rotateZ(tilt); g.hips.updateWorldMatrix(true, true);
  legs.forEach(([up, shin, foot], i) => {
    const f = _pf[i]; reach(up, shin, foot, f.at, f.pole, 1);
    foot.parent.getWorldQuaternion(_fq); foot.quaternion.copy(_fq.invert().multiply(f.q));
  });
}

// the thump of a beat on a body: it gathers just before, lands on the beat, and eases off (x is in beats)
const thump = (x, k) => { x = fr(x); if (x > 0.8) { x = (x - 0.8) / 0.2; return x * x * (3 - 2 * x); } return Math.pow(1 - x / 0.8, k); };
// slow, smooth wandering between about -1 and 1, different for every person and every use
const wob = (p, t, speed, k) => (Math.sin(t * speed + p.seed * (1 + k * 0.37)) + Math.sin(t * speed * 0.617 + p.seed * (2.3 + k * 0.71))) * 0.6;
const ownLag = (p, t) => p.lag + p.off + 0.05 * wob(p, t, 0.23, 1);
let lastBeats = null, lastKick = 0;   // the beat this frame, for the DJ
function updatePeople(dt) {
  const c = cc() || { decks: [], chanGain: () => 0 };
  const t = clock.elapsedTime;
  const M = c.decks.find((d) => d.master && d.loaded && d.playing) || c.decks.find((d) => d.loaded && d.playing && c.chanGain(d.i) > 0.1);
  const lockedIn = inputMode && !M && live.conf > 0.4;
  const beats = remote.on ? remoteBeat() : M ? (M.vpos - M.first) / M.B : lockedIn ? live.beat : null;
  const playing = inputMode || remote.on ? brain.playing : !!M && brain.dead < 1;
  crowdMoments(t, playing);
  const phrase = beats != null ? Math.floor(beats / 16) : -1;
  const tempo = remote.on ? remote.p.bpm : M ? 60 / M.B : inputMode ? live.bpm : 125; // slow tunes get the easy grooves, fast ones the big moves
  const kickPulse = beats != null ? Math.pow(1 - (((beats % 1) + 1) % 1), 3) : 0;
  lastBeats = beats; lastKick = kickPulse;
  for (const p of people) {
    if (p.fadeMaterials && p.fade < 1) {
      p.fade = Math.min(1, p.fade + dt / 0.8);
      for (const material of p.fadeMaterials) { material.opacity = p.fade; if (p.fade === 1) { material.transparent = false; material.needsUpdate = true; } }
    }
    if (t > p.nextThink) { p.nextThink = t + rnd(3, 8); think1(p, t, playing); }
    if (p.hold && t > p.hold.until) { p.hold = null; p.yawTarget = 0; p.look = null; }
    // every new phrase, dancers may switch to another of their dances
    if (phrase !== p.phrase) { p.phrase = phrase; if (p.dances.length > 1 && Math.random() < 0.5) p.swapAt = t + rnd(0.01, 7); }   // spread right through the phrase
    if (p.swapAt && t > p.swapAt) { p.swapAt = 0; p.dance = chooseDance(p, tempo); }
    if (!playing && t > (p.restUntil || 0)) { p.restUntil = t + rnd(8, 20); if (p.rests.length > 1 && Math.random() < 0.5) p.rest = pick(p.rests); }
    let want = t < p.startupUntil ? (p.dance || p.rest || 'idle') : (p.rest || 'idle');
    if (playing) {
      // the crowd follows the lights setting: chill is a mellow sway (no big moves), energetic as before, rave is the whole room going off
      const vibe = light.style === 'chill' ? -22 : light.style === 'rave' ? 14 : 0;
      const e = brain.hype + p.bias + vibe, mellow = light.style === 'chill', wild = light.style === 'rave';
      const dancer = ((p.seed * 13.37) % 1) < 0.45;                     // on chill only some people dance, gently; the rest sway on the spot
      if (mellow && !TIERS.calm[p.sex].includes(p.dance)) p.dance = chooseDance(p, tempo);
      want = mellow ? (dancer && e > 38 ? p.dance || p.rest : p.rest) : e > 48 || wild ? p.dance || p.rest : p.rest;
    }
    if (p.hold) want = p.hold.name;
    if (!p.busy && want !== p.loopName && p.actions[want]) {
      const next = p.actions[want];
      const melt = CLIP_BEAT[want] && CLIP_BEAT[p.loopName] ? 1.1 : 0.7, seen = blendTo(p, next, melt);   // one dance melts into the next
      next.setLoop(THREE.LoopRepeat, Infinity);
      p.half = CLIP_BEAT[want] && playing && (light.style === 'chill' || tempo / CLIP_BEAT[want][0] > 1.52 || (p.slow && tempo / CLIP_BEAT[want][0] > 1.12)) ? 2 : 1;   // some people take it at half time
      if (!seen) next.time = danceStart(p, want, beats);
      p.loop = next; p.loopName = want;
    }
    if (p.loop && BEAT_LOOPS.has(p.loopName) && beats != null) {
      // drive the clip's time from the beat so everyone stays on it, each from their own place in the move
      const dur = p.loop.getClip().duration, bars = (dur > 3 ? 16 : 2) * (light.style === 'chill' || p.slow ? 2 : 1);   // chill moves at half speed
      p.loop.time = (((((beats + p.phase + p.offset) % bars) + bars) % bars) / bars) * dur;
      p.loop.timeScale = 0;
    } else if (p.loop) {
      const cb = CLIP_BEAT[p.loopName];
      if (cb && playing) {
        // step on the kick: play the move at the music's tempo, then nudge it until its dips land on the beat. Half time when that suits the tune or the person better.
        // Nobody lands exactly on it: each is a little early or late, wanders, and some dance to the off-beat.
        const half = p.half || 1; let k = tempo / cb[0] / half;
        if (beats != null) { const e = fr((beats + ownLag(p, t)) / half - (p.loop.time - cb[1]) * cb[0] / 60 + 0.5) - 0.5; k *= 1 + THREE.MathUtils.clamp(e * 0.6, -0.18, 0.18); }
        k *= 1 + 0.05 * wob(p, t, 0.9, 7);   // people push and relax, they don't run like a clock
        p.loop.timeScale = THREE.MathUtils.clamp(k, 0.5, 1.6);
      } else p.loop.timeScale = DANCES.includes(p.loopName) ? 0.9 * p.rate : p.loopName === 'hype' ? THREE.MathUtils.clamp(tempo / 110, 0.9, 1.25) : p.rate;
    }
    rigRestore(p.rig);
    // undo last frame's breathing and head turn first, so they never pile up when no clip is writing these bones
    if (p.chest && p.chestQ) p.chest.quaternion.copy(p.chestQ);
    if (p.head && p.headQ) p.head.quaternion.copy(p.headQ);
    poseBefore(p); p.mixer.update(dt);
    p.root.visible = true;
    if (p.chest) (p.chestQ ||= new THREE.Quaternion()).copy(p.chest.quaternion);
    if (p.head) (p.headQ ||= new THREE.Quaternion()).copy(p.head.quaternion);
    rigSave(p.rig); poseAfter(p, dt);
    // turn towards a friend when talking, drift a little on the spot, breathe, and keep an eye on the DJ
    p.yaw += (p.yawTarget - p.yaw) * Math.min(1, dt * 3);
    grooveBody(p, dt, t, beats, playing);
    if (BEAT_LOOPS.has(p.loopName) && kickPulse != null) { // everyone hits the kick: a little drop through the knees and a chest punch, harder when the room is up
      const hit = kickPulse * (0.5 + brain.hype / 100);
      p.root.position.y -= 0.035 * hit; if (p.chest) p.chest.rotateX(0.07 * hit);
    }
    if (p.chest && !p.robot) p.chest.rotateX(Math.sin(t * 1.7 + p.seed) * 0.012); // robots don't breathe
    if (p.robot && p.head && !p.busy) {
      // mechanical head: holds still, then clicks to a new angle (the DJ, or somewhere round the room when scanning)
      if (t > p.robot.nextLook) { p.robot.nextLook = t + 0.9 + Math.random() * 1.6; p.robot.lookYaw = Math.random() < 0.6 ? 0 : (Math.round(Math.random() * 4) - 2) * 0.25; }
      p.head.rotateY(p.robot.lookYaw);
    } else if (p.head && !p.busy) {
      // eyes wander: mostly the DJ, sometimes a neighbour, up at the lights, or down into the music. The head turns there and settles, it never snaps.
      const z = p.gaze;
      if (t > z.next) { const x = Math.random(); z.next = t + rnd(1.5, 6); z.at = x < 0.5 ? 1 : 0; z.toYaw = x < 0.5 ? 0 : rnd(-0.75, 0.75); z.toUp = x < 0.5 ? rnd(-0.04, 0.04) : x < 0.72 ? rnd(-0.05, 0.08) : x < 0.84 ? -0.3 : rnd(0.12, 0.3); }
      let a = z.toYaw;
      if (p.look || z.at) { const tgt = p.look ? p.look.root.position : DJ_HEAD; p.head.getWorldPosition(_v); a = Math.atan2(tgt.x - _v.x, tgt.z - _v.z) - p.root.rotation.y; a = THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.7, 0.7) * 0.6; }
      const ek = 1 - Math.exp(-dt * 3.2 * p.own.quick); z.yaw += (a - z.yaw) * ek; z.up += ((p.look ? 0 : z.toUp) - z.up) * ek;
      p.head.rotateY(z.yaw); p.head.rotateX(z.up);
    }
    updateRobot(p, t, kickPulse);
    if (p.robot && beats != null && BEAT_LOOPS.has(p.loopName)) { // whirr as it snaps into a new pose
      const half = Math.floor((beats + p.offset) * 2);
      if (half !== p.robot.half) { p.robot.half = half; if (Math.random() < 0.35) sfx.servo(); }
    }
    const on = p.loopName;
    holdPhone(p);
    if (p.props.cup) p.props.cup.visible = on === 'drink';
  }
}

// ------------------------------------------------------------------ scene
function buildScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060b);
  scene.fog = new THREE.FogExp2(0x08080c, 0.045); // a little haze so the light shows
  // fixed view from the front of the room, framed like the venue photo
  camera = new THREE.PerspectiveCamera(46, 1, 0.05, 80);
  camera.position.set(0, 1.5, 0.35);
  camera.lookAt(0, 0.75, -5);
  // the advert's black veil: hides the room while the backdrop (drawn after it) stays lit
  veil = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 1, depthTest: false, depthWrite: false, fog: false }));
  veil.position.z = -0.1; veil.renderOrder = 999; veil.visible = false; camera.add(veil); scene.add(camera);
  scene.add(new THREE.HemisphereLight(0x2a2f45, 0x050508, 0.35));
  const front = crowdFront = new THREE.DirectionalLight(0x9fb0e6, 0.8); front.position.set(0, 3, 4); scene.add(front); // spill from the booth onto the crowd's faces
  // edge light from high at the back corners, in the show's colours: it picks people out from the dark room and from each other
  for (const x of [-6, 6]) { const l = new THREE.DirectionalLight(0xffffff, 0.8); l.position.set(x, 4, -10); l.target.position.set(0, 1, -4); scene.add(l, l.target); crowdRims.push(l); }
  if (USE_SPLAT) buildSplatVenue(); else buildRoom();
  buildBooth(); buildFloorShine(); buildShades();
  // moving heads on the truss throw beams through the haze; washes light the floor and crowd
  fx = new THREE.Scene(); fx.add(buildCo2(), buildLasers(), buildHaze());
  for (const z of [-2.6, -6.6]) for (let i = 0; i < 4; i++) {
    const head = movingHead(-3 + i * 2, TRUSS_Y - 0.25, z);
    scene.add(head.body);
    fx.add(head.beam); beams.push(head.beam);
  }
  for (let i = 0; i < 4; i++) {
    const l = new THREE.SpotLight(PALETTE[i], 40, 14, 0.42, 0.55, 1.2);
    l.position.set(-3 + i * 2, TRUSS_Y - 0.2, -4.6); l.target.position.set(-2 + i * 1.3, 0, -3.6);
    scene.add(l, l.target); washes.push(l);
  }
  buildBeamLights();
}

// ------------------------------------------------------------------ the room
const ROOM = { w: 11, z0: 2.5, z1: -13.5, h: 4.4 };
// LED light bars down both side walls: white on the left of the crowd's view (like the logo's white C), cyan on the right, each in segments so they can chase and flash with the rig.
const sideBars = { segs: [], N: 14 };
// (no housing or trim lights round the side screens any more: the LED screens are the whole thing)
function buildSideBar(side) {}
// Side screens. The main screen is drawn once a frame into a small texture (no text, no dots, see updateScreen), and these only show windows of it
// through their own LED pixel grid: they copy the main screen's look, colours and beat, and cost almost nothing.
function buildSideCopies() {
  const tex = screen.rt.texture, { w, z0, z1 } = ROOM;
  // a long, thin LED screen down each side wall: a narrow slice through the middle of the main screen, mirrored on the other wall
  const zA = z0 - 1.5, zB = z1 + 1.5, L = zA - zB, H = 0.6, CELL = 0.035;
  for (const side of [-1, 1]) {
    const mat = ledCopyMaterial(THREE, tex, { rect: side < 0 ? [0.2, 0.46, 0.6, 0.08] : [0.8, 0.46, -0.6, 0.08], grid: [L / CELL, H / CELL] });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L, H), mat);
    m.position.set(side * (w / 2 - 0.122), 2.2, (zA + zB) / 2); m.rotation.y = -side * Math.PI / 2; scene.add(m);
  }
  // C-shaped LED screens: arcs of the same ring (radius and thickness) as the logo they sit beside, showing the main screen's picture, two each side of the DJ's round screen and two each side of the bar logo.
  // Each arc is the near ~115 degrees of its ring, on the logo's flat cut, opening towards the logo (as drawn: the DJ's ring is 4.16 m across, the bar logo's 2.16 m).
  const PITCH = 3.26 / 150, CUT = 0.54, TUBE = 0.875;                        // CUT: how far across its ring the arc is cut off (0 would be a half ring); TUBE: inner/outer radius, as the logo's
  const cScreen = (out, x, y, z, faceBack, keepLeft) => {
    const mat = ledCopyMaterial(THREE, tex, { rect: [0.22, 0.22, 0.56, 0.56], grid: [2 * out / PITCH, 2 * out / PITCH], ring: [TUBE, CUT, keepLeft ? 1 : -1], mode: 1, gain: 1.3 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * out, 2 * out), mat);
    mesh.position.set(x, y, z); if (faceBack) mesh.rotation.y = Math.PI; scene.add(mesh);
  };
  for (const v of [-1, 1]) {            // v: -1 the left of each wall as you face it, +1 the right
    DJ_C.forEach((cx, i) => cScreen(2.08, -v * cx, 2.32, z0 - 0.09 - i * 0.01, true, v < 0));      // DJ wall (you face it looking along +z, so its left is world +x)
    BAR_C.forEach((cx, i) => cScreen(1.08, v * cx, 3.05, z1 + 0.06 + i * 0.01, false, v < 0));      // bar wall
  }
}
const DJ_C = [1.48, 3.17], BAR_C = [1.30, 2.85];   // ring centres out from the middle of the wall: the inner and outer C either side
// tall towers either side of the stage, so the bars are in shot from the crowd too (white left, cyan right), chasing upwards
function buildSideTower(side) {
  const N = 12, h = 3.5, seg = h / N, x = side * 3.95, z = 1.55, base = side > 0 ? new THREE.Color(0xf2fcff) : new THREE.Color(0x4cebff);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, h + 0.2, 0.16), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.6, metalness: 0.4 }));
  post.position.set(x, 0.1 + h / 2 + 0.1, z); scene.add(post);
  for (let i = 0; i < N; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(0.25) });
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, seg - 0.05, 0.05), mat);
    m.position.set(x, 0.2 + seg * (i + 0.5), z - 0.09); scene.add(m);
    sideBars.segs.push({ mat, base, i: N - 1 - i, side });         // the flash runs up the tower
  }
}
const _fr = (v) => ((v % 1) + 1) % 1;
// called every frame from the light show: brightness per segment follows the music
function updateSideBars(beat, chill, strobe, dark, hit, drop, pulse, F, hat = 0) {
  const N = sideBars.N, playing = brain.playing;
  for (const sg of sideBars.segs) {
    const off = sg.side > 0 ? 0 : 0.5;                                        // white and cyan answer each other, half a beat apart
    let lvl;
    if (dark) lvl = hit ? 1 : 0.03;                                           // blackout: nearly out, but a blinder hit flares them
    else if (!playing) lvl = 0.2 + 0.12 * Math.sin(beat * 0.6 + sg.i * 0.35); // waiting for music: a slow glow down the bar
    else if (chill) lvl = 0.3 + 0.3 * (0.5 + 0.5 * Math.sin(beat * Math.PI / 4 - sg.i * 0.4)); // chill: a slow wave travelling down
    else lvl = 0.12 + 0.88 * Math.pow(1 - _fr(beat + off - sg.i * 0.07), 3);                   // a flash on each beat that runs down the bar
    if (!dark && playing) { if (strobe) lvl = _fr(beat * 4 + (sg.side > 0 ? 0 : 0.5)) < 0.5 ? 1 : 0.1; else if (drop) lvl = Math.max(lvl, 0.8); }
    if (hat > 0.05 && !dark && (sg.i + Math.floor(beat * 4)) % 3 === 0) lvl = Math.max(lvl, 0.8 * hat);   // hi-hats sparkle along the bars
    if (hit) lvl = 1;
    sg.mat.color.copy(sg.base).multiplyScalar(Math.min(1.4, lvl * (F ?? 1)));
  }
}

const TRUSS_Y = 3.9;
function buildRoom() {
  const { w, z0, z1, h } = ROOM, d = z0 - z1, zc = (z0 + z1) / 2;
  const concrete = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.6, metalness: 0.25 });   // the shine on it comes from buildFloorShine
  const wall = new THREE.MeshStandardMaterial({ color: 0x0c0c0f, roughness: 0.92 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 1 });
  const black = new THREE.MeshStandardMaterial({ color: 0x060607, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.35, metalness: 0.85 });
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  // shell
  const floor = add(new THREE.PlaneGeometry(w, d), concrete, 0, 0, zc); floor.rotation.x = -Math.PI / 2;
  const ceil = add(new THREE.PlaneGeometry(w, d), black, 0, h, zc); ceil.rotation.x = Math.PI / 2;
  add(new THREE.PlaneGeometry(w, h), wall, 0, h / 2, z1);
  add(new THREE.PlaneGeometry(w, h), wall, 0, h / 2, z0, Math.PI);
  for (const s of [-1, 1]) {
    add(new THREE.PlaneGeometry(d, h), wall, s * w / 2, h / 2, zc, -s * Math.PI / 2);
    // acoustic panels down the side walls
    for (let z = z0 - 2; z > z1 + 1; z -= 1.6) add(new THREE.BoxGeometry(0.06, 1.6, 1.3), panel, s * (w / 2 - 0.03), 2.1, z);
    // (the speaker stacks and the hung speakers that stood either side of the booth are gone: they hid the big side C screens)
    // pillars
    add(new THREE.BoxGeometry(0.5, h, 0.5), wall, s * 3.4, h / 2, -7.6);
    buildSideBar(s);
  }
  // truss across the ceiling
  for (const z of [-2.6, -6.6]) {
    add(new THREE.BoxGeometry(w - 0.4, 0.3, 0.3), metal, 0, TRUSS_Y, z);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.06, h - TRUSS_Y, 0.06), metal, s * 4.5, (h + TRUSS_Y) / 2, z);
  }
  // bar at the back: counter with a lit edge, back shelves glowing warm
  add(new THREE.BoxGeometry(6, 1.05, 0.8), new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: 0.4, metalness: 0.2 }), 0, 0.525, z1 + 1.7);
  add(new THREE.BoxGeometry(6.1, 0.05, 0.9), new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.2, metalness: 0.4 }), 0, 1.07, z1 + 1.7);
  ledMat = new THREE.MeshBasicMaterial({ color: 0x2f8cff });
  add(new THREE.BoxGeometry(6, 0.03, 0.03), ledMat, 0, 0.98, z1 + 2.11);
  const glow = new THREE.MeshBasicMaterial({ color: 0x5a3418 });
  add(new THREE.PlaneGeometry(5.6, 0.9), glow, 0, 1.55, z1 + 0.02);
  const shelf = new THREE.BoxGeometry(5.6, 0.04, 0.3);
  const bottle = new THREE.CylinderGeometry(0.035, 0.04, 0.26, 10);
  for (const y of [1.2, 1.65]) {
    add(shelf, metal, 0, y, z1 + 0.16);
    for (let x = -2.6; x <= 2.6; x += 0.13 + Math.random() * 0.08) {
      const m = new THREE.MeshStandardMaterial({ color: [0x3a6a3a, 0x6a4a1a, 0x2a3a6a, 0x5a1a1a, 0x8a8a8a][Math.floor(Math.random() * 5)], roughness: 0.15, metalness: 0.1, emissive: 0x1a0d04 });
      add(bottle, m, x, y + 0.15, z1 + 0.16);
    }
  }
  const barLight = new THREE.PointLight(0xffa860, 6, 6, 1.5); barLight.position.set(0, 1.9, z1 + 1); scene.add(barLight);
  // the Club Cloud logo as a huge neon piece on the back wall, with the name written inside it
  const cv = logoCanvas();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  add(new THREE.PlaneGeometry(2.5, 2.5), signMat, 0, 3.05, z1 + 0.03);
}

// the stage backdrop: the logo's two C's, about 4.4 m tall, standing behind the DJ, with a round LED screen inside them.
// It sits behind the booth camera, so it only shows from the crowd.
const screen = { cv: null, g: null, tex: null, show: -1, lastPhrase: -1, parts: [] };
function buildBackdrop() {
  const grp = new THREE.Group(); grp.position.set(0, 0, 1.75); grp.rotation.y = Math.PI; // faces the crowd
  const R = 1.95, tube = 0.13, cy = 2.32, gap = 0.1;
  const white = screen.white = new THREE.MeshStandardMaterial({ color: 0xf2fcff, emissive: 0xdff6ff, emissiveIntensity: 0.9, roughness: 0.3, fog: false });
  const blue = screen.blue = new THREE.MeshStandardMaterial({ color: 0x4cebff, emissive: 0x2fd8ff, emissiveIntensity: 1.0, roughness: 0.3, fog: false });
  const arc = (mat, side) => { const m = new THREE.Mesh(cTubeGeometry(R, tube, gap, side), mat); m.position.y = cy; grp.add(m); screen.parts.push(m); };
  arc(white, -1);   // left C, opening to the right: ends cut flat and parallel
  arc(blue, 1);     // right C, opening to the left
  // round LED screen inside the C's
  screen.cv = document.createElement('canvas'); screen.cv.width = screen.cv.height = 1024;   // drawn at 2x so the logo and titles stay crisp
  screen.g = screen.cv.getContext('2d');
  screen.tex = new THREE.CanvasTexture(screen.cv); screen.tex.colorSpace = THREE.SRGBColorSpace;
  screen.spec = new THREE.DataTexture(new Uint8Array(64), 64, 1, THREE.RedFormat); screen.spec.needsUpdate = true;
  screen.mat = screenMaterial(THREE, screen.tex, screen.spec);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R - 0.32, 96), screen.mat);
  // the shared copy of the main screen (a texture the side screens read from)
  screen.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
  screen.rtScene = new THREE.Scene(); screen.rtScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), screen.mat)); screen.rtCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3); screen.rtCam.position.z = 1;
  buildSideCopies();
  disc.position.set(0, cy, -0.05); grp.add(disc); screen.parts.push(disc);
  // a dark rim around the screen and glow spilling onto the stage
  const rim = new THREE.Mesh(new THREE.RingGeometry(R - 0.32, R - 0.22, 64), new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.4 }));
  rim.position.set(0, cy, -0.04); grp.add(rim); screen.parts.push(rim);
  screen.light = new THREE.PointLight(0x41e7ff, 6, 7, 1.6); screen.light.position.set(0, cy, 0.8); grp.add(screen.light);
  scene.add(grp);
}
function updateCs(v) {
  if (!screen.white) return;
  screen.white.emissiveIntensity = 0.5 + 4.4 * v;
  screen.blue.emissiveIntensity = 0.75 + 4.2 * v;
  screen.blue.emissive.setRGB(0.18 + 0.82 * v, 0.85 + 0.15 * v, 1); // the blue C burns white at full blast
  screen.blast = v;
}
// the screen glows softly in the rig's colours on the beat; every so often it flashes the Club Cloud name
function updateScreen(t, beat, pulse, colours, step, dark, flash, level = 1, bright = 1) {
  if (!screen.g) return;
  const g = screen.g, S = 512, u = screen.mat.uniforms;
  const phrase = Math.floor(beat / 16);
  if (phrase !== screen.lastPhrase) { screen.lastPhrase = phrase; if (Math.random() < 0.25) screen.show = beat; }
  if (brain.lastDrop !== screen.lastDrop) { screen.lastDrop = brain.lastDrop; screen.show = beat; } // the name lands on every drop
  const idleLogo = !brain.playing;
  const showing = idleLogo || (screen.show >= 0 && beat - screen.show < 4);
  // messages queue up (a join, a tip, a request, the DJ's name now and then) and show one after another
  { const nowMs = performance.now(), q = screen.queue || (screen.queue = []);
    if (screen.djName && brain.playing && !(screen.msg && nowMs < screen.msg.until) && !q.length && t > (screen.nextDj ?? 75)) { screen.nextDj = t + rnd(110, 190); q.push({ top: 'ON THE DECKS', name: screen.djName, ms: 5000 }); }
    if (q.length && !(screen.msg && nowMs < screen.msg.until)) { const m = q.shift(); screen.msg = { ...m, until: nowMs + (m.ms || 4500) }; } }
  screen.say = (top, name, sub, ms = 4500) => { const q = screen.queue || (screen.queue = []); q.push({ top, name, sub, ms }); if (q.length > 5) q.shift(); };
  const msg = screen.msg && performance.now() < screen.msg.until ? screen.msg : null;
  // the graphics run on the GPU: pick a look every 16 beats and crossfade into it
  const build = brain.playing && brain.lowSince > 2.5;
  if (phrase !== vis.phrase || build !== vis.build) {
    vis.phrase = phrase; vis.build = build; u.uModeA.value = u.uModeB.value;
    // the look follows the moment: rushing tunnels and warps on a build, the grid and bars when it's hot, slow ones in a lull
    const pool = !brain.playing ? [1, 4, 5, 6, 8] : build ? [2, 0, 4] : brain.hype > 62 ? [0, 2, 3, 6, 7, 5, 8] : [1, 3, 4, 5, 6, 7, 8];
    let m; do m = pool[Math.floor(Math.random() * pool.length)]; while (pool.length > 1 && m === u.uModeA.value);
    u.uModeB.value = m; vis.fadeFrom = t;
  }
  u.uMix.value = Math.min(1, (t - (vis.fadeFrom || 0)) / 1.8);
  u.uTime.value = t; u.uBeat.value = beat; u.uPulse.value = pulse; screen.lastBeat = beat;
  u.uC1.value.setHex(colours[step % colours.length]); u.uC2.value.setHex(colours[(step + 1) % colours.length]); u.uC3.value.setHex(colours[(step + 2) % colours.length]);
  u.uDark.value = dark ? 1 : 0; u.uBlast.value = screen.blast || 0;
  { const want = (flash ? 1 : Math.min(1, 0.58 * bright)) * (msg ? Math.max(level, 0.9) : level); u.uBright.value += (want - u.uBright.value) * (want > u.uBright.value ? 0.6 : 0.12); }   // full brightness only on strobes and blinder hits, otherwise a steady lower level
  u.uEnergy.value += ((brain.bassFast || 0) - u.uEnergy.value) * 0.2;
  if (screen.rt) {   // draw the main screen's picture into the shared copy for the side screens
    const prev = renderer.getRenderTarget(); u.uCopy.value = 1;
    renderer.setRenderTarget(screen.rt); renderer.render(screen.rtScene, screen.rtCam); renderer.setRenderTarget(prev); u.uCopy.value = 0;
  }
  // live spectrum for the ring look
  const sb = inputMode ? ext.specBuf : brain.specBuf, d = screen.spec.image.data;
  for (let i = 0; i < 64; i++) { const bin = sb ? Math.floor(Math.pow(i / 64, 1.7) * sb.length * 0.45) + 2 : 0; const v = sb ? (sb[bin] + 95) / 65 : 0; d[i] = Math.max(0, Math.min(255, v * 255)); }
  screen.spec.needsUpdate = true;
  // text layer: welcome / shout-outs / tips, now playing, and the odd logo flash
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, S, S);
  const cc_ = cc(), M = cc_ && cc_.decks.find((x) => x.master && x.loaded && x.playing);
  const title = M && M.t ? (M.t.title || '') : '';
  if (title && title !== vis.title) { vis.title = title; vis.trackUntil = beat + 8; vis.artist = M.t.artist || ''; }
  const font = (px) => `700 ${px}px 'Avenir Next','Barlow Semi Condensed',sans-serif`;
  const fit = (txt, px, max) => { g.font = font(px); while (g.measureText(txt).width > max && px > 20) { px -= 4; g.font = font(px); } return px; };
  const crisp = (txt, px, y, fill, max, spacing = 0) => {
    g.shadowBlur = 0; try { g.letterSpacing = spacing + 'px'; } catch (_) {}
    px = fit(txt, px, max); g.lineJoin = 'round'; g.lineWidth = Math.max(6, px * 0.16); g.strokeStyle = 'rgba(0,0,0,.9)';
    g.strokeText(txt, S / 2, y); g.fillStyle = fill; g.fillText(txt, S / 2, y);
    try { g.letterSpacing = '0px'; } catch (_) {}
  };
  let dim = 0;
  if (!dark) {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    if (screen.ad) {
      dim = screen.ad.dim ?? 0.92;
      for (const l of screen.ad.lines) { g.globalAlpha = l.a ?? 1; g.shadowBlur = l.glow ?? 26; g.shadowColor = l.c; g.fillStyle = l.c; fit(l.t, l.px, S * 0.72); g.fillText(l.t, S / 2, l.y); }
      g.globalAlpha = 1;
    } else if (msg) {
      // crisp type: solid fill with a dark outline and no glow (a glow is what turned it to mush on the LED grid)
      dim = 0.8;
      crisp(msg.top, 40, S / 2 - (msg.sub ? 108 : 66), '#7df0ff', S * 0.8, 3);
      crisp(msg.name, 96, S / 2 + (msg.sub ? -14 : 14), '#ffffff', S * 0.82);
      if (msg.sub) crisp(msg.sub, 40, S / 2 + 44, '#ffe9a8', S * 0.8, 2);
    } else if (beat < vis.trackUntil && vis.title) {
      dim = 0.75;
      crisp('NOW PLAYING', 30, S / 2 - 78, '#7df0ff', S * 0.8, 4);
      crisp(vis.title, 64, S / 2 + 4, '#ffffff', S * 0.82);
      if (vis.artist) crisp(vis.artist, 34, S / 2 + 60, '#cfd9e6', S * 0.74);
    } else if (showing) {
      const a = idleLogo ? 1 : Math.min(1, (beat - screen.show) * 2) * Math.min(1, (4 - (beat - screen.show)) * 2);
      dim = 0.6 * a; g.globalAlpha = a;
      // the logo's own wordmark (the C's are the LED screens either side): crisp, with only a hair of glow so the dots keep their edges
      g.shadowBlur = 5; g.shadowColor = '#ffffff'; g.fillStyle = '#f2fcff'; g.font = font(190); g.fillText('club', S / 2, S / 2 + 28);
      g.shadowColor = '#41e7ff'; g.fillStyle = '#4cebff'; g.font = font(72); g.fillText('C L O U D', S / 2, S / 2 + 118);
      g.globalAlpha = 1;
    }
    g.shadowBlur = 0;
  }
  u.uTextDim.value += (dim - u.uTextDim.value) * 0.15; // the graphics dim behind text so it reads
  screen.tex.needsUpdate = true;
  const c = new THREE.Color(colours[step % colours.length]);
  if (!dark) { screen.light.color.copy(c); screen.light.intensity = 3 + 6 * pulse; } else screen.light.intensity = 0;
  if (screen.blast > 0.05) { screen.light.color.setRGB(1, 0.95, 0.88); screen.light.intensity = 3 + 16 * screen.blast; }
}

// ---- the screen's shader lives in screen.js
const vis = { phrase: -1, title: '', trackUntil: 0, fadeFrom: 0 };

// the Club Cloud logo in neon: white C and blue C almost meeting, an inner ring, and the name inside
function logoCanvas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const g = cv.getContext('2d'), C = 512, R = 400, gap = 0.1;
  g.lineWidth = 86; g.shadowBlur = 40;
  const hx = R * Math.sin(gap);   // the two C's end on flat, parallel cuts either side of the middle
  const half = (side, fill, glow) => { g.save(); g.beginPath(); side < 0 ? g.rect(0, 0, C - hx, 1024) : g.rect(C + hx, 0, 1024, 1024); g.clip(); g.shadowColor = glow; g.strokeStyle = fill; g.beginPath(); g.arc(C, C, R, 0, Math.PI * 2); g.stroke(); g.restore(); };
  half(-1, '#f2fcff', '#e9fbff'); half(1, '#4cebff', '#41e7ff');
  g.lineWidth = 8; g.shadowBlur = 16; g.strokeStyle = '#3a6a96'; g.beginPath(); g.arc(C, C, 250, 0, Math.PI * 2); g.stroke();
  g.textAlign = 'center'; g.shadowBlur = 30;
  g.shadowColor = '#e9fbff'; g.fillStyle = '#f2fcff'; g.font = "700 200px 'Avenir Next','Barlow Semi Condensed',sans-serif"; g.fillText('club', C, C + 30);
  g.shadowColor = '#41e7ff'; g.fillStyle = '#4cebff'; g.font = "700 76px 'Avenir Next','Barlow Semi Condensed',sans-serif"; g.fillText('C L O U D', C, C + 130);
  return cv;
}

// the DJ booth: a riser, a table, and the controller on top, built to real sizes
let boothDecks = null; // 3D decks on the table, only shown from the crowd camera (the booth camera shows the real deck UI)
function buildBooth() {
  const { riser, tableY, tableZ } = BOOTH;
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.7 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
  add(new THREE.BoxGeometry(3.2, riser, 2.2), black, 0, riser / 2, 0.2);
  add(new THREE.BoxGeometry(2.2, 0.05, 0.7), new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.4 }), 0, tableY - 0.025, tableZ);
  // the front the crowd sees: a gloss-black facade with angled wings, LED trim, and the logo lit in the middle
  const gloss = new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.18, metalness: 0.55 });
  const fz = tableZ - 0.36, fh = tableY + 0.02;
  add(new THREE.BoxGeometry(2.3, fh, 0.06), gloss, 0, fh / 2, fz);
  for (const sd of [-1, 1]) {
    const wing = add(new THREE.BoxGeometry(0.7, fh, 0.06), gloss, sd * 1.43, fh / 2, fz + 0.24);
    wing.rotation.y = -sd * 0.75;
    const trim = add(new THREE.BoxGeometry(0.02, fh - 0.08, 0.02), ledMat, sd * 1.14, fh / 2, fz - 0.04);
  }
  add(new THREE.BoxGeometry(2.3, 0.025, 0.025), ledMat, 0, fh - 0.02, fz - 0.04);
  add(new THREE.BoxGeometry(2.3, 0.025, 0.025), ledMat, 0, 0.04, fz - 0.04);
  const logoTex = new THREE.CanvasTexture(logoCanvas()); logoTex.colorSpace = THREE.SRGBColorSpace;
  const logo = add(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ map: logoTex, transparent: true }), 0, fh * 0.52, fz - 0.035);
  logo.rotation.y = Math.PI; // faces the crowd
  const glow = new THREE.PointLight(0x41e7ff, 1.6, 2.2, 2); glow.position.set(0, fh * 0.52, fz - 0.4); scene.add(glow);
  // simple 3D decks and mixer on the table for the crowd camera
  boothDecks = new THREE.Group(); boothDecks.visible = false;
  const body = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.4, metalness: 0.5 });
  const plate = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.3, metalness: 0.8 });
  const ring = new THREE.MeshBasicMaterial({ color: 0x41e7ff });
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); boothDecks.add(m); return m; };
  for (const x of [-0.33, 0.33]) {
    put(new THREE.BoxGeometry(0.32, 0.08, 0.42), body, x, tableY + 0.04, tableZ + 0.05);
    put(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 32), plate, x, tableY + 0.09, tableZ + 0.08);
    const r_ = put(new THREE.TorusGeometry(0.113, 0.004, 8, 40), ring, x, tableY + 0.1, tableZ + 0.08); r_.rotation.x = Math.PI / 2;
    const scr = put(new THREE.PlaneGeometry(0.2, 0.08), new THREE.MeshBasicMaterial({ color: 0x1b4f8a }), x, tableY + 0.115, tableZ - 0.1); scr.rotation.x = -0.5;
  }
  put(new THREE.BoxGeometry(0.28, 0.09, 0.4), body, 0, tableY + 0.045, tableZ + 0.05);
  scene.add(boothDecks);
  buildBackdrop();
  // the controller itself is the app's real deck UI, perspective-mapped onto the table (see placeDecks)
  // a warm downlight over the booth so the DJ reads against the room
  const spot = new THREE.SpotLight(0xffd6b0, 14, 5, 0.6, 0.6, 1.4); spot.position.set(0, 3.6, 0.6); spot.target.position.set(0, 1, -0.2);
  scene.add(spot, spot.target);
}

// A polished dance floor. For every point on the floor this works out what a mirror would show there (the round screen, the glowing C's, the side screens and the bar)
// and smears it the way worn concrete does. It is worked out from where things are, not by drawing the room twice, so it costs next to nothing.
const shine = { uni: null };
function buildFloorShine() {
  const { w, z0, z1 } = ROOM, d = z0 - z1;
  const u = shine.uni = { uTex: { value: screen.rt.texture }, uWhite: { value: new THREE.Color(0, 0, 0) }, uBlue: { value: new THREE.Color(0, 0, 0) }, uGain: { value: 1 }, uBar: { value: new THREE.Color(0.32, 0.17, 0.07) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 q = modelMatrix * vec4(position, 1.0); vW = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `${NOISE_GLSL}
      varying vec3 vW; uniform sampler2D uTex; uniform vec3 uWhite, uBlue, uBar; uniform float uGain;
      vec3 seen(vec3 o, vec3 r, float soft){
        if (r.z > 0.02) {                                                       // towards the stage
          float tb = (-0.95 - o.z) / r.z; vec3 b = o + r * tb;
          if (tb > 0.0 && b.y < 1.12 && abs(b.x) < 1.5) return vec3(0.0);        // the booth is in the way
          float t = (1.68 - o.z) / r.z; vec3 h = o + r * t; vec2 c = vec2(-h.x, h.y - 2.32); float d = length(c), e = 0.05 + soft;
          vec3 col = texture2D(uTex, 0.5 + c / 3.26).rgb * (1.0 - smoothstep(1.63 - e, 1.63 + e, d));
          float ring = smoothstep(0.13 + e, 0.13 * 0.4, abs(d - 1.95)) * smoothstep(0.05, 0.1 + e, abs(c.x));
          return col + (c.x < 0.0 ? uWhite : uBlue) * ring;
        }
        if (r.z < -0.02) {                                                      // towards the bar
          vec3 h = o + r * ((-13.4 - o.z) / r.z);
          return uBar * smoothstep(0.7, 0.2, abs(h.y - 1.45)) * smoothstep(3.1, 2.5, abs(h.x));
        }
        return vec3(0.0);
      }
      vec3 side(vec3 o, vec3 r){
        if (abs(r.x) < 0.05) return vec3(0.0);
        float s = sign(r.x); vec3 h = o + r * ((s * 5.38 - o.x) / r.x);
        if (h.z > 1.0 || h.z < -12.0) return vec3(0.0);
        return texture2D(uTex, vec2(0.5 + s * (0.3 - 0.6 * (1.0 - h.z) / 13.0), 0.5)).rgb * smoothstep(0.55, 0.15, abs(h.y - 2.2));
      }
      void main(){
        vec3 v = normalize(vW - cameraPosition); float grain = n3(vec3(vW.xz * 2.3, 1.0)) * 0.6 + n3(vec3(vW.xz * 9.0, 4.0)) * 0.4;
        vec3 col = vec3(0.0); float dither = h3(vec3(gl_FragCoord.xy, 3.0));
        for (int i = 0; i < ${LITE ? 3 : 7}; i++){                                      // smear it up and down, and a touch sideways
          float k = (float(i) + dither) / ${LITE ? '3.0' : '7.0'} - 0.5;
          vec3 n = normalize(vec3((grain - 0.5) * 0.02 + k * 0.012, 1.0, k * 0.16)); vec3 r = reflect(v, n); if (r.y < 0.01) r.y = 0.01;
          col += seen(vW, r, 0.22) + side(vW, r);
        }
        float F = 0.05 + 0.6 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 2.6);
        gl_FragColor = vec4(col / ${LITE ? '3.0' : '7.0'} * F * (0.45 + 0.75 * grain) * uGain, 1.0);
      }` }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.004, (z0 + z1) / 2); m.renderOrder = 1; scene.add(m);
}
// patterns in the heads (gobos): the beams split into turning shafts and throw a shape on the floor. 0 is an open beam.
const gobo = { kind: { value: 0 }, spin: { value: 0 }, time: { value: 0 } };

// a moving head: yoke and head on the truss, with a soft beam that fades along its length
const beamMat = () => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(1, 1, 1) }, opacity: { value: 0 }, uKind: gobo.kind, uSpin: gobo.spin, uTime: gobo.time },
  vertexShader: 'varying vec2 vU; varying vec3 vn; varying vec3 vv; varying vec3 vW; void main(){ vU = uv; vn = normalize(normalMatrix * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vv = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: `${NOISE_GLSL}
    uniform vec3 color; uniform float opacity, uKind, uSpin, uTime; varying vec2 vU; varying vec3 vn, vv, vW;
    void main(){
      float edge = pow(abs(dot(vn, vv)), 1.6), along = pow(max(vU.y, 0.0), 1.8);
      float n = uKind < 0.5 ? 0.0 : uKind < 1.5 ? 5.0 : uKind < 2.5 ? 8.0 : 3.0;
      float cut = n < 0.5 ? 1.0 : mix(1.0, 0.25 + 1.25 * smoothstep(-0.25, 0.55, cos(vU.x * 6.28318 * n + uSpin * n)), smoothstep(1.0, 0.8, vU.y));   // split into shafts, joined at the lens
      float smoke = 0.55 + 0.9 * n3(vW * 1.5 + vec3(uTime * 0.12, -uTime * 0.2, uTime * 0.07));                                                         // drifting smoke in the light
      vec3 c = mix(color, vec3(dot(color, vec3(0.34)) + 0.35), 0.75 * pow(max(vU.y, 0.0), 14.0));                                                                 // white hot at the lens
      gl_FragColor = vec4(c * opacity * edge * along * cut * smoke * 0.8, 1.0);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
function movingHead(x, y, z) {
  const body = new THREE.Group(); body.position.set(x, y, z);
  const dark = new THREE.MeshStandardMaterial({ color: 0x242830, roughness: 0.38, metalness: 0.55, emissive: 0x0a0c10 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a505c, roughness: 0.22, metalness: 0.9, emissive: 0x0a0c10 });
  const accent = new THREE.MeshBasicMaterial({ color: 0x2fa8d8 }); // small glowing details so the shape reads in the dark
  // clamp on the truss and a round base the yoke turns on
  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.11), metal); clamp.position.y = 0.275; body.add(clamp);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 8, 20), metal); hook.position.y = 0.3; hook.rotation.y = Math.PI / 2; body.add(hook);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.09, 28), dark); base.position.y = 0.2; body.add(base);
  const pan = new THREE.Group(); pan.position.y = 0.15; body.add(pan);                       // turns about the upright axis
  const tilt = new THREE.Group(); tilt.position.y = -0.15; pan.add(tilt);                    // nods between the yoke's arms, at the head's centre
  // the U-shaped yoke: a bar across the top and an arm either side, with a pivot cap where the head hangs
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.04, 0.09), dark); bar.position.y = 0.025; pan.add(bar);
  for (const sd of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.27, 0.075), dark); arm.position.set(sd * 0.178, -0.1, 0); pan.add(arm);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.17, 0.006), accent); strip.position.set(sd * 0.197, -0.08, 0.04); pan.add(strip);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.022, 24), metal); cap.rotation.z = Math.PI / 2; cap.position.set(sd * 0.19, -0.15, 0); pan.add(cap);
  }
  // the head: a tapered body with a domed back, and a dark bezel round the lens; no glowing rings, only the beam
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.128, 0.27, 32), dark); can.position.y = -0.005; tilt.add(can);
  const domeBack = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), dark); domeBack.position.y = 0.13; domeBack.scale.y = 0.55; tilt.add(domeBack);
  for (const k of [-1, 0, 1]) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.236, 0.012, 0.012), metal); fin.position.set(0, 0.03 + k * 0.045, 0); fin.scale.z = 1; tilt.add(fin); }
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.1285, 0.004, 6, 48), accent); band.rotation.x = Math.PI / 2; band.position.y = -0.1;   // (not added: a real head has no glowing band, just the beam)
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.024, 12, 40), metal); bezel.rotation.x = Math.PI / 2; bezel.position.y = -0.148; tilt.add(bezel);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.007, 8, 48), new THREE.MeshBasicMaterial({ color: 0x111111 })); ring.rotation.x = Math.PI / 2; ring.position.y = -0.135;   // (not added: no LED ring round the lens)
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.092, 28), new THREE.MeshBasicMaterial({ color: 0xffffff })); lens.rotation.x = Math.PI / 2; lens.position.y = -0.151; tilt.add(lens);
  // beam: an open cone hanging down from the lens (uv.y is 1 at the lens, 0 at the far end)
  const geo = new THREE.CylinderGeometry(0.06, 0.75, 8, 32, 1, true); geo.translate(0, -4.15, 0);
  const beam = new THREE.Mesh(geo, beamMat());
  beam.userData = { pan, tilt, lens, ring, x, y, z };
  beam.material.color = beam.material.uniforms.color.value; // so the light show can treat it like a normal material
  Object.defineProperty(beam.material, 'opacity', { get() { return this.uniforms.opacity.value; }, set(v) { this.uniforms.opacity.value = v; } });
  return { body, beam };
}

async function buildSplatVenue() {
  const { SplatMesh, SplatEdit, SplatEditSdf, SplatEditSdfType, SplatEditRgbaBlendMode } = await import('@sparkjsdev/spark');   // only fetched if this venue is switched on
  const venue = new SplatMesh({ url: VENUE });
  venue.scale.setScalar(VENUE_SCALE); venue.position.set(...VENUE_OFFSET);
  const cut = new SplatEdit({ rgbaBlendMode: SplatEditRgbaBlendMode.MULTIPLY, softEdge: 0.01 });
  const box = new SplatEditSdf({ type: SplatEditSdfType.BOX, opacity: 0 });
  box.position.set(0, -0.15, -0.2); box.scale.set(1.3, 0.4, 2.2); // splat units
  cut.addSdf(box); cut.add(box); venue.add(cut); // parent the box so it follows the venue scale
  scene.add(venue);
  venue.initialized.then(() => findRoomLights(venue));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1.3 * VENUE_SCALE, 2.65 * VENUE_SCALE), new THREE.MeshStandardMaterial({ color: 0x2a1012, roughness: 0.35, metalness: 0.3 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.002, -0.425 * VENUE_SCALE + VENUE_OFFSET[2]); scene.add(floor);
  signMat = new THREE.MeshBasicMaterial({ transparent: true });
  ledMat = new THREE.MeshBasicMaterial({ color: 0x2f8cff });
}

const edgeUni = { value: new THREE.Color(0, 0, 0) };   // the colour that catches the outline of everyone in the crowd
function edgeLight(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uEdge = edgeUni;
    sh.fragmentShader = 'uniform vec3 uEdge;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float e = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.6);
        outgoingLight += uEdge * e * (0.12 + 0.88 * diffuseColor.rgb) * (0.65 + 0.35 * normal.y); }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'crowd-edge';
}
// soft shadows where people stand, so they sit on the floor instead of floating over it
const shades = { mesh: null };
function buildShades() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const m = shades.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: false }), 60);
  m.count = 0; m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
}
const _sm = new THREE.Matrix4(), _sv = new THREE.Vector3();
function updateShades() {
  if (!shades.mesh) return;
  let n = 0;
  const put = (v, r, y) => { if (n < 60) { const k = r * (1 + Math.max(0, y) * 1.5); _sm.makeScale(k, 1, k).setPosition(v.x, 0.007, v.z); shades.mesh.setMatrixAt(n++, _sm); } };
  for (const p of people) { const g = p.rig; if (!g || !g.hips) continue;
    g.hips.getWorldPosition(_sv); put(_sv, 0.95, 0);
    if (g.footL) { g.footL.getWorldPosition(_sv); put(_sv, 0.42, _sv.y - 0.1); g.footR.getWorldPosition(_sv); put(_sv, 0.42, _sv.y - 0.1); } }
  shades.mesh.count = n; shades.mesh.instanceMatrix.needsUpdate = true;
}
const crowdRims = [];   // the two edge lights on the crowd
let crowdFront = null;    // the light from the booth on the crowd's faces
const crowdMats = [];   // every crowd material, so the light show can dim and tint the glow
let _moves = null;
const movesReady = () => _moves ||= new GLTFLoader().loadAsync('models/crowd/crowd_moves.glb?v=7');   // shared by the crowd and the DJ
// the same dance seen in a mirror: left and right change places
function mirrorClip(c) {
  return new THREE.AnimationClip(c.name, c.duration, c.tracks.map((tr) => {
    const n = tr.clone(); n.name = tr.name.replace(/Left|Right/, (x) => (x === 'Left' ? 'Right' : 'Left')); const v = n.values;
    if (tr.name.endsWith('.position')) for (let k = 0; k < v.length; k += 3) v[k] = -v[k];
    else for (let k = 0; k < v.length; k += 4) { v[k + 1] = -v[k + 1]; v[k + 2] = -v[k + 2]; }
    return n;
  }));
}
async function loadCrowd() {
  const loader = new GLTFLoader();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const V = '?v=6', whos = [...new Set(FEATURED.map((f) => f.who))];
  const small = (tex) => {   // phones get smaller pictures, to stay inside their memory
    const im = tex.image; if (!LITE_EARLY || !im || im.width <= 768) return tex;
    const c = document.createElement('canvas'); c.width = c.height = 768; c.getContext('2d').drawImage(im, 0, 0, 768, 768);
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; tex.dispose(); if (im.close) im.close(); return t;
  };
  const okay = (p) => p.catch((e) => { console.warn('crowd', e); return null; });   // one missing person must not empty the club
  const moves = await movesReady();
  const flipped = moves.animations.map(mirrorClip);
  const fetchBody = async (w) => {
    const g = await loader.loadAsync(`models/crowd/p_${w}.glb${V}`);
    let own = null; g.scene.traverse((o) => { if (o.isMesh) { own ||= small(o.material.map); o.material.map = own; } });
    g.scene.traverse((o) => { if (o.userData.leg) g.size = o.userData; });
    // everyone shares the same moves; only the travel of the hips is fitted to each person's legs, so feet stay on the floor
    const fit = (list) => list.map((c) => new THREE.AnimationClip(c.name, c.duration, c.tracks.map((tr) => {
      if (!tr.name.endsWith('.position')) return tr;
      const n = tr.clone(), { leg, ankle } = g.size;
      for (let k = 0; k < n.values.length; k += 3) { n.values[k] *= leg; n.values[k + 1] = n.values[k + 1] * leg + ankle; n.values[k + 2] *= leg; }
      return n;
    })));
    g.animations = fit(moves.animations); g.mirrored = fit(flipped);
    return g;
  };
  const bodies = Object.fromEntries(whos.map((w) => [w, okay(fetchBody(w))]));
  let nMade = 0;
  const at = (i) => people.find((q) => q.spot === i);
  // people walk in one by one as they arrive, so nobody waits for the slowest download
  await Promise.all(FEATURED.map(async (star) => {
    const [src, look] = await Promise.all([bodies[star.who], star.outfit
      ? okay(new THREE.TextureLoader().loadAsync(`models/crowd/p_${star.who}_${star.outfit}.webp${V}`).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return small(t); })) : null]);
    if (!src) return;
    const i = star.spot, [x, z] = SPOTS[i];
    const mir = nMade++ % 2 === 1, anims = mir ? src.mirrored : src.animations;   // every other person does the moves left-handed
    const root = SkeletonUtils.clone(src.scene);
    const px = x + rnd(-0.16, 0.16), pz = z + rnd(-0.16, 0.16);                                   // not on exact marks
    root.position.set(px, 0, pz);
    const face = Math.atan2(-px, -pz) + rnd(-0.7, 0.7);   // mostly towards the booth, but people turn a little to their friends and the room
    root.rotation.y = face;
    root.scale.setScalar(star.scale);
    const fadeMaterials = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const vary = (material) => {
        const mat = material.clone();
        if (!reducedMotion) { mat.transparent = true; mat.opacity = 0; fadeMaterials.push(mat); }
        const pic = look || mat.map;
        // the picture is the base colour, so the club's lights fall on it; a little of it glows so people are never lost in the dark (the rig dims and tints that, see updateCrowdLight)
        mat.map = pic; mat.emissiveMap = pic; mat.emissive.set(0xffffff); mat.emissiveIntensity = 0.3; mat.roughness = 0.68; edgeLight(mat); crowdMats.push(mat);
        return mat;
      };
      o.material = Array.isArray(o.material) ? o.material.map(vary) : vary(o.material);
    });
    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    for (const clip of anims) if (clip.name !== 'listen') actions[clip.name] = mixer.clipAction(clip);   // 'listen' (Old Man Idle) crossed the arms, which looked creepy
    // Keep the character hidden until its first animated frame is ready.
    root.visible = false;
    scene.add(root);
    const bone = (re) => { let b = null; root.traverse((o) => { if (o.isBone && re.test(o.name)) b = o; }); return b; };
    const hand = bone(/^(hand[._]?R|mixamorigRightHand)$/i), handL = bone(/^(hand[._]?L|mixamorigLeftHand)$/i);
    const armL = bone(/^mixamorigLeftArm$/i), armR = bone(/^mixamorigRightArm$/i);
    const p = { root, mixer, actions, fadeMaterials, fade: reducedMotion ? 1 : 0, hand, handL, armL, armR, spread: 0, head: bone(/^(head|mixamorigHead)$/i), chest: bone(/^(chest|mixamorigSpine2)$/i), loop: null, loopName: null, busy: false,
      bias: rnd(-10, 10), offset: rnd(-0.5, 0.5), slow: Math.random() < 0.3, phase: (i * 3 + Math.floor(rnd(0, 2))) % 16, /* each a little off the beat, from their own place in the move */ home: new THREE.Vector3(px, 0, pz), face, yaw: 0, yawTarget: 0, seed: rnd(0, 100),
      style: star ? star.style : pick(STYLES), dances: DANCES.filter((d) => actions[d] && (d !== 'dance' || anims.some((c) => c.name === d && c.duration > 3))), dance: null, /* the old hand-made 'dance' is a stiff side-to-side shuffle: only the mocap one is kept */ phrase: -1, hold: null, nextThink: rnd(2, 8), look: null, props: {},
      rig: rigBones(root), groove: 0, jump: 0, surge: 0, up: 0, raise: null, jumpUntil: -1, surgeUntil: -1, lag: rnd(-0.13, 0.17), off: Math.random() < 0.22 ? 0.5 : 0, half: 1, energy: rnd(0.65, 1.2), rate: rnd(0.95, 1.05), mir,
      // how this person moves: how much they dip, lean, twist and nod, which way first, how they stand and carry their arms
      own: { dip: rnd(0.4, 1.3), side: rnd(0.2, 1.3), twist: rnd(0.2, 1.5), nod: rnd(0.3, 1.5), way: Math.random() < 0.5 ? 1 : -1, slow: Math.random() < 0.4 ? 0.5 : 1, late: rnd(0.08, 0.24), stoop: rnd(-0.03, 0.07), roll: rnd(-0.03, 0.03), arms: rnd(-0.1, 0.16), loose: rnd(0.5, 1.3),
        hop: rnd(0.55, 1.25), hopHalf: Math.random() < 0.35, wide: rnd(0.55, 1.35), high: rnd(0.75, 1.05), bend: rnd(0, 0.45), uneven: rnd(-0.35, 0.35), wave: rnd(0.4, 1.3), ph: rnd(0, 1), quick: rnd(0.7, 1.4) },
      gaze: { yaw: 0, up: 0, toYaw: 0, toUp: 0, next: 0, at: 1 } };
    p.sex = star ? star.sex || 'm' : pick(['m', 'f']);
    p.dances = p.dances.filter((d) => d !== (p.sex === 'f' ? 'dance' : 'dance2')); // the wide hip-hop bounce is the lads', the hip-swinging house move the girls'
    p.dances = p.dances.filter((d) => p.sex === 'f' || (d !== 'dance8' && d !== 'dance9'));
    p.dance = chooseDance(p, 125) || pick(p.dances);
    const firstDance = p.actions[p.dance] || p.actions.idle;
    if (firstDance) {
      firstDance.setLoop(THREE.LoopRepeat, Infinity);
      blendTo(p, firstDance, 0.1); firstDance.time = Math.random() * firstDance.getClip().duration;
      mixer.update(0); p.loop = firstDance; p.loopName = p.dance || 'idle';
    }
    p.startupUntil = clock.elapsedTime + 2.5;
    p.rests = RESTS.filter((r) => actions[r]); p.rest = pick(p.rests) || 'idle';
    addProps(p);
    if (star.robot && p.head) { scene.updateMatrixWorld(true); p.robot = buildRobotHead(p.head, p); p.dances = p.dances.filter((d) => d !== 'dance3' || true); }
    p.spot = i;
    // get the graphics card ready first, so nobody's arrival makes the picture stutter
    try { if (renderer.compileAsync) await renderer.compileAsync(root, camera, scene); } catch (_) {}
    people.push(p);
    FRIENDS.forEach((g) => g.forEach((k) => { const q = at(k); if (q) q.friends = g.map(at).filter((o) => o && o !== q); }));
  }));
}

// ------------------------------------------------------------------ the robot's head
// The Club Cloud logo as a head: a glossy white C and a glowing cyan C wrapped round a dark glass dome, with a round
// LED face inside. The face is a shader: its eyes and mouth follow the crowd meter (angry, bored, dancing, buzzing),
// it blinks, bounces on the beat, and flashes heart eyes on a drop.
function buildRobotHead(bone, p, isDj = false) {
  const g = new THREE.Group();
  const ws = bone.getWorldScale(new THREE.Vector3()).x;
  g.scale.setScalar(1 / ws); g.position.set(0, 0.21 / ws, 0.01 / ws); // sits on the neck mount
  const R = 0.14;
  // glass dome: a slightly flattened sphere, dark and glossy
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0x04060a, roughness: 0.05, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 }));
  dome.scale.set(1, 1, 0.82); g.add(dome);
  // the two C's, wrapped round the head like the logo: white on the left, cyan on the right, small gaps top and bottom
  const gap = 0.16, tube = 0.027, cr = R + 0.026;
  const whiteC = new THREE.MeshPhysicalMaterial({ color: 0xf4fbff, roughness: 0.12, clearcoat: 1, emissive: 0xdff6ff, emissiveIntensity: 0.25 });
  const cyanC = new THREE.MeshPhysicalMaterial({ color: 0x4cebff, roughness: 0.15, clearcoat: 1, emissive: 0x2fd8ff, emissiveIntensity: 0.9 });
  const arc = (mat, side) => { const m = new THREE.Mesh(cTubeGeometry(cr, tube, gap, side, 100, 16), mat); g.add(m); return m; };
  arc(whiteC, -1); arc(cyanC, 1);
  // the face's text layer: the Club Cloud logo, or @name for a shout-out
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  // the LED face, drawn like the big screen: fine dot grid, scanlines, soft-edged shapes and glow
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 }, uMood: { value: 0 }, uBlink: { value: 0 }, uKick: { value: 0 }, uScan: { value: -1 }, uLook: { value: new THREE.Vector2() },
      uCol: { value: new THREE.Color(0x4cebff) }, uShow: { value: 0 }, uText: { value: tex }, uSpecAmt: { value: 0 }, uSpec: { value: screen.spec },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform float uTime, uMood, uBlink, uKick, uScan, uShow, uSpecAmt; uniform vec2 uLook; uniform vec3 uCol; uniform sampler2D uText, uSpec;
      float sdBox(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
      float hash(float n){ return fract(sin(n) * 43758.5453); }
      // eyes: flat, narrow and level (calm, focused); bored lowers the lids, angry slants a brow in
      float eye(vec2 p, float side){
        float bored = 1.0 - smoothstep(0.1, 0.3, abs(uMood + 0.05)), angry = smoothstep(-0.3, -0.65, uMood);
        float h = mix(0.1, 0.03, max(bored * 0.75, uBlink));
        float d = sdBox(p, vec2(0.2, h), min(h, 0.06));
        float brow = p.y - (0.03 + side * p.x * 0.45);
        return mix(d, max(d, brow), angry);
      }
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        if (length(p) > 1.0) discard;
        vec2 q = p + uLook * 0.07 + vec2(0.0, -0.015 * uKick);
        float d = 1e3;
        float core = 1e3; for (int i = 0; i < 2; i++) { float side = i == 0 ? -1.0 : 1.0; vec2 e = q - vec2(side * 0.37, 0.16); e.y -= side * 0.18 * e.x; /* inner corners slightly lower: a little stern */ float de = eye(e, side); d = min(d, de); core = min(core, length((e - vec2(-uLook.x * 0.06, 0.0)) * vec2(1.0, 2.2)) - 0.05); }
        // mouth: one level line, short and still; tightens when angry
        vec2 m = q - vec2(0.0, -0.36);
        d = min(d, sdBox(m, vec2(0.3 - 0.08 * smoothstep(-0.3, -0.7, uMood), 0.032), 0.032));
        // bright inside the shapes with a hotter centre in each eye, and a soft glow round them
        float face = smoothstep(0.02, 0.0, d) * (0.75 + 0.6 * smoothstep(0.03, -0.02, core)) + exp(-max(d, 0.0) * 18.0) * 0.45;
        // when hyped, a bright scan band slides across the eyes on the beat
        float band = smoothstep(0.08, 0.0, abs(p.x - (fract(uTime * 0.6) * 2.4 - 1.2))) * smoothstep(0.4, 0.75, uMood) * step(d, 0.02);
        vec3 col = uCol * (face * 1.4 + band * 1.5);
        // the logo or a name takes over the face sometimes
        vec4 tx = texture2D(uText, vUv);
        col = mix(col, tx.rgb * 1.6, uShow * tx.a + uShow * 0.0);
        col *= 1.0 - uShow * (1.0 - tx.a) * 0.9;
        // drops: a quick spectrum burst instead of a face
        float k = abs(p.x) * 0.98, v = texture2D(uSpec, vec2(k, 0.5)).r;
        float bar = step(abs(fract((p.x + 1.0) * 9.0) - 0.5), 0.36) * step(abs(p.y), 0.05 + v * 0.7);
        col = mix(col, uCol * bar * 1.6 + uCol * 0.05, uSpecAmt);
        // idle shimmer: a faint band of data noise drifting down now and then
        float sh = step(0.985, hash(floor(p.y * 30.0) + floor(uTime * 12.0))) * smoothstep(0.1, 0.0, abs(p.y - (1.0 - fract(uTime * 0.15) * 2.0)));
        col += uCol * sh * 0.25;
        // the scan line: a bright horizontal line that sweeps the face top to bottom when it scans the room
        col += vec3(0.7, 1.0, 1.0) * smoothstep(0.03, 0.0, abs(p.y - uScan)) * step(-1.0, uScan);
        // LED dots and scanlines, then a dark glass base
        vec2 cell = fract(vUv * 120.0) - 0.5; float pix = smoothstep(0.6, 0.2, length(cell));
        col *= 0.3 + 0.9 * pix;
        col *= 0.9 + 0.1 * sin(vUv.y * 760.0);
        col += vec3(0.008, 0.015, 0.025) * pix;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const face = new THREE.Mesh(new THREE.CircleGeometry(R * 0.95, 64), mat);
  face.position.z = R * 0.83; g.add(face);
  // a light sheen that sweeps across the glass now and then
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(0.035, R * 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  sheen.position.z = R * 0.84; sheen.rotation.z = 0.35; g.add(sheen);
  // a glowing collar where the head meets the neck
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.01, 12, 48), new THREE.MeshBasicMaterial({ color: 0x4cebff }));
  collar.rotation.x = Math.PI / 2; collar.position.y = -R * 0.98; g.add(collar);
  if (isDj) {
    // headphones: a cup over each ear, sitting on the ring that already runs over the head
    const cupMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0f16, roughness: 0.25, metalness: 0.6, clearcoat: 1 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x4cebff });
    for (const sx of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.052, 32), cupMat); cup.rotation.z = sx * Math.PI / 2; cup.position.set(sx * (R + 0.032), -0.005, 0); g.add(cup);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.006, 10, 40), glowMat); ring.rotation.y = Math.PI / 2; ring.position.set(sx * (R + 0.06), -0.005, 0); g.add(ring);
    }
    // the back of the head, which is what the booth camera sees: a ring of level bars that follows the music, round a core that hits on the kick
    const back = new THREE.ShaderMaterial({
      uniforms: { uTime: mat.uniforms.uTime, uKick: mat.uniforms.uKick, uCol: mat.uniforms.uCol, uSpec: mat.uniforms.uSpec },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform float uTime, uKick; uniform vec3 uCol; uniform sampler2D uSpec;
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.x, p.y) / 6.2832 + 0.5;                    // 0 at the bottom, round the head
          float k = abs(a * 2.0 - 1.0);                                 // mirrored left and right: bass at the top
          float v = texture2D(uSpec, vec2((1.0 - k) * 0.55, 0.5)).r;
          float bar = step(abs(fract(a * 36.0) - 0.5), 0.33) * step(0.44, r) * step(r, 0.5 + v * 0.42);
          float ring = smoothstep(0.035, 0.0, abs(r - 0.37)) * (0.35 + 0.65 * uKick);
          float core = smoothstep(0.26 + 0.06 * uKick, 0.0, r) * (0.18 + 0.9 * uKick);
          float sweep = smoothstep(0.06, 0.0, abs(fract(a - uTime * 0.12) - 0.5) - 0.44) * step(0.9, r) * 0.6;
          vec3 col = uCol * (bar * 1.25 + ring + core + sweep);
          vec2 cell = fract(vUv * 96.0) - 0.5; float pix = smoothstep(0.6, 0.2, length(cell));
          col *= 0.3 + 0.9 * pix;
          col += vec3(0.008, 0.015, 0.025) * pix;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 0.86, 64), back); disc.position.z = -R * 0.83; disc.rotation.y = Math.PI; g.add(disc);
  }
  bone.add(g);
  // the body: glossier, so it catches the moving lights, and its glow lines pulse with the beat
  const bodyMats = [];
  p.root.traverse((o) => { if (o.isMesh && o.material && o.material.emissiveMap) { o.material.roughness = 0.18; o.material.metalness = 0.75; o.material.envMapIntensity = 1.4; bodyMats.push(o.material); } });
  return { mat, tex, cv, sheen, bodyMats, nextBlink: 2, blinkT: 0, drop: brain.lastDrop, dropT: -99, shown: '', nextScan: 6, scanT: -99, nextLook: 0, lookYaw: 0 };
}
function robotText(r, top, name) {
  const g = r.cv.getContext('2d'), S = 256; g.clearRect(0, 0, S, S);
  g.textAlign = 'center'; g.fillStyle = '#ffffff';
  if (name) {
    g.fillStyle = '#4cebff'; g.font = "700 30px 'Avenir Next','Barlow Semi Condensed',sans-serif"; g.fillText(top, S / 2, S / 2 - 22);
    g.fillStyle = '#ffffff'; let fs = 52; g.font = `700 ${fs}px 'Avenir Next','Barlow Semi Condensed',sans-serif`;
    while (g.measureText(name).width > S * 0.84 && fs > 18) { fs -= 3; g.font = `700 ${fs}px 'Avenir Next','Barlow Semi Condensed',sans-serif`; }
    g.fillText(name, S / 2, S / 2 + 30);
  } else {
    g.font = "700 76px 'Avenir Next','Barlow Semi Condensed',sans-serif"; g.fillText('club', S / 2, S / 2 + 10);
    g.fillStyle = '#4cebff'; g.font = "700 28px 'Avenir Next','Barlow Semi Condensed',sans-serif"; g.fillText('C L O U D', S / 2, S / 2 + 50);
  }
  r.tex.needsUpdate = true;
}
function updateRobot(p, t, pulse) {
  const r = p.robot; if (!r) return;
  const u = r.mat.uniforms;
  u.uTime.value = t;
  u.uMood.value += (THREE.MathUtils.clamp((brain.hype - 50) / 40, -1, 1) - u.uMood.value) * 0.05;
  if (t > r.nextBlink) { r.blinkT = t; r.nextBlink = t + 3 + Math.random() * 5; }
  u.uBlink.value = Math.max(0, 1 - Math.abs(t - r.blinkT - 0.08) / 0.08) * (brain.hype < 45 ? 1 : 1);
  u.uKick.value = pulse;
  u.uCol.value.setHex(brain.hype < 30 ? 0xff4a5a : 0x4cebff); // the face goes red when the crowd turns
  // drops: a spectrum burst for a couple of seconds
  if (brain.lastDrop !== r.drop) { r.drop = brain.lastDrop; r.dropT = t; }
  u.uSpecAmt.value += ((t - r.dropT < 2 ? 1 : 0) - u.uSpecAmt.value) * 0.2;
  // the logo in time with the big screen, or @name with the big screen's welcome / shout-out
  const msg = screen.msg && performance.now() < screen.msg.until ? screen.msg : null;
  const logo = screen.show >= 0 && (screen.lastBeat || 0) - screen.show < 4;
  const want = msg ? 'm:' + msg.top + msg.name : logo ? 'logo' : '';
  if (want !== r.shown) { r.shown = want; if (msg) robotText(r, msg.top, msg.name); else if (logo) robotText(r); }
  u.uShow.value += ((want ? 1 : 0) - u.uShow.value) * 0.15;
  // now and then it scans the room: a line sweeps its face while its head turns in steps
  if (t > r.nextScan) { r.scanT = t; r.nextScan = t + 10 + Math.random() * 12; }
  const sp = (t - r.scanT) / 1.4;
  u.uScan.value = sp < 1 ? 1 - sp * 2 : -2;
  // a sheen across the glass every few seconds
  const sh = ((t * 0.25) % 1) * 3 - 1;
  r.sheen.position.x = sh * 0.14; r.sheen.material.opacity = sh > -0.6 && sh < 0.6 ? 0.07 * (1 - Math.abs(sh) / 0.6) : 0;
  for (const m of r.bodyMats) m.emissiveIntensity = 0.6 + 1.2 * pulse;
}

// a phone in the right hand (screen glowing) and a cup in the left, shown only while they're being used
// someone filming the DJ: the phone sits in the raised hand, its back to the booth and the picture facing them
function holdPhone(p) {
  const ph = p.props.phone; if (!ph) return;
  ph.visible = !!p.raise && p.raise.kind === 'phone' && p.up > 0.55; if (!ph.visible) return;
  (p.raise.side > 0 ? p.rig.midL : p.rig.midR).getWorldPosition(ph.position); ph.position.y += 0.035;
  ph.lookAt(DJ_HEAD);
}
function addProps(p) {
  if (p.hand) {
    const phone = new THREE.Group();
    phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.15, 0.009), new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.3, metalness: 0.6 })));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.138), new THREE.MeshBasicMaterial({ map: screen.rt ? screen.rt.texture : null, color: 0xdfeeff })); scr.position.z = -0.0051; scr.rotation.y = Math.PI; phone.add(scr);
    phone.visible = false; scene.add(phone); p.props.phone = phone;
  }
  if (p.handL && p.actions.drink) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0xd8e4ef, roughness: 0.15, transparent: true, opacity: 0.55 }));
    cup.scale.setScalar(1 / p.root.scale.x); cup.position.set(0, 0.08, -0.04); cup.visible = false;
    p.handL.add(cup); p.props.cup = cup;
  }
}

// zooming the club view moves the camera with the decks: in is tighter and looks down towards the booth
let clubZoom = 1; // the club view is fixed at the close-up from the booth
// which camera the club uses: 'booth' (over the DJ's shoulder) or 'crowd' (on the back wall, looking at the booth)
let camView = 'booth';
let povStarted = 0;
try { const v = localStorage.getItem('cc-cam'); if (v === 'crowd' || v === 'pan') camView = v; } catch (_) {}
function setCamView(v) {
  if (v === 'pov' && camView !== 'pov') povStarted = clock ? clock.elapsedTime : 0;
  camView = v;
  try { localStorage.setItem('cc-cam', v); } catch (_) {}
  // from the booth the DJ is drawn on her own layer over the deck UI; from the crowd she stands in the room so people can pass in front
  if (dj) (v !== 'booth' ? scene : djScene).add(dj.root);
  djCanvas.style.visibility = v !== 'booth' || light.preDrop ? 'hidden' : '';
  if (boothDecks) boothDecks.visible = v !== 'booth';
  aimCamera();
}
window.addEventListener('cc-cam', (e) => setCamView(e.detail));
// the DJ stands in the booth in the same room as the crowd, so everything shares one scale
let dj = null;
const BOOTH = { riser: 0.25, tableY: 1.2, tableZ: -0.55 }; // DJ stands at x 0, z 0 on the riser
const DECKS = { w: 0.95, z: -0.51 }; // the controller on the table: width in metres, centre z (depth follows the UI's shape)
// the DJ is drawn on her own transparent canvas above the real deck UI, so she stays in front of the decks
const djCanvas = document.createElement('canvas');
djCanvas.id = 'djcv';
(el.parentNode || document.body).appendChild(djCanvas);
let djRenderer = null, djScene = null;

// perspective-map the deck UI (#view) onto the top of the booth table, using the club camera
function placeDecks() {
  const view = document.getElementById('view');
  if (!view) return;
  // Never show the full 2D decks over CLUB's loading screen. They are only made
  // visible once the booth camera and its 3D DJ layer both exist, when this view
  // can be perspective-mapped onto the booth table.
  if (mode !== 'club') { view.style.visibility = ''; return; }
  view.style.visibility = 'hidden';
  const watching = !!HOUSE || window.__ccWatching === true || (window.__ccWatching == null && new URLSearchParams(location.search).has('room'));
  if (watching || light.preDrop || !loadMsg.hidden || !camera || !dj || camView !== 'booth') return;
  const vw = view.offsetWidth, vh = view.offsetHeight, w = el.clientWidth, h = el.clientHeight;
  if (!vw || !vh || !w || !h) return;
  const d = DECKS.w * vh / vw, y = BOOTH.tableY + 0.003;
  const far = DECKS.z - d / 2, near = DECKS.z + d / 2;
  const pts = [[-DECKS.w / 2, far], [DECKS.w / 2, far], [DECKS.w / 2, near], [-DECKS.w / 2, near]].map(([x, z]) => {
    const p = new THREE.Vector3(x, y, z).project(camera);
    return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
  });
  view.style.transform = quadMatrix(vw, vh, pts);
  view.style.visibility = '';
}
// CSS matrix3d that maps a w x h box onto four screen points (top-left, top-right, bottom-right, bottom-left)
function quadMatrix(w, h, q) {
  const adj = (m) => [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4], m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5], m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]];
  const mul = (a, b) => { const c = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += a[3 * i + k] * b[3 * k + j]; c.push(s); } return c; };
  const mv = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const basis = (p) => { const m = [p[0][0], p[1][0], p[2][0], p[0][1], p[1][1], p[2][1], 1, 1, 1]; const v = mv(adj(m), [p[3][0], p[3][1], 1]); return mul(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]); };
  const t = mul(basis(q), adj(basis([[0, 0], [w, 0], [w, h], [0, h]])));
  const n = t.map((x) => x / t[8]);
  return `matrix3d(${[n[0], n[3], 0, n[6], n[1], n[4], 0, n[7], 0, 0, 1, 0, n[2], n[5], 0, n[8]].map((x) => x.toFixed(9)).join(',')})`;
}
window.addEventListener('cc-deckplace', () => placeDecks());
function setVisualBlackout(on) {
  if (blackoutLayer.hidden === !on) return;
  blackoutLayer.hidden = !on;
  djCanvas.style.visibility = on || camView !== 'booth' ? 'hidden' : '';
  placeDecks();
}
function aimCamera() {
  if (!camera) return;
  const w = el.clientWidth, h = el.clientHeight;
  if (camView === 'pan') {
    camera.fov = w / h < 1.3 ? 58 : 50;
  } else if (camView === 'pov') {
    camera.fov = w / h < 1.3 ? 68 : 62;
    updatePovCam(clock ? clock.elapsedTime : 0);
  } else if (camView === 'crowd') {
    // mounted on the back wall under the logo, looking over the crowd at the booth
    camera.fov = w / h < 1.3 ? 36 : 28;
    camera.position.set(0, 3.35, ROOM.z1 + 0.4);
    camera.lookAt(0, 1.5, -1.4);
  } else {
    // third-person, just behind and above the DJ's shoulder, looking over the decks at the crowd
    camera.fov = w / h < 1.3 ? 62 : 50;
    camera.position.set(0.5, 2.3, 1.25);
    camera.lookAt(-0.1, 1.0, -4);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(); // placeDecks projects through the camera, so it must already be in its new spot
  placeDecks();
}
// Camera B uses wider, room-scale views with a gentle move on every shot.
const PAN = { shot: -1, start: -999, len: 64, count: 0, dolly: 0 };
const mix_ = THREE.MathUtils.lerp;
const PAN_SHOTS = [
  (k) => [[mix_(-1.3, 1.3, k), 3.0, -11.8], [0, 1.5, -0.5]],
  (k) => [[-2.2, 2.7, mix_(-6.0, -5.4, k)], [0, 1.5, -0.5]],
  (k) => [[2.2, 2.7, mix_(-6.0, -5.4, k)], [0, 1.5, -0.5]],
  // Over the DJ's shoulder, looking out across the dance floor.
  (k) => [[mix_(0.75, 1.05, k), 2.2, 1.25], [mix_(-0.3, 0.3, k), 1.4, -4.8]],
  (k) => [[mix_(-3.8, -3.2, k), 2.7, 0.5], [0, 1.4, -4.8]],
  (k) => [[mix_(3.8, 3.2, k), 2.7, 0.5], [0, 1.4, -4.8]],
  (k) => [[mix_(-2.0, 2.0, k), 3.1, -10.5], [mix_(0.5, -0.5, k), 1.4, -2.0]],
];
function updatePanCam(beat) {
  if (beat >= PAN.start + PAN.len || beat < PAN.start) {
    PAN.start = Math.floor(beat / 4) * 4;
    PAN.len = light.style === 'chill' ? 96 : 64;
    let n;
    if (++PAN.count % 4 === 0 && PAN.shot !== 3) n = 3;
    else { do n = Math.floor(Math.random() * PAN_SHOTS.length); while (n === PAN.shot || n === 3); }
    PAN.shot = n;
    PAN.dolly = (Math.random() < 0.5 ? -1 : 1) * 0.035;
  }
  const prog = THREE.MathUtils.clamp((beat - PAN.start) / PAN.len, 0, 1);
  const k = prog * prog * (3 - 2 * prog);
  const [pos, look] = PAN_SHOTS[PAN.shot](k);
  const f = PAN.dolly * (prog - 0.5);
  camera.position.set(pos[0] + (look[0] - pos[0]) * f, pos[1] + (look[1] - pos[1]) * f, pos[2] + (look[2] - pos[2]) * f);
  camera.lookAt(...look);
}
// A person standing among the crowd: mostly watching the DJ, with brief glances
// to either side. The small body sway stays in place instead of travelling.
function updatePovCam(t) {
  const elapsed = Math.max(0, t - povStarted);
  const phase = elapsed % 34;
  const cycle = Math.floor(elapsed / 34);
  // A quick head turn, a short look around, then a return to the DJ.
  const ease = (x) => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const glance = phase < 24 ? 0 : phase < 24.6 ? ease((phase - 24) / 0.6) : phase < 26.2 ? 1 : phase < 26.8 ? 1 - ease((phase - 26.2) / 0.6) : 0;
  const side = cycle % 2 ? -1 : 1;
  const sway = Math.sin(elapsed * 1.25) * 0.012 + Math.sin(elapsed * 0.73) * 0.006;
  const bob = Math.sin(elapsed * 1.25 + 0.8) * 0.008;
  camera.position.set(0.45 + sway,   // a gap in the crowd, so the DJ is in view
    1.68 + bob, -3.8);
  camera.lookAt(side * 3.2 * glance, 1.5 + bob * 0.3, -0.5 - 3.0 * glance);
}
window.addEventListener('cc-clubzoom', (e) => { clubZoom = e.detail; aimCamera(); });

// adaptive sharpness: if the frame rate sags the picture renders at a lower resolution, and climbs back when there is headroom
let pxAuto = 1, pxMs = 0, pxN = 0, pxLast = 0;
function adaptPx() {
  const now = performance.now(); if (pxLast) { pxMs += Math.min(200, now - pxLast); pxN++; } pxLast = now;
  if (pxN < 90) return;
  const avg = pxMs / pxN; pxMs = 0; pxN = 0;
  if (avg > 27 && pxAuto > 0.5) { pxAuto = Math.max(0.5, pxAuto * 0.85); resize(); }
  else if (avg < 15 && pxAuto < 1) { pxAuto = Math.min(1, pxAuto * 1.1); resize(); }
}
function resize() {
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  djCanvas.hidden = mode === 'off';
  for (const k of ['left', 'top', 'width', 'height']) djCanvas.style[k] = el.style[k];
  if (djRenderer) { djRenderer.setPixelRatio(Math.max(0.6, Math.min(window.devicePixelRatio || 1, PX_CAP) * pxAuto)); djRenderer.setSize(w, h, false); }
  renderer.setPixelRatio(Math.max(0.6, Math.min(window.devicePixelRatio || 1, PX_CAP) * pxAuto));
  renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  laserRes(w, h);
  camera.aspect = w / h;
  aimCamera();
  camera.updateProjectionMatrix();
}

// the moving heads run one look at a time, changing every 8 beats: chases and still downlights when it's calm,
// sweeps and fans when the crowd is up, and always a sweep or fan on a drop
const look = { name: 'sweep', block: -1, drop: -99, dropIndex: -1 };
// a small picture of the club for the home screen: taken right after a frame is drawn, so the canvas still holds it
let snapReq = null;
function snapshot() { return new Promise((res) => { if (!renderer || mode !== 'club') { res(null); return; } snapReq = res; setTimeout(() => { if (snapReq === res) { snapReq = null; res(null); } }, 2000); }); }
let curBeat = 0, curBpm = 120; // the beat the rig is running on, shared with the camera and sent to listeners
let buildStart = null, buildBlackout = false, buildBlackoutDone = false, buildBlackoutUntil = -1;
const scn = { name: 'full', start: -1, until: -1, drop: -99 };
// what a scene lights, as multipliers on the heads, washes, screens, side screens and lasers (and a flag when the screens should flash)
function sceneMix(name, beat) {
  const fr = ((beat % 1) + 1) % 1, fr8 = (((beat * 2) % 1) + 1) % 1;
  switch (name) {
    case 'beams': return { beam: 1, wash: 0.8, screen: 0.1, sides: 0.35, laser: 0 };                           // just the heads, screens nearly dark
    case 'screen': return { beam: 0, wash: 0.1, screen: 1, sides: 1, laser: 0 };                               // only the screens
    case 'screenLasers': return { beam: 0, wash: 0.05, screen: 1, sides: 0.6, laser: 1 };                      // screens and lasers
    case 'lasers': return { beam: 0, wash: 0, screen: 0.12, sides: 0, laser: 1 };                              // lasers in the dark
    case 'two': return { beam: 1, wash: 0.1, screen: 0.3, sides: 0.15, laser: 0, two: Math.floor(beat / 4) };  // near blackout, two heads on at a time
    case 'flash': { const f = fr < 0.22 ? 1 : 0.03; return { beam: f, wash: f, screen: 0.2 + 0.8 * f, sides: f, laser: 0.5, flash: fr < 0.22 }; }   // everything flashes on the beat
    case 'strobeScreen': { const f = fr8 < 0.5; return { beam: 0.55, wash: 0.3, screen: f ? 1 : 0.12, sides: f ? 1 : 0.1, laser: 0, flash: f }; }     // the screens strobe in eighth notes
    default: return { beam: 1, wash: 1, screen: 1, sides: 1, laser: 1 };
  }
}
// the shapes 'hits' slams between: spread along the row, crossing, tilt, and how much the back row differs
const HITS = [[0.3, 0, 0.55, -0.3], [0, 0, 0.05, 0.1], [-0.3, 0, 0.4, 0], [0, 0.5, 0.3, 0.2], [0.42, 0, 0.15, 0.4], [0, 0, 0.68, -0.4], [0, -0.45, 0.35, 0], [0.2, 0, 0, 0.6]];
const DUO = new Set(['circle', 'split', 'cross', 'fan', 'wave', 'eight', 'hits']);
function pickLook(beat, drop) {
  // Listeners use the DJ's chosen pattern from the sync packet.
  if (remote.on) return;
  const block = Math.floor(beat / 8);
  const freshDrop = drop && brain.lastDrop !== look.drop;
  if (block === look.block && !freshDrop) return;
  look.block = block;
  if (freshDrop) {
    look.drop = brain.lastDrop;
    if (light.style !== 'chill') {
      const looks = ['hits', 'fan', 'cross', 'ripple', 'hits', 'split', 'eight', 'sweep'];
      look.name = looks[(++look.dropIndex) % looks.length];
      return;
    }
  }
  const hot = brain.hype > 62, r = Math.random();
  // chill: no chases or flashing pairs, just slow sweeps, fans and downlights that glow
  if (light.style === 'chill' || isLull()) { look.name = ['sweep', 'circle', 'fan', 'wave', 'eight'][Math.floor(r * 5)]; return; }
  if (light.style === 'rave') { look.name = drop ? 'sweep' : ['hits', 'chase', 'pingpong', 'pairs', 'split', 'hits', 'cross'][Math.floor(r * 7)]; return; }
  look.name = drop ? (r < 0.6 ? 'sweep' : 'fan')
    : hot ? ['sweep', 'circle', 'fan', 'pairs', 'chase', 'wave', 'split', 'cross', 'hits', 'eight'][Math.floor(r * 10)]
    : ['down', 'wave', 'pingpong', 'pairs', 'sweep', 'circle', 'eight'][Math.floor(r * 7)];
}
function lights(t, dt) {
  const c = cc(); const M = c && (c.decks.find((d) => d.master && d.playing) || c.decks.find((d) => d.playing));
  const locked = remote.on || (inputMode && !M && live.conf > 0.4); // the DJ's clock, or a mic whose beat has been found
  const bpmNow = remote.on ? remote.p.bpm : M ? 60 / M.B : locked ? live.bpm : 120;
  curBpm = bpmNow;
  const beat = light.adBeat != null ? light.adBeat : remote.on ? remoteBeat() : M ? ((M.vpos - M.first) / M.B) : locked ? live.beat : t * 2; // the advert supplies its own track's beat
  curBeat = beat;
  // the rig follows the song: a build-up (the bass drops out) tightens and whitens the beams, a long lull softens everything
  // into a glow whatever the style, and the drop lands as a blast
  const buildAmt = brain.playing && brain.lowSince > 1.5 ? Math.min(1, (brain.lowSince - 1.5) / 6) : 0;
  if (buildAmt > 0) {
    if (buildStart == null) { buildStart = beat; buildBlackout = Math.random() < 0.7; buildBlackoutDone = false; buildBlackoutUntil = -1; }
  } else { buildStart = null; buildBlackoutUntil = -1; }
  // Bass alone can't predict the precise drop. During most builds, black out
  // briefly once near a phrase boundary; otherwise stay dim and slow.
  const toMark = buildStart == null ? 9 : 8 - ((((beat - buildStart) % 8) + 8) % 8);
  if (buildBlackout && !buildBlackoutDone && buildAmt > 0.35 && beat - buildStart >= 4 && toMark < 1.2) { buildBlackoutDone = true; buildBlackoutUntil = beat + toMark; }
  const localBlackout = light.fx.blackout !== false && buildStart != null && beat < buildBlackoutUntil;
  const preDrop = remote.on && typeof remote.p.preDrop === 'boolean' ? remote.p.preDrop && light.fx.blackout !== false : localBlackout;
  light.preDrop = preDrop;
  setVisualBlackout(preDrop);
  const lull = isLull();
  const chill = light.style === 'chill' || lull;
  const rave = light.style === 'rave' && !lull;
  const dropHit = t - brain.lastDrop < 0.25;
  // energetic punches on every kick; chill breathes slowly over two bars instead
  // the beat grid says when a kick is due, the ears say whether there is one: no kick, no thump (a third of it stays, so the rig never freezes)
  const H = hear, ear = H.heard && brain.playing ? 1 : 0, thump = Math.pow(1 - (((beat % 1) + 1) % 1), 3), talk = brain.talk || 0, voice = ear || talk > 0.1 ? (talk > 0.1 && inputMode ? extEars.voice : H.voice) : 0;
  const snare = ear && !chill ? H.snare * (light.fx.blinders === false ? 0.4 : 1) : 0, hat = ear && !chill ? H.hat : 0;
  const pulse = talk > 0.4 && !brain.playing ? 0.2 + 0.8 * voice : chill ? 0.5 + 0.5 * Math.sin(beat * Math.PI / 4) : (M || locked) ? (ear ? Math.max(thump * (0.3 + 0.7 * H.groove), H.kick * 0.4) : thump) : inputMode ? ear && ext.mic ? H.kick : THREE.MathUtils.clamp((brain.bassFast - brain.bassSlow * 0.85) * 3.5, 0, 1) : 0.3;
  const bright = 0.35 + 1.3 * light.intensity;     // the slider is BRIGHTNESS now (0.35x to 1.65x of normal)
  const k = chill ? 0.3 : rave ? 0.85 : 0.55;      // how fast the rig moves and how hard it reacts follows the AUTO style, not the slider
  const energy = Math.min(1, brain.bassFast * (0.6 + 1.4 * k));
  const drop = t - brain.lastDrop < 0.5 + 2.5 * k;
  if (!remote.on) autoFx(t, beat); // on a listener's screen the DJ's club makes these choices
  // blackout: the music cut out mid-set, so the rig goes dark until it comes back
  const cut = light.fx.blackout && !brain.playing && t - auto.lastPlay < 30 && talk < 0.3; // the music cut out mid-set (but not to a DJ who is talking)
  const hitOn = !chill && light.fx.blinders && beat < auto.blindUntil;            // a blinder hit on a drop
  const scrDark = !light.on || cut || hitOn;
  const dark = scrDark || preDrop || !!light.adDark; // the advert can hold the rig dark while the screen still plays
  // like a real rig: it eases down and slows through a build or a breakdown (nearly out just before the drop), then snaps to full the instant the drop lands
  const calmWant = preDrop ? 0 : (drop || dropHit) ? 1 : buildAmt > 0.15 ? Math.max(0.14, 0.42 - 0.28 * buildAmt) : lull ? 0.18 : 1;
  light.calm = calmWant > (light.calm ?? 1) ? ((drop || dropHit) ? 1 : Math.min(calmWant, (light.calm ?? 1) + dt * 0.5)) : Math.max(calmWant, (light.calm ?? 1) - dt * (preDrop ? 6 : 0.9));
  const calm = light.calm;
  const F = (light.adFade ?? 1) * calm; // the advert fades the whole rig in
  const pal = PALETTE.filter((_, i) => light.colours[i]);
  const colours = pal.length ? pal : PALETTE;
  const step = Math.floor(beat / Math.max(1, Math.round(8 - 6 * k))); // colour changes every 8 beats at low intensity, every 2 at high
  const speed = (0.4 + 1.6 * k) * (chill ? 0.35 : 1) * (preDrop ? 0 : 0.25 + 0.75 * calm);   // frozen in the blackout
  const strobe = light.fx.blinders !== false && !chill && !preDrop && ((drop && ((beat * 4) % 1 + 1) % 1 < 0.35)
    || (rave && energy > 0.45 && ((beat % 4) + 4) % 4 > 3 && ((beat * 2) % 1 + 1) % 1 < 0.4)      // rave: a burst on the last beat of every bar
    );
  if (H.change && ear && !remote.on && buildAmt < 0.15 && beat - (look.changed ?? -99) > 8) { look.changed = beat; look.block = null; scn.until = Math.min(scn.until, beat); }   // the music moved to a new section, so the rig does too
  pickLook(beat, drop);
  // scenes: the rig is never just "everything on". Every 8 or 16 beats it picks what is lit (all of it, just the heads, just the screens, screens and lasers, two heads in the dark, flashing on the beat, a strobing screen),
  // chosen by what the music is doing (a build, a lull, the groove) and by the AUTO style. A drop always brings everything back.
  if (remote.on && typeof remote.p.scene === 'string' && Number.isFinite(remote.p.sceneStart) && Number.isFinite(remote.p.sceneUntil)) {
    scn.name = remote.p.scene; scn.start = remote.p.sceneStart; scn.until = remote.p.sceneUntil; scn.drop = brain.lastDrop;
  } else {
    if (brain.lastDrop !== scn.drop) { scn.drop = brain.lastDrop; scn.name = 'full'; scn.start = Math.floor(beat / 4) * 4; scn.until = scn.start + 16; }
    if (beat >= scn.until || beat < scn.start) {
      scn.start = Math.floor(beat / 8) * 8; scn.until = scn.start + (chill ? 16 : Math.random() < 0.5 ? 8 : 16);
      const fxL = light.fx.laser ? 1 : 0, fxS = light.fx.blinders ? 1 : 0;
      const w = buildAmt > 0.15 ? { two: 3, screen: 3, beams: 2, lasers: 2 * fxL }
        : lull ? { screen: 3, two: 3, beams: 1 }
        : chill ? { full: 4, two: 3, screen: 2, beams: 1 }
        : rave ? { full: 2.5, flash: 2 * fxS, strobeScreen: 2 * fxS, screenLasers: 1.5 * fxL, lasers: fxL, two: 1 }
        : { full: 4, beams: 1.5, screen: 1, two: 1, screenLasers: fxL, flash: fxS, strobeScreen: fxS };
      delete w[scn.name]; // never the same scene twice running
      let tot = Object.values(w).reduce((a, b) => a + b, 0), r = Math.random() * tot, pick_ = 'full';
      for (const [n, v] of Object.entries(w)) { if ((r -= v) <= 0 && v > 0) { pick_ = n; break; } }
      scn.name = pick_;
      if ((pick_ === 'screenLasers' || pick_ === 'lasers') && light.fx.laser && !auto.laser) { auto.laser = ['drop', 'cone', 'kick'][Math.floor(Math.random() * 3)]; auto.laserEnd = beat + (scn.until - scn.start); }
    }
  }
  const sc = sceneMix(scn.name, beat);
  // Keep the moving heads visible during an energetic set, even in a
  // screen-led scene. Explicit blackouts and chill mode still take precedence.
  if (brain.playing && light.on && light.style !== 'chill' && !dark) {
    sc.beam = Math.max(sc.beam, 0.45);
    sc.wash = Math.max(sc.wash, 0.2);
  }
  const lit = Math.min(1.5, bright);                               // how much of the brightness slider the lights use
  beams.forEach((b, i) => {
    if (dark) { b.material.opacity = 0; b.userData.lens.material.color.setRGB(0.02, 0.02, 0.02); b.userData.ring.material.color.setRGB(0.03, 0.03, 0.03); return; }
    // pan and tilt the head, and swing the beam with it; the look decides how
    const u = b.userData, mirror = i % 2 ? -1 : 1, col = i % 4, row = Math.floor(i / 4);
    const base = chill ? 0.3 + 0.2 * pulse + 0.15 * energy : 0.12 + (0.25 + 0.5 * energy) * (0.5 + 0.5 * pulse) * (brain.hype / 100 + 0.3);
    let P = 0, T = 0, lvl = base;
    const hold = ((Math.floor(beat / 4) % 4) + 4) % 4;   // chases hold a position for a bar, then the whole rig moves to the next
    const b4 = Math.floor(beat) % 4, b8 = Math.floor(beat) % 8;
    const lk = buildAmt > 0.15 && !chill ? 'fan' : look.name;
    switch (lk) {
      case 'down': lvl = chill ? base : 0.3 + 0.25 * pulse; break;                                          // all straight down, still
      case 'chase': P = (col - 1.5) * 0.24 * (hold % 2 ? 1 : -0.7); T = [0.12, 0.42, 0.62, 0.3][hold]; lvl = (row ? 3 - b4 : b4) === col ? 0.75 : 0; break;                      // one at a time along the row, rows opposite ways
      case 'pingpong': { P = mirror * [0.1, 0.5, 0.3, 0.65][hold]; T = [0.5, 0.2, 0.62, 0.35][hold]; const p = b8 < 4 ? b8 : 7 - b8; lvl = p === col ? 0.75 : 0; break; } // back and forth along the row
      case 'pairs': P = (col < 2 ? 1 : -1) * [0.45, 0.1, -0.35, 0.25][hold]; T = [0.3, 0.6, 0.35, 0.05][hold]; lvl = (Math.floor(beat) % 2) === (col % 2) ? 0.6 * (0.4 + 0.6 * pulse) : 0; break; // alternate pairs on each beat
      case 'fan': P = (col - 1.5) * 0.32 * (1 - 0.7 * buildAmt) + (chill ? Math.sin(beat * Math.PI / 16 + col) * 0.12 : 0); T = 0.38 - 0.3 * buildAmt; lvl = chill ? base : 0.25 + 0.5 * pulse + 0.5 * buildAmt; break;          // still fan out over the crowd
      case 'cross': P = mirror * (0.28 + 0.32 * Math.sin(beat * Math.PI / 8)); T = 0.25 + 0.18 * Math.cos(beat * Math.PI / 8 + row); lvl = 0.35 + 0.38 * pulse; break;
      case 'ripple': P = (col - 1.5) * 0.2; T = 0.2 + 0.3 * Math.sin(beat * Math.PI / 4 - col * 0.65 + row); lvl = 0.18 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(beat * Math.PI / 2 - col * 0.8 + row), 2); break;
      case 'circle': P = 0.55 * Math.cos(beat * Math.PI / 8 * (chill ? 0.5 : 1) + i * 0.785); T = 0.32 + 0.3 * Math.sin(beat * Math.PI / 8 * (chill ? 0.5 : 1) + i * 0.785); lvl = chill ? base : 0.34 + 0.34 * pulse; break;   // every head draws a circle, one after the other
      case 'wave': P = (col - 1.5) * 0.12; T = 0.24 + 0.42 * Math.sin(beat * Math.PI / 8 - col * 0.55 - row * 1.1); lvl = chill ? base : 0.3 + 0.4 * pulse; break;            // a wave rolling over the crowd
      case 'hits': { const n = ((Math.floor(beat) % 8) + 8) % 8, q = HITS[n]; P = (col - 1.5) * q[0] + mirror * q[1]; T = q[2] + row * q[3]; lvl = 0.35 + 0.55 * pulse; break; }   // a new shape slammed in on every beat, then held
      case 'eight': { const a = beat * Math.PI / 8 * (chill ? 0.5 : 1) + col * 0.5 + row * Math.PI; P = 0.6 * Math.sin(a); T = 0.32 + 0.24 * Math.sin(a * 2); lvl = chill ? base : 0.34 + 0.36 * pulse; break; }            // figures of eight, the rows opposite each other
      case 'split': { const o = 0.5 + 0.5 * Math.sin(beat * Math.PI / 8); P = (col < 2 ? -1 : 1) * (0.1 + 0.62 * o) * (col % 3 ? 0.5 : 1); T = 0.16 + 0.24 * (1 - o); lvl = 0.34 + 0.4 * pulse; break; }   // the rig opens and closes like a gate
      default:                                                                                 // sweeping
        P = mirror * Math.sin(beat * Math.PI / 4 * speed + i * 0.8) * 0.7;
        T = 0.3 + Math.cos(beat * Math.PI / 8 * speed + i * 0.6) * 0.35;
    }
    // claps and snares flick every other head; the whole rig swells with the loudness of the track
    if (ear && !chill) { lvl = lvl * (0.72 + 0.4 * H.loud) + (lvl > 0.02 && (i + row + Math.floor(beat)) % 2 ? 0.34 * snare : 0); }
    // the DJ is on the mic: the two middle heads swing round and hold them in white, breathing with the voice, and the rest hang back
    const spot = talk > 0.05 && row === 0 && (col === 1 || col === 2);
    if (spot) { const dx = 0 - u.x, dy = 1.75 - u.y, dz = 1.3 - u.z, ln = Math.hypot(dx, dy, dz); P += (Math.atan2(dx, dz) - P) * talk; T += (-Math.acos(-dy / ln) - T) * talk; lvl += (0.5 + 0.4 * voice - lvl) * talk; }
    else if (talk > 0.05) lvl *= 1 - 0.65 * talk;
    // heads have weight: they accelerate, travel and settle. Quick on a drop or a hit, heavy and slow when it is chilled.
    { const w = preDrop ? 2 : chill ? 2.2 : drop || dropHit ? 15 : lk === 'hits' ? 17 : 8.5, h = Math.min(dt, 0.033);
      u.P ??= P; u.T ??= T; u.vP = (u.vP || 0) + ((P - u.P) * w * w - 1.7 * w * (u.vP || 0)) * h; u.vT = (u.vT || 0) + ((T - u.T) * w * w - 1.7 * w * (u.vT || 0)) * h; u.P += u.vP * h; u.T += u.vT * h; }
    u.pan.rotation.y = u.P; u.tilt.rotation.x = u.T;
    b.position.set(u.x, u.y, u.z); b.rotation.set(u.T, u.P, 0, 'YXZ');
    // brightness snaps up and falls away like a lamp, so chases leave a tail
    u.L = lvl >= (u.L ?? 0) ? lvl : Math.max(lvl, (u.L ?? 0) - dt * (chill ? 0.6 : 3.2)); lvl = u.L;
    const hex = colours[(lk === 'sweep' ? i + step : DUO.has(lk) ? step + ((lk === 'hits' ? row : col === 0 || col === 3 ? 1 : 0)) : step) % colours.length];   // two colours working against each other in the big looks
    if (chill) b.material.color.lerp(_col.setHex(hex), Math.min(1, dt * 1.2)); // colours melt into each other
    else b.material.color.setHex(hex);
    if (strobe) b.material.color.lerp(WHITE, 0.6); else if (snare > 0.05) b.material.color.lerp(WHITE, 0.4 * snare);
    if (spot) b.material.color.lerp(WHITE, 0.85 * talk);
    if (buildAmt > 0) b.material.color.lerp(WHITE, 0.6 * buildAmt);
    if (rave && !strobe) lvl *= 0.6; // rave keeps the heads low and lets the lasers carry it
    if (sc.two !== undefined) { const a = sc.two % beams.length, on = i === a || i === beams.length - 1 - a; if (!on && !(spot && talk > 0.3)) lvl = 0; else lvl = Math.max(lvl, 0.7); }     // two heads on at a time, a mirrored pair that moves on every bar
    else if (scn.name === 'flash') lvl = 0.9;
    b.material.opacity = preDrop ? 0 : (lvl + (strobe ? 0.5 : 0) + (dropHit ? 0.8 : 0)) * F * (spot ? Math.max(sc.beam, talk) : sc.beam) * lit * (sc.two !== undefined && lvl === 0 ? 0 : 1);
    u.lens.material.color.copy(b.material.color).multiplyScalar(0.4 + b.material.opacity);
    u.ring.material.color.copy(b.material.color).multiplyScalar(0.25 + 1.2 * b.material.opacity);
  });
  // the slow, open looks carry a pattern some of the time; chases and flashes stay clean
  gobo.kind.value = ['sweep', 'fan', 'circle', 'wave', 'split', 'down', 'eight'].includes(look.name) && buildAmt < 0.15 ? Math.floor(beat / 16) % 4 : 0;
  gobo.spin.value = beat * Math.PI / 16; gobo.time.value = t;
  washes.forEach((l, i) => {
    l.target.position.x = Math.sin(beat * Math.PI / 4 * speed + i * 2) * 1.6;
    if (dark) { l.intensity = 0; return; }
    const hex = colours[(i * 2 + step) % colours.length];
    if (chill) l.color.lerp(_col.setHex(hex), Math.min(1, dt * 1.2)); else l.color.setHex(hex);
    l.intensity = ((chill ? 22 + 18 * pulse + 12 * energy : rave ? 8 + 18 * energy + (strobe ? 70 : 0) : 12 + 40 * energy * (0.6 + 0.4 * pulse) + (strobe ? 60 : 0)) * (1 - 0.5 * buildAmt) * (1 + 0.45 * voice) * (1 - 0.5 * talk) + 16 * snare + (dropHit ? 90 : 0)) * (preDrop ? 0.05 : 1) * F * sc.wash * lit;
  });
  updateSideBars(beat, chill, strobe || (sc.flash && scn.name === 'strobeScreen'), dark || preDrop, hitOn, drop, pulse, F * sc.sides * Math.min(1.3, bright), hat);
  if (dark) ledMat.color.setRGB(preDrop ? 0 : 0.04, preDrop ? 0 : 0.04, preDrop ? 0 : 0.04);
  else ledMat.color.setHex(colours[step % colours.length]).multiplyScalar(0.4 + 0.5 * pulse + 0.35 * hat);
  // the haze picks up whatever the rig is throwing, shaft by shaft
  updateAtmos(t, colours, step, Math.min(1, energy + 0.5 * buildAmt + (dropHit ? 0.5 : 0)), strobe, dark, F * Math.max(sc.beam, sc.wash * 0.5) * Math.min(1.3, bright));
  // the giant C's double as blinders: they blast white on a hit, strobe on a drop, and stay glowing through a blackout
  const flick = ((beat * 4) % 1 + 1) % 1 < 0.5 ? 1 : 0.15;
  const want = !light.on || !light.fx.blinders ? 0 : hitOn ? 1 : cut ? 0.25 : drop ? (chill ? 0.3 : 0.8 * flick) : 0;
  auto.blind = preDrop ? 0 : want > auto.blind ? want : Math.max(want, auto.blind - dt * 3);
  updateCs(auto.blind);
  if (preDrop && screen.white && screen.blue) { screen.white.emissiveIntensity = 0; screen.blue.emissiveIntensity = 0; }
  if (bloom) bloom.strength = (LITE ? 0.34 : 0.4) * (1 - 0.3 * auto.blind); // a blinder hit blows out enough on its own: ease the glow so the crowd stays visible
  updateScreen(t, beat, Math.max(pulse, 0.7 * snare, 0.8 * voice * Math.max(0.5, talk)), colours, step, scrDark || preDrop, strobe || hitOn || !!sc.flash, sc.screen * (buildAmt > 0.15 ? Math.max(0.15, calm) : 1), bright);
  updateLasers(t, beat, dark || calm < 0.2 || sc.laser < 0.05);
  updateCo2(dt, t);
  // the crowd takes the show: its own glow is low (so the beams and washes do the lighting), tints towards the rig's colour, and drops away in a blackout
  { const glow = (dark || preDrop) ? 0.04 : (0.05 + 0.08 * energy + 0.04 * pulse) * Math.min(1.3, bright) * (chill ? 0.9 : 1);
    for (const m of crowdMats) { m.emissiveIntensity += (glow - m.emissiveIntensity) * Math.min(1, dt * 8); m.emissive.setRGB(1, 1, 1).lerp(_col.setHex(colours[step % colours.length]), 0.25); }
    edgeUni.value.setRGB(1, 1, 1).lerp(_col.setHex(colours[(step + 1) % colours.length]), 0.7).multiplyScalar((dark || preDrop) ? 0 : (0.28 + 0.42 * energy + 0.22 * pulse + (strobe ? 0.8 : 0)) * Math.min(1.3, bright));
    if (crowdFront) crowdFront.intensity = (dark || preDrop) ? 0.08 : 0.34 + (strobe ? 1.2 : 0) + (dropHit ? 0.8 : 0);
    if (shine.uni && screen.white) { shine.uni.uWhite.value.copy(screen.white.emissive).multiplyScalar(screen.white.emissiveIntensity); shine.uni.uBlue.value.copy(screen.blue.emissive).multiplyScalar(screen.blue.emissiveIntensity); shine.uni.uGain.value = preDrop ? 0 : 1; }
    crowdRims.forEach((l, i) => { l.intensity += (((dark || preDrop) ? 0 : (0.42 + 0.6 * energy + 0.35 * pulse) * Math.min(1.3, bright)) - l.intensity) * Math.min(1, dt * 8); l.color.setRGB(1, 1, 1).lerp(_col.setHex(colours[(step + i) % colours.length]), 0.75); }); }
}

// CO2 goes off on most drops, but only once a song: a deck's track is the song; with no deck (a stream, a mix) it is once every few minutes
function co2ThisDrop(t) {
  const c = cc(), M = c && (c.decks.find((d) => d.master && d.playing) || c.decks.find((d) => d.playing));
  const song = M && M.t ? (M.t.id || M.t.title || 'deck') : null;
  const fresh = song ? song !== auto.co2Song : t - (auto.co2At ?? -999) > 200;
  if (!fresh || Math.random() > 0.85) return false;
  auto.co2Song = song; auto.co2At = t; return true;
}
// decides when the effects fire: CO2 on big drops, lasers at random on drops, breakdowns or locked to the kick
function autoFx(t, beat) {
  if (brain.lastDrop !== auto.drop) {
    auto.drop = brain.lastDrop;
    if (light.fx.co2 && co2ThisDrop(t)) { light.sfx.co2 = t + SFX_LENGTH.co2; sfx.co2(); }
    sfx.drop();
    // sometimes the drop lands as a blinder hit: the rig blacks out and only the blinders blast the crowd
    if (light.fx.blinders && Math.random() < 0.35) auto.blindUntil = beat + 1.5;
    if (light.fx.laser && Math.random() < 0.6) { auto.laser = Math.random() < 0.5 ? 'drop' : 'cone'; auto.laserEnd = beat + 8 + 8 * Math.floor(Math.random() * 2); }
  }
  if (auto.laser && beat > auto.laserEnd) auto.laser = null;
  if (light.style === 'rave' && light.fx.laser && brain.playing && !auto.laser) { auto.laser = ['drop', 'kick', 'cone', 'drop'][Math.floor(Math.random() * 4)]; auto.laserEnd = beat + 16; }
  const phrase = Math.floor(beat / 16);
  if (phrase !== auto.phrase) {
    auto.phrase = phrase;
    if (light.fx.laser && !auto.laser && brain.playing) {
      const breakdown = brain.bassFast < 0.25;
      if (breakdown && Math.random() < 0.45) { auto.laser = Math.random() < 0.5 ? 'slow' : 'sheet'; auto.laserEnd = beat + 16; }
      else if (!breakdown && Math.random() < 0.18) { auto.laser = 'kick'; auto.laserEnd = beat + 8; }
    }
  }
  if ((light.style === 'chill' || isLull()) && auto.laser && auto.laser !== 'slow' && auto.laser !== 'sheet') auto.laser = Math.random() < 0.5 ? 'slow' : 'sheet';
  if (!light.fx.laser) auto.laser = null;
}

// ------------------------------------------------------------------ lasers
// Lasers are drawn as screen-space lines: a hair-thin bright core the same width all the way along, with a faint glow.
// Fan beams fire out of the logo circle over the crowd; a curtain of vertical beams drops just in front of the booth.
const LZ = { cx: 0, cy: 2.32, cz: 1.75, R: 1.95 }; // the logo circle behind the DJ
const FAN = 10, CURTAIN = 9, EXTRA = 40, LASER_COLS = [0x3dff5a, 0x3dff5a, 0x3dff5a, 0x3d9bff];
const laser = { geo: null, core: null, glow: null, pos: new Float32Array((FAN + CURTAIN + EXTRA) * 6), col: new Float32Array((FAN + CURTAIN + EXTRA) * 6) };
function buildLasers() {
  const g = new THREE.Group();
  laser.geo = new LineSegmentsGeometry();
  laser.geo.setPositions(laser.pos); laser.geo.setColors(laser.col);
  const mat = (w, o) => new LineMaterial({ linewidth: w, vertexColors: true, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, worldUnits: false });
  laser.core = new LineSegments2(laser.geo, mat(1.6, 1)); laser.glow = new LineSegments2(laser.geo, mat(LITE ? 6 : 8, 0.14));
  laser.core.frustumCulled = laser.glow.frustumCulled = false;
  laser.core.visible = laser.glow.visible = false;
  g.add(laser.glow, laser.core);
  return g;
}
function laserRes(w, h) { for (const m of [laser.core, laser.glow]) if (m) m.material.resolution.set(w, h); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function updateLasers(t, beat, dark) {
  if (!laser.core) return;
  const mode = dark ? null : auto.laser;
  laser.core.visible = laser.glow.visible = !!mode;
  if (atmos.dots) atmos.dots.visible = !!mode;
  if (!mode) return;
  const P = laser.pos, C = laser.col, c = new THREE.Color();
  const hit = Math.pow(1 - (((beat % 1) + 1) % 1), 3);
  let k = 0, nd = 0;
  // each beam is brightest at the source and thins out into the haze towards the far end
  const seg = (a, b, col, lvl, fade = 0.2) => { const hitWall = lvl > 0.01 && clipToRoom(a, b); a.toArray(P, k * 6); b.toArray(P, k * 6 + 3); c.setHex(col).multiplyScalar(lvl * (light.adFade ?? 1)); c.toArray(C, k * 6); if (hitWall && atmos.dots) { b.toArray(atmos.dotPos, nd * 3); c.toArray(atmos.dotCol, nd * 3); nd++; } c.multiplyScalar(fade).toArray(C, k * 6 + 3); k++; };
  const sheetMode = mode === 'sheet', coneMode = mode === 'cone';
  // fan: emitters spaced round the circle, firing horizontally out over the crowd towards the back wall
  for (let i = 0; i < FAN; i++) {
    if (sheetMode || coneMode) { seg(_a.set(0, 0, 0), _a, 0, 0); continue; }
    const f = i / (FAN - 1) - 0.5, ang = Math.PI * 0.15 + (i / (FAN - 1)) * Math.PI * 0.7; // across the top of the circle
    _a.set(LZ.cx + Math.cos(ang) * LZ.R * (i % 2 ? 1 : -1) * 0.98, LZ.cy + Math.sin(ang) * LZ.R * 0.98, LZ.cz - 0.1);
    let yaw, pitch, lvl;
    if (mode === 'slow') { yaw = f * 0.7 + Math.sin(t * 0.35 + f * 2) * 0.25; pitch = -0.04 - 0.04 * Math.sin(t * 0.25 + i); lvl = 0.7; }
    else if (mode === 'kick') { yaw = f * (0.25 + 0.6 * hit); pitch = -0.03 - 0.05 * hit; lvl = 0.25 + 0.75 * hit; }
    else { yaw = f * 0.9 + Math.sin(t * 2.4 + f * 3) * 0.35; pitch = -0.02 - 0.1 * Math.abs(Math.sin(t * 1.8 + i * 0.5)); lvl = 1; }
    _b.set(Math.sin(yaw), Math.sin(pitch), -Math.cos(yaw)).normalize().multiplyScalar(17).add(_a);
    seg(_a, _b, LASER_COLS[i % LASER_COLS.length], lvl);
  }
  // curtain: vertical beams from the ceiling to the floor just in front of the booth, chasing across on the beat
  for (let i = 0; i < CURTAIN; i++) {
    const x = -1.6 + (i / (CURTAIN - 1)) * 3.2, z = BOOTH.tableZ - 0.85;
    const n = Math.floor(beat), last = CURTAIN - 1;
    let chase = mode === 'slow' ? 0.4 + 0.4 * Math.sin(t * 1.2 - i * 0.6) : mode === 'kick' ? hit : 0.5 + 0.5 * Math.sin(beat * Math.PI * 2 - i * 0.9);
    // when the moving heads are chasing, the curtain joins in: one beam at a time, back and forth, or alternating
    if (look.name === 'chase') chase = n % CURTAIN === i ? 1 : 0;
    else if (look.name === 'pingpong') { const p = n % (2 * last); chase = (p <= last ? p : 2 * last - p) === i ? 1 : 0; }
    else if (look.name === 'pairs') chase = n % 2 === i % 2 ? 0.8 * (0.4 + 0.6 * hit) : 0;
    const sway = mode === 'drop' ? Math.sin(t * 3 + i) * 0.15 : 0;
    _a.set(x, TRUSS_Y - 0.1, z); _b.set(x + sway, 0.02, z);
    seg(_a, _b, i % 3 === 1 ? 0x3d9bff : 0x3dff5a, Math.max(0, chase), 0.55);
  }
  // sheet: one emitter at the top of the circle sweeps a flat plane of light over the crowd's heads
  // cone: a ring of beams from the centre of the circle spins into a tunnel pointing at the crowd
  for (let i = 0; i < EXTRA; i++) {
    if (sheetMode) {
      const f = i / (EXTRA - 1) - 0.5, pitch = -0.06 - 0.05 * Math.sin(t * 0.4);
      _a.set(LZ.cx, LZ.cy + LZ.R - 0.1, LZ.cz - 0.15);
      _b.set(Math.sin(f * 1.5), Math.sin(pitch), -Math.cos(f * 1.5)).normalize().multiplyScalar(17).add(_a);
      seg(_a, _b, 0x3dff5a, 0.32, 0.15);
    } else if (coneMode) {
      const ang = (i / EXTRA) * Math.PI * 2 + t * 1.6, spread = 0.11 + 0.03 * hit;
      _a.set(LZ.cx, LZ.cy, LZ.cz - 0.15);
      _b.set(Math.cos(ang) * spread, Math.sin(ang) * spread - 0.05, -1).normalize().multiplyScalar(17).add(_a);
      seg(_a, _b, i % 4 === 0 ? 0x3d9bff : 0x3dff5a, 0.45 + 0.4 * hit, 0.18);
    } else seg(_a.set(0, 0, 0), _a, 0, 0);
  }
  laser.geo.setPositions(P); laser.geo.setColors(C);
  // real lasers shimmer as they cut through moving haze
  laser.core.material.opacity = 0.82 + 0.18 * Math.random();
  laser.glow.material.opacity = 0.12 + 0.06 * Math.sin(t * 23) * Math.sin(t * 7.3);
  if (atmos.dots) { atmos.dots.geometry.setDrawRange(0, nd); for (const a of ['position', 'color']) atmos.dots.geometry.attributes[a].needsUpdate = true; }
}

// ------------------------------------------------------------------ atmosphere
// Real club light only reads because there is haze in the air: the beams, washes and lasers are drawn through it,
// the beams throw pools of light on the floor, and the CO2 sinks into a low fog. Phones get a lighter version.
const LITE = /[?&]lite\b/.test(location.search) || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
const MAX_SHAFTS = 12; // light shafts the haze knows about: the moving heads first, then the washes

// 3D value noise, a few octaves: the drifting body of the haze
const NOISE_GLSL = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm3(vec3 p){ float v = 0.0, a = 0.55; for (int i = 0; i < 3; i++){ v += a * n3(p); p = p * 2.1 + 7.3; a *= 0.5; } return v; }
  float hazeAt(vec3 p, float t){
    float d = fbm3(p * 0.34 + vec3(t * 0.022, t * 0.011, -t * 0.017));
    d = 0.22 + 1.05 * d * d;
    return d * mix(1.0, 0.6, smoothstep(2.6, 4.4, p.y));   // it pools a little lower than the ceiling
  }`;

// the haze itself: slices facing the camera at increasing depths, each sampling the noise at its own point in the
// room and adding the light of every shaft that passes nearby. Viewed from any angle it reads as one volume.
const atmos = { group: null, slices: [], uni: null, pools: [], spots: [], dots: null, dotPos: null, dotCol: null, dotN: 0 };
// The fog. For every pixel it walks from the camera into the room and adds up the light the smoke catches on the way: every beam and wash, the glow off
// the big screen, and a low carpet of dry ice on the dance floor. It stops at whatever is in the way, so people stand in it rather than behind it.
// Drawn at half size and smoothed, which is both cleaner and quicker than the stack of flat sheets it replaced.
function buildHaze() {
  atmos.uni = {
    uTime: { value: 0 }, uTint: { value: new THREE.Color(0, 0, 0) }, uN: { value: 0 }, uScreen: { value: new THREE.Color(0, 0, 0) }, uLow: { value: 0.5 },
    uO: { value: Array.from({ length: MAX_SHAFTS }, () => new THREE.Vector3()) },
    uD: { value: Array.from({ length: MAX_SHAFTS }, () => new THREE.Vector3(0, -1, 0)) },
    uC: { value: Array.from({ length: MAX_SHAFTS }, () => new THREE.Color(0, 0, 0)) },
    uR: { value: Array.from({ length: MAX_SHAFTS }, () => new THREE.Vector3(0.06, 0.086, 8)) }, // start radius, spread, length
    uBox0: { value: new THREE.Vector3(-ROOM.w / 2, 0, ROOM.z1) }, uBox1: { value: new THREE.Vector3(ROOM.w / 2, ROOM.h, ROOM.z0) },
    tDepth: { value: null }, uInvP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() },
  };
  const g = atmos.group = new THREE.Group();
  g.add(buildPools(), buildLaserDots());
  return g;
}
function fogPass() {
  const STEPS = LITE ? 12 : 16, DIV = LITE ? 3 : 2, vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const opt = { type: THREE.HalfFloatType, depthBuffer: false }, A = new THREE.WebGLRenderTarget(4, 4, opt), B = new THREE.WebGLRenderTarget(4, 4, opt), px = new THREE.Vector2();
  const march = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: atmos.uni, vertexShader: vs, depthTest: false, depthWrite: false, fragmentShader: `${NOISE_GLSL}
    #define M ${MAX_SHAFTS}
    varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvP, uCam; uniform float uTime, uLow; uniform int uN; uniform vec3 uTint, uScreen, uBox0, uBox1; uniform vec3 uO[M], uD[M], uC[M], uR[M];
    float bayer(vec2 p){ vec2 q = mod(floor(p), 4.0); vec2 h = mod(q, 2.0), k = floor(q / 2.0);
      return (4.0 * (2.0 * abs(h.x - h.y) + h.y) + 2.0 * abs(k.x - k.y) + k.y + 0.5) / 16.0; }
    void main(){
      vec4 v = uInvP * vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).r * 2.0 - 1.0, 1.0); v.xyz /= v.w;
      vec3 o = uCam[3].xyz, d = (uCam * vec4(v.xyz, 0.0)).xyz; float far = length(d); d /= far;
      vec3 id = 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-5), a = (uBox0 - o) * id, b = (uBox1 - o) * id, lo = min(a, b), hi = max(a, b);
      float t0 = max(0.05, max(lo.x, max(lo.y, lo.z))), t1 = min(min(far, 17.0), min(hi.x, min(hi.y, hi.z)));
      vec3 sum = vec3(0.0);
      if (t1 > t0) {
        float ds = (t1 - t0) / ${STEPS}.0, k = bayer(gl_FragCoord.xy);
        for (int i = 0; i < ${STEPS}; i++){
          vec3 p = o + d * (t0 + (float(i) + k) * ds);
          float dens = hazeAt(p, uTime), low = 0.0;
          if (p.y < 0.9) { float w = smoothstep(0.9, 0.0, p.y); low = uLow * w * w * smoothstep(0.32, 0.75, n3(vec3(p.x * 1.1 + uTime * 0.09, p.y * 2.4 - uTime * 0.05, p.z * 1.1 + uTime * 0.05)) * 0.7 + n3(p * 3.1 + uTime * 0.13) * 0.3) * 3.2; }   // dry ice, curling
          vec3 q = p - vec3(0.0, 2.3, 1.3), c = uTint + uScreen / (1.0 + dot(q, q) * 0.55);
          for (int j = 0; j < M; j++){
            if (j >= uN) break; if (uC[j].r + uC[j].g + uC[j].b < 0.002) continue;
            vec3 rp = p - uO[j]; float t = dot(rp, uD[j]); if (t <= 0.0 || t >= uR[j].z) continue;
            float R = max(0.13, uR[j].x + uR[j].y * t), rad = length(rp - uD[j] * t), g = 1.0 - smoothstep(R * 0.1, R * 1.25, rad);
            c += uC[j] * g * g * (0.75 + 0.5 * pow(max(0.0, -dot(d, uD[j])), 4.0)) * smoothstep(uR[j].z, uR[j].z * 0.6, t) / (1.0 + t * 0.3);   // brighter when the beam points at you, as real smoke is
          }
          sum += c * (dens + low) * ds;
        }
      }
      gl_FragColor = vec4(sum * 0.125, min(far, 60.0));
    }` }));
  // the walk starts at one of 16 offsets per pixel; averaging each 4 x 4 block cancels that pattern exactly. Pixels at a different depth are left out so outlines stay crisp.
  const smooth = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: A.texture }, px: { value: px } }, vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec4 c = texture2D(t, vUv); vec3 s = vec3(0.0); float w = 0.0;
      for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++){ vec4 q = texture2D(t, vUv + vec2(float(x), float(y)) * px); float k = 0.02 + 1.0 / (1.0 + abs(q.a - c.a) * 5.0); s += q.rgb * k; w += k; }
      gl_FragColor = vec4(s / w, c.a); }` }));
  const lay = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: B.texture } }, vertexShader: vs, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ vec3 c = texture2D(t, vUv).rgb; float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; gl_FragColor = vec4(max(vec3(0.0), c * (1.0 + n * 0.05) + n * 0.0015), 1.0); }' }));   // a hair of grain stops banding in the dark
  return { enabled: true, needsSwap: false, clear: false, renderToScreen: false, isPass: true,
    setSize(w, h) { const W = Math.max(4, Math.ceil(w / DIV)), H = Math.max(4, Math.ceil(h / DIV)); A.setSize(W, H); B.setSize(W, H); px.set(1 / W, 1 / H); },
    render(ren, write, read) {
      const u = atmos.uni, auto_ = ren.autoClear; u.tDepth.value = read.depthTexture; u.uInvP.value.copy(camera.projectionMatrixInverse); u.uCam.value.copy(camera.matrixWorld);
      ren.autoClear = false; ren.setRenderTarget(A); march.render(ren); ren.setRenderTarget(B); smooth.render(ren); ren.setRenderTarget(read); lay.render(ren); ren.autoClear = auto_;
    },
    dispose() { A.dispose(); B.dispose(); } };
}

// pools of light where the beams meet the floor: an ellipse stretched by how low the beam is raking
const poolMat = () => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(0, 0, 0) }, uKind: gobo.kind, uSpin: gobo.spin },
  vertexShader: 'varying vec2 vU; void main(){ vU = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 color; uniform float uKind, uSpin; varying vec2 vU; void main(){
    float r = length(vU) * 2.0, a = pow(max(0.0, 1.0 - r), 1.8), th = atan(vU.y, vU.x) + uSpin, k = 1.0;
    if (uKind > 2.5) k = smoothstep(0.1, 0.5, 0.5 + 0.5 * cos(th * 3.0 + r * 5.0));                                          // a swirl
    else if (uKind > 1.5) { vec2 q = mat2(cos(uSpin), -sin(uSpin), sin(uSpin), cos(uSpin)) * vU * 7.0; k = smoothstep(0.42, 0.25, length(fract(q) - 0.5)) * 1.5; }   // dots
    else if (uKind > 0.5) k = smoothstep(0.0, 0.45, cos(th * 5.0) * 0.5 + 0.62 - r * 0.7) * 1.2;                              // a star
    gl_FragColor = vec4(color * mix(a, pow(max(0.0, 1.0 - r), 0.9) * k, uKind < 0.5 ? 0.0 : 0.85), 1.0); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
});
function buildPools() {
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat());
    m.rotation.order = 'YXZ'; m.visible = false; g.add(m); atmos.pools.push(m);
  }
  return g;
}
// beam spotlights so the colour actually lands on people as the heads sweep over them (desktop only: they cost)
function buildBeamLights() {
  if (LITE) return;
  for (let i = 0; i < 8; i++) {
    const l = new THREE.SpotLight(0xffffff, 0, 13, 0.13, 0.65, 1.3);
    scene.add(l, l.target); atmos.spots.push(l);
  }
}

// laser hit dots: a sharp spot of light wherever a beam meets a wall, the ceiling or the floor
function buildLaserDots() {
  const n = FAN + CURTAIN + EXTRA;
  atmos.dotPos = new Float32Array(n * 3); atmos.dotCol = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(atmos.dotPos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(atmos.dotCol, 3));
  g.setDrawRange(0, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    vertexShader: 'attribute vec3 color; varying vec3 vC; uniform float scale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(0.09 * scale / -mv.z, 2.0, 40.0); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2) + 0.9 * pow(max(0.0, 1.0 - r * 3.0), 2.0); gl_FragColor = vec4(vC * a, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  atmos.dots = new THREE.Points(g, m); atmos.dots.frustumCulled = false;
  return atmos.dots;
}
// shorten a laser to where it first meets the room, and remember where it hit
function clipToRoom(a, b) {
  const lo = [-ROOM.w / 2 + 0.06, 0.02, ROOM.z1 + 0.06], hi = [ROOM.w / 2 - 0.06, ROOM.h - 0.03, ROOM.z0 - 0.06];
  const d = [b.x - a.x, b.y - a.y, b.z - a.z], p = [a.x, a.y, a.z];
  let tMin = 1;
  for (let k = 0; k < 3; k++) {
    if (d[k] > 1e-6) tMin = Math.min(tMin, (hi[k] - p[k]) / d[k]);
    else if (d[k] < -1e-6) tMin = Math.min(tMin, (lo[k] - p[k]) / d[k]);
  }
  if (tMin < 1 && tMin > 0) b.set(a.x + d[0] * tMin, a.y + d[1] * tMin, a.z + d[2] * tMin);
  return tMin <= 1;
}

const _o = new THREE.Vector3(), _dir = new THREE.Vector3(), _col = new THREE.Color();
// every frame: feed the haze the shafts of light, place the floor pools, and point the beam lights
function updateAtmos(t, colours, step, energy, strobe, dark, F) {
  if (!atmos.uni) return;
  const u = atmos.uni; u.uTime.value = t;
  // a faint glow of the rig's colour through the whole room, brighter on the drops
  const amb = dark ? 0 : (0.026 + 0.03 * energy + (strobe ? 0.035 : 0)) * F;
  u.uTint.value.setHex(colours[step % colours.length]).lerp(_col.setRGB(0.6, 0.62, 0.7), 0.45).multiplyScalar(amb);
  let n = 0;
  beams.forEach((b, i) => {
    b.updateMatrixWorld(true);
    _o.set(0, -0.15, 0).applyMatrix4(b.matrixWorld);
    _dir.set(0, -1, 0).transformDirection(b.matrixWorld);
    const lvl = dark ? 0 : b.material.opacity;
    if (lvl > 0.004 && n < MAX_SHAFTS) {   // only the lit ones: the fog pays for every shaft it is given
      u.uO.value[n].copy(_o); u.uD.value[n].copy(_dir);
      u.uC.value[n].copy(b.material.color).multiplyScalar(lvl * 0.9);
      u.uR.value[n].set(0.06, 0.086, 8.2); n++;
    }
    // floor pool
    const pool = atmos.pools[i];
    if (pool) {
      const tHit = _dir.y < -0.05 ? -_o.y / _dir.y : Infinity;
      pool.visible = lvl > 0.01 && tHit < 8.2;
      if (pool.visible) {
        const r = (0.06 + 0.086 * tHit) * 1.15, rake = Math.min(3, 1 / Math.max(0.33, -_dir.y));
        pool.position.set(_o.x + _dir.x * tHit, 0.012, _o.z + _dir.z * tHit);
        pool.rotation.set(-Math.PI / 2, Math.atan2(_dir.x, _dir.z), 0);
        pool.scale.set(r * 2, r * 2 * rake, 1);
        pool.material.uniforms.color.value.copy(b.material.color).multiplyScalar(lvl * 0.55 / (1 + tHit * 0.08));
      }
    }
    const sp = atmos.spots[i];
    if (sp) {
      sp.position.copy(_o); sp.target.position.copy(_o).addScaledVector(_dir, 6);
      sp.color.copy(b.material.color); sp.intensity = lvl * 28;
    }
  });
  // the washes are wide soft cones from the truss: they light the haze too
  for (const l of washes) {
    if (n >= MAX_SHAFTS) break;
    _dir.copy(l.target.position).sub(l.position).normalize();
    u.uO.value[n].copy(l.position); u.uD.value[n].copy(_dir);
    u.uC.value[n].copy(l.color).multiplyScalar(dark ? 0 : l.intensity * 0.0038);
    u.uR.value[n].set(0.12, Math.tan(l.angle) * 0.85, 7.5); n++;
  }
  u.uN.value = n;
  if (screen.light) u.uScreen.value.copy(screen.light.color).multiplyScalar(dark && !(screen.blast > 0.05) ? 0 : Math.min(14, screen.light.intensity) * 0.02 * Math.min(1, F + 0.2));
  { const want = brain.lowSince > 2.5 || light.style === 'chill' ? 1 : 0.45; u.uLow.value += (want - u.uLow.value) * 0.01; }   // the dry ice builds in a breakdown
  if (atmos.dots) atmos.dots.material.uniforms.scale.value = renderer ? renderer.domElement.height : 600;
}

// ------------------------------------------------------------------ room lights
// the wall lamps and bar glow are baked into the splat; they are kept dim so the rig stands out
let roomLights = null; // { mesh, idx: Uint32Array, cols: Float32Array }
function findRoomLights(mesh) {
  const ps = mesh.packedSplats, idx = [], cols = [];
  ps.forEachSplat((i, c, s, q, o, col) => {
    const lum = 0.299 * col.r + 0.587 * col.g + 0.114 * col.b;
    const wall = Math.abs(c.x) > 1.2 && c.y > 0.05;
    const bar = Math.abs(c.x) < 0.55 && c.z < -1.75 && c.y > -0.35 && c.y < 0.55;
    if ((wall || bar) && lum > 0.45) { idx.push(i); cols.push(col.r, col.g, col.b); }
  });
  roomLights = { mesh, idx: Uint32Array.from(idx), cols: Float32Array.from(cols) };
  setRoom(light.room);
}
function setRoom(f) {
  light.room = f;
  if (!roomLights) return;
  const ps = roomLights.mesh.packedSplats, col = new THREE.Color();
  roomLights.idx.forEach((i, n) => {
    const s = ps.getSplat(i);
    col.setRGB(roomLights.cols[n * 3] * f, roomLights.cols[n * 3 + 1] * f, roomLights.cols[n * 3 + 2] * f);
    ps.setSplat(i, s.center, s.scales, s.quaternion, s.opacity, col);
  });
  ps.needsUpdate = true;
}

// ------------------------------------------------------------------ CO2 cannons
// two jets in the top corners spray down and in, then the cloud drifts and fades
const CO2_MAX = 2600;
const co2 = { fog: null, pts: null, pos: null, vel: null, life: null, max: null, size: null, alpha: null };
// two cannons on the front edge of the stage, either side of the booth, blasting up and out over the front of the crowd
const NOZZLES = [
  { p: new THREE.Vector3(-1.45, 0.95, -1.15), d: new THREE.Vector3(0.15, 0.55, -0.82).normalize() },
  { p: new THREE.Vector3(1.45, 0.95, -1.15), d: new THREE.Vector3(-0.15, 0.55, -0.82).normalize() },
];
// a soft cloudy puff (layered blobs, not a hard disc) so the jet reads as gas
function smokeTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  for (let k = 0; k < 26; k++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * 28, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 18 + Math.random() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(cv);
}
// CO2 is drawn as soft fog puffs: tight and dense at the nozzle, billowing wider and fading as the jet slows and sinks
function buildCo2() {
  const g = new THREE.BufferGeometry();
  co2.pos = new Float32Array(CO2_MAX * 3); co2.vel = new Float32Array(CO2_MAX * 3);
  co2.life = new Float32Array(CO2_MAX); co2.max = new Float32Array(CO2_MAX).fill(1);
  co2.size = new Float32Array(CO2_MAX); co2.alpha = new Float32Array(CO2_MAX); co2.fog = new Uint8Array(CO2_MAX);
  g.setAttribute('position', new THREE.BufferAttribute(co2.pos, 3));
  g.setAttribute('size', new THREE.BufferAttribute(co2.size, 1));
  g.setAttribute('alpha', new THREE.BufferAttribute(co2.alpha, 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: 'attribute float size; attribute float alpha; varying float va; uniform float scale; void main(){ va = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
    uniforms: { scale: { value: 600 }, map: { value: smokeTexture() }, uTint: { value: new THREE.Color(0.78, 0.8, 0.84) } },
    fragmentShader: 'uniform sampler2D map; uniform vec3 uTint; varying float va; void main(){ vec4 c = texture2D(map, gl_PointCoord); if (c.a < 0.01) discard; gl_FragColor = vec4(uTint, c.a * va); }',
    transparent: true, depthWrite: false,
  });
  co2.pts = new THREE.Points(g, m); co2.pts.frustumCulled = false;
  const grp = new THREE.Group(); grp.add(co2.pts);
  // the cannons themselves: short black barrels angled up and out
  const barrel = new THREE.CylinderGeometry(0.07, 0.09, 0.42, 16), mat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.4, metalness: 0.7 });
  for (const n of NOZZLES) { const c = new THREE.Mesh(barrel, mat); c.position.copy(n.p).addScaledVector(n.d, -0.2); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.d); grp.add(c); }
  return grp;
}
function updateCo2(dt, t) {
  if (!co2.pts) return;
  co2.pts.material.uniforms.scale.value = (renderer ? renderer.domElement.height : 600) * 0.9;
  const firing = (light.sfx.co2 || 0) > t;
  let spawn = firing ? Math.round(dt * 600) : 0;
  const drag = Math.exp(-2.8 * dt);
  // the gas takes on the colour of the light passing through it
  const tint = co2.pts.material.uniforms.uTint.value;
  tint.setRGB(0.8, 0.8, 0.82); if (beams[0] && beams[0].material.opacity > 0.02) tint.lerp(beams[0].material.color, 0.3);
  for (let i = 0; i < CO2_MAX; i++) {
    const j = i * 3;
    if (co2.life[i] <= 0) {
      if (spawn <= 0) { co2.alpha[i] = 0; continue; }
      spawn--;
      const n = NOZZLES[i % 2], sp = rnd(10, 14);
      co2.pos[j] = n.p.x; co2.pos[j + 1] = n.p.y; co2.pos[j + 2] = n.p.z;
      co2.vel[j] = (n.d.x + rnd(-0.07, 0.07)) * sp; co2.vel[j + 1] = (n.d.y + rnd(-0.07, 0.07)) * sp; co2.vel[j + 2] = (n.d.z + rnd(-0.07, 0.07)) * sp;
      co2.life[i] = co2.max[i] = rnd(2.2, 3.4); co2.fog[i] = 0;
    }
    co2.life[i] -= dt;
    if (co2.life[i] <= 0) { co2.alpha[i] = 0; continue; }
    let age = 1 - co2.life[i] / co2.max[i]; // 0 at the nozzle, 1 when it's gone
    // once it has sunk to knee height it stops being a jet and spreads out into a low fog that lingers
    if (!co2.fog[i] && age > 0.4 && co2.pos[j + 1] < 0.55) { const x = rnd(2.5, 4.5); co2.fog[i] = 1; co2.life[i] += x; co2.max[i] += x; age = 1 - co2.life[i] / co2.max[i]; }
    if (co2.fog[i]) {
      const f = Math.exp(-1.2 * dt);
      co2.vel[j] = co2.vel[j] * f + rnd(-1, 1) * 0.6 * dt; co2.vel[j + 1] = co2.vel[j + 1] * 0.5 * f; co2.vel[j + 2] = co2.vel[j + 2] * f + rnd(-1, 1) * 0.6 * dt;
      co2.pos[j] += co2.vel[j] * dt; co2.pos[j + 1] = Math.max(0.12, co2.pos[j + 1] + co2.vel[j + 1] * dt - 0.04 * dt); co2.pos[j + 2] += co2.vel[j + 2] * dt;
      co2.size[i] = Math.min(2.2, co2.size[i] + dt * 0.35);
      co2.alpha[i] = Math.min(0.16, co2.alpha[i] + dt) * Math.min(1, co2.life[i] / 1.5) * (light.adFade ?? 1);
      continue;
    }
    // slows down fast, churns, and the cold gas sinks
    co2.vel[j] = co2.vel[j] * drag + rnd(-1, 1) * 2.2 * dt;
    co2.vel[j + 1] = co2.vel[j + 1] * drag + rnd(-1, 1) * 1.2 * dt - 1.1 * dt; // cold gas sinks back down onto the crowd
    co2.vel[j + 2] = co2.vel[j + 2] * drag + rnd(-1, 1) * 2.2 * dt;
    co2.pos[j] += co2.vel[j] * dt; co2.pos[j + 1] = Math.max(0.1, co2.pos[j + 1] + co2.vel[j + 1] * dt); co2.pos[j + 2] += co2.vel[j + 2] * dt;
    co2.size[i] = Math.min(1.3, 0.18 + 1.4 * Math.pow(age, 0.6));
    co2.alpha[i] = Math.min(1, age * 10) * Math.pow(1 - age, 1.2) * 0.32 * (light.adFade ?? 1);
  }
  for (const k of ['position', 'size', 'alpha']) co2.pts.geometry.attributes[k].needsUpdate = true;
}

// ------------------------------------------------------------------ confetti
// Two cannons either side of the booth fire paper over the floor on a big drop. It flutters down through the lights and settles.
const confetti = { mesh: null, bits: null, until: -1, last: -99, drop: -99 };
const _cf = new THREE.Object3D();
function buildConfetti() {
  const n = LITE ? 110 : 280;
  const m = confetti.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 0.035), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true }), n);
  m.frustumCulled = false; m.visible = false;
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) m.setColorAt(i, c.setHex(PALETTE[i % PALETTE.length]).lerp(WHITE, i % 5 === 0 ? 0.75 : 0.1));
  confetti.bits = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, b: 0, sa: 0, sb: 0, ph: rnd(0, 6.28) }));
  scene.add(m);
}
function fireConfetti(t) {
  confetti.bits.forEach((q, i) => {
    const sgn = i % 2 ? 1 : -1;
    q.x = sgn * 1.9; q.y = 1.4; q.z = -0.9;
    q.vx = -sgn * rnd(-0.6, 3.4); q.vy = rnd(3.5, 7.2); q.vz = -rnd(0.8, 9.5);
    q.a = rnd(0, 6.28); q.b = rnd(0, 6.28); q.sa = rnd(-8, 8); q.sb = rnd(-6, 6);
  });
  confetti.until = t + 10; confetti.mesh.visible = true;
}
function updateConfetti(dt, t) {
  const m = confetti.mesh; if (!m) return;
  if (brain.lastDrop !== confetti.drop) {
    confetti.drop = brain.lastDrop;
    if (t - brain.lastDrop < 1.5 && light.on && light.style !== 'chill' && light.fx.co2 !== false && t - confetti.last > 40) { confetti.last = t; fireConfetti(t); }
  }
  if (!m.visible) return;
  if (t > confetti.until) { m.visible = false; return; }
  m.material.opacity = Math.min(1, (confetti.until - t) / 1.5);
  const drag = Math.exp(-dt * 1.8);
  confetti.bits.forEach((q, i) => {
    if (q.y > 0.02) {
      q.vx = q.vx * drag + Math.sin(t * 2.3 + q.ph) * 0.9 * dt; q.vz *= drag; q.vy = q.vy * drag - 2.2 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.a += q.sa * dt; q.b += q.sb * dt;
      if (q.y <= 0.02) { q.y = 0.02; q.a = Math.PI / 2; q.b = 0; }      // lies flat on the floor
    }
    _cf.position.set(q.x, q.y, q.z); _cf.rotation.set(q.a, q.b, 0); _cf.updateMatrix(); m.setMatrixAt(i, _cf.matrix);
  });
  m.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ sounds
// Crowd and effects are synthesised (no sample files): a murmur bed that rises with the hype, cheers and whistles,
// boos, and the hiss of the CO2. They play on their own audio context so the crowd's ears never hear them.
const sfx = (() => {
  let ac = null, out = null, noise = null, bed = null, on = true, vol = 0.5, duckV = 1;
  const samples = [], voices = {};
  let co2Buf = null, murmurBuf = null, whistleBuf = null;
  const last = {};
  const ready = () => {
    if (!on) return false;
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return false; }
      out = ac.createGain(); out.gain.value = on ? vol : 0; out.connect(ac.destination);
      // a little room reverb on every crowd sound so it sits in the club rather than on top of it
      const len = Math.floor(ac.sampleRate * 1.8), ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < ac.sampleRate * 0.012 ? i / (ac.sampleRate * 0.012) : 1); }
      const verb = ac.createConvolver(), wet = ac.createGain(), tone = ac.createBiquadFilter();
      const pre = ac.createDelay(0.2), body = ac.createBiquadFilter();
      verb.buffer = ir; wet.gain.value = 0.34;
      pre.delayTime.value = 0.026;                 // the room answers a moment after the sound, which reads as distance
      body.type = 'highpass'; body.frequency.value = 260;  // keep the tail out of the bass, so the music stays clear
      tone.type = 'lowpass'; tone.frequency.value = 4200;  // darker than the source, like a real room
      out.connect(pre).connect(body).connect(verb).connect(tone).connect(wet).connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // recorded crowd cheers for the drops
      fetch(MURMUR).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => { murmurBuf = buf; }).catch(() => {});
      fetch('sounds/whistle.m4a').then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => { whistleBuf = buf; }).catch(() => {});
      for (const [k, list] of Object.entries(VOICES)) {
        voices[k] = [];
        for (const u of list) fetch(u).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => voices[k].push(buf)).catch(() => {});
      }
      fetch(CO2_SOUND).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => { co2Buf = buf; }).catch(() => {});
      for (const u of DROP_CHEERS) fetch(u).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => samples.push(buf)).catch(() => {});
    }
    if (ac.state === 'suspended') ac.resume();
    return ac.state !== 'closed';
  };
  // somewhere left or right in the room; every one-shot gets a place rather than sitting dead centre
  const place = (pan) => { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(out); return p; };
  const rndPan = (w = 0.8) => (Math.random() * 2 - 1) * w;
  const src = () => { const n = ac.createBufferSource(); n.buffer = noise; n.loop = true; n.playbackRate.value = 0.8 + Math.random() * 0.4; return n; };
  const env = (g, t, a, peak, hold, rel) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); };
  const throttle = (k, gap) => { const n = performance.now(); if (n - (last[k] || 0) < gap) return false; last[k] = n; return true; };
  // a crowd shout: band-passed noise swell plus a handful of voices gliding up ("woo")
  function cheer(size = 1) {
    if (!ready()) return;
    const t = ac.currentTime + 0.02;
    for (const side of [-1, 1]) { // two separate swells, one each side, so the shout has width
      const n = src(), bp = ac.createBiquadFilter(), g = ac.createGain();
      bp.type = 'bandpass'; bp.frequency.value = 1000 + Math.random() * 260; bp.Q.value = 0.6;
      n.connect(bp).connect(g).connect(place(side * (0.55 + Math.random() * 0.25)));
      env(g, t, 0.18, 0.1 * size, 0.5 * size, 1.4); n.start(t); n.stop(t + 3 * size);
    }
    // (the synthesized gliding "woo" voices were removed: they sounded like a scream)
  }
  function whistle() {
    if (!ready()) return;
    if (whistleBuf) { // the recorded celebration whistle, a touch late and slightly varied in pitch
      // like a real whistler: a single blast, a quick double, three fast ones in a second, or three spread out.
      // Each blast is cut short by the next; only the last one rings out in full.
      const gaps = pick([[0], [0, 0.4], [0, 0.33, 0.66], [0, 0.8, 1.6]]);
      const t0 = ac.currentTime + 0.15 + Math.random() * 0.3, rate = 0.96 + Math.random() * 0.08, wp = rndPan(0.75);
      gaps.forEach((gap, k) => {
        const b = ac.createBufferSource(), g = ac.createGain(), t = t0 + gap;
        b.buffer = whistleBuf; b.playbackRate.value = rate;
        b.connect(g).connect(place(wp)); g.gain.setValueAtTime(0.26, t);
        const next = gaps[k + 1];
        b.start(t);
        if (next != null) { const end = t0 + next; g.gain.setValueAtTime(0.26, end - 0.04); g.gain.linearRampToValueAtTime(0, end); b.stop(end + 0.01); }
      });
      return;
    }
    for (let k = 0; k < 2; k++) {
      const t = ac.currentTime + 0.1 + k * 0.45 + Math.random() * 0.1, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(2300, t); o.frequency.linearRampToValueAtTime(3300, t + 0.12); o.frequency.linearRampToValueAtTime(2700, t + 0.32);
      o.connect(g).connect(place(rndPan(0.7))); env(g, t, 0.02, 0.03, 0.22, 0.12); o.start(t); o.stop(t + 0.5);
    }
  }
  // one voice from the crowd: slightly varied pitch, somewhere left or right in the room
  function voice(kind, delay = 0, maxLen = 3) {
    const list = voices[kind]; if (!ready() || !list || !list.length) return false;
    const t = ac.currentTime + 0.02 + delay, b = ac.createBufferSource(), g = ac.createGain(), pan = ac.createStereoPanner();
    b.buffer = list[Math.floor(Math.random() * list.length)]; b.playbackRate.value = 0.94 + Math.random() * 0.12;
    pan.pan.value = rndPan(0.85);
    b.connect(g).connect(pan).connect(out);
    const len = Math.min(b.buffer.duration, maxLen);
    g.gain.setValueAtTime(0.34, t); g.gain.setValueAtTime(0.34, t + len - 0.3); g.gain.linearRampToValueAtTime(0, t + len);
    b.start(t); b.stop(t + len + 0.05);
    return true;
  }
  // a servo: a short whirring pitch-sweep, for the robot's snapping moves
  function servo() {
    if (!ready()) return;
    const t = ac.currentTime + 0.01, o = ac.createOscillator(), bp = ac.createBiquadFilter(), g = ac.createGain(), f = 380 + Math.random() * 180;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.09); o.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.14);
    bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 3;
    o.connect(bp).connect(g).connect(place(rndPan(0.6))); env(g, t, 0.01, 0.018, 0.08, 0.06); o.start(t); o.stop(t + 0.2);
  }
  function boo() {
    if (!ready()) return;
    const t = ac.currentTime + 0.02;
    for (let i = 0; i < 6; i++) {
      const o = ac.createOscillator(), lp = ac.createBiquadFilter(), v = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = 105 + Math.random() * 60;
      lfo.frequency.value = 4 + Math.random() * 2; lg.gain.value = 4; lfo.connect(lg).connect(o.frequency);
      lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 2;
      const s0 = t + Math.random() * 0.25;
      o.connect(lp).connect(v).connect(place(rndPan(0.85))); env(v, s0, 0.15, 0.026, 0.6, 0.6); o.start(s0); lfo.start(s0); o.stop(s0 + 1.6); lfo.stop(s0 + 1.6);
    }
  }
  function co2() {
    if (!ready()) return;
    const t = ac.currentTime + 0.02;
    if (co2Buf) { // the recorded blast from each cannon: one either side of the stage, a hair apart
      for (const side of [-1, 1]) {
        const b = ac.createBufferSource(), g = ac.createGain(), t0 = t + (side < 0 ? 0 : 0.018);
        b.buffer = co2Buf; b.playbackRate.value = side < 0 ? 1 : 0.99;
        b.connect(g).connect(place(side * 0.72));
        env(g, t0, 0.02, 0.17, SFX_LENGTH.co2 - 0.6, 0.6); b.start(t0); b.stop(t0 + SFX_LENGTH.co2 + 0.2);
      }
      return;
    }
    for (const side of [-1, 1]) {
      const n = src(), hp = ac.createBiquadFilter(), g = ac.createGain();
      hp.type = 'highpass'; hp.frequency.value = 1800;
      n.connect(hp).connect(g).connect(place(side * 0.72));
      env(g, t, 0.04, 0.1, SFX_LENGTH.co2 - 0.6, 0.6); n.start(t); n.stop(t + SFX_LENGTH.co2 + 0.2);
    }
  }
  return {
    react(clip) {
      if ((clip === 'cheer' || clip === 'hype') && throttle('cheer', 1500)) cheer(clip === 'hype' ? 0.6 : 1);
      else if (clip === 'boo' && throttle('boo', 2200)) boo();
    },
    drop() {
      if (!throttle('drop', 4000) || !ready()) return;
      whistle();
      if (Math.random() < 0.6) voice('letsgo', 0.2 + Math.random() * 0.4);
      if (!samples.length) { cheer(1.6); return; }
      // the first few seconds of a recorded cheer, faded out
      const t = ac.currentTime + 0.02, n = ac.createBufferSource(), g = ac.createGain();
      n.buffer = samples[Math.floor(Math.random() * samples.length)];
      n.connect(g).connect(out); env(g, t, 0.15, 0.5, 4.5, 2.5); n.start(t); n.stop(t + 7.5);
    },
    unlock() { ready(); },
    co2,
    servo() { if (throttle('servo', 180)) servo(); },
    // the room murmur: quiet while waiting, louder and brighter as the crowd gets into it
    bed(playing, hype) {
      if (!ac || !on) return;
      // as the crowd turns: first someone gets fed up and shouts 'come on' (restless), then boos once it's really bad
      if (hype < 18) { if (Math.random() < 0.004 && throttle('angry', 12000)) voice('boo', 0, 3); }
      else if (hype < 38 && Math.random() < 0.003 && throttle('angry', 14000)) voice('comeon', 0, 3);
      if (!bed || (murmurBuf && !bed.real)) {
        if (bed) bed.n.stop();
        // the recorded murmur once it has loaded, filtered noise until then
        const n = murmurBuf ? ac.createBufferSource() : src(), bp = ac.createBiquadFilter(), g = ac.createGain();
        if (murmurBuf) { n.buffer = murmurBuf; n.loop = true; bp.type = 'lowpass'; bp.frequency.value = 6000; }
        else { bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.5; }
        g.gain.value = 0;
        const wide = ac.createDelay(0.05); wide.delayTime.value = 0.013; // a few milliseconds apart reads as a wide room
        n.connect(bp).connect(g);
        g.connect(place(-0.62));
        g.connect(wide).connect(place(0.62));
        n.start(0, murmurBuf ? Math.random() * murmurBuf.duration : 0); bed = { n, g, bp, real: !!murmurBuf };
      }
      // chatter fills the room while waiting; under the music it ducks right down and rises with the hype
      const level = bed.real ? (playing ? 0.05 + 0.12 * hype / 100 : 0.35) : (playing ? 0.015 + 0.05 * hype / 100 : 0.012);
      bed.g.gain.setTargetAtTime(level, ac.currentTime, 0.8);
      if (!bed.real) bed.bp.frequency.setTargetAtTime(600 + 500 * hype / 100, ac.currentTime, 1);
    },
    set on(v) { on = v; if (out) out.gain.setTargetAtTime(v ? vol * duckV : 0, ac.currentTime, 0.1); },
    duck(v) { duckV = v; if (out) out.gain.setTargetAtTime(on ? vol * v : 0, ac.currentTime, 0.1); },
    set volume(v) { vol = v * 0.7; if (out && on) out.gain.setTargetAtTime(vol * duckV, ac.currentTime, 0.05); },
    get volume() { return vol / 0.7; },
    get on() { return on; },
  };
})();
// browsers only allow sound after a click or tap
document.addEventListener('pointerdown', () => sfx.unlock(), { once: true });

function setLight(on) {
  light.on = on;
  syncLightMenu();
}

// lights, effects and sound live in the SETTINGS menu next to LIBRARY
const SPEAKER_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';
const SPEAKER_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
const lightMenu = document.getElementById('lightmenu');
function syncLightMenu() {
  if (!lightMenu) return;
  lightMenu.querySelector('[data-lm=power]').classList.toggle('on', light.on);
  lightMenu.querySelector('[data-lm=power]').textContent = light.on ? 'ON' : 'OFF';
  lightMenu.querySelectorAll('[data-col]').forEach((b) => b.classList.toggle('on', light.colours[+b.dataset.col]));
  lightMenu.querySelectorAll('[data-fx]').forEach((b) => b.classList.toggle('on', light.fx[b.dataset.fx]));
  lightMenu.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', light.style === b.dataset.style));
  const m = lightMenu.querySelector('[data-lm=mute]'); m.classList.toggle('muted', !sfx.on);
  m.innerHTML = sfx.on ? SPEAKER_ON : SPEAKER_OFF; m.title = sfx.on ? 'Mute crowd sound' : 'Unmute crowd sound';
}
if (lightMenu) {
  lightMenu.querySelector('.swatches').insertAdjacentHTML('afterbegin', PALETTE.map((c, i) => `<button data-col="${i}" style="--c:#${c.toString(16).padStart(6, '0')}" title="Colour ${i + 1}"></button>`).join(''));
  const btn = document.querySelector('#tabs [data-act=lights]');
  if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); lightMenu.hidden = !lightMenu.hidden; btn.classList.toggle('on', !lightMenu.hidden); });
  document.addEventListener('pointerdown', (e) => { if (!lightMenu.hidden && !e.target.closest('#lightmenu, [data-act=lights]')) { lightMenu.hidden = true; if (btn) btn.classList.remove('on'); } });
  lightMenu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.lm === 'power') setLight(!light.on);
    else if (b.dataset.lm === 'all') { const all = light.colours.every(Boolean); light.colours.fill(!all); if (all) light.colours[0] = true; }
    else if (b.dataset.col) {
      const i = +b.dataset.col;
      light.colours[i] = !light.colours[i];
      if (!light.colours.some(Boolean)) light.colours[i] = true; // always keep at least one colour
    } else if (b.dataset.fx) light.fx[b.dataset.fx] = !light.fx[b.dataset.fx];
    else if (b.dataset.style) { light.style = b.dataset.style; try { localStorage.setItem('cc-light-style', light.style); } catch (_) {} }
    else if (b.dataset.lm === 'mute') sfx.on = !sfx.on;
    syncLightMenu();
  });
  try { const st = localStorage.getItem('cc-light-style'); if (st === 'chill' || st === 'energetic' || st === 'rave') light.style = st; } catch (_) {}
  lightMenu.querySelector('#lightIntensity').addEventListener('input', (e) => { light.intensity = e.target.value / 100; });
  const vol = lightMenu.querySelector('#crowdVol');
  try { const v = localStorage.getItem('cc-crowd-vol'); if (v != null) vol.value = v; } catch (_) {}
  sfx.volume = vol.value / 100;
  vol.addEventListener('input', () => { sfx.volume = vol.value / 100; if (!sfx.on && vol.value > 0) { sfx.on = true; syncLightMenu(); } try { localStorage.setItem('cc-crowd-vol', vol.value); } catch (_) {} });
  syncLightMenu();
}

// ------------------------------------------------------------------ online room
// The backend loads on demand, so the crowd and mixer still work if Supabase is down.
let room = null; // { name, author, backend, lastPush, unsub }
// roomName: the room to publish to and chat in. author: the signed-in user's profile username.
async function connectRoom(roomName, author) {
  const backend = await import('./backend.js?v=2').catch((e) => { console.warn('backend unavailable', e); return null; });
  if (!backend || !backend.supabase) return false;
  await backend.ensureSession();
  if (room) room.unsub();
  room = { name: roomName, author, backend, lastPush: -99, unsub: () => {} }; // chat itself lives in chat.js
  return true;
}

function pushRoomState(t) {
  if (!room || t - room.lastPush < 2) return;
  room.lastPush = t;
  room.backend.publishRoomState(room.name, { state: 'LIVE-PUBLIC', hype: brain.hype, mood: brain.mood })
    .catch((e) => console.warn('room state not saved', e));
}


function frame() {
  if (!running) return;
  requestAnimationFrame(frame);
  adaptPx();
  frameBody(Math.min(0.05, clock.getDelta()), clock.elapsedTime);
}
function frameBody(dt, t) {
  think(dt, t);
  applyRemote(t);
  pushRoomState(t);
  updatePeople(dt); updateShades();
  updateFlying(dt);
  updateTexts(dt);
  updateConfetti(dt, t);
  lights(t, dt);
  sfx.bed(brain.playing, brain.hype);
  if (camView === 'pan' && mode === 'club') updatePanCam(curBeat);
  if (camView === 'pov' && mode === 'club') updatePovCam(t);
  if (window.__adFrame) window.__adFrame(camera, dt, t);
  composer.render();
  if (snapReq) { const r = snapReq; snapReq = null; try { const cv = document.createElement('canvas'); cv.width = 224; cv.height = 126; cv.getContext('2d').drawImage(renderer.domElement, 0, 0, 224, 126); r(cv.toDataURL('image/jpeg', 0.55)); } catch (_) { r(null); } }
  updateDj(dt, t);
  // two-sided meter: grows left from the middle when angry, right when happy
  const hv = brain.hype;
  hudBar.style.left = Math.min(hv, 50) + '%';
  hudBar.style.width = Math.abs(hv - 50) + '%';
  hudBar.className = hv < 50 ? 'bad' : 'good';
  if (hudMood.textContent !== brain.mood) hudMood.textContent = brain.mood;
}

async function loadDj() {
  const src = await new GLTFLoader().loadAsync('models/robot.glb?v=4');
  const root = src.scene;
  root.rotation.y = Math.PI; // facing the crowd, back to the camera
  root.scale.setScalar(0.9); // about 1.7 m
  root.position.set(0, BOOTH.riser, 0);
  root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  djRenderer = new THREE.WebGLRenderer({ canvas: djCanvas, alpha: true, antialias: true });
  djRenderer.outputColorSpace = THREE.SRGBColorSpace; djRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  djScene = new THREE.Scene();
  djScene.add(new THREE.HemisphereLight(0x2a2f45, 0x050508, 0.6));
  const front = new THREE.DirectionalLight(0x8a96c8, 0.7); front.position.set(0, 3, 4); djScene.add(front);
  const spot = new THREE.SpotLight(0xffd6b0, 14, 5, 0.6, 0.6, 1.4); spot.position.set(0, 3.6, 0.6); spot.target.position.set(0, 1, -0.2); djScene.add(spot, spot.target);
  const rim = new THREE.DirectionalLight(0xff4fa3, 1.2); rim.position.set(0, 3, -4); djScene.add(rim);
  djScene.add(root);
  resize();
  setTimeout(() => setCamView(camView));
  const mixer = new THREE.AnimationMixer(root), actions = {};
  // its legs and hips dance the crowd's own grooves (fitted to its skeleton); what its hands, body and head do is in djBody
  const moves = await movesReady().catch((e) => { console.warn('dj moves', e); return null; });
  for (const clip of moves ? djClips(root, moves.animations, moves.scene) : src.animations) if (['idle', 'dance3', 'dance4', 'dance5'].includes(clip.name)) actions[clip.name] = mixer.clipAction(clip);
  dj = { root, mixer, actions, now: null, drop: brain.lastDrop };
  {   // give it the Club Cloud head: glass dome, the logo's two C's and the LED face
    let head = null; root.traverse((o) => { if (o.isBone && /^(head|mixamorigHead)$/i.test(o.name)) head = o; });
    root.updateMatrixWorld(true);
    if (head) { dj.pseudo = { root, head }; dj.pseudo.robot = buildRobotHead(head, dj.pseudo, true); }
    dj.rig = rigBones(root); dj.hands = { L: djHand(-1), R: djHand(1) };
    root.traverse((o) => { const m = o.isBone && o.name.match(/(Left|Right)Hand(Index|Middle|Ring|Pinky)[123]$/); if (m) { dj.hands[m[1][0]].fingers.push(o); dj.rig.list.push(o); } });
  }
  aimCamera();
}
// The crowd's grooves on the robot's skeleton: the same turns, with the hips fitted to the way its bones were built and to its leg length.
function djClips(root, clips, crowd) {
  const by = {}; root.traverse((o) => { if (o.isBone) by[o.name] = o; });
  const hips = by.mixamorigHips, foot = by.mixamorigLeftFoot; if (!hips || !foot) return [];
  root.updateMatrixWorld(true); const s = root.scale.x, y0 = root.position.y, ankle = (foot.getWorldPosition(new THREE.Vector3()).y - y0) / s, leg = (hips.getWorldPosition(new THREE.Vector3()).y - y0) / s - ankle;
  const inv = hips.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(root.getWorldQuaternion(new THREE.Quaternion()).invert()).invert(), q = new THREE.Quaternion(), v = new THREE.Vector3();
  // its foot bones were drawn at another slant, so feet are matched by how flat the sole is, not by the bone
  const turn = (o, top) => { const q = new THREE.Quaternion(); for (; o && o !== top; o = o.parent) q.premultiply(o.quaternion); return q; }, fix = {};
  for (const s of ['Left', 'Right']) for (const b of ['Foot', 'ToeBase']) { const a = crowd.getObjectByName('mixamorig' + s + b), z = by['mixamorig' + s + b]; if (a && z) fix['mixamorig' + s + b] = turn(a, crowd).invert().multiply(turn(z, root)); }
  return clips.map((c) => new THREE.AnimationClip(c.name, c.duration, c.tracks.map((tr) => {
    const f = fix[tr.name.split('.')[0]];
    if (f) { const n = tr.clone(), up = tr.name.includes('ToeBase') ? fix[tr.name.split('.')[0].replace('ToeBase', 'Foot')].clone().invert() : null, a = n.values;
      for (let k = 0; k < a.length; k += 4) { q.fromArray(a, k).multiply(f); if (up) q.premultiply(up); q.toArray(a, k); } return n; }
    if (!/Hips\./.test(tr.name)) return tr;
    const n = tr.clone(), a = n.values;
    if (tr.name.endsWith('.position')) for (let k = 0; k < a.length; k += 3) v.set(a[k] * leg * 0.4, a[k + 1] * leg + ankle, a[k + 2] * leg * 0.4).applyQuaternion(inv).toArray(a, k);   // it stays at the desk
    else for (let k = 0; k < a.length; k += 4) q.fromArray(a, k).premultiply(inv).toArray(a, k);
    return n;
  })));
}
// Where the robot's hands go on the controller (metres in the room; x is mirrored for the right hand). It faces the crowd, so its left is the room's -x, and deck 1 is on its left.
const DJ_SPOTS = { jog: [0.3, -0.47], pitch: [0.43, -0.4], play: [0.21, -0.36], eq: [0.07, -0.52], knob: [0.09, -0.6], fader: [0.07, -0.42], cross: [0.03, -0.36], edge: [0.4, -0.3] };
const djHand = (sgn) => ({ sgn, pos: new THREE.Vector3(sgn * 0.3, BOOTH.tableY + 0.075, -0.47), vel: new THREE.Vector3(), beat: new THREE.Vector3(), curl: 0.2, fingers: [] });
const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _d3 = new THREE.Vector3(), _d4 = new THREE.Vector3();
const hash = (n) => fr(Math.sin(n * 127.1) * 43758.5453);
// What the DJ is doing: a job at a time, both hands working together, a few bars each. The music picks it: hands go up through a build, both arms throw on the
// drop, and if a fader or a deck is really being moved in the app the robot's hand goes to it.
const DJ_JOBS = { mix: [8, 16], cue: [8, 16], jog: [4, 8], knob: [8, 16], read: [6, 12], pump: [8, 8], clap: [8, 8], point: [4, 6] };
function djJob(t, b, playing, build) {
  const J = dj.job || (dj.job = { name: 'rest', until: 0, side: 1, from: b, n: 0 }), c = cc();
  const go = (name, beats, side) => { Object.assign(J, { last: J.name, name, from: b, until: b + beats, side: side ?? (Math.random() < 0.5 ? 1 : -1), n: J.n + 1 }); };
  if (Math.abs(b - (dj.beat ?? b)) > 4) J.until = b;                       // the tune was changed or skipped
  dj.beat = b;
  if (brain.lastDrop !== dj.drop) { dj.drop = brain.lastDrop; if (playing && light.style !== 'chill') { go('drop', 8); return J; } }
  if ((brain.talk || 0) > 0.5) { if (J.name !== 'mic') go('mic', 4, 1); J.until = b + 1; return J; }
  if (!playing) { if (J.name !== 'rest') go('rest', 4); J.until = b; return J; }
  if (build) { if (J.name !== 'build' && J.name !== 'drop') go('build', 4); if (J.name === 'build') J.until = b + 0.5; if (J.name !== 'drop') return J; }
  // a real hand on the real mixer
  if (c && c.decks && !remote.on) {
    const seen = dj.seen || (dj.seen = []);
    c.decks.forEach((d, i) => { const g = d.loaded ? c.chanGain(i) : 0, o = seen[i] || (seen[i] = { g, on: d.playing }), side = i % 2 ? 1 : -1;
      if (Math.abs(g - o.g) > 0.02 && J.name !== 'drop') { if (J.name !== 'ride') go('ride', 3, side); J.until = b + 3; }
      else if (d.playing !== o.on && J.name !== 'drop') go('tap', 3, side);
      o.g += (g - o.g) * 0.2; o.on = d.playing; });
  }
  if (b < J.until) return J;
  const hot = brain.hype > 60 && light.style !== 'chill', w = { mix: 3, cue: 2.4, jog: 1.3, knob: 1.6, read: 1.8, pump: hot ? 1.3 : 0, clap: hot ? 0.8 : 0, point: hot ? 0.7 : 0.2 };
  delete w[J.name]; if (['pump', 'clap', 'point', 'drop'].includes(J.name)) { w.pump = w.clap = w.point = 0; }      // back to work after showing off
  let x = Math.random() * Object.values(w).reduce((a, y) => a + y, 0), name = 'mix'; for (const k in w) if ((x -= w[k]) <= 0 && w[k] > 0) { name = k; break; }
  const [lo, hi] = DJ_JOBS[name]; go(name, (Math.random() < 0.5 ? lo : hi) + (1 - fr(b)));
  if (name === 'clap') dj.kissAt = t + 1.4;                                 // the crowd joins in
  return J;
}
function djBody(dt, t) {
  const g = dj.rig; if (!g || !g.armL || !g.armR) return;
  const playing = brain.playing, chill = light.style === 'chill', b = lastBeats != null ? lastBeats : t * 2.07, build = playing && !chill && brain.lowSince > 2.5;
  const J = djJob(t, b, playing, build), age = b - J.from, S = J.side, ez = (k, to, rate) => (dj[k] = (dj[k] || 0) + (to - (dj[k] || 0)) * (1 - Math.exp(-dt * rate)));
  const beatOn = playing ? 1 : 0, hit = beatOn * thump(b, 2), late = beatOn * thump(b - 0.13, 2), sway = beatOn * Math.sin(b * Math.PI * 0.5), bar = Math.floor(b / 4), big = J.name === 'drop' || J.name === 'pump' || J.name === 'clap';
  const lift = build ? THREE.MathUtils.clamp((brain.lowSince - 2.5) / 7, 0, 1) : 0, voice = extEars.voice || 0;
  // where it looks and how it holds itself for this job. bend: over the decks; turn and lean: towards the hand that is working; up: eyes on the crowd
  let bend = 0.15, turn = 0, lean = 0, up = 0, lookX = 0, tilt = 0;
  if (J.name === 'cue') { bend = 0.24; turn = S * 0.16; lean = S * 0.05; lookX = S * 0.35; tilt = -S * 0.26; up = fr(age / 8) > 0.75 ? 0.8 : 0; }
  else if (J.name === 'jog') { bend = 0.24; turn = S * 0.2; lean = S * 0.06; lookX = S * 0.4; }
  else if (J.name === 'mix' || J.name === 'ride' || J.name === 'tap') { bend = 0.19; turn = S * 0.07; lookX = S * 0.12; up = J.name === 'mix' && hash(bar + J.n) > 0.68 ? 0.85 : 0; }
  else if (J.name === 'knob') { bend = 0.12; turn = -S * 0.08; lean = -S * 0.05; lookX = S * 0.1; up = fr(age / 8) > 0.5 ? 0.9 : 0; }
  else if (J.name === 'read') { bend = 0.04; up = 1; lookX = Math.sin(age * 0.55 + J.n) * 0.75; turn = lookX * 0.18; }
  else if (J.name === 'build') { bend = 0.12 - 0.22 * lift; up = 0.4 + 0.6 * lift; lookX = 0.25 * Math.sin(b * 0.4); turn = S * 0.1; }
  else if (J.name === 'mic') { bend = 0; up = 1; lookX = 0.45 * Math.sin(t * 0.6); turn = lookX * 0.25; }
  else if (big) { bend = -0.03; up = 1; lookX = 0.35 * Math.sin(b * 0.35); turn = J.name === 'pump' ? S * 0.14 : 0; }
  else if (J.name === 'point') { bend = 0.05; up = 1; lookX = S * 0.5; turn = S * 0.2; }
  else { bend = 0.05; up = 0.7; lookX = 0.4 * Math.sin(t * 0.25); }
  ez('bend', bend, 3.2); ez('turn', turn, 3); ez('lean', lean, 3); ez('up', up, 4); ez('lookX', lookX, 3.5); ez('tilt', tilt, 4); ez('big', big ? 1 : 0, 5); ez('hop', J.name === 'drop' && age < 7 ? 1 : 0, 6);
  // weight from foot to foot, knees soft on the kick, hopping on a drop; the shoes stay put
  const live_ = playing ? (chill ? 0.5 : 0.75 + 0.45 * dj.big) : 0.12;
  dj.root.position.y = BOOTH.riser + Math.max(0, Math.sin(fr(b) * Math.PI)) * 0.07 * dj.hop;
  if (g.legL && g.footL) plantFeet(dj, sway * 0.045 * live_ - dj.lean * 0.5, -0.038 * hit * live_ - 0.02 * Math.max(0, dj.bend), sway * 0.05 * live_);
  if (g.spine) { g.spine.rotateX(dj.bend * 0.55 + 0.03 * hit * live_); g.spine.rotateY(-dj.turn * 0.4); g.spine.rotateZ(dj.lean * 0.6 - sway * 0.02 * live_); }
  if (g.chest) { g.chest.rotateX(dj.bend * 0.45 + 0.055 * hit * live_); g.chest.rotateY(-dj.turn * 0.6 + Math.sin(b * Math.PI) * 0.045 * live_); g.chest.rotateZ(sway * 0.035 * live_); }
  if (g.neck) g.neck.rotateX(0.05 * late * live_);
  if (g.head) {   // the head is pointed, not just tipped, so the dance underneath can't leave it looking off to one side
    faceBone(g.head, _d1.set(dj.lookX + sway * 0.05, -0.62 + 0.56 * dj.up, -1), 0.88);
    g.head.rotateX(0.13 * late * live_); g.head.rotateZ(dj.tilt + sway * 0.05 * live_);
  }
  const deck = BOOTH.tableY + 0.075, spot = (sgn, name, out) => out.set(sgn * DJ_SPOTS[name][0], deck, DJ_SPOTS[name][1]);
  for (const [h, arm, fore, hand, mid] of [[dj.hands.L, g.armL, g.foreL, g.handL, g.midL], [dj.hands.R, g.armR, g.foreR, g.handR, g.midR]]) {
    if (!arm || !fore || !hand) continue;
    const s = h.sgn, mine = s === S, T = _d1, B = _d4.set(0, 0, 0); let speed = 8, curl = 0.25, high = false;     // T: where the hand belongs, B: how it moves on the beat around that
    switch (J.name) {
      case 'mix': { const k = hash(Math.floor(b / 4 + (s > 0 ? 0.5 : 0)) * 1.7 + s + J.n), at = mine ? (k < 0.55 ? 'cross' : 'fader') : (k < 0.6 ? 'eq' : 'knob'); spot(s, at, T);
        if (at === 'cross') T.x += S * -0.05 + Math.sin(b * Math.PI / 8) * 0.07; else if (at === 'fader') T.z += Math.sin(b * Math.PI / 8 + 1) * 0.045; else { B.x = Math.sin(b * Math.PI / 2) * 0.008; curl = 0.6; } break; }
      case 'ride': spot(s, mine ? 'fader' : 'eq', T); if (mine) { const c = cc(), i = S > 0 ? 1 : 0; T.z += 0.045 - 0.09 * (c && c.decks[i] ? c.chanGain(i) : 0.5); } speed = 12; break;
      case 'tap': spot(s, mine ? 'play' : 'jog', T); if (mine) { T.y += age < 0.5 ? 0.05 : 0; speed = 14; } break;
      case 'cue': if (mine) { spot(s, 'jog', T); const n = hash(Math.floor(b * 2) + J.n) > 0.45 ? 1 : 0; B.x = Math.sin(b * Math.PI * 2) * 0.03 * n; B.z = Math.cos(b * Math.PI * 2) * 0.018 * n; }                 // nudging the next tune into time
        else if (g.head) { g.head.getWorldPosition(T); T.x += s * 0.2; T.y += 0.05; T.z -= 0.03; curl = 0.7; high = true; } break;                                                           // the other hand holds the headphone
      case 'jog': if (mine) { spot(s, 'jog', T); const on = fr(b / 4) < 0.55 ? 1 : 0.15; B.x = Math.sin(b * Math.PI * 4) * 0.055 * on; B.z = Math.cos(b * Math.PI * 4) * 0.02 * on; } else { spot(s, 'cross', T); B.x = (fr(b * 2) < 0.5 ? 0.02 : -0.02); curl = 0.6; } break;   // a scratch, the other hand cutting the crossfader
      case 'knob': if (mine) { spot(s, 'knob', T); T.y += 0.015 * Math.sin(b * Math.PI / 4); B.x = Math.sin(b * Math.PI / 4) * 0.012; curl = 0.75; } else { spot(s, 'jog', T); T.x += s * 0.05; } break;
      case 'read': spot(s, mine ? 'fader' : 'edge', T); if (!mine) B.y = 0.018 * (1 - hit); break;                                                                                     // tapping the desk in time
      case 'build': if (mine) { spot(s, 'knob', T); T.x += (s * 0.45 - T.x) * lift; T.y += (2.12 - T.y) * lift; T.z += (-0.3 - T.z) * lift; high = lift > 0.35; curl = 0.6 - 0.5 * lift; } else if (lift > 0.8) { T.set(s * 0.45, 1.95, -0.32); high = true; curl = 0.1; } else { spot(s, 'knob', T); B.x = Math.sin(b * Math.PI) * 0.01; curl = 0.75; } speed = 5; break;
      case 'drop': T.set(s * (0.4 + 0.08 * Math.sin(b * 0.7 + s)), 2.06, -0.24); B.y = 0.13 * hit - 0.05; B.z = -0.16 * hit; high = true; curl = 1; speed = 16; break;
      case 'pump': if (mine) { T.set(s * 0.36, 2.02, -0.26); B.y = 0.12 * hit - 0.05; B.z = -0.2 * hit; high = true; curl = 1; speed = 11; } else spot(s, 'fader', T); break;
      case 'clap': { const open = Math.pow(Math.abs(Math.sin(b * Math.PI * (chill ? 0.5 : 1))), 0.7); T.set(s * 0.055, 2.1, -0.3); B.x = s * 0.24 * open; B.y = -0.06 * open; high = true; curl = 0.05; speed = 11; break; }  // hands together on every kick
      case 'point': if (mine) { T.set(s * 0.52 + 0.1 * Math.sin(age * 0.8), 1.72, -0.66); B.y = 0.04 * hit; high = true; curl = 0.15; speed = 9; } else spot(s, 'fader', T); break;
      case 'mic': if (mine && g.head) { g.head.getWorldPosition(T); T.x += s * 0.05; T.y += 0.07; T.z -= 0.27; high = true; curl = 1; } else { T.set(s * (0.42 + 0.12 * voice), 1.45 + 0.22 * voice + 0.05 * Math.sin(t * 1.9), -0.42); high = true; curl = 0.08; } speed = 7; break;   // a mic at its mouth, the other hand talking too
      default: spot(s, mine ? 'edge' : 'fader', T); if (mine) T.x -= s * 0.03;
    }
    // the hand has weight: it sets off, travels and settles, and lifts over the controls instead of sliding through them
    const n = Math.max(1, Math.ceil(dt / 0.012)), k = dt / n; for (let i = 0; i < n; i++) { _d2.copy(T).sub(h.pos).multiplyScalar(speed * speed).addScaledVector(h.vel, -1.75 * speed); h.vel.addScaledVector(_d2, k); h.pos.addScaledVector(h.vel, k); }
    h.beat.lerp(B.multiplyScalar(playing ? 1 : 0), 1 - Math.exp(-dt * 22));
    const far = Math.hypot(h.pos.x - T.x, h.pos.z - T.z);
    _d2.copy(h.pos).add(h.beat); if (!high) _d2.y = Math.max(deck - 0.005, _d2.y + Math.min(0.08, far * 0.4));
    const air = THREE.MathUtils.smoothstep(_d2.y, 1.45, 1.75);
    _d3.set(s * (0.7 + 0.25 * air), -0.75 + 0.6 * air, 0.55 - 0.3 * air); if (J.name === 'mic' && mine) _d3.set(s * 0.55, -1, -0.1);                                                                                                    // elbows down and back at the desk, out to the side when up
    reach(arm, fore, hand, _d2, _d3, 1);
    if (mid && air < 1) aimBone(hand, mid, _d3.set(-s * 0.15, -0.3, -1), 0.85 * (1 - air));                                                                                   // palm flat over the controls
    if (mine && (J.name === 'mic' || (dj.mic && dj.mic.visible))) {   // the mic itself, in the fist and pointing at the mouth
      if (!dj.mic) { const m = dj.mic = new THREE.Group(), black = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.4, metalness: 0.6 });
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.013, 0.17, 14), black); stem.position.y = -0.03; const top = new THREE.Mesh(new THREE.SphereGeometry(0.029, 18, 12), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.8 })); top.position.y = 0.07; m.add(stem, top); dj.root.parent.add(m); }
      const m = dj.mic; if (m.parent !== dj.root.parent) dj.root.parent.add(m); m.visible = J.name === 'mic' && h.pos.distanceTo(T) < 0.3;
      if (m.visible && mid) { mid.getWorldPosition(m.position); g.head.getWorldPosition(_d3); _d3.y += 0.17; _d3.z -= 0.08; m.quaternion.setFromUnitVectors(_d4.set(0, 1, 0), _d3.sub(m.position).normalize()); }
    }
    h.curl += (curl - h.curl) * (1 - Math.exp(-dt * 9)); for (const f of h.fingers) f.rotateX(h.curl * 1.15);
  }
}
function updateDj(dt, t) {
  if (!dj) return;
  // legs: a small groove most of the time, a two-step now and then, always on the beat
  const b = lastBeats, chill = light.style === 'chill', want = !brain.playing ? 'idle' : chill || b == null ? 'dance5' : ['dance5', 'dance4', 'dance5', 'dance3'][((Math.floor(b / 32) % 4) + 4) % 4];
  const next = dj.actions[want] || dj.actions.dance4 || dj.actions.idle;
  if (next && dj.now !== next) {
    const cb = CLIP_BEAT[want], seen = blendTo(dj, next, 1.2); if (!seen && cb && b != null) next.time = (cb[1] + fr(b) * 60 / cb[0]) % next.getClip().duration;
    dj.now = next;
  }
  if (next) { const cb = CLIP_BEAT[want]; let k = 1;
    if (cb && brain.playing) { const half = chill || curBpm / cb[0] > 1.52 ? 2 : 1; k = curBpm / cb[0] / half; if (b != null) k *= 1 + THREE.MathUtils.clamp((fr(b / half - (next.time - cb[1]) * cb[0] / 60 + 0.5) - 0.5) * 0.7, -0.2, 0.2); }
    next.timeScale = THREE.MathUtils.clamp(k, 0.4, 1.6); }
  rigRestore(dj.rig); poseBefore(dj);
  dj.mixer.update(dt);
  rigSave(dj.rig); poseAfter(dj, dt);
  djBody(dt, t);
  if (dj.pseudo) updateRobot(dj.pseudo, t, lastKick);
  if (camView === 'booth') djRenderer.render(djScene, camera);
}

let startPromise;
function clubLoadError(e) {
  console.warn('club failed to load', e);
  loadMsg.classList.add('is-error');
  loadMsg.innerHTML = '<span class="ldmsg">THE CLUB COULD NOT LOAD</span><button type="button" class="ldretry">RETRY</button>';
  loadMsg.querySelector('.ldretry')?.addEventListener('click', () => location.reload(), { once: true });
}
function start() { return startPromise ||= startClub().catch((e) => { clubLoadError(e); return false; }); }
async function startClub() {
  started = true;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  clock = new THREE.Clock();
  buildScene();
  buildConfetti();
  // bloom: the brightest things (lasers, neon C's, the screen, blinders, lenses) bleed light like they do through real haze
  // 4x smoothing on computers: clean edges on people, beams and lasers. The depth picture is what the fog reads to know where people are.
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: LITE ? 0 : 4 }); rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(fogPass());
  const fxPass = new RenderPass(fx, camera); fxPass.clear = false; fxPass.clearDepth = false; composer.addPass(fxPass);
  bloom = LITE ? new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.45, 0.88) : new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.5, 0.88); composer.addPass(bloom);
  // the glow spreads whatever it is given, so one broken pixel (not a number) would black out half the picture for a frame: it is dropped here. Tested by its bits,
  // because graphics drivers are allowed to optimise an ordinary "is this a number" check away.
  { const hp = bloom.materialHighPassFilter, line = 'vec4 texel = texture2D( tDiffuse, vUv );';
    if (hp && hp.fragmentShader.includes(line)) hp.fragmentShader = hp.fragmentShader.replace(line, line + ' { uvec4 e = floatBitsToUint(texel) & 0x7f800000u; if (any(equal(e, uvec4(0x7f800000u)))) texel = vec4(0.0, 0.0, 0.0, 1.0); }'); else console.warn('bloom guard not fitted'); }
  composer.addPass(new OutputPass());
  resize();
  // The DJ and room are enough for the first useful frame. Let the crowd download
  // in parallel so a slow character asset never blocks a live stream.
  const status = (message, stage) => { const label = loadMsg.querySelector('.ldmsg'); if (label) label.textContent = message; loadMsg.dataset.stage = stage; };
  status('WARMING UP THE LIGHTS', 'lights');
  const crowdLoad = loadCrowd().then(() => 'ready').catch((e) => { console.warn('crowd failed to load', e); return 'failed'; });
  try {
    await loadDj();
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (_) {}
    status('GETTING THE CROWD READY', 'crowd');
    // A slow crowd must never hold the room or its audio indefinitely.
    const crowdStatus = await Promise.race([crowdLoad, new Promise((resolve) => setTimeout(() => resolve('pending'), 700))]);
    status(crowdStatus === 'ready' ? 'THE CLUB IS READY' : crowdStatus === 'pending' ? 'THE CROWD IS JOINING' : 'CROWD UNAVAILABLE', 'ready');
    await new Promise((resolve) => setTimeout(resolve, 80));
    resize();
    if (mode !== 'off' && !running) { running = true; clock.getDelta(); frame(); }
    loadMsg.classList.add('is-leaving');
    await new Promise((resolve) => setTimeout(resolve, 350));
    loadMsg.hidden = true; placeDecks();
    return true;
  }
  catch (e) {
    clubLoadError(e);
    return false;
  }
}

window.addEventListener('cc-view', (e) => {
  mode = e.detail.mode;
  placeDecks();
  djCanvas.hidden = mode === 'off';
  if (mode === 'off') { running = false; light.preDrop = false; setVisualBlackout(false); return; }
  start().then((ok) => { if (!ok || mode === 'off') return; resize(); if (!running) { running = true; clock.getDelta(); frame(); } });
  requestAnimationFrame(() => renderer && resize());
});
// app.js can reveal CLUB for a direct /app?house=… link before this module has
// registered its listener. Re-announce the visible state to prevent a black canvas.
requestAnimationFrame(() => { if (!el.hidden) window.dispatchEvent(new CustomEvent('cc-view', { detail: { mode: 'club' } })); });
// Load the club in the background while someone is on the decks, so CLUB opens straight away. It waits for the page to settle and for an idle moment,
// and does nothing until then so the decks come first.
const preloadClub = () => { if (!started && mode === 'off') start().catch((e) => console.warn('club preload', e)); };
const whenIdle = () => (window.requestIdleCallback ? window.requestIdleCallback(preloadClub, { timeout: 6000 }) : setTimeout(preloadClub, 3000));
if (document.readyState === 'complete') setTimeout(whenIdle, 1500); else addEventListener('load', () => setTimeout(whenIdle, 1500));
window.addEventListener('resize', () => { if (renderer && mode !== 'off') resize(); });
window.__club = { get hear() { return hear; }, ears: { deck: deckEars, ext: extEars }, inputLevel: () => brain.level || 0, get inputOn() { return inputMode && !!ext.mic; }, snapshot, live, remote, useInput, useStream, stopInput, applySync, endSync, syncPacket, setVeil, get scene() { return scene; }, get clock() { return clock; }, co2: () => { if (light.fx.co2 === false || clock.elapsedTime - (auto.co2Tip ?? -99) < 6) return; auto.co2Tip = clock.elapsedTime; light.sfx.co2 = clock.elapsedTime + SFX_LENGTH.co2; sfx.co2(); }, get camera() { return camera; }, get ready() { return !!dj; }, BACKDROP: { y: 2.32, z: 1.75, r: 2.08 }, look, screen, auto, sfx, chat: (i) => chat(people[i], clock.elapsedTime), hold: (i, c, s) => holdFor(people[i], c, s), tick: (dt, t) => { think(dt, t); updatePeople(dt); updateFlying(dt); updateTexts(dt); }, brain, people, light, setLight, connectRoom, react: (i, c) => react(people[i], c, ['TEST'], true), throwAt, raise: (i, k, s) => raise(people[i], k, s), confetti: () => fireConfetti(clock.elapsedTime), get dj() { return dj; }, step: (n = 60, dt = 1 / 60) => { for (let i = 0; i < n; i++) { clock.elapsedTime += dt; frameBody(dt, clock.elapsedTime); } } };   // step: run frames by hand (for testing in a hidden tab)
