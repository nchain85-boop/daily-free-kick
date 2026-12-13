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
  // Push-off and mid-flight frames of the dive (to the right): the bottom leg
  // drives, the top knee tucks, the arms lead.
  push: P({
    chest: [0, 0.3], neck: [0, 0.56], head: [0, 0.72], shL: [-0.2, 0.5], shR: [0.2, 0.5],
    elL: [-0.3, 0.62], elR: [0.36, 0.5], hL: [-0.18, 0.86], hR: [0.44, 0.74],
    knL: [-0.3, -0.36], knR: [0.2, -0.46], ftL: [-0.34, -0.8], ftR: [0.26, -0.92],
  }),
  diveMid: P({
    elL: [-0.16, 0.9], elR: [0.18, 0.86], hL: [-0.08, 1.2], hR: [0.22, 1.12],
    knL: [-0.32, -0.26], knR: [0.08, -0.5], ftL: [-0.24, -0.7], ftR: [0.12, -0.98],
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
  const mid = (a, b, t = 0.5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  // Build the figure as a list of shapes, then draw it twice: a dark outline
  // pass (slightly fatter) and the coloured pass with simple shading. Light
  // comes from the upper left.
  const ops = [];
  const limb = (a, b, w0, w1, col, shade = true) => ops.push({ k: 'limb', a, b, w0: Math.max(0.7, (w0 * sc) / 2), w1: Math.max(0.6, (w1 * sc) / 2), col, shade });
  const poly = (pts, col, grad) => ops.push({ k: 'poly', pts, col, grad });
  const circle = (c, r, col) => ops.push({ k: 'circ', c, r, col });

  // Legs: thigh in shorts colour near the hip, skin knee, socks, boots.
  for (const side of ['L', 'R']) {
    const hip = S[`hip${side}`];
    const kn = S[`kn${side}`];
    const ft = S[`ft${side}`];
    limb(hip, kn, 0.16, 0.12, look.skin);
    limb(kn, ft, 0.12, 0.085, look.skin);
    limb(mid(kn, ft, 0.22), ft, 0.125, 0.09, look.socks);
    const boot = { x: ft.x + (side === 'L' ? -1 : 1) * 0.05 * sc, y: ft.y + 0.01 * sc };
    limb(ft, boot, 0.11, 0.09, look.boots, false);
    limb(hip, mid(hip, kn, 0.4), 0.19, 0.17, look.shorts);
  }
  // Shorts: a little flared at the hem.
  const hemL = mid(S.hipL, S.knL, 0.36);
  const hemR = mid(S.hipR, S.knR, 0.36);
  const hx = (hemR.x - hemL.x) * 0.12;
  const hy = (hemR.y - hemL.y) * 0.12;
  poly([S.hipL, S.hipR, { x: hemR.x + hx, y: hemR.y + hy }, { x: hemL.x - hx, y: hemL.y - hy }], look.shorts, true);
  // Torso (shirt): shoulders wider than the waist, rounded at the top.
  const shW = 0.07 * sc;
  const dx = S.shR.x - S.shL.x;
  const dy = S.shR.y - S.shL.y;
  const dl = Math.hypot(dx, dy) || 1;
  const ux = (dx / dl) * shW;
  const uy = (dy / dl) * shW;
  const wL = { x: S.hipL.x - ux * 0.55, y: S.hipL.y - uy * 0.55 };
  const wR = { x: S.hipR.x + ux * 0.55, y: S.hipR.y + uy * 0.55 };
  const sL = { x: S.shL.x - ux, y: S.shL.y - uy };
  const sR = { x: S.shR.x + ux, y: S.shR.y + uy };
  const waistL = mid(sL, wL, 0.62);
  const waistR = mid(sR, wR, 0.62);
  const nk = mid(S.shL, S.shR);
  const up = { x: (nk.x - S.chest.x) * 0.12, y: (nk.y - S.chest.y) * 0.12 };
  poly([
    sL,
    { x: mid(sL, nk).x + up.x, y: mid(sL, nk).y + up.y },
    { x: mid(sR, nk).x + up.x, y: mid(sR, nk).y + up.y },
    sR,
    { x: waistR.x - ux * 0.12, y: waistR.y - uy * 0.12 },
    wR, wL,
    { x: waistL.x + ux * 0.12, y: waistL.y + uy * 0.12 },
  ], look.shirt, true);
  const torsoAt = ops.length;
  // Arms: sleeve, skin forearm, glove/hand
  const arms = [];
  for (const side of ['L', 'R']) {
    const sh = S[`sh${side}`];
    const el = S[`el${side}`];
    const h = S[`h${side}`];
    arms.push(() => {
      limb(sh, el, 0.12, 0.1, look.sleeve);
      limb(el, h, 0.095, 0.075, look.arm);
      circle(h, Math.max(1.5, look.handR * sc), look.hand);
    });
  }
  arms.forEach((f) => f());
  // Neck and head
  limb(S.neck, mid(S.neck, S.head, 0.5), 0.085, 0.08, look.skin, false);
  const r = Math.max(2, 0.108 * sc);
  circle(S.head, r, look.skin);

  const O = Math.max(0.8, 0.02 * sc);
  const ink = 'rgba(6, 10, 18, 0.55)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const limbPath = (o, grow) => {
    const ax = o.b.x - o.a.x;
    const ay = o.b.y - o.a.y;
    const l = Math.hypot(ax, ay) || 1;
    const nx = -ay / l;
    const ny = ax / l;
    const w0 = o.w0 + grow;
    const w1 = o.w1 + grow;
    const ang = Math.atan2(ny, nx);
    ctx.beginPath();
    ctx.moveTo(o.a.x + nx * w0, o.a.y + ny * w0);
    ctx.lineTo(o.b.x + nx * w1, o.b.y + ny * w1);
    ctx.arc(o.b.x, o.b.y, w1, ang, ang + Math.PI, true);
    ctx.lineTo(o.a.x - nx * w0, o.a.y - ny * w0);
    ctx.arc(o.a.x, o.a.y, w0, ang + Math.PI, ang, true);
    ctx.closePath();
    return { nx, ny };
  };
  const polyPath = (pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  };
  // Outline pass
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = O * 2;
  for (const o of ops) {
    if (o.k === 'limb') {
      limbPath(o, O);
      ctx.fill();
    } else if (o.k === 'poly') {
      polyPath(o.pts);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(o.c.x, o.c.y, o.r + O, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Colour pass
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o.k === 'limb') {
      const { nx, ny } = limbPath(o, 0);
      ctx.fillStyle = o.col;
      ctx.fill();
      if (o.shade) {
        // A soft shadow on the side away from the light.
        const sgn = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1;
        const lx = nx * sgn;
        const ly = ny * sgn;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.13)';
        ctx.lineWidth = Math.max(0.6, Math.min(o.w0, o.w1) * 0.8);
        ctx.beginPath();
        ctx.moveTo(o.a.x - lx * o.w0 * 0.5, o.a.y - ly * o.w0 * 0.5);
        ctx.lineTo(o.b.x - lx * o.w1 * 0.5, o.b.y - ly * o.w1 * 0.5);
        ctx.stroke();
      }
    } else if (o.k === 'poly') {
      polyPath(o.pts);
      if (o.grad) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of o.pts) {
          x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
          y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
        }
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, shadeHex(o.col, 0.14));
        g.addColorStop(0.55, o.col);
        g.addColorStop(1, shadeHex(o.col, -0.24));
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = o.col;
      }
      ctx.fill();
    } else {
      const g = ctx.createRadialGradient(o.c.x - o.r * 0.35, o.c.y - o.r * 0.4, o.r * 0.1, o.c.x, o.c.y, o.r);
      g.addColorStop(0, shadeHex(o.col, 0.14));
      g.addColorStop(1, shadeHex(o.col, -0.16));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(o.c.x, o.c.y, o.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (i === torsoAt - 1) drawShirtDetail();
  }

  function drawShirtDetail() {
    // Collar in the trim colour and the number.
    ctx.strokeStyle = look.trim;
    ctx.lineWidth = Math.max(0.8, 0.025 * sc);
    ctx.beginPath();
    if (look.back) {
      const a = mid(S.shL, nk, 0.55);
      const b = mid(S.shR, nk, 0.55);
      ctx.moveTo(a.x + up.x * 0.8, a.y + up.y * 0.8);
      ctx.lineTo(b.x + up.x * 0.8, b.y + up.y * 0.8);
    } else {
      const a = mid(S.shL, nk, 0.6);
      const b = mid(S.shR, nk, 0.6);
      const v = mid(nk, S.chest, 0.28);
      ctx.moveTo(a.x + up.x, a.y + up.y);
      ctx.lineTo(v.x, v.y);
      ctx.lineTo(b.x + up.x, b.y + up.y);
    }
    ctx.stroke();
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
  }

  // Hair, with a small sheen.
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  if (look.back) {
    // From behind: the back of the head is mostly hair, with the neck below.
    ctx.arc(S.head.x, S.head.y, r * 1.03, Math.PI * 0.85 + theta, Math.PI * 0.15 + theta);
  } else {
    ctx.arc(S.head.x, S.head.y, r * 1.03, Math.PI + 0.25 + theta, -0.25 + theta);
  }
  ctx.closePath();
  ctx.fill();
  if (r > 4) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = Math.max(0.6, r * 0.14);
    ctx.beginPath();
    ctx.arc(S.head.x, S.head.y, r * 0.72, Math.PI * 1.15 + theta, Math.PI * 1.4 + theta);
    ctx.stroke();
  }
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
function shadeHex(hex, amt) {
  if (hex[0] !== '#' || hex.length !== 7) return hex;
  const n = parseInt(hex.slice(1), 16);
  const t = amt > 0 ? 255 : 0;
  const a = Math.abs(amt);
  const ch = (v) => Math.round(v + (t - v) * a);
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}
