// The player taking the kick, seen from behind. Purely cosmetic: the shot
// itself is still decided by the swipe, and the ball leaves the boot at the
// moment of contact. Poses use depth (third value): + is toward goal.

import { blend, mirror } from './figure.js';
import { clamp, lerp } from './rng.js';

const BASE = {
  chest: [0, 0.32], neck: [0, 0.6], head: [0, 0.76],
  shL: [-0.2, 0.55], shR: [0.2, 0.55],
  hipL: [-0.1, -0.02], hipR: [0.1, -0.02],
};
const P = (o) => ({ ...BASE, ...o });

const ARMS_DOWN = { elL: [-0.24, 0.3], elR: [0.24, 0.3], hL: [-0.27, 0.05], hR: [0.27, 0.05] };
const LEGS_STAND = { knL: [-0.12, -0.48], knR: [0.12, -0.48], ftL: [-0.15, -0.95], ftR: [0.15, -0.95] };

const KP = {
  stand: P({ ...ARMS_DOWN, ...LEGS_STAND }),
  // Hands on hips, weight back, eyes on the ball.
  ready: P({
    elL: [-0.36, 0.2], elR: [0.36, 0.2], hL: [-0.17, 0.0], hR: [0.17, 0.0],
    knL: [-0.13, -0.48], knR: [0.14, -0.47, -0.05], ftL: [-0.16, -0.95], ftR: [0.18, -0.95, -0.12],
  }),
  // Left leg forward, right arm forward.
  run: P({
    chest: [0, 0.32, 0.06], neck: [0, 0.58, 0.1], head: [0, 0.74, 0.13],
    elL: [-0.26, 0.3, -0.12], hL: [-0.25, 0.08, -0.22], elR: [0.25, 0.3, 0.1], hR: [0.24, 0.3, 0.26],
    knL: [-0.1, -0.42, 0.26], ftL: [-0.11, -0.9, 0.2], knR: [0.1, -0.5, -0.12], ftR: [0.12, -0.74, -0.42],
  }),
  // Standing foot planted beside the ball, kicking leg drawn back, arms out.
  plant: P({
    chest: [-0.03, 0.32, 0.03], neck: [-0.05, 0.58, 0.06], head: [-0.06, 0.74, 0.08],
    elL: [-0.46, 0.42, 0.05], hL: [-0.7, 0.4, 0.12], elR: [0.38, 0.34, -0.1], hR: [0.5, 0.16, -0.22],
    knL: [-0.15, -0.5, 0.12], ftL: [-0.18, -0.95, 0.15], knR: [0.16, -0.42, -0.16], ftR: [0.2, -0.62, -0.56],
  }),
  strike: P({
    chest: [-0.03, 0.32, 0.02], neck: [-0.05, 0.58, 0.04], head: [-0.06, 0.73, 0.06],
    elL: [-0.46, 0.44, 0.05], hL: [-0.7, 0.42, 0.1], elR: [0.36, 0.3, -0.12], hR: [0.44, 0.08, -0.26],
    knL: [-0.15, -0.5, 0.1], ftL: [-0.18, -0.95, 0.12], knR: [0.08, -0.42, 0.2], ftR: [0.05, -0.86, 0.38],
  }),
  follow: P({
    chest: [-0.02, 0.31, -0.03], neck: [-0.03, 0.57, -0.04], head: [-0.03, 0.72, -0.04],
    elL: [-0.42, 0.5, 0.1], hL: [-0.6, 0.56, 0.2], elR: [0.36, 0.3, -0.15], hR: [0.42, 0.1, -0.32],
    knL: [-0.15, -0.5, 0.06], ftL: [-0.18, -0.95, 0.08], knR: [-0.02, -0.22, 0.42], ftR: [-0.12, -0.46, 0.8],
  }),
  headhands: P({
    head: [0, 0.73, -0.02],
    elL: [-0.38, 0.78], hL: [-0.1, 0.84], elR: [0.38, 0.78], hR: [0.1, 0.84], ...LEGS_STAND,
  }),
  crouch: P({
    chest: [0, 0.18, 0.12], neck: [0, 0.42, 0.2], head: [0, 0.56, 0.24], shL: [-0.2, 0.4, 0.18], shR: [0.2, 0.4, 0.18],
    elL: [-0.3, 0.12, 0.25], elR: [0.3, 0.12, 0.25], hL: [-0.2, -0.2, 0.3], hR: [0.2, -0.2, 0.3],
    knL: [-0.18, -0.3, 0.3], knR: [0.18, -0.3, 0.3], ftL: [-0.18, -0.7, 0.05], ftR: [0.18, -0.7, 0.05],
  }),
};
KP.runB = mirror(KP.run);
const AERO = { elL: [-0.48, 0.56], hL: [-0.82, 0.56], elR: [0.48, 0.56], hR: [0.82, 0.56] };
KP.aeroA = { ...KP.run, ...AERO };
KP.aeroB = { ...KP.runB, ...AERO };
KP.fistA = { ...KP.run, elR: [0.34, 0.8], hR: [0.3, 1.12] };
KP.fistB = { ...KP.runB, elR: [0.34, 0.8], hR: [0.3, 1.12] };

export const RUN_TIME = 0.42; // swipe release -> boot meets ball

const unit = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
};

