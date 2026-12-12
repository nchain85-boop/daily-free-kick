// Training: five guided drills for new players. Each drill is a fixed kick
// with a ghost swipe to copy and a clear pass condition.

import { buildRound } from './rounds.js';
import { mulberry32 } from './rng.js';

// target: hit this circle on the goal (no keeper unless keeper is set).
// ghost: the swipe the ghost finger demonstrates: aim point, curl, power.
export const DRILLS = [
  {
    id: 'aim', name: 'Aim', icon: '🎯',
    text: 'Swipe from the ball toward the target. Where your swipe points is where the ball goes.',
    d: 17, x: 0, wall: 0, type: 'curl',
    target: { x: -2.4, y: 1.5, r: 0.75 },
    ghost: { x: -2.4, y: 1.5, curl: 0, power: 0.45 },
  },
  {
    id: 'power', name: 'Power', icon: '💥',
    text: 'From further out you need more power. Swipe faster to hit it harder.',
    d: 27, x: 2, wall: 0, type: 'curl',
    target: { x: 2.3, y: 1.4, r: 0.75 },
    ghost: { x: 2.3, y: 1.05, curl: 0, power: 0.95 },
  },
  {
    id: 'curl', name: 'Curl', icon: '🌀',
    text: 'Curve your swipe to bend the ball round the wall. Bulge left to curl it back right.',
    d: 21, x: -4, wall: 4, type: 'curl',
    target: { x: 2.4, y: 1.5, r: 0.8 },
    ghost: { x: 2.4, y: 1.5, curl: 0.85, power: 0.55 },
  },
  {
    id: 'under', name: 'Under the wall', icon: '🐍',
    text: 'This wall always jumps. Pick Driven and swipe hard and low: the ball skims underneath.',
    d: 20, x: 0, wall: 4, jump: true, type: 'driven',
    target: { x: 0.6, y: 0.35, r: 0.75 },
    ghost: { x: 0.6, y: 0.3, curl: 0, power: 0.8 },
  },
  {
    id: 'keeper', name: 'Beat the keeper', icon: '🧤',
    text: 'Now with a keeper. Curl it round the wall and into the top corner, away from him.',
    d: 20, x: 3, wall: 3, type: 'curl', keeper: 0.3,
    ghost: { x: -3, y: 2.0, curl: 0.7, power: 0.6 },
  },
];

export function drillRound(D, i) {
  const rng = mulberry32(0x7472616e + i * 104729);
  const T = {
    title: D.name,
    desc: D.text,
    wall: D.wall,
    distance: [D.d, D.d],
    lateral: [D.x, D.x],
    wind: [0, 0],
    keeper: D.keeper || 0,
    jumpChance: D.jump ? 1 : 0,
    keeperTypes: { steady: 1 },
  };
  const round = buildRound(rng, -1, i, T, { id: 'clear' });
  round.wind = { x: 0, z: 0, speed: 0 };
  const out = { ...round, mode: 'training', drill: D, drillIndex: i };
  if (D.target) {
    out.noKeeper = true;
    out.target = { ...D.target };
  } else {
    out.keeper = { ...round.keeper, agility: D.keeper, x0: round.keeper.x0 };
  }
  return out;
}

/** Did this kick pass the drill? */
export function drillPassed(D, outcome, crossed) {
  if (outcome.kind !== 'GOAL' || !crossed) return false;
  if (!D.target) return true;
  return Math.hypot(crossed.x - D.target.x, crossed.y - D.target.y) <= D.target.r + 0.11;
}

export function trainingSave(save) {
  return (save.training ||= { done: {} });
}
