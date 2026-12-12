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
    fx, fz, // forward (horizontal)
    rx: -fz, rz: fx, // right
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
 * A free camera at (x, y, z) facing the horizontal point (lx, lz). Used for
 * replays. Call aimCamera() to re-point it.
 */
export function makeLookCamera(W, H, x, y, z, lx, lz, F) {
  const cam = {
    W, H, F, x, y, z, cx: W / 2, cy: H * 0.56, dolly: 0, side: 0,
    shakeX: 0, shakeY: 0, zoom: 1, free: true,
  };
  aimCamera(cam, lx, lz);
  return cam;
}

export function aimCamera(cam, lx, lz) {
  let fx = lx - cam.x;
  let fz = lz - cam.z;
  const l = Math.hypot(fx, fz) || 1;
  fx /= l;
  fz /= l;
  cam.fx = fx;
  cam.fz = fz;
  cam.rx = -fz;
  cam.rz = fx;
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
  return [dx * cam.rx + dz * cam.rz, dy, dx * cam.fx + dz * cam.fz];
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
