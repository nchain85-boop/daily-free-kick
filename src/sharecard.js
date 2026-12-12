// Shareable result image: a 1080x1350 card with the score, each kick's
// result and every shot's flight drawn onto the goal. Pure canvas, system
// fonts, no network.

import { makeLookCamera, project } from './camera.js';
import { GOAL_HALF_W, GOAL_H } from './constants.js';

const CW = 1080;
const CH = 1350;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const KIND_COLOR = {
  GOAL: '#38f29d', WOODWORK: '#fbbf24', SAVED: '#fb7185', BLOCKED: '#f97316', MISS: '#94a3b8',
};

/** Compact flight path from recorded frames: up to n points, 2 decimals. */
export function compactPath(frames, endT, n = 18) {
  const pts = frames.filter((f) => f.t <= endT + 1e-6).map((f) => f.ball);
  if (pts.length < 2) return null;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.round((i / (n - 1)) * (pts.length - 1))];
    out.push([+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]);
  }
  return out;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawGoalPanel(g, x0, y0, w, h, shots) {
  g.save();
  roundRect(g, x0, y0, w, h, 36);
  g.clip();
  const sky = g.createLinearGradient(0, y0, 0, y0 + h * 0.5);
  sky.addColorStop(0, '#08131d');
  sky.addColorStop(1, '#12304a');
  g.fillStyle = sky;
  g.fillRect(x0, y0, w, h);

  // A raised camera behind the kicking area, looking at the goal, wide
  // enough to show shots that fly over or wide.
  const cam = makeLookCamera(w, h, 0, 16, 48, 0, 0.9, 9, w * 2.35);
  const P = (x, y, z) => {
    const p = project(cam, x, y, z);
    return p && { x: p.x + x0, y: p.y + y0 };
  };
  const fill = (pts, col) => {
    if (pts.some((q) => !q)) return;
    g.fillStyle = col;
    g.beginPath();
    pts.forEach((q, j) => (j ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.fill();
  };
  // Stand behind the goal and the pitch.
  fill([P(-60, 0, -12), P(60, 0, -12), P(60, 14, -26), P(-60, 14, -26)], '#0d2232');
  fill([P(-60, 0, -12), P(60, 0, -12), P(60, 0, 40), P(-60, 0, 40)], '#1a6436');
  const line = (pts, col, wd) => {
    g.strokeStyle = col;
    g.lineWidth = wd;
    g.beginPath();
    let started = false;
    for (const q of pts) {
      if (!q) continue;
      if (!started) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
      started = true;
    }
    g.stroke();
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // Mowing stripes and the box.
  for (let i = -2; i < 10; i++) {
    const za = i * 4;
    const quad = [P(-40, 0, za), P(40, 0, za), P(40, 0, za + 4), P(-40, 0, za + 4)];
    if (quad.some((q) => !q)) continue;
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    g.beginPath();
    quad.forEach((q, j) => (j ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.fill();
  }
  const lineCol = 'rgba(240,253,244,0.55)';
  line([P(-30, 0, 0), P(30, 0, 0)], lineCol, 4);
  line([P(-20.16, 0, 0), P(-20.16, 0, 16.5), P(20.16, 0, 16.5), P(20.16, 0, 0)], lineCol, 4);
  line([P(-9.16, 0, 0), P(-9.16, 0, 5.5), P(9.16, 0, 5.5), P(9.16, 0, 0)], lineCol, 4);
  // Net
  g.globalAlpha = 0.35;
  for (let x = -GOAL_HALF_W; x <= GOAL_HALF_W + 1e-6; x += GOAL_HALF_W / 6) line([P(x, GOAL_H, -0.01), P(x, 0, -0.01)], '#e2e8f0', 1.5);
  for (let y = 0.4; y < GOAL_H; y += 0.4) line([P(-GOAL_HALF_W, y, -0.01), P(GOAL_HALF_W, y, -0.01)], '#e2e8f0', 1.5);
  g.globalAlpha = 1;
  // Paths, then the frame over them, then end markers.
  shots.forEach((s) => {
    if (!s.path) return;
    const col = KIND_COLOR[s.kind] || '#94a3b8';
    const pts = s.path.map(([x, y, z]) => P(x, y, z));
    g.globalAlpha = 0.28;
    line(pts, col, 16);
    g.globalAlpha = 1;
    line(pts, col, 6);
  });
  line([P(-GOAL_HALF_W, 0, 0), P(-GOAL_HALF_W, GOAL_H, 0), P(GOAL_HALF_W, GOAL_H, 0), P(GOAL_HALF_W, 0, 0)], '#f8fafc', 9);
  shots.forEach((s) => {
    if (!s.path) return;
    const q = P(s.path[0][0], 0, s.path[0][2]);
    if (!q) return;
    g.fillStyle = '#f8fafc';
    g.beginPath();
    g.arc(q.x, q.y, 9, 0, Math.PI * 2);
    g.fill();
  });
  shots.forEach((s, i) => {
    if (!s.path) return;
    const [x, y, z] = s.path[s.path.length - 1];
    const q = P(x, y, z);
    if (!q) return;
    g.fillStyle = KIND_COLOR[s.kind] || '#94a3b8';
    g.beginPath();
    g.arc(q.x, q.y, 22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#04121b';
    g.font = `900 24px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(s.n ?? i + 1), q.x, q.y + 1);
  });
  g.restore();
}

/**
 * opts: { eyebrow, title, big, bigLabel, chips: [text], shots: [{kind, label,
 * top, path, pts, n}], footer }
 */
export function renderShareCard(opts) {
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, CH);
  bg.addColorStop(0, '#071521');
  bg.addColorStop(1, '#03090f');
  g.fillStyle = bg;
  g.fillRect(0, 0, CW, CH);
  const glow = g.createRadialGradient(CW * 0.85, 120, 10, CW * 0.85, 120, 520);
  glow.addColorStop(0, 'rgba(56,242,157,0.22)');
  glow.addColorStop(1, 'rgba(56,242,157,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, CW, CH);

  const L = 72;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = '#38f29d';
  g.font = `800 30px ${FONT}`;
  g.fillText(opts.eyebrow.toUpperCase().split('').join(String.fromCharCode(8202)), L, 108);
  g.fillStyle = '#f8fafc';
  g.font = `900 84px ${FONT}`;
  g.fillText(opts.title, L, 196);

  g.textAlign = 'right';
  g.fillStyle = '#38f29d';
  g.font = `900 132px ${FONT}`;
  g.fillText(String(opts.big), CW - L, 200);
  g.fillStyle = '#94a3b8';
  g.font = `700 30px ${FONT}`;
  g.fillText(opts.bigLabel, CW - L, 244);

  // Chips: goals, streak, level...
  g.textAlign = 'left';
  let cx = L;
  g.font = `800 30px ${FONT}`;
  for (const t of opts.chips || []) {
    const w = g.measureText(t).width + 44;
    roundRect(g, cx, 246, w, 58, 29);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fill();
    g.fillStyle = '#e2e8f0';
    g.fillText(t, cx + 22, 286);
    cx += w + 14;
  }

  drawGoalPanel(g, L - 16, 340, CW - (L - 16) * 2, 600, opts.shots);

  // Kick-by-kick rows.
  const rows = opts.shots;
  const rowH = rows.length > 5 ? 46 : 56;
  let y = 976;
  rows.slice(0, 6).forEach((s, i) => {
    const col = KIND_COLOR[s.kind] || '#94a3b8';
    g.fillStyle = col;
    g.beginPath();
    g.arc(L + 18, y + 18, 18, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#04121b';
    g.font = `900 20px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(String(s.n ?? i + 1), L + 18, y + 25);
    g.textAlign = 'left';
    g.fillStyle = '#f8fafc';
    g.font = `800 32px ${FONT}`;
    g.fillText(s.label, L + 56, y + 30);
    g.textAlign = 'right';
    g.fillStyle = s.pts ? '#38f29d' : '#64748b';
    g.fillText(s.pts ? `+${s.pts}` : '–', CW - L, y + 30);
    g.textAlign = 'left';
    y += rowH;
  });
  if (rows.length > 6) {
    g.fillStyle = '#64748b';
    g.font = `700 26px ${FONT}`;
    g.fillText(`+ ${rows.length - 6} more`, L + 56, y + 24);
  }

  g.fillStyle = '#64748b';
  g.font = `700 28px ${FONT}`;
  g.textAlign = 'left';
  g.fillText(opts.footer, L, CH - 40);
  g.textAlign = 'right';
  g.fillStyle = '#e2e8f0';
  g.fillText('Can you beat it?', CW - L, CH - 40);
  return c;
}

export function canvasToFile(canvas, name) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ? new File([blob], name, { type: 'image/png' }) : null), 'image/png');
  });
}
