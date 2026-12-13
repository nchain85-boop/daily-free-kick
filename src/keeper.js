import { KEEPER_Z, GOAL_HALF_W } from './constants.js';
import { flyToPlane, collideCapsule } from './physics.js';
import { mulberry32, gauss, clamp, lerp } from './rng.js';
import { POSES, blend, mirror, nudge } from './figure.js';

const ARM = 1.25; // hip -> fingertips
const LEG = 0.95; // hip -> feet

/**
 * Keeper personalities. size scales the body (reach and hip height);
 * react, dive and shuffle adjust timing; err scales his misreads.
 */
export const KEEPER_TYPES = {
  steady: { id: 'steady', color: '#facc15', name: 'The Rock', blurb: 'Patient. Reads the flight and waits.', size: 1, react: 0, dive: 1, shuffle: 1, err: 1 },
  gambler: { id: 'gambler', color: '#ec4899', name: 'The Gambler', blurb: 'Guesses early. Fool him with curl.', size: 1.02, react: -0.04, dive: 0.9, shuffle: 1.1, err: 1.1, gamble: true, read: 0.5 },
  giant: { id: 'giant', color: '#22c55e', name: 'The Giant', blurb: 'Huge reach, slow to get down low.', size: 1.2, react: 0.02, dive: 1.08, shuffle: 0.85, err: 1, lowSlow: true },
  cat: { id: 'cat', color: '#f97316', name: 'The Cat', blurb: 'Lightning reflexes, small frame.', size: 0.88, react: -0.05, dive: 0.84, shuffle: 1.15, err: 0.9 },
};

