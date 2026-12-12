import { rngFrom, mulberry32, range, sign, clamp } from './rng.js';
import { GOAL_HALF_W, WALL_DIST, PLAYER_SPACING } from './constants.js';
import { rollWeather, DAILY_WEATHER, PRACTICE_WEATHER } from './weather.js';

const TIERS = [
  {
    title: 'Warm-Up',
    desc: 'No wall. Pick a corner and find your range.',
    wall: 0, distance: [18, 21], lateral: [-4, 4], wind: [0, 0.8],
    keeper: 0.3, jumpChance: 0, keeperTypes: { steady: 1 },
  },
  {
    title: 'Three-Man Wall',
    desc: 'Bend it round the wall into the far side.',
    wall: 3, distance: [20, 24], lateral: [-8, 8], wind: [0, 2],
    keeper: 0.45, jumpChance: 0.3,
  },
  {
    title: 'Crosswind',
    desc: 'Read the wind and let it carry your curl.',
    wall: 4, distance: [21, 25], lateral: [-6, 6], wind: [3, 5.5],
    keeper: 0.55, jumpChance: 0.5,
  },
  {
    title: 'Five-Man Wall',
    desc: 'Over the top with a softer strike, or curl it round.',
    wall: 5, distance: [19, 23], lateral: [-4, 4], wind: [0, 2.5],
    keeper: 0.65, jumpChance: 0.7,
  },
  {
    title: 'Top-Bin Showdown',
    desc: 'Long range, sharp keeper. Top corners pay +50.',
    wall: 5, distance: [26, 30], lateral: [-6, 6], wind: [3, 6],
    keeper: 0.97, jumpChance: 0.85,
  },
];

const KITS = [
  { shirt: '#e11d48', shorts: '#111827' },
  { shirt: '#2563eb', shorts: '#f8fafc' },
  { shirt: '#f97316', shorts: '#1f2937' },
  { shirt: '#7c3aed', shorts: '#f8fafc' },
  { shirt: '#f8fafc', shorts: '#0f172a' },
  { shirt: '#0f766e', shorts: '#f8fafc' },
];

/**
 * weather: a rolled weather object, or a weights table to roll from the
 * round's own keeper seed. Either way the rest of the round is unchanged.
 */
export function buildRound(rng, tierIndex, index, custom, weather = PRACTICE_WEATHER) {
  const T = custom || TIERS[tierIndex];
  const dist = range(rng, ...T.distance);
  const bx = clamp(range(rng, ...T.lateral), -dist * 0.55, dist * 0.55);
  const bz = Math.sqrt(dist * dist - bx * bx);

  // Wind: mostly a crosswind, with some head/tail component.
  const windSpeed = range(rng, ...T.wind);
  const windAngle = (rng() < 0.5 ? 0 : Math.PI) + range(rng, -0.6, 0.6);
  const wind = {
    x: Math.cos(windAngle) * windSpeed,
    z: Math.sin(windAngle) * windSpeed,
    speed: windSpeed,
  };

  // Wall: the end man lines up just outside the near post, the rest
  // stretch back toward the middle of the goal.
  const players = [];
  let side = bx > 0.8 ? 1 : bx < -0.8 ? -1 : sign(rng);
  if (T.wall > 0) {
    const markX = side * (GOAL_HALF_W + 0.3);
    let dx = markX - bx;
    let dz = -bz;
    const len = Math.hypot(dx, dz);
    dx /= len;
    dz /= len;
    const ex = bx + dx * WALL_DIST;
    const ez = bz + dz * WALL_DIST;
    let px = -dz;
    let pz = dx;
    if (px * -side < 0) {
      px = -px;
      pz = -pz;
    }
    for (let i = 0; i < T.wall; i++) {
      players.push({ x: ex + px * i * PLAYER_SPACING, z: ez + pz * i * PLAYER_SPACING });
    }
  }
  const jump = T.wall > 0 && rng() < T.jumpChance;
  const jumpDelay = range(rng, 0.05, 0.14);

  const agility = clamp(T.keeper + range(rng, -0.05, 0.05), 0, 1);
  const keeperX = T.wall > 0
    ? -side * (0.35 + 0.08 * T.wall)
    : clamp(bx * 0.1, -0.6, 0.6);

  // Keeper personality: drawn from its own stream so the rest of the round
  // stays exactly as it was before personalities existed.
  const keeperSeed = Math.floor(rng() * 4294967296);
  const typeRng = mulberry32(keeperSeed ^ 0x6b6565);
  const weights = T.keeperTypes || { steady: 1, gambler: 1, giant: 1, cat: 1 };
  let roll = typeRng() * Object.values(weights).reduce((s, w) => s + w, 0);
  let keeperType = 'steady';
  for (const [id, w] of Object.entries(weights)) {
    roll -= w;
    if (roll <= 0) {
      keeperType = id;
      break;
    }
  }

  const wx = weather.id ? weather : rollWeather(keeperSeed ^ 0x776561, weather);

  return {
    index,
    tier: tierIndex,
    weather: wx,
    title: T.title,
    desc: T.desc,
    dist,
    ball: { x: bx, z: bz },
    wind,
    wall: { players, jump, jumpDelay, side },
    keeper: { agility, x0: keeperX, seed: keeperSeed, type: keeperType },
    kit: KITS[Math.floor(rng() * KITS.length)],
  };
}

