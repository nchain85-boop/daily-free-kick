import { toCam, camToScreen, project, horizonY } from './camera.js';
import {
  BALL_R, GOAL_HALF_W, GOAL_H, POST_R, NET_DEPTH, KEEPER_Z, PLAYER_R,
} from './constants.js';
import { keeperFigure } from './keeper.js';
import { wallJumpY } from './shot.js';
import { POSES, blend, drawFigure } from './figure.js';
import { mulberry32 } from './rng.js';
import { KICKER_POSES } from './kicker.js';

const NEAR = 0.25;

export const THEMES = {
  night: {
    sky: ['#050d14', '#0d2231', '#183a4b'], ground: ['#0f3d22', '#1d6b37'],
    stand: '#08131b', track: '#0c2a1a', screenLights: true, towerGlow: true, tint: null, snow: false,
  },
  dusk: {
    sky: ['#1e1b4b', '#9a3412', '#fdba74'], ground: ['#2c4a1c', '#477f33'],
    stand: '#1c1412', track: '#2b2416', screenLights: false, towerGlow: false, tint: 'rgba(251, 146, 60, 0.09)', snow: false,
  },
  day: {
    sky: ['#2563eb', '#60a5fa', '#dbeafe'], ground: ['#2f7d3a', '#43a04c'],
    stand: '#1e293b', track: '#365314', screenLights: false, towerGlow: false, tint: 'rgba(255, 255, 255, 0.04)', snow: false,
  },
  snow: {
    sky: ['#0b1220', '#1e293b', '#475569'], ground: ['#36553f', '#5f8a6c'],
    stand: '#0f172a', track: '#cbd5e1', screenLights: true, towerGlow: true, tint: 'rgba(226, 232, 240, 0.06)', snow: true,
  },
};
let T = THEMES.night;

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function mixHex(a, b, t) {
  const p = parseInt(a.slice(1), 16);
  const q = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((p >> sh) & 255) + ((((q >> sh) & 255) - ((p >> sh) & 255)) * t));
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

// ---------- clipping helpers (camera space, near plane) ----------
function clipPoly(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ain = a[2] >= NEAR;
    const bin = b[2] >= NEAR;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
    }
  }
  return out;
}

function pathPoly(ctx, cam, world) {
  const c = clipPoly(world.map((p) => toCam(cam, p[0], p[1], p[2])));
  if (c.length < 3) return false;
  ctx.beginPath();
  c.forEach((p, i) => {
    const s = camToScreen(cam, p);
    if (i) ctx.lineTo(s.x, s.y);
    else ctx.moveTo(s.x, s.y);
  });
  ctx.closePath();
  return true;
}

function fillPoly(ctx, cam, world, style) {
  if (!pathPoly(ctx, cam, world)) return;
  ctx.fillStyle = style;
  ctx.fill();
}

/** World-space line with perspective-correct width (metres). */
function worldLine(ctx, cam, a, b, widthM, style, segs = 6) {
  ctx.strokeStyle = style;
  ctx.lineCap = 'round';
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    let p = toCam(cam, a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0, a[2] + (b[2] - a[2]) * t0);
    let q = toCam(cam, a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1, a[2] + (b[2] - a[2]) * t1);
    if (p[2] < NEAR && q[2] < NEAR) continue;
    if (p[2] < NEAR || q[2] < NEAR) {
      const t = (NEAR - p[2]) / (q[2] - p[2]);
      const m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, NEAR];
      if (p[2] < NEAR) p = m;
      else q = m;
    }
    const sp = camToScreen(cam, p);
    const sq = camToScreen(cam, q);
    ctx.lineWidth = Math.max(1, widthM * (sp.s + sq.s) * 0.5);
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sq.x, sq.y);
    ctx.stroke();
  }
}

function polyline(ctx, cam, pts, style, width = 1) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  let pen = false;
  for (const p of pts) {
    const s = project(cam, p[0], p[1], p[2]);
    if (!s) {
      pen = false;
      continue;
    }
    if (pen) ctx.lineTo(s.x, s.y);
    else ctx.moveTo(s.x, s.y);
    pen = true;
  }
  ctx.stroke();
}

// ---------- static textures ----------
let crowdTex = null;
let boardTex = null;

function makeCrowd() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 384;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, '#08131b');
  grad.addColorStop(1, '#122634');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2048, 384);
  const rng = mulberry32(7);
  const cols = ['#cbd5e1', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#e2e8f0', '#475569', '#334155'];
  for (let row = 0; row < 30; row++) {
    const y = 10 + row * 12.5;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(0, y + 4, 2048, 2);
    for (let x = 2; x < 2048; x += 4.5 + rng() * 3) {
      g.globalAlpha = 0.25 + rng() * 0.45;
      g.fillStyle = cols[Math.floor(rng() * cols.length)];
      g.fillRect(x, y - 3 + rng() * 2, 3, 5);
    }
  }
  g.globalAlpha = 1;
  return c;
}

function makeBoard() {
  // One LED panel run. Tiled along each board so the lettering keeps its shape.
  const W = 1024;
  const H = 96;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a3328');
  bg.addColorStop(0.5, '#04241c');
  bg.addColorStop(1, '#021612');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.font = '800 52px system-ui, -apple-system, "Segoe UI", sans-serif';
  g.textBaseline = 'middle';
  const words = ['DAILY FREE KICK', '•', 'TOP BINS', '•', 'BEND IT', '•'];
  const gap = 36;
  const widths = words.map((w) => g.measureText(w).width);
  const total = widths.reduce((s, w) => s + w + gap, 0);
  const sx = W / total; // squeeze one full run into the tile so it repeats seamlessly
  let x = gap / 2;
  words.forEach((w, i) => {
    const col = w === '•' ? '#fbbf24' : i === 0 ? '#38f29d' : '#e8f0f7';
    g.save();
    g.translate(x * sx, H / 2 + 2);
    g.scale(sx, 1);
    g.shadowColor = col;
    g.shadowBlur = 14;
    g.fillStyle = col;
    g.fillText(w, 0, 0);
    g.shadowBlur = 0;
    g.fillText(w, 0, 0);
    g.restore();
    x += widths[i] + gap;
  });
  // LED pixel grid and panel seams.
  g.fillStyle = 'rgba(0, 0, 0, 0.28)';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  for (let px = 0; px < W; px += 4) g.fillRect(px, 0, 1, H);
  g.fillStyle = 'rgba(0, 0, 0, 0.55)';
  for (let px = 0; px < W; px += 128) g.fillRect(px, 0, 2, H);
  // Top highlight and bottom lip.
  g.fillStyle = 'rgba(255, 255, 255, 0.14)';
  g.fillRect(0, 0, W, 3);
  g.fillStyle = 'rgba(0, 0, 0, 0.6)';
  g.fillRect(0, H - 5, W, 5);
  return c;
}

