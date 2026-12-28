import { save } from './save.js';
import { clamp } from './util.js';

let ctx, master, music, sfx, noiseBuf;
let engine = null;
let seq = null;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    music = ctx.createGain(); music.connect(master);
    sfx = ctx.createGain(); sfx.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolumes();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function applyVolumes() {
  if (!ctx) return;
  const s = save.settings;
  master.gain.value = s.muted ? 0 : s.masterVolume;
  music.gain.value = s.musicVolume;
  sfx.gain.value = s.sfxVolume;
}

function tone(freq, dur, { type = 'sine', vol = 0.1, slide = 0, when = 0, bus = sfx, attack = 0.008 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, { vol = 0.1, freq = 2000, type = 'bandpass', when = 0, bus = sfx, q = 1 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

const arp = (notes, step, opts) => notes.forEach((f, i) => tone(f, opts.dur ?? 0.18, { ...opts, when: (opts.when ?? 0) + i * step }));

export const sound = {
  pickup: () => arp([523, 659, 784, 1047], 0.055, { type: 'triangle', vol: 0.09 }),
  coin: () => arp([988, 1319], 0.06, { type: 'square', vol: 0.035, dur: 0.1 }),
  deliver: () => { arp([392, 523, 659, 784, 1047], 0.08, { type: 'triangle', vol: 0.1, dur: 0.3 }); arp([1568, 2093], 0.1, { vol: 0.04, when: 0.45, dur: 0.4 }); },
  wrong: () => arp([196, 147], 0.14, { type: 'sawtooth', vol: 0.07, slide: -50, dur: 0.25 }),
  power: () => arp([440, 554, 659, 880], 0.06, { vol: 0.1 }),
  tick: () => tone(880, 0.06, { type: 'square', vol: 0.05 }),
  go: () => tone(880, 0.4, { type: 'square', vol: 0.07 }),
  beep: () => tone(440, 0.18, { type: 'square', vol: 0.06 }),
  toss: () => { noise(0.35, { vol: 0.12, freq: 900 }); tone(300, 0.35, { slide: 600, vol: 0.06 }); },
  door: () => { tone(180, 0.18, { type: 'sawtooth', vol: 0.03, slide: 90 }); noise(0.08, { vol: 0.1, freq: 500 }); },
  crash: (p = 1) => { noise(0.3, { vol: 0.25 * p, freq: 300, type: 'lowpass' }); tone(90, 0.2, { type: 'square', vol: 0.1 * p, slide: -40 }); },
  horn: () => { [392, 494].forEach((f) => { tone(f, 0.18, { type: 'square', vol: 0.05 }); tone(f, 0.28, { type: 'square', vol: 0.05, when: 0.23 }); }); },
  carHorn: () => [330, 415].forEach((f) => tone(f, 0.4, { type: 'sawtooth', vol: 0.025 })),
  bark: () => [0, 0.16].forEach((w) => { tone(320, 0.09, { type: 'sawtooth', vol: 0.08, slide: -150, when: w }); noise(0.08, { vol: 0.06, freq: 900, when: w }); }),
  cluck: () => arp([900, 700, 950], 0.07, { type: 'square', vol: 0.02, dur: 0.05 }),
  firework: () => { noise(0.9, { vol: 0.14, freq: 1200, type: 'lowpass' }); noise(0.5, { vol: 0.05, freq: 5000, when: 0.12 }); },
  footstep: () => noise(0.06, { vol: 0.07, freq: 350, type: 'lowpass' }),
};

export function startEngine() {
  if (!ctx || engine) return;
  const out = ctx.createGain(); out.gain.value = 0.0001; out.connect(sfx);
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 300; filter.connect(out);
  const a = ctx.createOscillator(); a.type = 'sawtooth'; a.frequency.value = 45; a.connect(filter); a.start();
  const b = ctx.createOscillator(); b.type = 'square'; b.frequency.value = 22; b.connect(filter); b.start();
  // skid noise, silent until drifting
  const skidGain = ctx.createGain(); skidGain.gain.value = 0;
  const skidFilter = ctx.createBiquadFilter(); skidFilter.type = 'bandpass'; skidFilter.frequency.value = 1300; skidFilter.Q.value = 3;
  const skid = ctx.createBufferSource(); skid.buffer = noiseBuf; skid.loop = true;
  skid.connect(skidFilter).connect(skidGain).connect(sfx); skid.start();
  engine = { a, b, out, filter, skid, skidGain };
}

export function updateEngine(speed, throttle, skidding) {
  if (!engine) return;
  const t = ctx.currentTime;
  // three virtual gears give the revs a rise-and-drop
  const s = Math.abs(speed);
  const gear = s < 7 ? s / 7 : s < 13 ? 0.35 + (s - 7) / 9 : 0.5 + (s - 13) / 14;
  const f = 42 + gear * 60;
  engine.a.frequency.setTargetAtTime(f, t, 0.06);
  engine.b.frequency.setTargetAtTime(f / 2, t, 0.06);
  engine.filter.frequency.setTargetAtTime(220 + gear * 500 + Math.max(0, throttle) * 250, t, 0.08);
  engine.out.gain.setTargetAtTime(0.035 + clamp(s / 20, 0, 1) * 0.03 + Math.max(0, throttle) * 0.015, t, 0.1);
  engine.skidGain.gain.setTargetAtTime(skidding ? 0.07 : 0, t, 0.05);
}

export function stopEngine() {
  if (!engine) return;
  engine.a.stop(); engine.b.stop(); engine.skid.stop();
  engine.out.disconnect(); engine.skidGain.disconnect();
  engine = null;
}

// Jingle Bells (public domain) as [midi note, beats]
const MELODY = [
  [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
  [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
  [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
  [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [67, 1], [67, 1], [65, 1], [62, 1], [60, 4],
];
const BASS = [48, 48, 48, 48, 53, 48, 50, 43, 48, 48, 48, 48, 53, 48, 43, 48]; // one root per bar
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** Highlife-flavoured arrangement, scheduled slightly ahead on the audio clock. */
export function startMusic() {
  if (!ctx) return;
  stopMusic();
  const beat = 0.27;
  const bar = [];
  let at = 0;
  for (const [n, len] of MELODY) { bar.push({ at, n, len }); at += len; }
  const total = at;
  seq = { start: ctx.currentTime + 0.1, step: 0 };
  seq.timer = setInterval(() => {
    while (seq.start + seq.step * beat * 0.5 < ctx.currentTime + 0.25) {
      const pos = (seq.step * 0.5) % total;
      const when = Math.max(0, seq.start + seq.step * beat * 0.5 - ctx.currentTime);
      for (const note of bar) {
        if (note.at !== pos) continue;
        tone(hz(note.n + 12), note.len * beat * 0.95, { type: 'triangle', vol: 0.055, when, bus: music });
        tone(hz(note.n + 24), 0.2, { vol: 0.012, when, bus: music });
      }
      const root = BASS[Math.floor(pos / 4) % BASS.length];
      const eighth = (seq.step % 8);
      if (eighth === 0 || eighth === 3 || eighth === 6) tone(hz(root - 12 + (eighth === 6 ? 7 : 0)), beat * 1.1, { vol: 0.09, when, bus: music });
      if (eighth === 2 || eighth === 5 || eighth === 7) [root + 16, root + 19].forEach((m) => tone(hz(m), 0.11, { type: 'square', vol: 0.008, when, bus: music }));
      noise(0.04, { vol: eighth % 2 ? 0.028 : 0.012, freq: 6500, when, bus: music }); // shaker
      if (eighth === 0 || eighth === 3 || eighth === 4) tone(eighth === 4 ? 620 : 820, 0.05, { vol: 0.018, when, bus: music }); // bell
      seq.step++;
    }
  }, 80);
}

export function stopMusic() {
  if (seq) clearInterval(seq.timer);
  seq = null;
}