export function createKeeper(round) {
  const a = round.keeper.agility;
  const T = KEEPER_TYPES[round.keeper.type] || KEEPER_TYPES.steady;
  const k = {
    a,
    type: T.id,
    size: T.size,
    diveMul: T.dive,
    gamble: !!T.gamble,
    lowSlow: !!T.lowSlow,
    x0: round.keeper.x0,
    hipX: round.keeper.x0,
    hipY: T.size,
    theta: 0,
    phase: 'set', // set -> track -> dive | watch -> done
    shuffle: (1.6 + 1.6 * a) * T.shuffle, // m/s while tracking
    reactDelay: Math.max(0.08, 0.3 - 0.14 * a + T.react),
    maxTravel: (1.25 + 0.75 * a) * T.size,
    read: Math.max(T.read || 0, clamp((a - 0.7) / 0.3, 0, 1) * 0.6),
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
  const err = (0.1 + 0.45 * (1 - a)) * T.err;
  k.noiseX = gauss(rng) * err;
  k.noiseY = gauss(rng) * err * 0.5;
  // Weather: fog delays his read; rain makes the ball hard to hold.
  const wx = round.weather ? round.weather.id : 'clear';
  if (wx === 'fog') k.reactDelay += 0.04;
  k.wet = wx === 'rain';
  k.spill = k.wet && rng() < 0.35;
  return k;
}

/** Before the kick the keeper bounces on his toes, and crouches when you line up. */
export function idleKeeper(k, time, crouch = 0) {
  k.hipX = k.x0 + Math.sin(time * 1.7) * 0.12 * (1 - crouch * 0.7);
  k.hipY = (1.0 - 0.1 * crouch + Math.abs(Math.sin(time * 3.4)) * 0.035 * (1 - crouch)) * (k.size || 1);
  k.theta = 0;
}

export function keeperPose(k) {
  const z = k.size || 1;
  const sx = Math.sin(k.theta);
  const cy = Math.cos(k.theta);
  const hip = { x: k.hipX, y: k.hipY };
  const shoulder = { x: k.hipX + sx * 0.55 * z, y: k.hipY + cy * 0.55 * z };
  const head = { x: k.hipX + sx * 0.78 * z, y: k.hipY + cy * 0.78 * z };
  const feet = { x: k.hipX - sx * LEG * z, y: Math.max(0.04, k.hipY - cy * LEG * z) };
  let handL;
  let handR;
  if (k.phase === 'dive' || k.phase === 'done') {
    const tip = { x: k.hipX + sx * ARM * z, y: k.hipY + cy * ARM * z };
    // Two hands side by side at the tip, perpendicular to the body.
    handL = { x: tip.x - cy * 0.12, y: tip.y + sx * 0.12 };
    handR = { x: tip.x + cy * 0.12, y: tip.y - sx * 0.12 };
  } else {
    handL = { x: k.hipX - 0.5 * z, y: k.hipY + 0.2 * z };
    handR = { x: k.hipX + 0.5 * z, y: k.hipY + 0.2 * z };
  }
  return { hip, shoulder, head, feet, handL, handR };
}

function predict(k, ball) {
  // The keeper reads the ball's current flight, including the dip or float of
  // top- and backspin, but cannot see sidespin, a knuckleball's wobble or feel
  // the wind, so a curler that bends late can still fool him.
  let p = flyToPlane({ ...ball, wy: 0 }, KEEPER_Z, { spin: true });
  if (!p) return null;
  // Elite keepers (the late tiers) partly read the bend as well.
  if (k.read > 0) {
    const q = flyToPlane(ball, KEEPER_Z, { spin: true });
    if (q) p = { x: lerp(p.x, q.x, k.read), y: lerp(p.y, q.y, k.read), t: lerp(p.t, q.t, k.read) };
  }
  // A floated chip gives him all the time in the world to read it.
  // A knuckleball's flutter makes him misjudge it.
  // A slow ball (a roller or a weak shot under 16 m/s) is easier to line up.
  const sp = Math.hypot(ball.vx, ball.vy, ball.vz);
  const slow = clamp((sp - 6) / 10, 0.6, 1);
  const nm = (k.chipRead ? 0.25 : k.knuckled ? 1.35 : 1) * slow;
  const kx = k.knuckled ? Math.sign(k.noiseX || 1) * 0.12 : 0;
  return { x: p.x + k.noiseX * nm + kx, y: clamp(p.y + k.noiseY * nm, 0.12, 2.9), t: p.t };
}

function diveDuration(k, dist, low = false) {
  const mul = (k.diveMul || 1) * (low && k.lowSlow ? 1.45 : 1);
  return (0.42 - 0.12 * k.a) * (0.55 + 0.45 * Math.min(1, dist / 2)) * mul;
}

function commitDive(k, p, shotT) {
  k.from = { hipX: k.hipX, hipY: k.hipY, theta: k.theta };
  k.diveStart = shotT;
  if (Math.abs(p.x) > GOAL_HALF_W + 0.7 || p.y > 2.95) {
    // Going wide or over: shuffle across and watch it.
    k.phase = 'watch';
    k.to = { hipX: clamp(p.x, k.hipX - 0.6, k.hipX + 0.6), hipY: k.size || 1, theta: 0 };
    k.diveDur = 0.45;
    return;
  }
  const z = k.size || 1;
  const dx = p.x - k.hipX;
  let theta = clamp(Math.atan2(dx, p.y - 0.9 * z), -1.75, 1.75);
  const atHim = Math.abs(dx) < 0.45;
  const ground = atHim && p.y < 0.6; // low and straight at him: drop and smother it
  if (atHim && p.y < 1.9 * z && !ground) theta *= 0.4; // straight at him: stay big
  if (ground) theta = 0;
  const hipX = ground ? p.x : clamp(p.x - Math.sin(theta) * ARM * z, k.hipX - k.maxTravel, k.hipX + k.maxTravel);
  const hipY = ground ? 0.42 : clamp(p.y - Math.cos(theta) * ARM * z, 0.32, 1.35 * z);
  k.phase = 'dive';
  k.to = { hipX, hipY, theta };
  k.diveDur = diveDuration(k, Math.hypot(hipX - k.hipX, hipY - k.hipY), p.y < 0.8);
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
    const span = k.chipRead ? 2.6 : 1.2; // a slow chip gives him time to get across
    const want = clamp(p.x, k.x0 - span, k.x0 + span);
    const step = clamp(want - k.hipX, -k.shuffle * dt, k.shuffle * dt);
    k.hipX += step;
    k.stepV = step / dt;
    const z = k.size || 1;
    const reach = Math.hypot(p.x - k.hipX, Math.max(0, p.y - 1.6 * z));
    const need = diveDuration(k, Math.max(0, reach - 1.0 * z), p.y < 0.8) + 0.04;
    // The Gambler picks a side almost as soon as he reacts.
    const guess = k.gamble && shotT >= k.reactDelay + 0.12 && p.t < 0.7;
    if (guess || p.t <= need || (reach < 0.35 && p.t < 0.4)) commitDive(k, p, shotT);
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
  if (k.spilled) return null;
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
      if (hit.speed < (k.wet ? 11 : 15) && (nearHands || chest)) return 'catch';
      if (k.spill && nearHands && hit.speed > 16) {
        // Wet ball: it squirms through his gloves and dribbles on toward goal.
        k.spilled = true;
        ball.z = z - 0.3;
        ball.vx *= 0.3;
        ball.vy = Math.max(0.6, Math.abs(ball.vy) * 0.2);
        ball.vz = -hit.speed * 0.3;
        return 'spill';
      }
      // Parry: push it away from goal and out toward the nearest post.
      ball.vx += Math.sign(ball.x - k.hipX || 1) * 2.5;
      ball.vz = Math.max(ball.vz, 2);
      return 'parry';
    }
  }
  return null;
}

// ---------------------------------------------------------------- animation
// Everything below is cosmetic and runs only in the game, never in the
// balance check. It may move the keeper only once the ball is past him.

const easeIn = (u) => u * u;

/**
 * env: { dt, time, aiming, settled (ball past him / outcome known),
 *        mood: 'happy' | 'sad' | null }
 */