/** Texture on a vertical plane from (ax, az) to (bx, bz), drawn in strips. */
function texturedPlane(ctx, cam, tex, ax, az, bx, bz, y0, y1, strips, u0 = 0, u1 = 1, v0 = 0, v1 = 1, reps = 1) {
  for (let i = 0; i < strips; i++) {
    const t0 = i / strips;
    const t1 = (i + 1) / strips;
    const pa = [ax + (bx - ax) * t0, az + (bz - az) * t0];
    const pb = [ax + (bx - ax) * t1, az + (bz - az) * t1];
    const tl = project(cam, pa[0], y1, pa[1]);
    const br = project(cam, pb[0], y0, pb[1]);
    const bl = project(cam, pa[0], y0, pa[1]);
    const tr = project(cam, pb[0], y1, pb[1]);
    if (!tl || !br || !bl || !tr) continue;
    if (tr.x < tl.x) continue; // seen from behind
    const per = strips / reps;
    const k = i % per;
    const sx = tex.width * (u0 + ((u1 - u0) * k) / per);
    const sw = (tex.width * (u1 - u0)) / per;
    const sy = tex.height * v0;
    const sh = tex.height * (v1 - v0);
    const left = Math.min(tl.x, bl.x);
    const right = Math.max(tr.x, br.x);
    const top = Math.min(tl.y, tr.y);
    const bottom = Math.max(bl.y, br.y);
    ctx.drawImage(tex, sx, sy, sw, sh, left, top, right - left + 0.6, bottom - top);
  }
}

// ---------- scene ----------
function drawSky(ctx, cam) {
  const { W, H } = cam;
  const horizon = Math.max(-H, Math.min(H * 2, horizonY(cam)));
  const g = ctx.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, T.sky[0]);
  g.addColorStop(0.7, T.sky[1]);
  g.addColorStop(1, T.sky[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, horizon + 2);
  for (const [lx, ly] of cam.free || !T.screenLights ? [] : [[W * 0.14, H * 0.07], [W * 0.86, H * 0.07]]) {
    const r = Math.min(W, H) * 0.32;
    const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, r);
    glow.addColorStop(0, 'rgba(236, 248, 255, 0.55)');
    glow.addColorStop(0.12, 'rgba(200, 230, 255, 0.18)');
    glow.addColorStop(1, 'rgba(200, 230, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - r, ly - r, r * 2, r * 2);
    // Light rig
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(lx - 1.5, ly, 3, H);
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < 4; i++) ctx.fillRect(lx - 22 + i * 12, ly - 6, 9, 6);
    for (let i = 0; i < 4; i++) ctx.fillRect(lx - 22 + i * 12, ly + 2, 9, 6);
  }
  const ground = ctx.createLinearGradient(0, Math.max(0, horizon), 0, H);
  ground.addColorStop(0, T.ground[0]);
  ground.addColorStop(1, T.ground[1]);
  ctx.fillStyle = ground;
  ctx.fillRect(0, Math.max(0, horizon), W, H - Math.max(0, horizon));
}

