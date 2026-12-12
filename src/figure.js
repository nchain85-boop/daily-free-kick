// Jointed figures for the keeper, the wall and the kicker. A pose is a set of
// joint positions in body space (metres, origin at the pelvis, y up). Joints
// may carry a third value: depth along the way the body faces (used by the
// kicker, whose legs swing toward goal). Poses are blended, rolled by the body
// angle and placed in the world.

import { project } from './camera.js';

const J = ['chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'hL', 'hR', 'hipL', 'hipR', 'knL', 'knR', 'ftL', 'ftR'];

const P = (o) => {
  const base = {
    chest: [0, 0.32], neck: [0, 0.6], head: [0, 0.76],
    shL: [-0.2, 0.55], shR: [0.2, 0.55],
    hipL: [-0.1, -0.02], hipR: [0.1, -0.02],
  };
  return { ...base, ...o };
};

export const POSES = {
  // Keeper
  ready: P({
    elL: [-0.36, 0.34], elR: [0.36, 0.34], hL: [-0.5, 0.2], hR: [0.5, 0.2],
    knL: [-0.24, -0.48], knR: [0.24, -0.48], ftL: [-0.3, -0.94], ftR: [0.3, -0.94],
  }),
  set: P({
    chest: [0, 0.3], neck: [0, 0.55], head: [0, 0.7], shL: [-0.2, 0.5], shR: [0.2, 0.5],
    elL: [-0.36, 0.22], elR: [0.36, 0.22], hL: [-0.44, 0.02], hR: [0.44, 0.02],
    knL: [-0.32, -0.4], knR: [0.32, -0.4], ftL: [-0.36, -0.84], ftR: [0.36, -0.84],
  }),
  // Diving to the right (mirrored for left). Arms stretched past the head.
  dive: P({
    elL: [-0.13, 0.92], elR: [0.13, 0.92], hL: [-0.12, 1.22], hR: [0.12, 1.22],
    knL: [-0.12, -0.46], knR: [0.24, -0.4], ftL: [-0.16, -0.94], ftR: [0.1, -0.82],
  }),
  block: P({
    elL: [-0.42, 0.72], elR: [0.42, 0.72], hL: [-0.52, 1.0], hR: [0.52, 1.0],
    knL: [-0.22, -0.48], knR: [0.22, -0.48], ftL: [-0.3, -0.94], ftR: [0.3, -0.94],
  }),
  cheer: P({
    elL: [-0.34, 0.86], elR: [0.34, 0.86], hL: [-0.3, 1.18], hR: [0.3, 1.18],
    knL: [-0.14, -0.48], knR: [0.14, -0.48], ftL: [-0.16, -0.95], ftR: [0.16, -0.95],
  }),
  slump: P({
    chest: [0, 0.28], neck: [0, 0.5], head: [0, 0.64], shL: [-0.2, 0.46], shR: [0.2, 0.46],
    elL: [-0.34, 0.66], elR: [0.34, 0.66], hL: [-0.1, 0.78], hR: [0.1, 0.78],
    knL: [-0.26, -0.5], knR: [0.26, -0.5], ftL: [-0.3, -0.52], ftR: [0.3, -0.52],
  }),
  point: P({
    elL: [-0.36, 0.34], elR: [0.5, 0.58], hL: [-0.5, 0.2], hR: [0.8, 0.62],
    knL: [-0.24, -0.48], knR: [0.24, -0.48], ftL: [-0.3, -0.94], ftR: [0.3, -0.94],
  }),
  // Wall players
  cover: P({
    elL: [-0.24, 0.18], elR: [0.24, 0.18], hL: [0.05, -0.1], hR: [-0.05, -0.1],
    knL: [-0.12, -0.48], knR: [0.12, -0.48], ftL: [-0.13, -0.95], ftR: [0.13, -0.95],
  }),
  tuck: P({
    elL: [-0.24, 0.2], elR: [0.24, 0.2], hL: [0.05, -0.06], hR: [-0.05, -0.06],
    knL: [-0.16, -0.36], knR: [0.16, -0.36], ftL: [-0.12, -0.72], ftR: [0.12, -0.72],
  }),
  flinch: P({
    head: [0.04, 0.72], elL: [-0.3, 0.5], elR: [0.3, 0.5], hL: [-0.08, 0.72], hR: [0.08, 0.72],
    knL: [-0.14, -0.48], knR: [0.14, -0.48], ftL: [-0.16, -0.95], ftR: [0.16, -0.95],
  }),
};

export function blend(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const o = {};
  for (const k of J) {
    const az = a[k][2] || 0;
    o[k] = [a[k][0] + (b[k][0] - a[k][0]) * t, a[k][1] + (b[k][1] - a[k][1]) * t, az + ((b[k][2] || 0) - az) * t];
  }
  return o;
}

export function mirror(p) {
  const o = {};
  for (const k of J) {
    const src = k.endsWith('L') ? `${k.slice(0, -1)}R` : k.endsWith('R') ? `${k.slice(0, -1)}L` : k;
    o[k] = [-p[src][0], p[src][1], p[src][2] || 0];
  }
  return o;
}

/** Offset joints (e.g. stepping feet). */
export function nudge(p, deltas) {
  const o = { ...p };
  for (const [k, d] of Object.entries(deltas)) o[k] = [p[k][0] + d[0], p[k][1] + d[1], (p[k][2] || 0) + (d[2] || 0)];
  return o;
}

/**
 * Draw a figure. pose: joints in body space; at: {x, y, z} pelvis world
 * position, optionally with a facing direction (fx, fz) for figures seen from
 * behind; theta: body roll (+ leans the head toward +x).
 * look.back draws the figure from behind (number on the back, no face).
 */
export function drawFigure(ctx, cam, pose, at, theta, look) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const pelvis = project(cam, at.x, at.y, at.z);
  if (!pelvis) return;
  // Body axes on the ground: right = (rx, rz), forward = (fx, fz).
  const fx = at.fx ?? 0;
  const fz = at.fz ?? 0;
  const rx = at.fx === undefined ? 1 : -fz;
  const rz = at.fx === undefined ? 0 : fx;
  const S = {};
  for (const k of J) {
    const [lx, ly, lz = 0] = pose[k];
    const bx = lx * c + ly * s;
    const wy = at.y - lx * s + ly * c;
    const wx = at.x + bx * rx + lz * fx;
    const wz = at.z + bx * rz + lz * fz;
    const p = project(cam, wx, Math.max(wy, 0.02), wz);
    if (!p) return;
    S[k] = p;
  }
  S.pelvis = pelvis;
  const sc = pelvis.s;
  const line = (a, b, w, col) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.2, w * sc);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const path = (pts, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  };
  const mid = (a, b, t = 0.5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Legs: thigh in shorts colour near the hip, skin knee, socks, boots.
  for (const side of ['L', 'R']) {
    const hip = S[`hip${side}`];
    const kn = S[`kn${side}`];
    const ft = S[`ft${side}`];
    line(hip, kn, 0.15, look.skin);
    line(mid(kn, ft, 0.25), ft, 0.12, look.socks);
    line(hip, mid(hip, kn, 0.45), 0.17, look.shorts);
    const boot = { x: ft.x + (side === 'L' ? -1 : 1) * 0.04 * sc, y: ft.y };
    line(ft, boot, 0.12, look.boots);
  }
  // Shorts
  path([S.hipL, S.hipR, mid(S.hipR, S.knR, 0.32), mid(S.hipL, S.knL, 0.32)], look.shorts);
  // Torso (shirt), a little wider at the shoulders
  const shW = 0.06 * sc;
  const dx = S.shR.x - S.shL.x;
  const dy = S.shR.y - S.shL.y;
  const dl = Math.hypot(dx, dy) || 1;
  const ux = (dx / dl) * shW;
  const uy = (dy / dl) * shW;
  path([
    { x: S.shL.x - ux, y: S.shL.y - uy },
    { x: S.shR.x + ux, y: S.shR.y + uy },
    { x: S.hipR.x + ux * 0.6, y: S.hipR.y + uy * 0.6 },
    { x: S.hipL.x - ux * 0.6, y: S.hipL.y - uy * 0.6 },
  ], look.shirt);
  if (look.number) {
    ctx.fillStyle = look.trim;
    ctx.font = `800 ${Math.max(6, (look.back ? 0.26 : 0.2) * sc)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const c2 = look.back ? mid(S.chest, S.neck, 0.05) : mid(S.chest, S.neck, 0.15);
    ctx.save();
    ctx.translate(c2.x, c2.y);
    ctx.rotate(theta);
    ctx.fillText(look.number, 0, 0);
    ctx.restore();
  }
  // Arms: sleeve, skin forearm, glove/hand
  for (const side of ['L', 'R']) {
    const sh = S[`sh${side}`];
    const el = S[`el${side}`];
    const h = S[`h${side}`];
    line(sh, el, 0.11, look.sleeve);
    line(el, h, 0.09, look.arm);
    ctx.fillStyle = look.hand;
    ctx.beginPath();
    ctx.arc(h.x, h.y, Math.max(1.5, look.handR * sc), 0, Math.PI * 2);
    ctx.fill();
  }
  // Neck and head
  line(S.neck, mid(S.neck, S.head, 0.4), 0.09, look.skin);
  const r = Math.max(2, 0.115 * sc);
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(S.head.x, S.head.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  if (look.back) {
    // From behind: the back of the head is mostly hair, with the neck below.
    ctx.arc(S.head.x, S.head.y, r * 1.02, Math.PI * 0.85 + theta, Math.PI * 0.15 + theta);
  } else {
    ctx.arc(S.head.x, S.head.y, r * 1.02, Math.PI + 0.25 + theta, -0.25 + theta);
  }
  ctx.closePath();
  ctx.fill();
}
