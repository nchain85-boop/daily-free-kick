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

function crossing(sx, sz, aimX, speed, elev, wy, wx = 0) {
  const v = velocityTowards(sx, sz, aimX, speed, elev);
  const b = { x: sx, y: BALL_R, z: sz, vx: v.vx, vy: v.vy, vz: v.vz, wx, wy, wz: 0 };
  return flyToPlane(b, 0);
}

function solveElevation(sx, sz, aimX, targetY, speed, wy, wx = 0, hi = 0.7) {
  let lo = -0.05;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const c = crossing(sx, sz, aimX, speed, mid, wy, wx);
    if (!c || c.y > targetY) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Shot types. The swipe always sets aim, power and curl; the type reshapes
 * them:
 *  - curl: the classic bender
 *  - knuckle: struck hard with no spin, so it wobbles unpredictably
 *  - driven: low and hard with topspin, skims under a jumping wall
 *  - chip: soft and high with backspin, drops over the wall
 */
export const SHOT_TYPES = {
  curl: { id: 'curl', name: 'Curler', speed: [MIN_SPEED, MAX_SPEED], curl: 1, wx: 0 },
  knuckle: { id: 'knuckle', name: 'Knuckle', speed: [26, 32], curl: 0, wx: 0, knuckle: true },
  driven: { id: 'driven', name: 'Driven', speed: [25, 32], curl: 0.5, wx: -28, maxY: 1.5 },
  chip: { id: 'chip', name: 'Chip', speed: [16, 20.5], curl: 0.4, wx: 30, hi: 0.95 },
};

/** A deterministic 0..1 hash of the launch, for the knuckleball's wobble. */
function hash01(a, b, c) {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Launch velocity and spin for a shot from (sx, sz) aimed at goal-plane
 * point target {x, y}. Wind is deliberately ignored: reading it is the
 * player's job.
 */
export function computeLaunch(sx, sz, target, power, curlIn, type = 'curl') {
  const ST = SHOT_TYPES[type] || SHOT_TYPES.curl;
  const curl = curlIn * ST.curl;
  const speed = lerp(ST.speed[0], ST.speed[1], power);
  const wy = -curl * MAX_SIDESPIN; // +wy curls left (see physics axes)
  const wx = ST.wx; // + is backspin (lift), - is topspin (dip)
  const nominal = type === 'curl' ? NOMINAL_SPEED : (ST.speed[0] + ST.speed[1]) / 2;
  const solveSpeed = lerp(speed, nominal, POWER_HEIGHT_EFFECT);
  const ty = clamp(target.y, BALL_R, ST.maxY || 6);
  const hi = ST.hi || 0.7;

  let aimX = target.x;
  // A driven shot aimed low is a skimmer: struck flat so it stays down and
  // can scuttle under a jumping wall.
  const skim = ST.id === 'driven' && ty < 0.5;
  const solve = (x) => (skim ? 0.015 + ty * 0.04 : solveElevation(sx, sz, x, ty, solveSpeed, wy, wx, hi));
  let elev = solve(aimX);
  if (wy !== 0) {
    const c = crossing(sx, sz, aimX, solveSpeed, elev, wy, wx);
    if (c) {
      aimX += (target.x - c.x) * CURL_COMP;
      elev = solve(aimX);
    }
  }
  const v = velocityTowards(sx, sz, aimX, speed, elev);
  const launch = {
    vx: v.vx, vy: v.vy, vz: v.vz, wx, wy, wz: 0,
    speed, power, curl, type: ST.id, skim, target: { x: target.x, y: ty },
    straightX: sx + (v.hx / v.hz) * -sz, // where a spinless ball would cross
  };
  if (ST.knuckle) {
    // The wobble: a slow lateral sway and a quicker flutter, phased by the strike.
    const h = hash01(target.x, target.y, power);
    launch.knuckle = {
      amp: 3.5 + 2 * hash01(power, target.x, target.y),
      freq: 4.2 + 2 * h,
      phase: h * Math.PI * 2,
    };
  }
  return launch;
}
