// Headless balance check: for a range of days, brute-force a grid of shots
// at every daily kick and report how many score. Every kick must be
// scoreable, and difficulty should rise from kick 1 to kick 5.
import { dailyRounds } from '../src/rounds.js';
import { computeLaunch } from '../src/aim.js';
import { createShot, stepShot } from '../src/shot.js';
import { SIM_DT } from '../src/constants.js';

function runShot(round, target, power, curl) {
  const launch = computeLaunch(round.ball.x, round.ball.z, target, power, curl);
  const S = createShot(round, launch);
  for (let i = 0; i < 480 * 5 && !S.outcome; i++) stepShot(S, SIM_DT);
  return S.outcome || { kind: 'TIMEOUT' };
}

const days = Number(process.argv[2] || 5);
const start = Date.parse('2026-12-12T00:00:00Z');
const tally = [0, 1, 2, 3, 4].map(() => ({ shots: 0, goals: 0, kinds: {}, zero: 0 }));
const byWeather = {};
const xs = [-4.5, -3.5, -2.8, -2, -1, 0, 1, 2, 2.8, 3.5, 4.5];
const ys = [0.3, 1.0, 1.7, 2.3, 2.8];
const powers = [0, 0.35, 0.7, 1];
const curls = [-1, -0.5, 0, 0.5, 1];

for (let d = 0; d < days; d++) {
  const key = new Date(start + d * 86400000).toISOString().slice(0, 10);
  dailyRounds(key).forEach((r, i) => {
    const wx = (byWeather[r.weather.id] ||= { shots: 0, goals: 0, days: new Set() });
    wx.days.add(key);
    let goals = 0;
    for (const x of xs) for (const y of ys) for (const p of powers) for (const c of curls) {
      const o = runShot(r, { x, y }, p, c);
      tally[i].shots++;
      tally[i].kinds[o.kind] = (tally[i].kinds[o.kind] || 0) + 1;
      if (o.kind === 'GOAL') goals++;
      wx.shots++;
      if (o.kind === 'GOAL') wx.goals++;
    }
    tally[i].goals += goals;
    if (goals === 0) {
      tally[i].zero++;
      console.log(`  ! ${key} kick ${i + 1} has no scoring shot in the grid`);
    }
  });
}

tally.forEach((t, i) => {
  const pct = ((100 * t.goals) / t.shots).toFixed(1);
  const kinds = Object.entries(t.kinds).map(([k, v]) => `${k} ${((100 * v) / t.shots).toFixed(0)}%`).join(', ');
  console.log(`Kick ${i + 1}: ${pct}% of grid shots score | ${kinds} | unscoreable days: ${t.zero}`);
});
console.log(`Weather: ${Object.entries(byWeather).map(([id, w]) => `${id} ${w.days.size}d ${((100 * w.goals) / w.shots).toFixed(1)}%`).join(', ')}`);
if (tally.some((t) => t.zero > 0)) process.exitCode = 1;
