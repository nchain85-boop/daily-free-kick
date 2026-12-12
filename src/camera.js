// A simple pinhole camera that stands behind the ball and faces the centre
// of the goal. The camera only yaws (no pitch), so posts stay vertical; the
// principal point is shifted instead to frame the ball low and the goal high.

const BACK = 5.2;
const HEIGHT = 1.75;

export function makeCamera(round, W, H) {
  const bx = round.ball.x;
  const bz = round.ball.z;
  const dl = Math.hypot(bx, bz);
  const fx = -bx / dl;
  const fz = -bz / dl;
  const D = dl + BACK;
  const Fw = (0.8 * W * D) / 8.4;
  const Fh = (0.52 * H) / ((HEIGHT - 0.11) / BACK + (2.44 - HEIGHT) / D);
  const F = Math.min(Fw, Fh);
  const cam = {
    W, H, F,
    fx, fy: 0, fz, // forward
    rx: -fz, rz: fx, // right (always horizontal)
    ux: 0, uy: 1, uz: 0, // up
    baseX: bx - fx * BACK,
    baseZ: bz - fz * BACK,
    x: 0, y: HEIGHT, z: 0,
    cx: W / 2,
    cy: 0.76 * H - (F * (HEIGHT - 0.11)) / BACK,
    dolly: 0,
    side: 0,
    shakeX: 0,
    shakeY: 0,
    zoom: 1,
  };
  placeCamera(cam);
  return cam;
}

/**
 * A free camera at (x, y, z) looking at (lx, ly, lz), with pitch. Used for
 * replays. Call aimCamera() to re-point it.
 */
export function makeLookCamera(W, H, x, y, z, lx, ly, lz, F) {
  const cam = {
    W, H, F, x, y, z, cx: W / 2, cy: H / 2, dolly: 0, side: 0,
    shakeX: 0, shakeY: 0, zoom: 1, free: true,
  };
  aimCamera(cam, lx, ly, lz);
  return cam;
}

export function aimCamera(cam, lx, ly, lz) {
  let fx = lx - cam.x;
  let fy = ly - cam.y;
  let fz = lz - cam.z;
  const l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  const rl = Math.hypot(fx, fz) || 1;
  const rx = -fz / rl;
  const rz = fx / rl;
  Object.assign(cam, {
    fx, fy, fz, rx, rz,
    // up = right x forward
    ux: -rz * fy, uy: rz * fx - rx * fz, uz: rx * fy,
  });
}

/** Screen y of the horizon. */
export function horizonY(cam) {
  const l = Math.hypot(cam.fx, cam.fz) || 1;
  const hx = cam.fx / l;
  const hz = cam.fz / l;
  const up = hx * cam.ux + hz * cam.uz;
  const fw = hx * cam.fx + hz * cam.fz;
  return cam.cy + cam.shakeY - (cam.F * cam.zoom * up) / Math.max(1e-3, fw);
}

export function placeCamera(cam) {
  if (cam.free) return;
  cam.x = cam.baseX + cam.fx * cam.dolly + cam.rx * cam.side;
  cam.z = cam.baseZ + cam.fz * cam.dolly + cam.rz * cam.side;
}

export function toCam(cam, x, y, z) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  return [
    dx * cam.rx + dz * cam.rz,
    dx * cam.ux + dy * cam.uy + dz * cam.uz,
    dx * cam.fx + dy * cam.fy + dz * cam.fz,
  ];
}

export function camToScreen(cam, c) {
  return {
    x: cam.cx + cam.shakeX + (cam.F * cam.zoom * c[0]) / c[2],
    y: cam.cy + cam.shakeY - (cam.F * cam.zoom * c[1]) / c[2],
    s: (cam.F * cam.zoom) / c[2],
  };
}

export function project(cam, x, y, z) {
  const c = toCam(cam, x, y, z);
  if (c[2] < 0.2) return null;
  return camToScreen(cam, c);
}

/** Screen point -> point on the goal plane (z = 0). */
export function unprojectToGoalPlane(cam, sx, sy) {
  const u = (sx - cam.cx) / cam.F;
  const v = -(sy - cam.cy) / cam.F;
  // ray direction in world space
  const dx = cam.fx + cam.rx * u;
  const dy = v;
  const dz = cam.fz + cam.rz * u;
  if (dz >= -1e-4) return null;
  const t = -cam.z / dz;
  return { x: cam.x + dx * t, y: cam.y + dy * t };
}
