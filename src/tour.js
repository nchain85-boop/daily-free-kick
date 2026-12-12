// World Tour: 30 hand-made free kicks across six venues. Each kick is built
// from a fixed spec, so it plays the same for everyone, every time.
//
// Stars: one for scoring, one for a goal worth at least `pts` points, one for
// the kick's own challenge. A venue opens once the one before it has enough
// stars.

import { buildRound } from './rounds.js';
import { mulberry32 } from './rng.js';

export const VENUES = [
  { id: 'home', name: 'Home Ground', theme: 'night', blurb: 'Learn the basics under the lights.', need: 0 },
  { id: 'coast', name: 'Coastal Park', theme: 'day', blurb: 'A sea breeze that never settles.', need: 7 },
  { id: 'peaks', name: 'Mountain Arena', theme: 'snow', blurb: 'Thin air, thick fog.', need: 16 },
  { id: 'rain', name: 'Rain City', theme: 'night', blurb: 'It always rains here. Keep it low.', need: 26 },
  { id: 'dome', name: 'Desert Dome', theme: 'dusk', blurb: 'Long range. Let the knuckleball fly.', need: 36 },
  { id: 'final', name: 'The Final', theme: 'night', blurb: 'The best keepers in the world.', need: 48 },
];

// Challenge kinds (the third star). All need a goal.
//  bonus: the goal earns that bonus          shot: scored with that shot type
//  corner: in a top corner                   low: crosses the line below y
//  pts: worth at least that many points
const C = {
  topbins: { bonus: 'TOP BINS', text: 'Score in a top corner' },
  banana: { bonus: 'BANANA', text: 'Bend it 3 m or more' },
  rocket: { bonus: 'ROCKET', text: 'Score with a rocket' },
  under: { bonus: 'UNDER THE WALL', text: 'Go under the jumping wall' },
  post: { bonus: 'OFF THE POST', text: 'Score in off the post' },
  knuckle: { shot: 'knuckle', text: 'Score with a knuckleball' },
  chip: { shot: 'chip', text: 'Score with a chip' },
  driven: { bonus: 'LOW DRIVE', text: 'Score with a low driven shot' },
  low: { low: 0.6, text: 'Keep it below knee height' },
};

