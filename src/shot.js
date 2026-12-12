import {
  BALL_R, GOAL_HALF_W, GOAL_H, POST_R, NET_DEPTH, PLAYER_R, WALL_JUMP_V, GRAVITY, POINTS,
} from './constants.js';
import { makeBall, stepBall, groundContact, collideCapsule } from './physics.js';
import { createKeeper, updateKeeper, collideKeeper, keeperPose } from './keeper.js';
import { windAt } from './weather.js';

export function wallJumpY(round, t) {
  if (!round.wall.jump || t === null) return 0;
  const tt = t - round.wall.jumpDelay;
  if (tt <= 0) return 0;
  return Math.max(0, WALL_JUMP_V * tt - 0.5 * GRAVITY * tt * tt);
}

export function createShot(round, launch) {
  const ball = makeBall(round.ball.x, round.ball.z);
  Object.assign(ball, {
    vx: launch.vx, vy: launch.vy, vz: launch.vz,
    wx: launch.wx, wy: launch.wy, wz: launch.wz,
    kn: launch.knuckle || null,
  });
  const keeper = createKeeper(round);
  keeper.chipRead = launch.type === 'chip';
  keeper.knuckled = launch.type === 'knuckle';
  return {
    round,
    launch,
    ball,
    keeper,
    wet: !!round.weather && round.weather.id === 'rain',
    apex: 0,
    t: 0,
    touches: { wall: false, keeper: false, post: false },
    crossed: null, // {x, y, goal}
    caught: false,
    underWall: false,
    wallSign: null,
    outcome: null,
    net: null, // {x, y, z, nx, ny, nz, t0, amp}
    trail: [],
    events: [], // consumed by the game for sound/fx
  };
}

function emit(S, type, data = {}) {
  S.events.push({ type, ...data });
}

function wallSide(S) {
  // Signed distance of the ball past the wall line (positive = past it).
  const P = S.round.wall.players;
  if (!P.length) return null;
  const a = P[0];
  const b = P[P.length - 1];
  const sx = S.round.ball.x;
  const sz = S.round.ball.z;
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  let dx = mx - sx;
  let dz = mz - sz;
  const l = Math.hypot(dx, dz);
  dx /= l;
  dz /= l;
  return (S.ball.x - mx) * dx + (S.ball.z - mz) * dz;
}

function wallLateral(S) {
  const P = S.round.wall.players;
  const a = P[0];
  const b = P[P.length - 1];
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const half = Math.hypot(b.x - a.x, b.z - a.z) / 2 + PLAYER_R;
  let ux = b.x - a.x;
  let uz = b.z - a.z;
  const l = Math.hypot(ux, uz) || 1;
  ux /= l;
  uz /= l;
  return Math.abs((S.ball.x - mx) * ux + (S.ball.z - mz) * uz) <= half;
}