/** The day's weather: one forecast for all five kicks. */
export function dailyWeather(dayKey) {
  return rollWeather(Math.floor(rngFrom(`dfk-wx:${dayKey}`)() * 4294967296), DAILY_WEATHER);
}

export function dailyRounds(dayKey) {
  const wx = dailyWeather(dayKey);
  return TIERS.map((_, i) => buildRound(rngFrom(`dfk:${dayKey}:${i}`), i, i, undefined, wx));
}

/**
 * Beat the Keeper: no wall, sudden death. Each goal pushes the ball further
 * out and wider and sharpens the keeper.
 */
export function keeperRound(seed, n) {
  const rng = mulberry32(seed);
  const T = {
    title: 'Beat the Keeper',
    desc: 'No wall. Keep scoring.',
    wall: 0,
    distance: [Math.min(16 + n * 0.45, 26), Math.min(19 + n * 0.5, 30)],
    lateral: [-Math.min(3 + n * 0.35, 9), Math.min(3 + n * 0.35, 9)],
    wind: [0, Math.min(n * 0.25, 4)],
    keeper: Math.min(0.3 + n * 0.035, 1),
    jumpChance: 0,
  };
  return { ...buildRound(rng, -1, n, T), mode: 'keeper' };
}

/** Target Practice: an empty goal with a target to hit. */
export function targetRound(seed, n) {
  const rng = mulberry32(seed);
  const T = {
    title: 'Target Practice', desc: 'Hit the target.', wall: 0,
    distance: [17, 23], lateral: [-6, 6], wind: [0, 1.2], keeper: 0, jumpChance: 0,
  };
  const round = buildRound(rng, -1, n, T, { id: 'clear' });
  // Targets shrink as the run goes on and favour the corners.
  const r = Math.max(0.42, 0.75 - n * 0.02);
  const corner = rng() < 0.6;
  const x = corner ? sign(rng) * range(rng, 2.0, GOAL_HALF_W - r - 0.1) : range(rng, -2.4, 2.4);
  const y = corner ? range(rng, 1.4, 2.44 - r - 0.08) : range(rng, r + 0.15, 2.44 - r - 0.08);
  return { ...round, mode: 'targets', noKeeper: true, target: { x, y, r } };
}

/** A random practice kick. Tier 1-4 so there is always a wall to beat. */
export function practiceRound(seed, index) {
  const rng = mulberry32(seed);
  const tier = 1 + Math.floor(rng() * 4);
  return buildRound(rng, tier, index);
}
