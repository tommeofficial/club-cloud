// What the club hears. It splits the sound into kick, snare, hats and voice, and judges each one against its own recent loudest
// moment, so a quiet laptop mic across the room works as well as a hot line-in. Feed it one spectrum a frame (AnalyserNode decibels).
const BANDS = { kick: [40, 120, 3.5, 0.2, 6], snare: [1500, 5000, 4, 0.16, 8], hat: [7500, 13000, 3.5, 0.08, 14] };   // from, to (Hz), jump needed (dB), shortest gap (s), how fast it dies away

export function createEars() {
  const E = {};
  let st, was, t;
  E.reset = () => {
    t = 0; was = null;
    st = { floor: null, top: -100, moveT: -9, moved: 0, kickAt: -9, snares: [], kicks: [], bright: 0, brightSlow: null, lvSlow: null, vBase: null, vMove: 0, vPrev: 0, vTop: -120, gapT: -9, talkT: 0, sinceTalk: 9, bands: {} };
    for (const k in BANDS) st.bands[k] = { prev: null, avg: null, top: -70, at: -9 };
    Object.assign(E, { heard: false, kick: 0, snare: 0, hat: 0, voice: 0, bass: 0, loud: 0, rise: 0, groove: 0, talk: 0, talkFor: 0, talkEnd: 0, change: false, kickNow: false });
  };
  const db = (spec, hz, a, b) => {
    let s = 0, n = 0; const hi = Math.min(spec.length - 1, Math.ceil(b / hz));
    for (let i = Math.max(1, Math.floor(a / hz)); i <= hi; i++) { s += spec[i] > -140 ? Math.pow(10, spec[i] / 10) : 1e-14; n++; }
    return n ? 10 * Math.log10(s / n + 1e-14) : -140;
  };
  const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt * k));
  const c01 = (x) => Math.min(1, Math.max(0, x));

  E.update = (spec, hz, dt, peak) => {
    dt = Math.min(0.1, Math.max(0.001, dt)); t += dt; E.change = false; E.kickNow = false;
    const all = db(spec, hz, 40, 12000);
    // the room's own noise: falls quickly to the quietest thing heard, creeps up very slowly
    if (st.floor == null) { st.floor = Math.max(-110, all); st.top = st.floor + 20; }
    st.floor = all < st.floor ? ease(st.floor, Math.max(-110, all), 4, dt) : st.floor + 0.12 * dt;
    // sound is there if it keeps jumping clear of that floor, or is close to the loudest so far (a held pad). The loudest only fades while there is something
    // to hear, or a silent room would slowly turn into 'loud'.
    if (all > st.floor + 6) { st.moveT = t; st.moved += dt; }
    const moving = t - st.moveT < 1.5;
    st.top = Math.max(all, moving ? st.top - (st.moved < 6 ? 5 : 0.35) * dt : st.top);
    E.heard = peak > 0.002 && all > -105 && (moving || all > st.top - 14);
    const mid = db(spec, hz, 250, 3200);
    // each drum: a jump over its own average, near its own recent best
    for (const k in BANDS) {
      const [a, b, jump, gap, fade] = BANDS[k], B = st.bands[k], v = db(spec, hz, a, b);
      if (B.avg == null) { B.avg = v; B.prev = v; }
      B.top = Math.max(v, B.top - 1.2 * dt, -95);
      E[k] *= Math.exp(-dt * fade);
      // a kick has to be nearly as big as the last ones (off-beat bass notes are not) and stand over the voice (a 'p' or a 'b' does not)
      if (E.heard && v > B.avg + jump && v > B.prev + 0.4 && v > B.top - (k === 'kick' ? 6 : 14) && t - B.at > gap && (k !== 'kick' || v > mid + 9)) {
        B.at = t; E[k] = Math.max(E[k], 0.45 + 0.55 * c01((v - B.top + 12) / 12));
        if (k === 'kick') { E.kickNow = true; st.kickAt = t; st.kicks.push(t); } else if (k === 'snare') st.snares.push(t);
      }
      B.avg = ease(B.avg, v, v > B.avg ? 5 : 9, dt); B.prev = v;
    }
    // bass 0..1 against its own best, so 'the bass has gone' means the same at any volume
    E.bass = E.heard ? c01((db(spec, hz, 40, 150) - (st.bands.kick.top - 24)) / 24) : 0;
    while (st.kicks.length && t - st.kicks[0] > 2.4) st.kicks.shift();
    const going = st.kicks.length >= 3 && t - st.kickAt < 1.1;
    E.groove = ease(E.groove, going ? 1 : 0, going ? 10 : 2.5, dt);   // is there a kick going at all (three in a row: one thump is not a beat)
    const lv = E.heard ? c01((all - (st.top - 20)) / 20) : 0;
    E.loud = ease(E.loud, lv, 6, dt);
    // a new section: the loudness steps up or down and stays there
    if (st.lvSlow == null) st.lvSlow = E.loud;
    if (t < 4) st.lvSlow = E.loud; else if (Math.abs(E.loud - st.lvSlow) > 0.3) { E.change = true; st.lvSlow = E.loud; } else st.lvSlow = ease(st.lvSlow, E.loud, 0.25, dt);
    // a riser: the top end climbs while the bass is away, and the snares crowd together
    while (st.snares.length && t - st.snares[0] > 2) st.snares.shift();
    const top = db(spec, hz, 3000, 13000); st.bright = ease(st.bright || top, top, 1.2, dt); st.brightSlow = ease(st.brightSlow ?? top, top, 0.14, dt);
    const climb = c01((st.bright - st.brightSlow - 1.5) / 7), roll = c01((st.snares.length - 5) / 6);
    E.rise = ease(E.rise, t - st.kickAt > 0.8 && E.groove < 0.6 ? Math.max(climb, roll) : 0, E.kickNow ? 30 : 1.5, dt);
    // a voice: the middle stands clear of the bass and the fizz, and it moves in syllables
    const v = mid, low = db(spec, hz, 40, 110), hiss = db(spec, hz, 7500, 13000);
    if (st.vBase == null) st.vBase = v;
    st.vMove = ease(st.vMove, Math.abs(v - st.vPrev) / dt, 3, dt); st.vPrev = v;
    const over = v - Math.max(st.vBase, st.floor), clear = v - Math.max(low - 8, hiss + 2);
    E.voice = ease(E.voice, E.heard ? c01((over - 5) / 14) * c01((clear + 2) / 8) : 0, 18, dt);
    st.vBase = v < st.vBase ? ease(st.vBase, v, 3, dt) : ease(st.vBase, v, 0.06, dt);
    st.vTop = Math.max(v, st.vTop - 12 * dt); if (v < st.vTop - 13) st.gapT = t;   // the small silences between words: held chords and singing pads have none
    const speaking = t - st.gapT < 1 && E.voice > (E.talk > 0.3 ? 0.12 : 0.25) && st.vMove > 25 && E.groove < 0.5;
    if (speaking) st.sinceTalk = 0; else st.sinceTalk += dt;
    const on = st.sinceTalk < 0.8, had = E.talkFor;
    st.talkT = on ? st.talkT + dt : 0; E.talkFor = st.talkT;
    E.talkEnd = !on && had > 1.6 ? had : 0;                                    // on the frame someone stops: how long they spoke
    E.talk = ease(E.talk, on && st.talkT > 0.25 ? 1 : 0, on ? 5 : 2.5, dt);
    return E;
  };
  E.reset();
  return E;
}
