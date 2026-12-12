import {
  MIN_SPEED, MAX_SPEED, NOMINAL_SPEED, MAX_SIDESPIN,
  POWER_HEIGHT_EFFECT, CURL_COMP, BALL_R,
} from './constants.js';
import { flyToPlane } from './physics.js';
import { clamp, lerp } from './rng.js';

/**
 * Turn the raw pointer samples of a swipe into shot intent.
 *  - chord: start -> end of the swipe (screen px), sets the aim point
 *  - bow: how far the path bends away from the chord, sets curl
 *  - speed: chord length / duration, sets power
 */
export function analyzeSwipe(samples, viewH) {
  if (samples.length < 2) return null;
  const a = samples[0];
  const last = samples[samples.length - 1];
  // Ignore the time the finger rested before lifting.
  let endIdx = samples.length - 1;
  while (endIdx > 1) {
    const p = samples[endIdx];
    const q = samples[endIdx - 1];
    if (Math.hypot(p.x - q.x, p.y - q.y) > 1.5) break;
    endIdx--;
  }
  const e = samples[endIdx];
  const cx = e.x - a.x;
  const cy = e.y - a.y;
  const len = Math.hypot(cx, cy);
  if (len < viewH * 0.05 || cy > -viewH * 0.02) return null; // must go up the screen

  const nx = -cy / len; // right-hand normal (screen y points down)
  const ny = cx / len;
  let bow = 0;
  for (let i = 1; i < endIdx; i++) {
    const d = (samples[i].x - a.x) * nx + (samples[i].y - a.y) * ny;
    if (Math.abs(d) > Math.abs(bow)) bow = d;
  }
  const bowRatio = bow / len;
  // The ball's path bows the same way as the swipe, so a swipe that bulges
  // left curls the ball back to the right.
  const dead = 0.035;
  const curlRaw = Math.abs(bowRatio) < dead ? 0 : -(bowRatio - Math.sign(bowRatio) * dead) * 4;
  const curl = clamp(curlRaw, -1, 1);

  const dur = Math.max(0.04, (e.t - a.t) / 1000);
  const speedNorm = len / viewH / dur;
  const power = clamp((speedNorm - 0.5) / 2.3, 0, 1);

  return { cx, cy, len, curl, power, endT: last.t };
}

function velocityTowards(sx, sz, aimX, speed, elev) {
  let hx = aimX - sx;
  let hz = -sz;
  const hl = Math.hypot(hx, hz);
  hx /= hl;
  hz /= hl;
  const c = Math.cos(elev);
  return { vx: hx * c * speed, vy: Math.sin(elev) * speed, vz: hz * c * speed, hx, hz };
}

function crossing(sx, sz, aimX, speed, elev, wy) {
  const v = velocityTowards(sx, sz, aimX, speed, elev);
  const b = { x: sx, y: BALL_R, z: sz, vx: v.vx, vy: v.vy, vz: v.vz, wx: 0, wy, wz: 0 };
  return flyToPlane(b, 0);
}

function solveElevation(sx, sz, aimX, targetY, speed, wy) {
  let lo = -0.05;
  let hi = 0.7;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const c = crossing(sx, sz, aimX, speed, mid, wy);
    if (!c || c.y > targetY) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Launch velocity and spin for a shot from (sx, sz) aimed at goal-plane
 * point target {x, y}. Wind is deliberately ignored: reading it is the
 * player's job.
 */
export function computeLaunch(sx, sz, target, power, curl) {
  const speed = lerp(MIN_SPEED, MAX_SPEED, power);
  const wy = -curl * MAX_SIDESPIN; // +wy curls left (see physics axes)
  const solveSpeed = lerp(speed, NOMINAL_SPEED, POWER_HEIGHT_EFFECT);
  const ty = clamp(target.y, BALL_R, 6);

  let aimX = target.x;
  let elev = solveElevation(sx, sz, aimX, ty, solveSpeed, wy);
  if (wy !== 0) {
    const c = crossing(sx, sz, aimX, solveSpeed, elev, wy);
    if (c) {
      aimX += (target.x - c.x) * CURL_COMP;
      elev = solveElevation(sx, sz, aimX, ty, solveSpeed, wy);
    }
  }
  const v = velocityTowards(sx, sz, aimX, speed, elev);
  return {
    vx: v.vx, vy: v.vy, vz: v.vz, wx: 0, wy, wz: 0,
    speed, power, curl, target: { x: target.x, y: ty },
    straightX: sx + (v.hx / v.hz) * -sz, // where a spinless ball would cross
  };
}
