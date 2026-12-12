import { KEEPER_Z, GOAL_HALF_W } from './constants.js';
import { flyToPlane, collideCapsule } from './physics.js';
import { mulberry32, gauss, clamp, lerp } from './rng.js';

const ARM = 1.25; // hip -> fingertips
const LEG = 0.95; // hip -> feet

export function createKeeper(round) {
  const a = round.keeper.agility;
  const k = {
    a,
    x0: round.keeper.x0,
    hipX: round.keeper.x0,
    hipY: 1.0,
    theta: 0,
    phase: 'set', // set -> track -> dive | watch -> done
    shuffle: 1.6 + 1.6 * a, // m/s while tracking
    reactDelay: 0.3 - 0.14 * a,
    maxTravel: 1.25 + 0.75 * a,
    from: null,
    to: null,
    diveStart: 0,
    diveDur: 0.4,
    caught: false,
    rng: null,
    noiseX: 0,
    noiseY: 0,
  };
  const rng = mulberry32(round.keeper.seed);
  const err = 0.1 + 0.45 * (1 - a);
  k.noiseX = gauss(rng) * err;
  k.noiseY = gauss(rng) * err * 0.5;
  return k;
}

/** Before the kick the keeper bounces on his toes. */
export function idleKeeper(k, time) {
  k.hipX = k.x0 + Math.sin(time * 1.7) * 0.12;
  k.hipY = 1.0 + Math.abs(Math.sin(time * 3.4)) * 0.03;
  k.theta = 0;
}

export function keeperPose(k) {
  const sx = Math.sin(k.theta);
  const cy = Math.cos(k.theta);
  const hip = { x: k.hipX, y: k.hipY };
  const shoulder = { x: k.hipX + sx * 0.55, y: k.hipY + cy * 0.55 };
  const head = { x: k.hipX + sx * 0.78, y: k.hipY + cy * 0.78 };
  const feet = { x: k.hipX - sx * LEG, y: Math.max(0.04, k.hipY - cy * LEG) };
  let handL;
  let handR;
  if (k.phase === 'dive' || k.phase === 'done') {
    const tip = { x: k.hipX + sx * ARM, y: k.hipY + cy * ARM };
    // Two hands side by side at the tip, perpendicular to the body.
    handL = { x: tip.x - cy * 0.12, y: tip.y + sx * 0.12 };
    handR = { x: tip.x + cy * 0.12, y: tip.y - sx * 0.12 };
  } else {
    handL = { x: k.hipX - 0.5, y: k.hipY + 0.2 };
    handR = { x: k.hipX + 0.5, y: k.hipY + 0.2 };
  }
  return { hip, shoulder, head, feet, handL, handR };
}

function predict(k, ball) {
  // The keeper reads the ball's current flight but cannot see spin or feel
  // the wind, so a curler that bends late can still fool him.
  const p = flyToPlane(ball, KEEPER_Z, { spin: false });
  if (!p) return null;
  return { x: p.x + k.noiseX, y: clamp(p.y + k.noiseY, 0.12, 2.9), t: p.t };
}

function diveDuration(k, dist) {
  return (0.42 - 0.12 * k.a) * (0.55 + 0.45 * Math.min(1, dist / 2));
}

function commitDive(k, p, shotT) {
  k.from = { hipX: k.hipX, hipY: k.hipY, theta: k.theta };
  k.diveStart = shotT;
  if (Math.abs(p.x) > GOAL_HALF_W + 0.7 || p.y > 2.95) {
    // Going wide or over: shuffle across and watch it.
    k.phase = 'watch';
    k.to = { hipX: clamp(p.x, k.hipX - 0.6, k.hipX + 0.6), hipY: 1.0, theta: 0 };
    k.diveDur = 0.45;
    return;
  }
  const dx = p.x - k.hipX;
  let theta = clamp(Math.atan2(dx, p.y - 0.9), -1.75, 1.75);
  if (Math.abs(dx) < 0.45 && p.y < 1.9) theta *= 0.4; // straight at him: stay big
  const hipX = clamp(p.x - Math.sin(theta) * ARM, k.hipX - k.maxTravel, k.hipX + k.maxTravel);
  const hipY = clamp(p.y - Math.cos(theta) * ARM, 0.32, 1.35);
  k.phase = 'dive';
  k.to = { hipX, hipY, theta };
  k.diveDur = diveDuration(k, Math.hypot(hipX - k.hipX, hipY - k.hipY));
}

const easeOut = (u) => 1 - (1 - u) ** 3;

export function updateKeeper(k, shotT, ball, dt) {
  if (k.phase === 'set' && shotT >= k.reactDelay) k.phase = 'track';
  if (k.phase === 'track') {
    // Re-read the flight 60 times a second (cheaper than every physics step).
    if (!k.pred || shotT >= k.nextRead) {
      k.pred = predict(k, ball);
      k.predAt = shotT;
      k.nextRead = shotT + 1 / 60;
    }
    const p = k.pred && { ...k.pred, t: k.pred.t - (shotT - k.predAt) };
    if (!p) {
      k.phase = 'watch';
      k.from = { hipX: k.hipX, hipY: k.hipY, theta: 0 };
      k.to = { ...k.from };
      return;
    }
    // Shuffle across while reading the flight, then dive as late as he can.
    const want = clamp(p.x, k.x0 - 1.2, k.x0 + 1.2);
    const step = clamp(want - k.hipX, -k.shuffle * dt, k.shuffle * dt);
    k.hipX += step;
    const reach = Math.hypot(p.x - k.hipX, Math.max(0, p.y - 1.6));
    const need = diveDuration(k, Math.max(0, reach - 1.0)) + 0.04;
    if (p.t <= need || reach < 0.35) commitDive(k, p, shotT);
  }
  if ((k.phase === 'dive' || k.phase === 'watch') && k.to) {
    const u = clamp((shotT - k.diveStart) / k.diveDur, 0, 1);
    const e = easeOut(u);
    k.hipX = lerp(k.from.hipX, k.to.hipX, e);
    k.hipY = lerp(k.from.hipY, k.to.hipY, e);
    k.theta = lerp(k.from.theta, k.to.theta, e);
    if (u >= 1 && k.phase === 'dive') k.phase = 'done';
  }
}

/**
 * Ball against the keeper's body. Returns 'catch', 'parry' or null.
 */
export function collideKeeper(k, ball) {
  const p = keeperPose(k);
  const z = KEEPER_Z;
  const parts = [
    [p.feet, p.hip, 0.2],
    [p.hip, p.head, 0.25],
    [p.shoulder, p.handL, 0.13],
    [p.shoulder, p.handR, 0.13],
  ];
  for (const [a, b, r] of parts) {
    const hit = collideCapsule(ball, a.x, a.y, z, b.x, b.y, z, r, 0.35, 0.6);
    if (hit && hit.speed > 0) {
      const nearHands = Math.hypot(ball.x - (p.handL.x + p.handR.x) / 2, ball.y - (p.handL.y + p.handR.y) / 2) < 0.45;
      const chest = a === p.hip && Math.abs(k.theta) < 0.6;
      if (hit.speed < 15 && (nearHands || chest)) return 'catch';
      // Parry: push it away from goal and out toward the nearest post.
      ball.vx += Math.sign(ball.x - k.hipX || 1) * 2.5;
      ball.vz = Math.max(ball.vz, 2);
      return 'parry';
    }
  }
  return null;
}