function drawPitch(ctx, cam) {
  // Mowing stripes parallel to the goal line.
  for (let k = -1; k < 20; k++) {
    if (k % 2) continue;
    const z0 = k * 5.5;
    const z1 = z0 + 5.5;
    fillPoly(ctx, cam, [[-60, 0, z0], [60, 0, z0], [60, 0, z1], [-60, 0, z1]], 'rgba(255,255,255,0.05)');
  }
  // Cross-cut stripes for a checkerboard mow.
  for (let i = -8; i < 8; i++) {
    if (i % 2) continue;
    const x0 = i * 6;
    fillPoly(ctx, cam, [[x0, 0, -5.5], [x0 + 6, 0, -5.5], [x0 + 6, 0, 110], [x0, 0, 110]], 'rgba(0,0,0,0.045)');
  }
  const L = '#c9dccf';
  const w = 0.1;
  worldLine(ctx, cam, [-34, 0, 0], [34, 0, 0], w, L, 16);
  // Touchlines, halfway line, far goal line and centre circle.
  worldLine(ctx, cam, [-34, 0, 0], [-34, 0, 105], w, L, 24);
  worldLine(ctx, cam, [34, 0, 0], [34, 0, 105], w, L, 24);
  worldLine(ctx, cam, [-34, 0, 52.5], [34, 0, 52.5], w, L, 16);
  worldLine(ctx, cam, [-34, 0, 105], [34, 0, 105], w, L, 16);
  const cc = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    cc.push([Math.sin(a) * 9.15, 0, 52.5 + Math.cos(a) * 9.15]);
  }
  for (let i = 0; i < cc.length - 1; i++) worldLine(ctx, cam, cc[i], cc[i + 1], w, L, 1);
  const box = (hw, d) => {
    worldLine(ctx, cam, [-hw, 0, 0], [-hw, 0, d], w, L, 8);
    worldLine(ctx, cam, [hw, 0, 0], [hw, 0, d], w, L, 8);
    worldLine(ctx, cam, [-hw, 0, d], [hw, 0, d], w, L, 12);
  };
  box(9.16, 5.5);
  box(20.16, 16.5);
  // Penalty spot and the D.
  const spot = project(cam, 0, 0, 11);
  if (spot) {
    ctx.fillStyle = L;
    ctx.beginPath();
    ctx.ellipse(spot.x, spot.y, Math.max(1.5, 0.15 * spot.s), Math.max(1, 0.05 * spot.s), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const arc = [];
  const a0 = Math.acos(5.5 / 9.15);
  for (let i = 0; i <= 24; i++) {
    const a = -a0 + (2 * a0 * i) / 24;
    arc.push([Math.sin(a) * 9.15, 0, 11 + Math.cos(a) * 9.15]);
  }
  for (let i = 0; i < arc.length - 1; i++) worldLine(ctx, cam, arc[i], arc[i + 1], w, L, 1);
  // A soft pool of light over the box, so the action area reads brighter.
  const pool = project(cam, 0, 0, 9);
  if (pool && !cam.free) {
    const pr = Math.min(cam.W * 1.4, 26 * pool.s);
    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.scale(1, 0.42);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, pr);
    g.addColorStop(0, 'rgba(255, 255, 240, 0.09)');
    g.addColorStop(1, 'rgba(255, 255, 240, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-pr, -pr, pr * 2, pr * 2);
    ctx.restore();
  }
}

const flashes = [];

// The bowl: four stands meeting at the corners. Each is a vertical wall of
// crowd under a roof, described by its two ends as seen from the pitch.
const BACK = -34;
const FAR = 113;
const SIDE = 42;
const STANDS = [
  { a: [-SIDE, BACK], b: [SIDE, BACK], main: true }, // behind the goal
  { a: [SIDE, BACK], b: [SIDE, FAR] }, // right touchline
  { a: [SIDE, FAR], b: [-SIDE, FAR] }, // far end
  { a: [-SIDE, FAR], b: [-SIDE, BACK] }, // left touchline
];
const TOWERS = [[-SIDE - 4, BACK - 4], [SIDE + 4, BACK - 4], [SIDE + 4, FAR + 4], [-SIDE - 4, FAR + 4]];

function standQuad(st, y0, y1, out = 0) {
  // Optional outward offset (for the roof), away from the pitch centre.
  const [ax, az] = st.a;
  const [bx, bz] = st.b;
  const nx = -(bz - az);
  const nz = bx - ax;
  const nl = Math.hypot(nx, nz);
  const ox = (-nx / nl) * out;
  const oz = (-nz / nl) * out;
  return [[ax + ox, y0, az + oz], [bx + ox, y0, bz + oz], [bx + ox, y1, bz + oz], [ax + ox, y1, az + oz]];
}

function drawStands(ctx, cam, crowd) {
  crowdTex ||= makeCrowd();
  boardTex ||= makeBoard();
  const ex = crowd ? crowd.excite : 0;
  const time = crowd ? crowd.time : 0;
  const cele = crowd ? crowd.cele || 0 : 0;

  // Running track / apron between the pitch and the stands.
  fillPoly(ctx, cam, [[-SIDE, 0, BACK], [SIDE, 0, BACK], [SIDE, 0, -6], [-SIDE, 0, -6]], T.track);
  fillPoly(ctx, cam, [[-SIDE, 0, FAR], [SIDE, 0, FAR], [SIDE, 0, 109], [-SIDE, 0, 109]], T.track);
  fillPoly(ctx, cam, [[-SIDE, 0, -6], [-38, 0, -6], [-38, 0, 109], [-SIDE, 0, 109]], T.track);
  fillPoly(ctx, cam, [[38, 0, -6], [SIDE, 0, -6], [SIDE, 0, 109], [38, 0, 109]], T.track);

  // Floodlight towers in the corners.
  for (const [tx, tz] of TOWERS) {
    worldLine(ctx, cam, [tx, 0, tz], [tx, 34, tz], 0.9, '#111c26', 3);
    const head = project(cam, tx, 35, tz);
    if (!head) continue;
    const w = 7 * head.s;
    const h = 3 * head.s;
    ctx.fillStyle = '#e2f2ff';
    ctx.fillRect(head.x - w / 2, head.y - h / 2, w, h);
    if (!T.towerGlow) continue;
    const r = Math.max(30, 40 * head.s);
    const g = ctx.createRadialGradient(head.x, head.y, 2, head.x, head.y, r);
    g.addColorStop(0, 'rgba(236, 248, 255, 0.55)');
    g.addColorStop(1, 'rgba(236, 248, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(head.x - r, head.y - r, r * 2, r * 2);
  }

  const order = STANDS.map((st) => {
    const mx = (st.a[0] + st.b[0]) / 2;
    const mz = (st.a[1] + st.b[1]) / 2;
    return { st, d: Math.hypot(mx - cam.x, mz - cam.z) };
  }).sort((p, q) => q.d - p.d);
  for (const { st } of order) {
    fillPoly(ctx, cam, standQuad(st, 0, 15.5), T.stand);
    const strips = st.main ? 40 : 30;
    for (let tier = 0; tier < 2; tier++) {
      const y0 = tier ? 8.2 : 1.2;
      const y1 = tier ? 14.6 : 7.2;
      for (let i = 0; i < strips; i++) {
        const t0 = i / strips;
        const t1 = (i + 1) / strips;
        const hop = ex * 0.35 * Math.abs(Math.sin(time * 9 + i * 0.9 + tier));
        const ax = st.a[0] + (st.b[0] - st.a[0]) * t0;
        const az = st.a[1] + (st.b[1] - st.a[1]) * t0;
        const bx = st.a[0] + (st.b[0] - st.a[0]) * t1;
        const bz = st.a[1] + (st.b[1] - st.a[1]) * t1;
        texturedPlane(ctx, cam, crowdTex, ax, az, bx, bz, y0 + hop, y1 + hop, 1, t0, t1, tier ? 0 : 0.5, tier ? 0.5 : 1);
      }
    }
    if (st.main && cele > 0) drawFanFlags(ctx, cam, time, cele);
    // Ad ring between the tiers, and LED boards at pitch level.
    texturedPlane(ctx, cam, boardTex, st.a[0], st.a[1], st.b[0], st.b[1], 7.3, 8.1, 60, 0, 1, 0, 1, 10);
    // Roof: fascia with a row of lights, then the underside.
    fillPoly(ctx, cam, standQuad(st, 14.6, 16.2), '#05090d');
    const [ax, az] = st.a;
    const [bx, bz] = st.b;
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const p = project(cam, ax + ((bx - ax) * i) / n, 15.4, az + ((bz - az) * i) / n);
      if (!p) continue;
      ctx.fillStyle = 'rgba(240, 249, 255, 0.9)';
      ctx.fillRect(p.x - 1, p.y - 1, Math.max(2, 0.6 * p.s), Math.max(1.5, 0.25 * p.s));
    }
    fillPoly(ctx, cam, [...standQuad(st, 16.2, 16.2).slice(0, 2), ...standQuad(st, 19, 19, 14).slice(0, 2).reverse()], '#03070a');
  }

  // Camera flashes in the stand behind the goal.
  const rate = 3 + ex * 60;
  if (Math.random() < rate / 60) {
    flashes.push({ x: -40 + Math.random() * 80, y: 1.5 + Math.random() * 13, life: 0.12 + Math.random() * 0.1 });
  }
  for (const f of flashes) {
    const p = project(cam, f.x, f.y, BACK + 0.1);
    f.life -= 1 / 60;
    if (!p || f.life <= 0) continue;
    ctx.fillStyle = `rgba(255,255,255,${Math.min(1, f.life * 8)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.6 + f.life * 10, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].life <= 0) flashes.splice(i, 1);

  if (cele > 0.4) drawPyro(ctx, cam, time, (cele - 0.4) / 0.6);
  // Pitch-side LED boards: behind the goal and down both touchlines.
  texturedPlane(ctx, cam, boardTex, -30, -4.5, 30, -4.5, 0, 0.9, 48, 0, 1, 0, 1, 6);
  texturedPlane(ctx, cam, boardTex, 37, -4, 37, 108, 0, 0.9, 96, 0, 1, 0, 1, 12);
  texturedPlane(ctx, cam, boardTex, -37, 108, -37, -4, 0, 0.9, 96, 0, 1, 0, 1, 12);
}

function netDisp(net, t, x, y, z) {
  if (!net) return [0, 0, 0];
  const age = t - net.t0;
  if (age > 2) return [0, 0, 0];
  const d2 = (x - net.x) ** 2 + (y - net.y) ** 2 + (z - net.z) ** 2;
  const k = net.amp * Math.exp(-d2 / 0.7) * Math.exp(-age * 3) * Math.cos(age * 16);
  return [net.nx * k, net.ny * k, net.nz * k];
}

function drawNet(ctx, cam, net, t) {
  const style = 'rgba(235, 245, 250, 0.33)';
  const back = -NET_DEPTH;
  const hw = GOAL_HALF_W;
  const P = (x, y, z) => {
    const d = netDisp(net, t, x, y, z);
    return [x + d[0], y + d[1], z + d[2]];
  };
  const N = 10;
  // Back net
  for (let i = 0; i <= 16; i++) {
    const x = -hw + (2 * hw * i) / 16;
    const col = [];
    for (let j = 0; j <= N; j++) col.push(P(x, (GOAL_H * j) / N, back));
    polyline(ctx, cam, col, style);
  }
  for (let j = 0; j <= 6; j++) {
    const y = (GOAL_H * j) / 6;
    const row = [];
    for (let i = 0; i <= 20; i++) row.push(P(-hw + (2 * hw * i) / 20, y, back));
    polyline(ctx, cam, row, style);
  }
  // Side nets and roof
  for (let i = 0; i <= 6; i++) {
    const z = (back * i) / 6;
    for (const s of [-1, 1]) {
      const col = [];
      for (let j = 0; j <= N; j++) col.push(P(s * hw, (GOAL_H * j) / N, z));
      polyline(ctx, cam, col, style);
    }
    const row = [];
    for (let k = 0; k <= 20; k++) row.push(P(-hw + (2 * hw * k) / 20, GOAL_H, z));
    polyline(ctx, cam, row, style);
  }
  for (let j = 0; j <= 6; j++) {
    const y = (GOAL_H * j) / 6;
    for (const s of [-1, 1]) {
      const row = [];
      for (let i = 0; i <= 6; i++) row.push(P(s * hw, y, (back * i) / 6));
      polyline(ctx, cam, row, style);
    }
  }
  for (let i = 0; i <= 16; i++) {
    const x = -hw + (2 * hw * i) / 16;
    const row = [];
    for (let k = 0; k <= 6; k++) row.push(P(x, GOAL_H, (back * k) / 6));
    polyline(ctx, cam, row, style);
  }
  // Back frame
  const fs = 'rgba(226, 232, 240, 0.8)';
  worldLine(ctx, cam, [-hw, 0, back], [-hw, GOAL_H, back], 0.04, fs, 2);
  worldLine(ctx, cam, [hw, 0, back], [hw, GOAL_H, back], 0.04, fs, 2);
  worldLine(ctx, cam, [-hw, GOAL_H, 0], [-hw, GOAL_H, back], 0.04, fs, 2);
  worldLine(ctx, cam, [hw, GOAL_H, 0], [hw, GOAL_H, back], 0.04, fs, 2);
}

function drawGoalFrame(ctx, cam, flash) {
  const x = GOAL_HALF_W + POST_R;
  const y = GOAL_H + POST_R;
  const col = flash > 0 ? `rgb(255, ${Math.round(255 - flash * 60)}, ${Math.round(255 - flash * 200)})` : '#f8fafc';
  worldLine(ctx, cam, [-x, 0, 0], [-x, y, 0], POST_R * 2, col, 4);
  worldLine(ctx, cam, [x, 0, 0], [x, y, 0], POST_R * 2, col, 4);
  worldLine(ctx, cam, [-x, y, 0], [x, y, 0], POST_R * 2, col, 10);
}

function shadow(ctx, cam, x, z, rx, alpha) {
  const c = project(cam, x, 0, z);
  if (!c) return;
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx * c.s, rx * c.s * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
}

const KEEPER_LOOK = {
  shirt: '#facc15', sleeve: '#eab308', shorts: '#111827', socks: '#facc15', boots: '#0b0f19',
  skin: '#c08457', arm: '#eab308', hand: '#f8fafc', handR: 0.075, hair: '#1f1309', trim: '#111827', number: '1',
};
const SKINS = ['#f1c7a3', '#d6a77a', '#a86b45', '#7a4a2c', '#c08457'];
const HAIR = ['#1f1309', '#3b2412', '#c08a4a', '#0b0b0b', '#5b3a1e'];
const lookCache = new WeakMap();

function wallLooks(round) {
  let looks = lookCache.get(round);
  if (looks) return looks;
  const rng = mulberry32(round.keeper.seed ^ 0x9e3779b9);
  looks = round.wall.players.map(() => {
    const skin = SKINS[Math.floor(rng() * SKINS.length)];
    return {
      shirt: round.kit.shirt, sleeve: round.kit.shirt, shorts: round.kit.shorts, socks: round.kit.shirt,
      boots: '#0b0f19', skin, arm: skin, hand: skin, handR: 0.05,
      hair: HAIR[Math.floor(rng() * HAIR.length)],
      trim: round.kit.shorts, number: String(2 + Math.floor(rng() * 22)),
      phase: rng() * 6,
    };
  });
  lookCache.set(round, looks);
  return looks;
}

const KEEPER_KITS = {
  steady: KEEPER_LOOK,
  gambler: { ...KEEPER_LOOK, shirt: '#ec4899', sleeve: '#db2777', arm: '#db2777', socks: '#ec4899' },
  giant: { ...KEEPER_LOOK, shirt: '#22c55e', sleeve: '#16a34a', arm: '#16a34a', socks: '#22c55e', skin: '#8d5a3b' },
  cat: { ...KEEPER_LOOK, shirt: '#f97316', sleeve: '#111827', arm: '#111827', socks: '#111827', skin: '#e0b48f' },
};

function drawKeeper(ctx, cam, keeper, env) {
  const f = keeperFigure(keeper, env);
  drawFigure(ctx, cam, f.pose, f.at, f.theta, KEEPER_KITS[keeper.type] || KEEPER_LOOK);
}

/** Target rings hanging in the goal mouth (Target Practice). */
function drawTarget(ctx, cam, tg, view) {
  const ring = (r) => {
    const pts = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const p = project(cam, tg.x + Math.cos(a) * r, tg.y + Math.sin(a) * r, -0.05);
      if (!p) return null;
      pts.push(p);
    }
    return pts;
  };
  const path = (pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  };
  const pulse = 1 + Math.sin(view.time * 5) * 0.04;
  const hit = tg.hit;
  const outer = ring(tg.r * pulse);
  const inner = ring(tg.r * 0.45 * pulse);
  if (!outer || !inner) return;
  ctx.save();
  path(outer);
  ctx.fillStyle = hit ? 'rgba(56,242,157,0.45)' : 'rgba(251,191,36,0.22)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, (outer[0].s || 1) * 0.06);
  ctx.strokeStyle = hit ? '#38f29d' : '#fbbf24';
  ctx.stroke();
  path(inner);
  ctx.fillStyle = hit ? '#38f29d' : 'rgba(251,191,36,0.7)';
  ctx.fill();
  ctx.restore();
}

function kickerLook(kit) {
  return {
    shirt: kit.shirt, sleeve: kit.sleeve, shorts: kit.shorts, socks: kit.socks, boots: '#0b0f19',
    skin: '#c99068', arm: '#c99068', hand: '#c99068', handR: 0.05, hair: '#2a1a0e', trim: kit.trim,
    number: '10', back: true,
  };
}

function drawKicker(ctx, cam, kv, kit) {
  drawFigure(ctx, cam, kv.pose, kv.at, kv.theta, kickerLook(kit));
}

/** The kicker in a kit, from behind (locker preview). */
export function drawKitPreview(ctx, size, kit) {
  const cam = {
    W: size, H: size, cx: size / 2, cy: size * 0.6, F: size * 2.5, zoom: 1,
    shakeX: 0, shakeY: 0, x: 0, y: 0.92, z: 4, fx: 0, fy: 0, fz: -1, rx: 1, rz: 0, ux: 0, uy: 1, uz: 0,
  };
  drawFigure(ctx, cam, KICKER_POSES.stand, { x: 0, y: 0.95, z: 0, fx: 0, fz: -1 }, 0, kickerLook(kit));
}

function drawDefender(ctx, cam, p, i, jy, look, view) {
  const t = view.t;
  let pose = jy > 0.02 ? blend(POSES.cover, POSES.tuck, Math.min(1, jy / 0.3)) : POSES.cover;
  let theta = 0;
  const hit = view.wallHit;
  if (hit && hit.i === i && t !== null && t - hit.t < 0.9) {
    const u = 1 - (t - hit.t) / 0.9;
    pose = blend(pose, POSES.flinch, Math.min(1, u * 2));
    theta = 0.25 * u * (i % 2 ? 1 : -1);
  }
  // After the kick: the wall celebrates a save or block, slumps at a goal.
  let hop = 0;
  const wm = view.wallMood;
  if (wm && wm.k > 0) {
    const delay = Math.min(1, Math.max(0, wm.k * 1.6 - (i % 3) * 0.2));
    if (wm.mood === 'happy') {
      pose = blend(pose, POSES.cheer, delay);
      hop = Math.max(0, Math.sin(view.time * 9 + look.phase)) * 0.12 * delay;
    } else {
      pose = blend(pose, POSES.slump, delay * 0.8);
      theta += Math.sin(look.phase) * 0.12 * delay;
    }
  }
  // Pre-kick fidgeting
  const sway = t === null ? Math.sin(view.time * 1.3 + look.phase) * 0.025 : 0;
  drawFigure(ctx, cam, pose, { x: p.x + sway, y: jy + 0.97 + hop, z: p.z }, theta + sway, look);
}

function drawBall(ctx, cam, b, trail, style, trailStyle) {
  const cols = trailStyle ? trailStyle.colors : ['#38f29d'];
  if (trail && trail.length > 1) {
    // Soft glow underneath, then a bright tapering core.
    ctx.lineCap = 'round';
    for (const pass of [0, 1]) {
      for (let i = 1; i < trail.length; i++) {
        const a = project(cam, trail[i - 1].x, trail[i - 1].y, trail[i - 1].z);
        const c = project(cam, trail[i].x, trail[i].y, trail[i].z);
        if (!a || !c) continue;
        const t = i / trail.length;
        const ci = t * (cols.length - 1);
        const c0 = cols[Math.floor(ci)];
        const c1 = cols[Math.min(cols.length - 1, Math.floor(ci) + 1)];
        const col = mixHex(c0, c1, ci - Math.floor(ci));
        const w = BALL_R * c.s * t;
        if (pass === 0) {
          ctx.strokeStyle = rgba(col, t * t * 0.22);
          ctx.lineWidth = Math.max(2, w * 3.2);
        } else {
          ctx.strokeStyle = rgba(mixHex(col, '#ffffff', t * 0.45), t * 0.7);
          ctx.lineWidth = Math.max(1, w * 1.1);
        }
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
    }
  }
  const p = project(cam, b.x, b.y, b.z);
  if (!p) return;
  const r = Math.max(2.5, BALL_R * p.s);
  const st = style || { base: '#ffffff', panel: '#111827' };
  if (st.glow) {
    const halo = ctx.createRadialGradient(p.x, p.y, r * 0.8, p.x, p.y, r * 2.6);
    halo.addColorStop(0, rgba(st.glow, 0.45));
    halo.addColorStop(1, rgba(st.glow, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
  g.addColorStop(0, mixHex(st.base, '#ffffff', 0.55));
  g.addColorStop(0.7, st.base);
  g.addColorStop(1, mixHex(st.base, '#0f172a', 0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  // Panels: a central pentagon and five around it, turning with the spin.
  ctx.save();
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = st.panel;
  ctx.strokeStyle = rgba(st.panel, 0.5);
  ctx.lineWidth = Math.max(0.6, r * 0.06);
  const spinA = b.rot;
  const wob = Math.sin(b.rot * 0.6) * r * 0.18;
  if (st.seams) {
    // Old laced leather: panel seams and a lace.
    ctx.lineWidth = Math.max(0.8, r * 0.09);
    for (let i = 0; i < 3; i++) {
      const a = spinA + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.ellipse(p.x + wob, p.y, r * 0.95, r * 0.42, a, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  pentagon(ctx, p.x + wob, p.y, r * 0.3, spinA);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = spinA + Math.PI / 5 + (i * Math.PI * 2) / 5;
    const cx = p.x + wob + Math.cos(a) * r * 0.86;
    const cy = p.y + Math.sin(a) * r * 0.86;
    pentagon(ctx, cx, cy, r * 0.27, a + Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x + wob + Math.cos(a) * r * 0.3, p.y + Math.sin(a) * r * 0.3);
    ctx.lineTo(cx - Math.cos(a) * r * 0.27, cy - Math.sin(a) * r * 0.27);
    ctx.stroke();
  }
  ctx.restore();
  // Rim shading
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = Math.max(0.8, r * 0.08);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();
  // Specular glint and a soft sheen on the lit side.
  if (r > 3) {
    const sh = ctx.createRadialGradient(p.x - r * 0.38, p.y - r * 0.42, 0, p.x - r * 0.38, p.y - r * 0.42, r * 0.7);
    sh.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
    sh.addColorStop(0.25, 'rgba(255, 255, 255, 0.22)');
    sh.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function pentagon(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * Math.PI * 2) / 5;
    if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

function drawAim(ctx, cam, aim, ballScreen) {
  if (!aim) return;
  // Finger trail
  if (aim.samples.length > 1) {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    aim.samples.forEach((s, i) => (i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y)));
    ctx.stroke();
  }
  if (!aim.showGuide || !aim.target) return;
  // Reticle on the goal plane
  const t = project(cam, aim.target.x, aim.target.y, 0);
  if (t && ballScreen) {
    const r = Math.max(8, 0.32 * t.s);
    ctx.strokeStyle = 'rgba(56, 242, 157, 0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.moveTo(t.x - r * 1.5, t.y);
    ctx.lineTo(t.x - r * 0.5, t.y);
    ctx.moveTo(t.x + r * 0.5, t.y);
    ctx.lineTo(t.x + r * 1.5, t.y);
    ctx.moveTo(t.x, t.y - r * 1.5);
    ctx.lineTo(t.x, t.y - r * 0.5);
    ctx.moveTo(t.x, t.y + r * 0.5);
    ctx.lineTo(t.x, t.y + r * 1.5);
    ctx.stroke();
    // Curl hint: a dashed bend from ball to reticle
    const mx = (ballScreen.x + t.x) / 2;
    const my = (ballScreen.y + t.y) / 2;
    const dx = t.x - ballScreen.x;
    const dy = t.y - ballScreen.y;
    const bend = -aim.curl * 0.35;
    ctx.setLineDash([6, 7]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ballScreen.x, ballScreen.y);
    ctx.quadraticCurveTo(mx - dy * bend, my + dx * bend, t.x, t.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Power ring around the ball
  if (ballScreen) {
    const r = Math.max(22, ballScreen.r * 2.4);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(ballScreen.x, ballScreen.y, r, 0, Math.PI * 2);
    ctx.stroke();
    const pw = aim.power;
    ctx.strokeStyle = pw > 0.85 ? '#fb7185' : pw > 0.55 ? '#fbbf24' : '#38f29d';
    ctx.beginPath();
    ctx.arc(ballScreen.x, ballScreen.y, r, -Math.PI / 2, -Math.PI / 2 + pw * Math.PI * 2);
    ctx.stroke();
  }
}

const FLAG_COLS = [['#38f29d', '#f8fafc'], ['#fbbf24', '#0b1720'], ['#38bdf8', '#f8fafc'], ['#fb7185', '#fbbf24'], ['#a78bfa', '#f8fafc']];

/** Fans waving flags in the stand behind the goal after a goal. */
function drawFanFlags(ctx, cam, time, k) {
  const z = BACK + 0.4;
  ctx.globalAlpha = Math.min(1, k * 2.5);
  for (let i = 0; i < 34; i++) {
    const x = -39 + i * 2.35 + ((i * 37) % 7) * 0.25;
    const y0 = 1.2 + ((i * 53) % 4) * 0.7 + (i % 3 === 2 ? 7 : 0);
    const sway = Math.sin(time * 5.5 + i * 1.7);
    const base = project(cam, x, y0, z);
    const top = project(cam, x + sway * 0.4, y0 + 1.9, z);
    if (!base || !top) continue;
    const w = 1.5 * top.s;
    const h = 0.9 * top.s;
    const dir = sway > 0 ? 1 : -1;
    const [c0, c1] = FLAG_COLS[i % FLAG_COLS.length];
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(0.8, 0.06 * top.s);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    const wave = Math.sin(time * 11 + i) * h * 0.25;
    ctx.fillStyle = c0;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(top.x + dir * w * 0.5, top.y - wave, top.x + dir * w, top.y + wave * 0.6);
    ctx.lineTo(top.x + dir * w, top.y + h + wave * 0.6);
    ctx.quadraticCurveTo(top.x + dir * w * 0.5, top.y + h - wave, top.x, top.y + h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c1;
    ctx.fillRect(top.x + (dir > 0 ? w * 0.38 : -w * 0.62), top.y + h * 0.05 - wave * 0.4, w * 0.24, h * 0.9);
  }
  ctx.globalAlpha = 1;
}

/** Flame jets on the apron behind the goal. */
function drawPyro(ctx, cam, time, k) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const x of [-8.5, -5.4, 5.4, 8.5]) {
    const base = project(cam, x, 0.6, -6);
    if (!base) continue;
    const flick = 0.8 + 0.2 * Math.sin(time * 31 + x) + 0.1 * Math.sin(time * 17 + x * 3);
    const hM = 5.5 * k * flick;
    const top = project(cam, x, 0.6 + hM, -6);
    if (!top) continue;
    const w = 1.1 * base.s * (0.7 + 0.3 * k);
    const g = ctx.createLinearGradient(0, base.y, 0, top.y);
    g.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
    g.addColorStop(0.25, 'rgba(255, 190, 60, 0.85)');
    g.addColorStop(0.7, 'rgba(255, 90, 20, 0.5)');
    g.addColorStop(1, 'rgba(255, 60, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y);
    ctx.quadraticCurveTo(base.x - w * 1.3, (base.y + top.y) / 2, top.x, top.y);
    ctx.quadraticCurveTo(base.x + w * 1.3, (base.y + top.y) / 2, base.x + w, base.y);
    ctx.closePath();
    ctx.fill();
    const glow = ctx.createRadialGradient(base.x, base.y, 0, base.x, base.y, w * 6);
    glow.addColorStop(0, `rgba(255, 160, 60, ${0.35 * k})`);
    glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(base.x - w * 6, base.y - w * 6, w * 12, w * 12);
  }
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max));
    ctx.fillStyle = p.color;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawVignette(ctx, cam) {
  const { W, H } = cam;
  const g = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.8);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/**
 * view: { cam, round, keeper, ball, t (shot time or null), net, trail,
 *         wallHit, aim, particles, postFlash, crowd, time, keeperEnv }
 */
const flakes = [];

function drawWeather(ctx, cam) {
  if (T.tint) {
    ctx.fillStyle = T.tint;
    ctx.fillRect(0, 0, cam.W, cam.H);
  }
  if (!T.snow) return;
  while (flakes.length < 140) {
    flakes.push({ x: Math.random() * cam.W, y: Math.random() * cam.H, z: 0.3 + Math.random() * 0.7, ph: Math.random() * 6 });
  }
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  for (const f of flakes) {
    f.y += f.z * 1.2;
    f.ph += 0.03;
    f.x += Math.sin(f.ph) * 0.4 * f.z;
    if (f.y > cam.H) {
      f.y = -4;
      f.x = Math.random() * cam.W;
    }
    ctx.beginPath();
    ctx.arc(f.x, f.y, 0.8 + f.z * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------- forecast weather (rain, fog, gusts) ----------
const FLAGS = [[-(GOAL_HALF_W + 1.1), '#e11d48', '#f8fafc'], [GOAL_HALF_W + 1.1, '#facc15', '#0f172a']];

/** Flags either side of the goal stream with the wind: the gust tell. */
function drawFlags(ctx, cam, wind, time) {
  const w = wind || { x: 0, z: 0 };
  const s = Math.hypot(w.x, w.z);
  const dx = s > 0.3 ? w.x / s : 1;
  const dz = s > 0.3 ? w.z / s : 0;
  const ext = Math.min(1, Math.max(0.12, s / 6));
  const L = 1.3;
  const FH = 0.85;
  const top = 3.4;
  FLAGS.forEach(([fx, c1, c2], i) => {
    const fz = -3.0;
    worldLine(ctx, cam, [fx, 0, fz], [fx, top + 0.1, fz], 0.06, '#e2e8f0', 2);
    const upper = [];
    const lower = [];
    const n = 10;
    for (let j = 0; j <= n; j++) {
      const u = j / n;
      const wave = Math.sin(time * (3 + 7 * ext) - u * 5 + i) * 0.12 * u * (0.3 + ext);
      const reach = L * u * ext;
      const sag = L * u * (1 - ext) * 0.95;
      const x = fx + dx * reach - dz * wave;
      const z = fz + dz * reach + dx * wave;
      const y = top - sag;
      // A limp flag hangs down the pole, so its "height" turns sideways.
      upper.push([x, y, z]);
      lower.push([x + dx * (1 - ext) * FH * 0.4, y - FH * (0.35 + 0.65 * ext) - (1 - ext) * 0.2, z]);
    }
    fillPoly(ctx, cam, [...upper, ...lower.reverse()], c1);
    const mid = upper.map((p, j) => [p[0], p[1] - FH * 0.42 * (0.35 + 0.65 * ext), p[2]]);
    polyline(ctx, cam, mid, c2, 1.5);
  });
}

const drops = [];
const splashes = [];
const wisps = [];

function fogColor(a) {
  return rgba(mixHex(T.sky[2], '#9aa8b5', 0.65), a);
}

/** A band of fog over everything at least `d` metres from the camera. */
function fogLayer(ctx, cam, d, a) {
  const p = project(cam, cam.x + cam.fx * d, 0, cam.z + cam.fz * d);
  const y = p ? Math.min(cam.H, Math.max(0, p.y)) : cam.H;
  const g = ctx.createLinearGradient(0, 0, 0, Math.min(cam.H, y + cam.H * 0.08));
  g.addColorStop(0, fogColor(a));
  g.addColorStop(Math.max(0, Math.min(0.99, y / Math.max(1, y + cam.H * 0.08))), fogColor(a));
  g.addColorStop(1, fogColor(0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.W, Math.min(cam.H, y + cam.H * 0.08));
}

function drawFogWisps(ctx, cam, time) {
  while (wisps.length < 7) {
    wisps.push({ x: Math.random(), y: 0.25 + Math.random() * 0.45, r: 0.25 + Math.random() * 0.3, v: 0.004 + Math.random() * 0.01 });
  }
  for (const f of wisps) {
    f.x += f.v / 60;
    if (f.x > 1.4) f.x = -0.4;
    const x = f.x * cam.W;
    const y = f.y * cam.H + Math.sin(time * 0.3 + f.r * 9) * 8;
    const r = f.r * Math.max(cam.W, cam.H);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, fogColor(0.18));
    g.addColorStop(1, fogColor(0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function drawRain(ctx, cam, wind) {
  const { W, H } = cam;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.fillRect(0, 0, W, H);
  const slant = Math.max(-0.5, Math.min(0.5, ((wind && wind.x) || 0) * 0.06)) + 0.08;
  while (drops.length < 190) {
    drops.push({ x: Math.random() * W * 1.3 - W * 0.15, y: Math.random() * H, z: 0.35 + Math.random() * 0.65 });
  }
  ctx.strokeStyle = 'rgba(203, 225, 255, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const d of drops) {
    const len = 10 + d.z * 22;
    const v = 14 + d.z * 16;
    d.y += v;
    d.x += v * slant;
    if (d.y > H + len) {
      d.y = -len - Math.random() * 40;
      d.x = Math.random() * W * 1.3 - W * 0.15;
      if (Math.random() < 0.5) splashes.push({ x: Math.random() * W, y: H * (0.55 + Math.random() * 0.45), life: 0.25 });
    }
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - len * slant, d.y - len);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(203, 225, 255, 0.4)';
  for (const sp of splashes) {
    sp.life -= 1 / 60;
    const k = 1 - sp.life / 0.25;
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 2 + k * 7, 0.8 + k * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = splashes.length - 1; i >= 0; i--) if (splashes[i].life <= 0) splashes.splice(i, 1);
}

export function drawScene(ctx, view) {
  const { cam, round, keeper, ball } = view;
  T = THEMES[view.theme] || THEMES.night;
  const t = view.t;
  drawSky(ctx, cam);
  drawPitch(ctx, cam);
  drawStands(ctx, cam, view.crowd);
  drawFlags(ctx, cam, view.wind || round.wind, view.time || 0);
  const wx = round.weather ? round.weather.id : 'clear';
  const fog = wx === 'fog';
  if (fog) fogLayer(ctx, cam, 34, 0.62);
  drawNet(ctx, cam, view.net, t || 0);

  const jy = t !== null ? wallJumpY(round, t) : 0;

  // Shadows first (they lie on the grass under everything).
  if (!round.noKeeper) shadow(ctx, cam, keeper.hipX, KEEPER_Z, keeper.hipY < 0.5 ? 0.9 : 0.45, 0.3);
  for (const p of round.wall.players) shadow(ctx, cam, p.x, p.z, 0.32 - jy * 0.15, 0.32);
  if (view.kicker) shadow(ctx, cam, view.kicker.at.x, view.kicker.at.z, 0.34, 0.3);
  const lift = Math.max(0, ball.y - BALL_R);
  shadow(ctx, cam, ball.x, ball.z, BALL_R * (1.1 + lift * 0.15), Math.max(0.08, 0.4 - lift * 0.06));

  // Depth-sorted actors.
  const items = [];
  const depth = (x, z) => toCam(cam, x, 0, z)[2];
  if (!round.noKeeper) {
    items.push({ d: depth(keeper.hipX, KEEPER_Z), draw: () => drawKeeper(ctx, cam, keeper, view.keeperEnv) });
  }
  if (round.target) items.push({ d: depth(0, 0) + 0.02, draw: () => drawTarget(ctx, cam, round.target, view) });
  const looks = wallLooks(round);
  round.wall.players.forEach((p, i) => {
    items.push({ d: depth(p.x, p.z), draw: () => drawDefender(ctx, cam, p, i, jy, looks[i], view) });
  });
  items.push({ d: depth(0, 0) - 0.01, draw: () => drawGoalFrame(ctx, cam, view.postFlash) });
  items.push({ d: depth(ball.x, ball.z) - 0.02, draw: () => drawBall(ctx, cam, ball, view.trail, view.ballStyle, view.trailStyle) });
  if (view.kicker && view.kit) {
    const kv = view.kicker;
    items.push({ d: depth(kv.at.x, kv.at.z), draw: () => drawKicker(ctx, cam, kv, view.kit) });
  }
  if (fog) {
    for (const [d, a] of [[30, 0.3], [22, 0.26], [15, 0.16], [10, 0.08]]) {
      items.push({ d, draw: () => fogLayer(ctx, cam, d, a) });
    }
  }
  items.sort((a, b) => b.d - a.d);
  for (const it of items) it.draw();

  let ballScreen = null;
  if (view.aim) {
    const p = project(cam, ball.x, ball.y, ball.z);
    if (p) ballScreen = { x: p.x, y: p.y, r: BALL_R * p.s };
  }
  drawAim(ctx, cam, view.aim, ballScreen);
  drawVignette(ctx, cam);
  drawWeather(ctx, cam);
  if (wx === 'rain') drawRain(ctx, cam, view.wind);
  if (fog) drawFogWisps(ctx, cam, view.time || 0);
  drawParticles(ctx, view.particles);
}

/** Draw a ball design into a small canvas (locker preview). */
export function drawBallPreview(ctx, size, style, rot = 0.6) {
  const cam = {
    W: size, H: size, cx: size / 2, cy: size / 2, F: ((size * 0.36) / BALL_R) * 10, zoom: 1,
    shakeX: 0, shakeY: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, rx: 1, rz: 0, ux: 0, uy: 1, uz: 0,
  };
  drawBall(ctx, cam, { x: 0, y: 0, z: 10, rot }, null, style, null);
}