export function stepShot(S, dt) {
  const b = S.ball;
  const R = S.round;
  S.t += dt;

  if (!R.noKeeper) updateKeeper(S.keeper, S.t, b, dt);

  if (S.caught) {
    const p = keeperPose(S.keeper);
    b.x = (p.handL.x + p.handR.x) / 2;
    b.y = (p.handL.y + p.handR.y) / 2;
    b.z = 0.2;
    b.vx = b.vy = b.vz = 0;
    if (!S.outcome) S.outcome = resolve(S);
    return;
  }

  const pz = b.z;
  const px = b.x;
  const py = b.y;
  stepBall(b, dt, windAt(R, S.t + (S.launch.gustT0 || 0)));
  if (b.y > S.apex) S.apex = b.y;
  if (groundContact(b, dt, S.wet) && Math.abs(b.vy) > 1.5) emit(S, 'bounce', { v: b.vy });

  // Defensive wall
  if (R.wall.players.length) {
    const jy = wallJumpY(R, S.t);
    R.wall.players.forEach((p, i) => {
      const hit = collideCapsule(b, p.x, jy + 0.25, p.z, p.x, jy + 1.62, p.z, PLAYER_R, 0.35, 0.7);
      if (hit && hit.speed > 0.5) {
        if (!S.touches.wall) {
          emit(S, 'wall', { v: hit.speed });
          S.wallHit = { i, t: S.t };
        }
        S.touches.wall = true;
        S.touchT = S.t;
      }
    });
    const side = wallSide(S);
    if (S.wallSign !== null && S.wallSign < 0 && side >= 0 && !S.touches.wall) {
      if (R.wall.jump && jy > 0.15 && b.y < jy + 0.2 && wallLateral(S)) S.underWall = true;
    }
    S.wallSign = side;
  }

  // Goalkeeper
  if (!S.crossed && !R.noKeeper) {
    const res = collideKeeper(S.keeper, b);
    if (res) {
      S.touches.keeper = true;
      S.touchT = S.t;
      if (res === 'spill') S.spilled = true;
      emit(S, 'keeper', { kind: res });
      if (res === 'catch') {
        S.caught = true;
        S.outcome = resolve(S);
        return;
      }
    }
  }

  // Woodwork: two posts and the crossbar, all on the goal line.
  const postX = GOAL_HALF_W + POST_R;
  const barY = GOAL_H + POST_R;
  const wood = [
    [-postX, 0, 0, -postX, barY, 0],
    [postX, 0, 0, postX, barY, 0],
    [-postX, barY, 0, postX, barY, 0],
  ];
  for (const w of wood) {
    const hit = collideCapsule(b, ...w, POST_R, 0.62, 0.85);
    if (hit && hit.speed > 0.5) {
      S.touches.post = true;
      emit(S, 'post', { v: hit.speed });
    }
  }

  // Crossing the goal line (the whole ball must be over it).
  if (!S.crossed && pz > -BALL_R && b.z <= -BALL_R) {
    const u = (pz + BALL_R) / Math.max(1e-6, pz - b.z);
    const cx = px + (b.x - px) * u;
    const cy = py + (b.y - py) * u;
    const goal = Math.abs(cx) < GOAL_HALF_W && cy < GOAL_H;
    S.crossed = { x: cx, y: cy, goal, t: S.t };
    emit(S, goal ? 'goal' : 'miss', { x: cx, y: cy });
  }

  // Net: inside the goal the ball is trapped by the back, sides and roof.
  if (S.crossed && S.crossed.goal) {
    netConstraint(S, b, 'z', -NET_DEPTH + BALL_R, -1, 0, 0, 1);
    netConstraint(S, b, 'x', -GOAL_HALF_W + BALL_R, -1, 1, 0, 0);
    netConstraint(S, b, 'x', GOAL_HALF_W - BALL_R, 1, -1, 0, 0);
    netConstraint(S, b, 'y', GOAL_H - BALL_R, 1, 0, -1, 0);
  } else if (S.crossed && b.z < 0 && b.z > -NET_DEPTH && b.y < GOAL_H) {
    // Outside of the side netting.
    const outer = GOAL_HALF_W + BALL_R + 0.02;
    if (Math.abs(b.x) < outer && Math.abs(px) >= outer - 0.01) {
      const s = Math.sign(b.x);
      netConstraint(S, b, 'x', s * outer, -s, s, 0, 0);
      S.sideNet = true;
    }
  }

  if (S.t % 0.016 < dt) {
    S.trail.push({ x: b.x, y: b.y, z: b.z });
    if (S.trail.length > 40) S.trail.shift();
  }

  if (!S.outcome) S.outcome = resolve(S);
}

/** Keep the ball on one side of a net plane, soaking up its speed. */
function netConstraint(S, b, axis, limit, dir, nx, ny, nz) {
  // dir: +1 means the ball must stay below limit, -1 above it.
  const v = b[axis];
  if (dir > 0 ? v <= limit : v >= limit) return;
  b[axis] = limit;
  const vk = `v${axis}`;
  const speed = Math.abs(b[vk]);
  b[vk] *= -0.12;
  b.vx *= 0.55;
  b.vy *= 0.55;
  b.vz *= axis === 'z' ? 1 : 0.55;
  if (speed > 2) {
    S.net = { x: b.x, y: b.y, z: b.z, nx: -nx, ny: -ny, nz: -nz, t0: S.t, amp: Math.min(0.6, speed * 0.025) };
    emit(S, 'net', { v: speed });
  }
}

