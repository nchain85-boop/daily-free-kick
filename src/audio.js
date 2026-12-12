// Procedural Web Audio: every sound is synthesised, so there are no audio
// files to download.

let ctx = null;
let master = null;
let enabled = true;
let crowd = null;
let crowdBase = 0.035; // the crowd bed rises as the atmosphere builds
let chantUntil = 0;
let amb = null; // weather bed: rain hiss or wind
let ambId = 'clear';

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
  g.gain.value = crowdBase;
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
  crowd.g.gain.linearRampToValueAtTime(crowdBase, now + seconds);
}

/** A crowd of hand claps at time t (seconds from now). */
function claps(c, t, n, gain) {
  const now = c.currentTime + t;
  for (let i = 0; i < n; i++) {
    const at = now + Math.random() * 0.035;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 0.06, 0.012);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1100 + Math.random() * 1400;
    f.Q.value = 1.2;
    const g = c.createGain();
    g.gain.value = gain / Math.sqrt(n);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(at);
  }
}

function drum(c, t, gain) {
  const now = c.currentTime + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(110, now);
  o.frequency.exponentialRampToValueAtTime(48, now + 0.18);
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.35);
  o.connect(g);
  g.connect(master);
  o.start(now);
  o.stop(now + 0.4);
}

/** Thousands of voices on one vowel: detuned saws through vocal formants. */
function voices(c, t, f0, dur, gain) {
  const now = c.currentTime + t;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0008, now);
  out.gain.linearRampToValueAtTime(gain, now + 0.08);
  out.gain.setValueAtTime(gain, now + dur * 0.7);
  out.gain.exponentialRampToValueAtTime(0.0008, now + dur);
  const formants = [[650, 6], [1080, 8], [2650, 10]];
  const bank = formants.map(([fq, q]) => {
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = fq;
    f.Q.value = q;
    f.connect(out);
    return f;
  });
  out.connect(master);
  for (let i = 0; i < 6; i++) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f0 * (1 + (Math.random() - 0.5) * 0.03) * (i % 3 === 2 ? 2 : 1);
    for (const f of bank) o.connect(f);
    o.start(now);
    o.stop(now + dur + 0.05);
  }
}

function startAmbience() {
  const c = ensure();
  if (!c || amb) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 3);
  src.loop = true;
  const f = c.createBiquadFilter();
  const g = c.createGain();
  g.gain.value = 0;
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start();
  amb = { f, g };
}

export const Sound = {
  /** Weather bed: rain hiss, a low wind for gusts, or nothing. */
  weather(id) {
    ambId = id;
    if (!ctx) return;
    startAmbience();
    if (!amb) return;
    const now = ctx.currentTime;
    if (id === 'rain') {
      amb.f.type = 'highpass';
      amb.f.frequency.value = 2600;
      amb.f.Q.value = 0.4;
    } else {
      amb.f.type = 'lowpass';
      amb.f.frequency.value = 380;
      amb.f.Q.value = 0.9;
    }
    const level = id === 'rain' ? 0.06 : id === 'gusty' ? 0.02 : id === 'fog' ? 0.012 : 0;
    amb.g.gain.cancelScheduledValues(now);
    amb.g.gain.setTargetAtTime(level, now, 0.6);
  },
  /** 0..1 gust strength: the wind bed swells with it. */
  gust(k) {
    if (!amb || !ctx || ambId !== 'gusty') return;
    const now = ctx.currentTime;
    amb.g.gain.setTargetAtTime(0.015 + k * 0.09, now, 0.25);
    amb.f.frequency.setTargetAtTime(300 + k * 500, now, 0.25);
  },
  /** 0..1: how loud the crowd bed sits between kicks. */
  crowdLevel(x) {
    crowdBase = 0.035 + Math.max(0, Math.min(1, x)) * 0.05;
    if (crowd && ctx) {
      const now = ctx.currentTime;
      crowd.g.gain.cancelScheduledValues(now);
      crowd.g.gain.setValueAtTime(crowd.g.gain.value, now);
      crowd.g.gain.linearRampToValueAtTime(crowdBase, now + 1.5);
    }
  },
  /**
   * Terrace chant after goals in a row: claps and a drum on the classic
   * clap-clap, clap-clap-clap rhythm; at level 2+ the crowd sings along.
   */
  chant(level) {
    const c = ensure();
    if (!c || c.currentTime < chantUntil) return;
    const beat = 0.34;
    const bars = 1 + Math.min(level, 3);
    const pattern = [0, 1, 2.5, 3, 3.5]; // beats within a 5-beat bar
    const loud = 0.16 + level * 0.05;
    for (let b = 0; b < bars; b++) {
      const t0 = 0.2 + b * beat * 5;
      for (const p of pattern) {
        claps(c, t0 + p * beat, 14, loud);
        drum(c, t0 + p * beat, 0.22 + level * 0.04);
      }
      if (level >= 2) {
        // "Oh-oh, oh-oh-oh" on the beats.
        const notes = [392, 392, 440, 440, 392];
        pattern.forEach((p, i) => voices(c, t0 + p * beat, notes[i] / 2, beat * (i === 4 ? 1.6 : 0.9), 0.05 + level * 0.012));
      }
    }
    chantUntil = c.currentTime + 0.2 + bars * beat * 5;
  },
  unlock() {
    if (ensure()) {
      startCrowd();
      if (!amb && ambId !== 'clear') this.weather(ambId);
    }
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
