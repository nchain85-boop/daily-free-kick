import { mulberry32, range } from './rng.js';

/**
 * Weather changes how the ball and keeper behave:
 *  - rain: the ball skids on the wet turf and the keeper struggles to hold it
 *  - fog: the goal fades into the murk and the keeper picks the ball up late
 *  - gusty: the wind comes in pulses; the stand flags show when it drops
 */
export const WEATHER = {
  clear: { id: 'clear', name: 'Clear', icon: '☀️', blurb: '' },
  rain: { id: 'rain', name: 'Rain', icon: '🌧️', blurb: 'Skids off the turf. Keeper may spill it.' },
  fog: { id: 'fog', name: 'Fog', icon: '🌫️', blurb: 'Hard to see the goal. Keeper reacts late.' },
  gusty: { id: 'gusty', name: 'Gusts', icon: '💨', blurb: 'Wind comes in gusts. Watch the flags.' },
};

export const DAILY_WEATHER = { clear: 5, rain: 2, fog: 1.5, gusty: 1.5 };
export const PRACTICE_WEATHER = { clear: 4, rain: 2, fog: 1.5, gusty: 1.5 };

function pickWeighted(rng, weights) {
  let roll = rng() * Object.values(weights).reduce((s, w) => s + w, 0);
  for (const [id, w] of Object.entries(weights)) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return 'clear';
}

/**
 * Roll the weather from its own seed so it never disturbs the rest of a
 * round. Returns { id, gust? }.
 */
export function rollWeather(seed, weights) {
  const rng = mulberry32(seed);
  const id = pickWeighted(rng, weights);
  const w = { id };
  if (id === 'gusty') {
    // A pulse of extra wind on top of the steady breeze, blowing roughly the
    // same way (or across the goal when the breeze is calm).
    const ang = (rng() < 0.5 ? 0 : Math.PI) + range(rng, -0.5, 0.5);
    const amp = range(rng, 3, 5.5);
    w.gust = {
      ang,
      rel: range(rng, -0.35, 0.35),
      amp,
      freq: range(rng, 1.1, 1.9), // rad/s: a gust every 3-6 s
      phase: range(rng, 0, Math.PI * 2),
    };
  }
  return w;
}

/** Gust strength 0..1 at time t (seconds on the round's clock). */
export function gustLevel(g, t) {
  const s = 0.5 + 0.5 * Math.sin(g.freq * t + g.phase);
  return s * s; // sharper peaks, longer lulls
}

/** The gust's full-strength vector for this round's breeze. */
export function gustVector(round) {
  const g = round.weather.gust;
  const w = round.wind;
  const a = Math.hypot(w.x, w.z) > 0.8 ? Math.atan2(w.z, w.x) + g.rel : g.ang;
  return { x: Math.cos(a) * g.amp, z: Math.sin(a) * g.amp };
}

/** The wind vector at time t. Steady wind when there are no gusts. */
export function windAt(round, t) {
  const g = round.weather && round.weather.gust;
  if (!g) return round.wind;
  const k = gustLevel(g, t);
  const v = gustVector(round);
  return { x: round.wind.x + v.x * k, z: round.wind.z + v.z * k };
}

/** Surface and keeper modifiers for the physics. */
export function weatherMods(round) {
  const id = round.weather ? round.weather.id : 'clear';
  return {
    wet: id === 'rain',
    fog: id === 'fog',
  };
}