function resolve(S) {
  const b = S.ball;
  const R = S.round;
  if (S.crossed && S.crossed.goal) return scoreGoal(S);
  if (S.caught) return { kind: 'SAVED', label: 'CAUGHT!', pts: 0, bonuses: [] };
  if (S.crossed) {
    if (S.touches.keeper) return { kind: 'SAVED', label: 'TIPPED WIDE!', pts: 0, bonuses: [] };
    if (S.touches.post) return { kind: 'WOODWORK', label: 'OFF THE WOODWORK', pts: POINTS.WOODWORK, bonuses: [] };
    const over = S.crossed.y >= GOAL_H;
    const label = over ? 'OVER THE BAR' : 'WIDE';
    return { kind: 'MISS', label, pts: 0, bonuses: [], near: nearMiss(S.crossed) };
  }
  const stopped = (b.y <= BALL_R + 0.001 && Math.hypot(b.vx, b.vz) < 1.2)
    // Knocked back away from goal by the wall or keeper: no need to wait.
    || (S.touchT !== undefined && b.vz > 0 && S.t - S.touchT > 0.45);
  const gone = b.z > R.ball.z + 3 || Math.abs(b.x) > 40 || S.t > 4;
  if (!stopped && !gone) return null;
  if (S.touches.keeper) return { kind: 'SAVED', label: 'SAVED!', pts: 0, bonuses: [] };
  if (S.touches.wall) return { kind: 'BLOCKED', label: 'BLOCKED BY THE WALL', pts: 0, bonuses: [] };
  if (S.touches.post) return { kind: 'WOODWORK', label: 'OFF THE WOODWORK', pts: POINTS.WOODWORK, bonuses: [] };
  return { kind: 'MISS', label: 'FELL SHORT', pts: 0, bonuses: [] };
}

function nearMiss(c) {
  const dx = Math.abs(c.x) - GOAL_HALF_W;
  const dy = c.y - GOAL_H;
  return (dx > 0 && dx < 0.6 && c.y < GOAL_H + 0.4) || (dy > 0 && dy < 0.5 && Math.abs(c.x) < GOAL_HALF_W + 0.4);
}

function scoreGoal(S) {
  const c = S.crossed;
  const bonuses = [];
  if (c.y >= 1.6 && Math.abs(c.x) >= 2.5) bonuses.push('TOP BINS');
  if (S.underWall) bonuses.push('UNDER THE WALL');
  if (S.touches.post) bonuses.push('OFF THE POST');
  if (Math.abs(c.x - S.launch.straightX) > 3 && !S.touches.wall && !S.touches.keeper) bonuses.push('BANANA');
  if (S.launch.speed >= 29 && S.launch.type !== 'knuckle') bonuses.push('ROCKET');
  if (S.launch.type === 'knuckle' && !S.touches.wall) bonuses.push('KNUCKLEBALL');
  if (S.launch.type === 'driven' && c.y < 0.8) bonuses.push('LOW DRIVE');
  if (S.launch.type === 'chip' && S.round.wall.players.length && S.apex > 3.2) bonuses.push('CHIPPED');
  const lead = bonuses[0];
  const wx = S.round.weather && S.round.weather.id;
  if (wx && wx !== 'clear') bonuses.push('ALL WEATHER');
  const pts = POINTS.GOAL + bonuses.reduce((s, k) => s + POINTS.bonus[k], 0);
  const label = S.spilled ? 'SPILLED IT!' : S.touches.keeper ? 'GOAL! OFF THE KEEPER' : lead ? `${lead}!` : 'GOAL!';
  return { kind: 'GOAL', label, pts, bonuses, top: bonuses.includes('TOP BINS') };
}

/** Rough check used for slow-motion: is the ball about to do something dramatic? */
export function isDramatic(S) {
  const b = S.ball;
  if (S.outcome || b.vz >= 0) return false;
  const tToLine = b.z / -b.vz;
  if (tToLine > 0.22 || tToLine < 0) return false;
  const fx = b.x + b.vx * tToLine;
  const fy = b.y + b.vy * tToLine;
  return Math.abs(fx) < GOAL_HALF_W + 0.8 && fy < GOAL_H + 0.8;
}