// wind: [mph, direction] where L/R blow across the goal, H is into your face
// and T is behind you. jump: does the wall jump? kt: keeper type.
const LEVELS = [
  // Home Ground
  { v: 'home', name: 'First Touch', d: 18, x: 0, wall: 0, wind: [0, 'L'], keeper: 0.2, kt: 'steady', pts: 100, ch: C.topbins, tip: 'Swipe toward a corner. Aim high for top bins.' },
  { v: 'home', name: 'Bend It', d: 20, x: -5, wall: 3, wind: [2, 'R'], keeper: 0.3, kt: 'steady', pts: 125, ch: C.banana, tip: 'Curve your swipe to bend it round the wall.' },
  { v: 'home', name: 'Over the Top', d: 21, x: 2, wall: 4, wind: [0, 'L'], keeper: 0.35, kt: 'steady', pts: 125, ch: C.chip, tip: 'Try the Chip: soft and high over the wall.' },
  { v: 'home', name: 'Sneaky', d: 22, x: -1, wall: 4, jump: true, wind: [2, 'L'], keeper: 0.4, kt: 'gambler', pts: 125, ch: C.under, tip: 'This wall always jumps. Go low underneath.' },
  { v: 'home', name: 'Big Hit', d: 24, x: 4, wall: 3, wind: [3, 'T'], keeper: 0.45, kt: 'steady', pts: 125, ch: C.rocket, tip: 'Flick fast for full power.' },
  // Coastal Park
  { v: 'coast', name: 'Sea Breeze', d: 21, x: 3, wall: 3, wind: [9, 'L'], keeper: 0.45, kt: 'steady', pts: 130, ch: C.topbins, tip: 'The wind pushes left. Aim right of where you want it.' },
  { v: 'coast', name: 'Gusting', d: 22, x: -4, wall: 4, wind: [4, 'R'], wx: 'gusty', keeper: 0.5, kt: 'cat', pts: 130, ch: C.banana, tip: 'Watch the flags. Strike when the gust drops.' },
  { v: 'coast', name: 'Headwind', d: 25, x: 0, wall: 4, wind: [11, 'H'], keeper: 0.5, kt: 'giant', pts: 130, ch: C.low, tip: 'A headwind holds the ball up. Hit it lower.' },
  { v: 'coast', name: 'Wind Assist', d: 27, x: 2, wall: 3, wind: [10, 'T'], keeper: 0.55, kt: 'gambler', pts: 130, ch: C.rocket, tip: 'The wind is behind you. Let it carry.' },
  { v: 'coast', name: 'Storm Front', d: 23, x: 6, wall: 5, wind: [6, 'L'], wx: 'gusty', keeper: 0.6, kt: 'steady', pts: 130, ch: C.topbins, tip: 'Big gusts from the left. Time it.' },
  // Mountain Arena
  { v: 'peaks', name: 'Whiteout', d: 20, x: -2, wall: 3, wind: [2, 'L'], wx: 'fog', keeper: 0.5, kt: 'steady', pts: 130, ch: C.post, tip: 'You can barely see the goal. Trust your aim.' },
  { v: 'peaks', name: 'Ghost Keeper', d: 23, x: 3, wall: 4, wind: [3, 'R'], wx: 'fog', keeper: 0.55, kt: 'cat', pts: 130, ch: C.topbins, tip: 'He reacts late in the fog. Go for the corner.' },
  { v: 'peaks', name: 'Cold Snap', d: 21, x: 0, wall: 5, jump: true, wind: [0, 'L'], keeper: 0.6, kt: 'cat', pts: 130, ch: C.driven, tip: 'The wall jumps every time. Drive it low underneath.' },
  { v: 'peaks', name: 'Summit', d: 26, x: -5, wall: 4, wind: [4, 'L'], wx: 'fog', keeper: 0.6, kt: 'gambler', pts: 130, ch: C.knuckle, tip: 'A knuckleball through the murk.' },
  { v: 'peaks', name: 'Avalanche', d: 24, x: 7, wall: 5, wind: [5, 'R'], keeper: 0.65, kt: 'steady', pts: 130, ch: C.banana, tip: 'Tight angle. Bend it all the way round.' },
  // Rain City
  { v: 'rain', name: 'Puddles', d: 20, x: 1, wall: 3, jump: true, wind: [2, 'L'], wx: 'rain', keeper: 0.55, kt: 'steady', pts: 130, ch: C.under, tip: 'The wet ball skids. Under the wall!' },
  { v: 'rain', name: 'Slippery', d: 22, x: -3, wall: 4, wind: [3, 'R'], wx: 'rain', keeper: 0.6, kt: 'cat', pts: 130, ch: C.driven, tip: 'Hit it hard and low and the keeper may spill it.' },
  { v: 'rain', name: 'Downpour', d: 24, x: 4, wall: 4, wind: [6, 'L'], wx: 'rain', keeper: 0.6, kt: 'giant', pts: 130, ch: C.low, tip: 'Make the Giant get down in the wet.' },
  { v: 'rain', name: 'Floodlights', d: 23, x: -6, wall: 5, wind: [4, 'R'], wx: 'rain', keeper: 0.65, kt: 'gambler', pts: 130, ch: C.topbins, tip: 'He guesses early. Make him guess wrong.' },
  { v: 'rain', name: 'Monsoon', d: 26, x: 0, wall: 5, jump: true, wind: [8, 'H'], wx: 'rain', keeper: 0.7, kt: 'steady', pts: 130, ch: C.knuckle, tip: 'Rain and a headwind. The knuckleball dances.' },
  // Desert Dome
  { v: 'dome', name: 'Heat Haze', d: 27, x: 0, wall: 4, wind: [0, 'L'], keeper: 0.6, kt: 'steady', pts: 140, ch: C.knuckle, tip: 'Long range, no wind. Knuckle it.' },
  { v: 'dome', name: 'Mirage', d: 28, x: -4, wall: 4, wind: [3, 'R'], keeper: 0.65, kt: 'cat', pts: 140, ch: C.topbins, tip: 'The Cat is quick but small. Find the top corner.' },
  { v: 'dome', name: 'Sandstorm', d: 26, x: 5, wall: 5, wind: [7, 'L'], wx: 'gusty', keeper: 0.7, kt: 'gambler', pts: 140, ch: C.rocket, tip: 'Gusts and a gambler. Power through it.' },
  { v: 'dome', name: 'Oasis', d: 29, x: 2, wall: 4, wind: [6, 'T'], keeper: 0.7, kt: 'giant', pts: 140, ch: C.driven, tip: 'Wind behind. Drive it low past the Giant.' },
  { v: 'dome', name: 'Scorcher', d: 30, x: -3, wall: 5, wind: [4, 'L'], keeper: 0.75, kt: 'steady', pts: 140, ch: C.knuckle, tip: 'From 30 metres. Only a knuckleball will do.' },
  // The Final
  { v: 'final', name: 'Quarter-Final', d: 23, x: -4, wall: 5, jump: true, wind: [4, 'R'], keeper: 0.8, kt: 'cat', pts: 150, ch: C.topbins, tip: 'Elite keepers from here on.' },
  { v: 'final', name: 'Semi-Final', d: 25, x: 5, wall: 5, wind: [7, 'L'], wx: 'rain', keeper: 0.85, kt: 'gambler', pts: 150, ch: C.banana, tip: 'Rain, wind and a gambler.' },
  { v: 'final', name: 'Extra Time', d: 22, x: 0, wall: 5, jump: true, wind: [3, 'H'], wx: 'fog', keeper: 0.85, kt: 'giant', pts: 150, ch: C.chip, tip: 'Fog rolls in. Float one over.' },
  { v: 'final', name: 'Last Minute', d: 27, x: -2, wall: 5, wind: [8, 'R'], wx: 'gusty', keeper: 0.9, kt: 'steady', pts: 150, ch: C.knuckle, tip: 'Everything on one kick.' },
  { v: 'final', name: 'The Trophy', d: 28, x: 4, wall: 5, jump: true, wind: [6, 'L'], keeper: 0.97, kt: 'cat', pts: 150, ch: C.topbins, tip: 'Win it all.' },
];

