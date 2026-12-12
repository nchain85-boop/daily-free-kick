import {
  BALL_R, GRAVITY, DRAG_K, MAGNUS_K, SPIN_DECAY, SIM_DT,
} from './constants.js';

const NO_WIND = { x: 0, z: 0 };

export function makeBall(x, z) {
  return { x, y: BALL_R, z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rot: 0 };
}

/**
 * Gravity, quadratic drag (relative to the wind) and Magnus lift. A
 * knuckleball (b.kn) also sways and flutters while it is fast; predictions
 * (flyToPlane) leave that out, which is what fools the keeper.
 */
export function stepBall(b, dt, wind = NO_WIND, spin = true, wobble = true) {
  const rvx = b.vx - wind.x;
  const rvy = b.vy;
  const rvz = b.vz - wind.z;
  const sp = Math.hypot(rvx, rvy, rvz);
  let ax = -DRAG_K * sp * rvx;
  let ay = -DRAG_K * sp * rvy - GRAVITY;
  let az = -DRAG_K * sp * rvz;
  if (spin) {
    ax += MAGNUS_K * (b.wy * rvz - b.wz * rvy);
    ay += MAGNUS_K * (b.wz * rvx - b.wx * rvz);
    az += MAGNUS_K * (b.wx * rvy - b.wy * rvx);
  }
  if (b.kn) {
    b.age = (b.age || 0) + dt;
    if (wobble) {
      const k = b.kn;
      const fade = Math.max(0, Math.min(1, (sp - 12) / 12));
      const a = k.amp * fade;
      ax += a * Math.sin(k.freq * b.age + k.phase);
      ay += a * 0.55 * Math.sin(k.freq * 1.9 * b.age + k.phase * 1.7);
    }
  }
  b.vx += ax * dt;
  b.vy += ay * dt;
  b.vz += az * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  const d = Math.exp(-SPIN_DECAY * dt);
  b.wx *= d;
  b.wy *= d;
  b.wz *= d;
  b.rot += (Math.hypot(b.vx, b.vz) / BALL_R) * dt * 0.08 + b.wy * dt * 0.05;
}

/**
 * Bounce and roll on the turf. Returns true on a bounce. On a wet pitch the
 * ball skids: a lower bounce that keeps most of its pace.
 */
export function groundContact(b, dt, wet = false) {
  if (b.y > BALL_R) return false;
  b.y = BALL_R;
  let bounced = false;
  if (b.vy < -0.6) {
    b.kn = null;
    const keep = wet ? 0.94 : 0.82;
    b.vy = -b.vy * (wet ? 0.36 : 0.5);
    b.vx *= keep;
    b.vz *= keep;
    b.wx *= 0.5;
    b.wy *= 0.5;
    b.wz *= 0.5;
    bounced = true;
  } else {
    b.vy = 0;
    const f = Math.exp(-(wet ? 0.45 : 0.9) * dt);
    b.vx *= f;
    b.vz *= f;
  }
  return bounced;
}

/**
 * Sphere (the ball) against a capsule from A to B. Pushes the ball out and
 * reflects its velocity. Returns contact info or null.
 */
export function collideCapsule(b, ax, ay, az, bx, by, bz, radius, restitution = 0.5, friction = 0.8) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const len2 = abx * abx + aby * aby + abz * abz;
  let t = len2 > 0 ? ((b.x - ax) * abx + (b.y - ay) * aby + (b.z - az) * abz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  let dx = b.x - cx;
  let dy = b.y - cy;
  let dz = b.z - cz;
  const dist = Math.hypot(dx, dy, dz);
  const minD = radius + BALL_R;
  if (dist >= minD) return null;
  if (dist < 1e-6) {
    dx = 0; dy = 0; dz = 1;
  } else {
    dx /= dist; dy /= dist; dz /= dist;
  }
  b.x = cx + dx * minD;
  b.y = cy + dy * minD;
  b.z = cz + dz * minD;
  b.kn = null; // any touch kills the knuckle
  const vn = b.vx * dx + b.vy * dy + b.vz * dz;
  if (vn >= 0) return { nx: dx, ny: dy, nz: dz, speed: 0, t };
  const tx = b.vx - vn * dx;
  const ty = b.vy - vn * dy;
  const tz = b.vz - vn * dz;
  b.vx = tx * friction - vn * restitution * dx;
  b.vy = ty * friction - vn * restitution * dy;
  b.vz = tz * friction - vn * restitution * dz;
  b.wx *= 0.4;
  b.wy *= 0.4;
  b.wz *= 0.4;
  return { nx: dx, ny: dy, nz: dz, speed: -vn, t };
}

/**
 * Fly a copy of the ball (no collisions) until it reaches plane z = zPlane.
 * Returns the crossing point or null if it never gets there.
 */
export function flyToPlane(start, zPlane, { wind = NO_WIND, spin = true, maxT = 3 } = {}) {
  const b = { ...start };
  let t = 0;
  while (t < maxT) {
    const pz = b.z;
    const px = b.x;
    const py = b.y;
    stepBall(b, SIM_DT * 2, wind, spin, false);
    t += SIM_DT * 2;
    if (b.z <= zPlane) {
      const u = (pz - zPlane) / Math.max(1e-6, pz - b.z);
      return { x: px + (b.x - px) * u, y: py + (b.y - py) * u, t };
    }
    if (b.vz >= 0) return null;
  }
  return null;
}