export function createKicker(round) {
  const bx = round.ball.x;
  const bz = round.ball.z;
  const start = { x: bx - 0.8, z: bz + 1.35 };
  const strike = { x: bx - 0.06, z: bz + 0.36 };
  const face = unit(strike.x - start.x, strike.z - start.z);
  return {
    phase: 'idle', // idle -> run -> follow -> react
    t: 0,
    ball: { x: bx, z: bz },
    start,
    strike,
    plant: { x: bx - 0.3, z: bz + 0.52 },
    x: start.x,
    z: start.z,
    y: 0.95,
    face,
    goalFace: unit(-bx, -bz),
    theta: 0,
    pose: KP.ready,
    mood: null,
    react: 0,
    onStrike: null,
  };
}

/** Begin the run-up; onStrike fires once, at contact. */
export function startRunUp(k, onStrike) {
  k.phase = 'run';
  k.t = 0;
  k.onStrike = onStrike;
}

/** Skip the run-up (tests, instant shots): jump to contact. */
export function snapToStrike(k) {
  k.phase = 'follow';
  k.t = 0;
  k.x = k.strike.x;
  k.z = k.strike.z;
  k.pose = KP.strike;
}

export function setKickerMood(k, mood) {
  k.mood = mood;
  k.phase = 'react';
  k.react = 0;
}

export function updateKicker(k, dt, time) {
  k.t += dt;
  if (k.phase === 'idle') {
    k.pose = KP.ready;
    k.y = 0.95 + Math.sin(time * 2.2) * 0.006;
    return;
  }
  if (k.phase === 'run') {
    const u = clamp(k.t / RUN_TIME, 0, 1);
    // Two quick strides to the plant, then the swing through the ball.
    if (u < 0.72) {
      const v = u / 0.72;
      k.x = lerp(k.start.x, k.plant.x, v);
      k.z = lerp(k.start.z, k.plant.z, v);
      const stride = Math.sin(v * Math.PI * 2.5);
      k.pose = blend(KP.runB, KP.run, (stride + 1) / 2);
      if (v > 0.7) k.pose = blend(k.pose, KP.plant, (v - 0.7) / 0.3);
      k.y = 0.95 + Math.abs(stride) * 0.035;
    } else {
      const v = (u - 0.72) / 0.28;
      k.x = lerp(k.plant.x, k.strike.x, v);
      k.z = lerp(k.plant.z, k.strike.z, v);
      k.pose = blend(KP.plant, KP.strike, v * v);
      k.y = 0.94;
    }
    if (u >= 1) {
      k.phase = 'follow';
      k.t = 0;
      const cb = k.onStrike;
      k.onStrike = null;
      if (cb) cb();
    }
    return;
  }
  // Turn from the run-up angle toward the goal after the strike.
  const turn = Math.min(1, dt * 3);
  k.face = unit(lerp(k.face.x, k.goalFace.x, turn), lerp(k.face.z, k.goalFace.z, turn));
  if (k.phase === 'follow') {
    const t = k.t;
    if (t < 0.22) k.pose = blend(KP.strike, KP.follow, t / 0.22);
    else if (t < 0.6) k.pose = KP.follow;
    else k.pose = blend(KP.follow, KP.stand, Math.min(1, (t - 0.6) / 0.35));
    // Momentum carries him a step past the ball.
    const drift = Math.max(0, 0.45 - t) * dt * 2.2;
    k.x += k.goalFace.x * drift;
    k.z += k.goalFace.z * drift;
    k.y = 0.95;
    return;
  }
  if (k.phase === 'react') {
    k.react += dt;
    const r = k.react;
    const from = k.pose;
    if (k.mood === 'goal' || k.mood === 'top') {
      // Wheel away toward the corner with arms out.
      const sp = Math.min(1, r * 2) * 4.2 * Math.max(0, 1 - r / 3);
      const dir = unit(-0.45, -1); // wheel away toward the corner of the box
      k.x += dir.x * sp * dt;
      k.z += dir.z * sp * dt;
      k.face = unit(lerp(k.face.x, dir.x, turn), lerp(k.face.z, dir.z, turn));
      const stride = Math.sin(r * 11);
      const a = k.mood === 'top' ? [KP.aeroB, KP.aeroA] : [KP.fistB, KP.fistA];
      const pose = r > 2.6 ? KP.crouch : blend(a[0], a[1], (stride + 1) / 2);
      k.pose = blend(from, pose, Math.min(1, dt * 10));
      k.y = r > 2.6 ? lerp(k.y, 0.7, Math.min(1, dt * 6)) : 0.95 + Math.abs(stride) * 0.04 * Math.min(1, sp);
    } else if (k.mood === 'pump') {
      // Quick fist pump on the spot (fast modes).
      const up = { ...KP.stand, elR: [0.34, 0.8], hR: [0.3, 1.12] };
      k.pose = blend(from, up, Math.min(1, dt * 12));
      k.y = 0.95;
    } else if (k.mood === 'near') {
      k.x -= dt * 0.8 * Math.max(0, 1 - r / 1.4); // turns away, out of the shot
      k.pose = blend(from, KP.headhands, Math.min(1, dt * 6));
      k.theta = Math.sin(r * 2) * 0.05;
      k.y = 0.95;
    } else {
      k.x -= dt * 0.8 * Math.max(0, 1 - r / 1.4);
      k.pose = blend(from, KP.ready, Math.min(1, dt * 5));
      k.theta *= 0.9;
      k.y = 0.95;
    }
  }
}

/** Snapshot for drawing and replays. */
export function kickerView(k) {
  return { pose: k.pose, at: { x: k.x, y: k.y, z: k.z, fx: k.face.x, fz: k.face.z }, theta: k.theta };
}

export { KP as KICKER_POSES };