export function animateKeeper(k, env) {
  const A = (k.anim ||= { crouch: 0, leg: 0, state: 'live', t: 0, from: null });
  const { dt } = env;
  A.crouch += ((env.aiming ? 1 : 0) - A.crouch) * Math.min(1, dt * 7);
  if (k.phase === 'track') A.leg += Math.abs(k.stepV || 0) * dt * 7 + dt * 4;
  A.t += dt;
  const go = (state) => {
    A.state = state;
    A.t = 0;
    A.from = { hipX: k.hipX, hipY: k.hipY, theta: k.theta };
  };
  if (!env.settled || !(k.phase === 'done' || k.phase === 'watch' || k.phase === 'track')) return;

  if (A.state === 'live') {
    if (k.phase === 'done' && Math.abs(k.theta) > 0.5) go('fall');
    else go('stand');
  }
  if (A.state === 'fall') {
    const u = clamp(A.t / 0.32, 0, 1);
    k.hipY = lerp(A.from.hipY, 0.24, easeIn(u));
    k.theta = lerp(A.from.theta, Math.sign(A.from.theta) * 1.5, u);
    if (u >= 1) go('down');
  } else if (A.state === 'down') {
    const wait = env.mood === 'sad' ? 99 : env.mood === 'happy' ? 0.5 : 0.9;
    if (A.t > wait) go('getup');
  } else if (A.state === 'getup') {
    const u = clamp(A.t / 0.5, 0, 1);
    const e = 1 - (1 - u) ** 2;
    k.hipY = lerp(A.from.hipY, k.size || 1, e);
    k.theta = lerp(A.from.theta, 0, e);
    if (u >= 1) go('stand');
  } else if (A.state === 'stand') {
    const target = (env.mood === 'sad' ? 0.56 : 1.0) * (k.size || 1);
    k.hipY += (target + (env.mood === 'happy' ? Math.abs(Math.sin(env.time * 9)) * 0.12 : 0) - k.hipY) * Math.min(1, dt * 8);
    k.theta += (0 - k.theta) * Math.min(1, dt * 8);
  }
}

/** The pose to draw this frame. */
export function keeperFigure(k, env) {
  const A = k.anim || { crouch: 0, leg: 0, state: 'live', t: 0 };
  const at = { x: k.hipX, y: k.hipY, z: KEEPER_Z };
  let pose;
  if (A.state === 'down' || A.state === 'fall') {
    pose = blend(POSES.dive, POSES.ready, A.state === 'down' ? 0.35 : 0);
    if (k.theta < 0) pose = mirror(pose);
  } else if (A.state === 'getup') {
    pose = blend(POSES.set, POSES.ready, clamp(A.t / 0.5, 0, 1));
  } else if (A.state === 'stand') {
    pose = env.mood === 'happy' ? POSES.cheer : env.mood === 'sad' ? POSES.slump : POSES.ready;
  } else if (k.phase === 'dive' || k.phase === 'done') {
    const u = clamp((env.shotT - k.diveStart) / k.diveDur, 0, 1);
    const sm = (x) => x * x * (3 - 2 * x);
    if (Math.abs(k.to ? k.to.theta : k.theta) < 0.35) {
      pose = blend(POSES.set, POSES.block, Math.min(1, u * 1.7));
    } else {
      // Push off, tuck the top knee in flight, then stretch out full length.
      const P1 = 0.1;
      const P2 = 0.5;
      if (u < P1) pose = blend(POSES.set, POSES.push, sm(u / P1));
      else if (u < P2) pose = blend(POSES.push, POSES.diveMid, sm((u - P1) / (P2 - P1)));
      else pose = blend(POSES.diveMid, POSES.dive, sm(Math.min(1, (u - P2) / 0.4)));
      if ((k.to ? k.to.theta : k.theta) < 0) pose = mirror(pose);
    }
  } else if (k.phase === 'track' || k.phase === 'watch') {
    const s = Math.sin(A.leg);
    pose = nudge(POSES.set, {
      ftL: [s * 0.12, Math.max(0, s) * 0.08],
      ftR: [s * 0.12, Math.max(0, -s) * 0.08],
      knL: [s * 0.06, 0],
      knR: [s * 0.06, 0],
    });
  } else {
    pose = blend(POSES.ready, POSES.set, A.crouch);
    // Every so often he organises his wall.
    const g = env.pointSide ? Math.max(0, Math.sin((env.time % 7) / 1.3 * Math.PI)) * (env.time % 7 < 1.3 ? 1 : 0) : 0;
    if (g > 0 && A.crouch < 0.2) {
      const pt = env.pointSide > 0 ? POSES.point : mirror(POSES.point);
      pose = blend(pose, pt, g * (1 - A.crouch));
    }
  }
  const z = k.size || 1;
  if (z !== 1) {
    const scaled = {};
    for (const [j, v] of Object.entries(pose)) scaled[j] = [v[0] * z, v[1] * z, (v[2] || 0) * z];
    pose = scaled;
  }
  return { pose, at, theta: k.theta };
}