export const TOUR = LEVELS.map((l, i) => ({
  ...l,
  i,
  id: `t${i + 1}`,
  venue: VENUES.findIndex((v) => v.id === l.v),
  num: (i % 5) + 1,
}));

const WIND_DIR = { L: Math.PI, R: 0, H: Math.PI / 2, T: -Math.PI / 2 };

/** Build the round for a tour kick. */
export function tourRound(L) {
  const rng = mulberry32(0x70757200 + L.i * 7919);
  const T = {
    title: L.name,
    desc: L.tip,
    wall: L.wall,
    distance: [L.d, L.d],
    lateral: [L.x, L.x],
    wind: [0, 0],
    keeper: L.keeper,
    jumpChance: L.jump ? 1 : 0,
    keeperTypes: { [L.kt]: 1 },
  };
  let weather = { id: L.wx || 'clear' };
  if (L.wx === 'gusty') {
    weather = { id: 'gusty', gust: { ang: WIND_DIR[L.wind[1]], rel: 0, amp: 4.5, freq: 1.5, phase: L.i } };
  }
  const round = buildRound(rng, -1, L.i, T, weather);
  const ms = L.wind[0] / 2.237;
  // H blows toward the kicker (+z), T toward the goal (-z).
  const a = WIND_DIR[L.wind[1]];
  round.wind = { x: Math.cos(a) * ms, z: Math.sin(a) * ms, speed: ms };
  round.keeper.agility = L.keeper;
  return { ...round, mode: 'tour', tour: L };
}

/** Stars (0-3) for one kick of a tour level. */
export function starsFor(L, outcome, shotType, crossed) {
  if (outcome.kind !== 'GOAL') return { stars: 0, got: [false, false, false] };
  const ch = L.ch;
  let third = false;
  if (ch.bonus) third = outcome.bonuses.includes(ch.bonus);
  else if (ch.shot) third = shotType === ch.shot;
  else if (ch.low) third = !!crossed && crossed.y < ch.low;
  const got = [true, outcome.pts >= L.pts, third];
  return { stars: got.filter(Boolean).length, got };
}

export function tourSave(save) {
  return (save.tour ||= { stars: {} });
}

export function totalStars(save) {
  return Object.values(tourSave(save).stars).reduce((s, n) => s + n, 0);
}

export function venueUnlocked(save, vi) {
  return totalStars(save) >= VENUES[vi].need;
}

/** A level is open if its venue is, and the kick before it (in that venue) has a star. */
export function levelUnlocked(save, L) {
  if (!venueUnlocked(save, L.venue)) return false;
  if (L.num === 1) return true;
  return (tourSave(save).stars[TOUR[L.i - 1].id] || 0) > 0;
}

export const STAR_TEXT = (L) => [
  'Score',
  `Score ${L.pts}+ points`,
  L.ch.text,
];
