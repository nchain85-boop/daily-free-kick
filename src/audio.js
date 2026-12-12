// Procedural Web Audio: every sound is synthesised, so there are no audio
// files to download.

let ctx = null;
let master = null;
let enabled = true;
let crowd = null;

function ensure() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function noiseBuffer(c, seconds, decay = 0) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = decay ? Math.exp(-i / (c.sampleRate * decay)) : 1;
    d[i] = (Math.random() * 2 - 1) * env;
  }
  return buf;
}

function tone(c, { type = 'sine', f0, f1, t0 = 0, dur, gain }) {
  const now = c.currentTime + t0;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, now);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, now + dur);
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
  o.connect(g);
  g.connect(master);
  o.start(now);
  o.stop(now + dur + 0.02);
}

function noise(c, { dur, freq, q = 0.8, gain, type = 'bandpass', attack = 0.01, decay = 0 }) {
  const now = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, dur, decay);
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0008, now);
  g.gain.linearRampToValueAtTime(gain, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(now);
  return { f, g, now };
}

function startCrowd() {
  const c = ensure();
  if (!c || crowd) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 4);
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 420;
  f.Q.value = 0.6;
  const g = c.createGain();
  g.gain.value = 0.035;
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start();
  crowd = { src, f, g };
}

function swell(level, seconds) {
  if (!crowd || !ctx) return;
  const now = ctx.currentTime;
  crowd.g.gain.cancelScheduledValues(now);
  crowd.g.gain.setValueAtTime(crowd.g.gain.value, now);
  crowd.g.gain.linearRampToValueAtTime(level, now + 0.15);
  crowd.g.gain.linearRampToValueAtTime(0.035, now + seconds);
}

export const Sound = {
  unlock() {
    if (ensure()) startCrowd();
  },
  setEnabled(on) {
    enabled = on;
    if (master) master.gain.value = on ? 0.9 : 0;
    if (on) this.unlock();
  },
  kick(power) {
    const c = ensure();
    if (!c) return;
    tone(c, { type: 'triangle', f0: 150 + power * 60, f1: 40, dur: 0.15, gain: 0.5 });
    noise(c, { dur: 0.08, freq: 2400, q: 0.6, gain: 0.25, type: 'highpass' });
    noise(c, { dur: 0.35, freq: 900 + power * 700, q: 0.9, gain: 0.08 * (0.5 + power), attack: 0.05 });
    swell(0.07, 1.2);
  },
  bounce(v) {
    const c = ensure();
    if (!c) return;
    tone(c, { type: 'sine', f0: 110, f1: 50, dur: 0.1, gain: Math.min(0.3, v * 0.05) });
  },
  post() {
    const c = ensure();
    if (!c) return;
    [520, 785, 1190, 1630].forEach((f, i) =>
      tone(c, { type: i ? 'triangle' : 'sine', f0: f, f1: f * 0.95, dur: 0.6, gain: 0.2 / (i + 1) }));
    swell(0.16, 1.4);
  },
  save(kind) {
    const c = ensure();
    if (!c) return;
    tone(c, { f0: kind === 'catch' ? 160 : 210, f1: 60, dur: 0.12, gain: 0.4 });
    noise(c, { dur: 0.12, freq: 700, gain: 0.2 });
    swell(0.12, 1.2);
  },
  wall() {
    const c = ensure();
    if (!c) return;
    tone(c, { f0: 120, f1: 55, dur: 0.12, gain: 0.45 });
    noise(c, { dur: 0.1, freq: 500, gain: 0.18 });
  },
  net() {
    const c = ensure();
    if (!c) return;
    noise(c, { dur: 0.35, freq: 2200, q: 0.5, gain: 0.18, attack: 0.02 });
  },
  goal(big) {
    const c = ensure();
    if (!c) return;
    const dur = big ? 2.6 : 2;
    const r = noise(c, { dur, freq: 520, q: 0.55, gain: big ? 0.42 : 0.32, attack: 0.18 });
    r.f.frequency.linearRampToValueAtTime(820, r.now + 0.4);
    r.f.frequency.linearRampToValueAtTime(560, r.now + dur);
    const chord = big ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    chord.forEach((f, i) => tone(c, { type: 'triangle', f0: f, t0: i * 0.07, dur: 0.45, gain: 0.1 }));
  },
  levelUp() {
    const c = ensure();
    if (!c) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      tone(c, { type: 'triangle', f0: f, t0: i * 0.08, dur: 0.3, gain: 0.08 }));
  },
  ooh() {
    const c = ensure();
    if (!c) return;
    const r = noise(c, { dur: 1.3, freq: 380, q: 1.2, gain: 0.22, attack: 0.25 });
    r.f.frequency.linearRampToValueAtTime(260, r.now + 1.3);
  },
  whistle() {
    const c = ensure();
    if (!c) return;
    tone(c, { f0: 2900, f1: 2700, dur: 0.22, gain: 0.05 });
  },
  groan() {
    const c = ensure();
    if (!c) return;
    const r = noise(c, { dur: 0.9, freq: 300, q: 1.4, gain: 0.12, attack: 0.15 });
    r.f.frequency.linearRampToValueAtTime(200, r.now + 0.9);
  },
};

export function vibrate(pattern, on) {
  if (on && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* not supported */
    }
  }
}
