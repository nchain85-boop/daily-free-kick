// Progression: XP and levels, lifetime stats, achievements and unlockable
// cosmetics. Pure logic on the save object; no DOM here.

import { weekKeys, weekStartKey } from './daily.js';

export const BALLS = [
  { id: 'classic', name: 'Classic', base: '#ffffff', panel: '#111827', unlock: { level: 1 } },
  { id: 'midnight', name: 'Midnight', base: '#1e293b', panel: '#38bdf8', unlock: { level: 2 } },
  { id: 'leather', name: 'Old Leather', base: '#b06a32', panel: '#5b3416', seams: true, unlock: { level: 4 } },
  { id: 'neon', name: 'Neon', base: '#0b1720', panel: '#38f29d', glow: '#38f29d', unlock: { level: 6 } },
  { id: 'ruby', name: 'Ruby', base: '#fb7185', panel: '#4c0519', unlock: { level: 9 } },
  { id: 'golden', name: 'Golden', base: '#fcd34d', panel: '#92400e', glow: '#fbbf24', unlock: { ach: 'perfect' } },
  { id: 'inferno', name: 'Inferno', base: '#f97316', panel: '#450a0a', glow: '#f97316', unlock: { ach: 'streak7' } },
  { id: 'storm', name: 'Storm', base: '#334155', panel: '#e0f2fe', glow: '#7dd3fc', unlock: { ach: 'allweather' } },
  { id: 'butterfly', name: 'Butterfly', base: '#fef9c3', panel: '#a855f7', unlock: { ach: 'knuckle' } },
  { id: 'globe', name: 'Globe', base: '#38bdf8', panel: '#16a34a', glow: '#7dd3fc', unlock: { ach: 'tourwin' } },
  { id: 'silverware', name: 'Silverware', base: '#e2e8f0', panel: '#b45309', glow: '#f8fafc', seams: true, unlock: { ach: 'cup1' } },
];

export const TRAILS = [
  { id: 'mint', name: 'Mint', colors: ['#38f29d'], unlock: { level: 1 } },
  { id: 'ice', name: 'Ice', colors: ['#e0f2fe', '#38bdf8'], unlock: { level: 3 } },
  { id: 'fire', name: 'Fire', colors: ['#fde047', '#f97316', '#ef4444'], unlock: { level: 5 } },
  { id: 'gold', name: 'Gold Dust', colors: ['#fef3c7', '#fbbf24'], unlock: { level: 8 } },
  { id: 'rainbow', name: 'Rainbow', colors: ['#f43f5e', '#f59e0b', '#84cc16', '#06b6d4', '#8b5cf6'], unlock: { ach: 'topbins10' } },
];

export const STADIUMS = [
  { id: 'night', name: 'Floodlit Night', unlock: { level: 1 } },
  { id: 'dusk', name: 'Golden Hour', unlock: { level: 3 } },
  { id: 'day', name: 'Matchday Sun', unlock: { level: 5 } },
  { id: 'snow', name: 'Winter Night', unlock: { level: 7 } },
];

// The kicker's kit. Seen from behind, so the number is on the back.
export const KITS = [
  { id: 'home', name: 'Home', shirt: '#10b981', sleeve: '#10b981', shorts: '#0b1720', socks: '#10b981', trim: '#f8fafc', unlock: { level: 1 } },
  { id: 'away', name: 'Away', shirt: '#f8fafc', sleeve: '#0f172a', shorts: '#0f172a', socks: '#f8fafc', trim: '#0f172a', unlock: { level: 2 } },
  { id: 'claret', name: 'Claret & Blue', shirt: '#7f1d3f', sleeve: '#7dd3fc', shorts: '#f8fafc', socks: '#7f1d3f', trim: '#f8fafc', unlock: { level: 4 } },
  { id: 'tangerine', name: 'Tangerine', shirt: '#f97316', sleeve: '#111827', shorts: '#111827', socks: '#f97316', trim: '#111827', unlock: { level: 6 } },
  { id: 'blackout', name: 'Blackout', shirt: '#0b0f19', sleeve: '#0b0f19', shorts: '#0b0f19', socks: '#fbbf24', trim: '#fbbf24', unlock: { level: 10 } },
  { id: 'globetrotter', name: 'Globetrotter', shirt: '#0ea5e9', sleeve: '#f8fafc', shorts: '#0c4a6e', socks: '#0ea5e9', trim: '#facc15', unlock: { ach: 'tour45' } },
  { id: 'champions', name: 'Champions', shirt: '#f8fafc', sleeve: '#fbbf24', shorts: '#fbbf24', socks: '#f8fafc', trim: '#b45309', unlock: { ach: 'cupgold' } },
  { id: 'legend', name: 'Legend', shirt: '#fbbf24', sleeve: '#fbbf24', shorts: '#f8fafc', socks: '#fbbf24', trim: '#0b0f19', unlock: { ach: 'showdown' } },
];

export const ACHIEVEMENTS = [
  { id: 'first_goal', icon: '⚽', name: 'Off the Mark', desc: 'Score your first goal.', test: (P) => P.goals >= 1 },
  { id: 'top_bins', icon: '🎯', name: 'Top Bins', desc: 'Score in a top corner.', test: (P) => P.topBins >= 1 },
  { id: 'banana', icon: '🍌', name: 'Banana Kick', desc: 'Bend in a big curler.', test: (P) => P.bananas >= 1 },
  { id: 'rocket', icon: '🚀', name: 'Rocket', desc: 'Score with a full-power strike.', test: (P) => P.rockets >= 1 },
  { id: 'post_in', icon: '🟨', name: 'Off the Post', desc: 'Score in off the woodwork.', test: (P) => P.postIns >= 1 },
  { id: 'under_wall', icon: '🐍', name: 'Sneaky', desc: 'Score under a jumping wall.', test: (P) => P.underWall >= 1 },
  { id: 'woodwork5', icon: '🔔', name: 'Woodworker', desc: 'Hit the woodwork 5 times.', test: (P) => P.woodwork >= 5 },
  { id: 'daily_done', icon: '📅', name: 'Matchday', desc: 'Finish a daily challenge.', test: (P) => P.dailyDone >= 1 },
  { id: 'hattrick', icon: '🎩', name: 'Hat-trick', desc: 'Score 3 in a row in one daily.', test: (P, ev) => ev && ev.runOfGoals >= 3 },
  { id: 'score500', icon: '💰', name: 'Half a Grand', desc: 'Score 500+ points in a daily.', test: (P) => P.bestDaily >= 500 },
  { id: 'perfect', icon: '🌟', name: 'Perfect Day', desc: 'Score all 5 daily kicks.', test: (P) => P.perfect >= 1 },
  { id: 'showdown', icon: '👑', name: 'Showdown King', desc: 'Score the final daily kick.', test: (P) => P.showdowns >= 1 },
  { id: 'streak3', icon: '🔥', name: 'On a Roll', desc: 'Play 3 days in a row.', test: (P, ev, save) => save.streak.best >= 3 },
  { id: 'streak7', icon: '📆', name: 'Week of Wonders', desc: 'Play 7 days in a row.', test: (P, ev, save) => save.streak.best >= 7 },
  { id: 'streak30', icon: '🏅', name: 'Iron Legs', desc: 'Play 30 days in a row.', test: (P, ev, save) => save.streak.best >= 30 },
  { id: 'topbins10', icon: '🖼️', name: 'Picture Frame', desc: 'Score 10 top-corner goals.', test: (P) => P.topBins >= 10 },
  { id: 'practice50', icon: '🏋️', name: 'Training Ground', desc: 'Score 50 goals in practice.', test: (P) => P.practiceGoals >= 50 },
  { id: 'goals100', icon: '💯', name: 'Centurion', desc: 'Score 100 goals in total.', test: (P) => P.goals >= 100 },
  { id: 'cup1', icon: '🏆', name: 'Cup Run', desc: 'Finish all 7 dailies in one week.', test: (P) => P.cupsWon >= 1 },
  { id: 'cupgold', icon: '🥇', name: 'Golden Week', desc: 'Score 3000+ in one Weekly Cup.', test: (P) => P.bestWeek >= 3000 },
  { id: 'keeper10', icon: '🧤', name: 'Keeper Killer', desc: 'Score 10 in a row in Beat the Keeper.', test: (P) => P.keeperBest >= 10 },
  { id: 'allweather', icon: '⛈️', name: 'All-Weather', desc: 'Score in rain, fog and gusts.', test: (P) => P.wxGoals.rain > 0 && P.wxGoals.fog > 0 && P.wxGoals.gusty > 0 },
  { id: 'spill', icon: '🧼', name: 'Butterfingers', desc: 'Score when the keeper spills a wet ball.', test: (P) => P.spills >= 1 },
  { id: 'knuckle', icon: '🦋', name: 'Butterfly', desc: 'Score a knuckleball.', test: (P) => P.knuckles >= 1 },
  { id: 'chip', icon: '🪂', name: 'Lofted', desc: 'Score with a chip over the wall.', test: (P) => P.chips >= 1 },
  { id: 'arsenal', icon: '🧰', name: 'Full Repertoire', desc: 'Score with all four shot types.', test: (P) => P.typeGoals.curl > 0 && P.typeGoals.knuckle > 0 && P.typeGoals.driven > 0 && P.typeGoals.chip > 0 },
  { id: 'tour10', icon: '🌍', name: 'Passport', desc: 'Earn 10 World Tour stars.', test: (P) => P.tourStars >= 10 },
  { id: 'tour45', icon: '✈️', name: 'Frequent Flyer', desc: 'Earn 45 World Tour stars.', test: (P) => P.tourStars >= 45 },
  { id: 'tourwin', icon: '🏆', name: 'World Champion', desc: 'Score in The Trophy, the last World Tour kick.', test: (P) => P.tourWon >= 1 },
  { id: 'tour90', icon: '💫', name: 'Perfectionist', desc: 'Earn all 90 World Tour stars.', test: (P) => P.tourStars >= 90 },
  { id: 'targets1000', icon: '🎯', name: 'Sharpshooter', desc: 'Score 1000 in Target Practice.', test: (P) => P.targetsBest >= 1000 },
];

const LIFETIME = {
  kicks: 0, goals: 0, topBins: 0, bananas: 0, rockets: 0, postIns: 0, underWall: 0,
  woodwork: 0, saves: 0, blocks: 0, misses: 0, practiceKicks: 0, practiceGoals: 0,
  dailyDone: 0, perfect: 0, showdowns: 0, bestDaily: 0, dist: [0, 0, 0, 0, 0, 0],
  keeperBest: 0, targetsBest: 0, keeperRuns: 0, targetRuns: 0,
  cupsWon: 0, bestWeek: 0, lastCup: '',
  wxGoals: { rain: 0, fog: 0, gusty: 0 }, spills: 0,
  tourStars: 0, tourWon: 0,
  knuckles: 0, chips: 0, typeGoals: { curl: 0, knuckle: 0, driven: 0, chip: 0 },
};

export function ensureProgress(save) {
  const p = (save.progress ||= {});
  p.xp ||= 0;
  p.achievements ||= {};
  p.equipped = { ball: 'classic', trail: 'mint', stadium: 'night', kit: 'home', ...p.equipped };
  p.stats = { ...structuredClone(LIFETIME), ...p.stats };
  return p;
}

/** XP needed to reach a level: 0, 500, 1500, 3000, 5000, ... */
export const xpForLevel = (L) => 250 * (L - 1) * L;

export function levelInfo(xp) {
  let L = 1;
  while (xp >= xpForLevel(L + 1)) L++;
  const lo = xpForLevel(L);
  const hi = xpForLevel(L + 1);
  return { level: L, into: xp - lo, span: hi - lo, pct: (xp - lo) / (hi - lo) };
}

export function isUnlocked(save, item) {
  const u = item.unlock || {};
  if (u.level) return levelInfo(save.progress.xp).level >= u.level;
  if (u.ach) return !!save.progress.achievements[u.ach];
  return true;
}

export function unlockText(item) {
  const u = item.unlock || {};
  if (u.level) return `Reach level ${u.level}`;
  if (u.ach) {
    const a = ACHIEVEMENTS.find((x) => x.id === u.ach);
    return `Earn "${a ? a.name : u.ach}"`;
  }
  return '';
}

const ALL_ITEMS = () => [
  ...BALLS.map((i) => ({ ...i, kind: 'ball' })),
  ...TRAILS.map((i) => ({ ...i, kind: 'trail' })),
  ...STADIUMS.map((i) => ({ ...i, kind: 'stadium' })),
  ...KITS.map((i) => ({ ...i, kind: 'kit' })),
];

function checkAchievements(save, ev) {
  const P = save.progress.stats;
  const got = [];
  for (const a of ACHIEVEMENTS) {
    if (save.progress.achievements[a.id]) continue;
    if (a.test(P, ev, save)) {
      save.progress.achievements[a.id] = new Date().toISOString().slice(0, 10);
      got.push(a);
    }
  }
  return got;
}

/**
 * Apply one finished kick (and, when it completes a daily, the day).
 * Returns what the player earned: { xp, levelUp, achievements, items }.
 */
export const MEDALS = [
  { id: 'bronze', name: 'Bronze', at: 1000, icon: '🥉' },
  { id: 'silver', name: 'Silver', at: 2000, icon: '🥈' },
  { id: 'gold', name: 'Gold', at: 3000, icon: '🥇' },
];

/** The Weekly Cup for the week containing dayKey (Monday to Sunday, UTC). */
export function weekSummary(save, dayKey) {
  const days = weekKeys(dayKey).map((key) => {
    const d = save.days[key];
    return {
      key,
      score: d ? d.score : 0,
      done: !!(d && d.completed),
      today: key === dayKey,
      future: key > dayKey,
    };
  });
  const total = days.reduce((s, d) => s + (d.done ? d.score : 0), 0);
  const done = days.filter((d) => d.done).length;
  const medal = [...MEDALS].reverse().find((m) => total >= m.at) || null;
  const next = MEDALS.find((m) => total < m.at) || null;
  return { week: weekStartKey(dayKey), days, total, done, complete: done === 7, medal, next };
}

export function applyKick(save, { mode, outcome, kickIndex, dayResults, dayDone, dayKey, weather, shotType, bonusXp = 0 }) {
  const prog = ensureProgress(save);
  const P = prog.stats;
  const before = new Set(ALL_ITEMS().filter((i) => isUnlocked(save, i)).map((i) => `${i.kind}:${i.id}`));
  const lvlBefore = levelInfo(prog.xp).level;

  const goal = outcome.kind === 'GOAL';
  const b = outcome.bonuses || [];
  P.kicks++;
  if (mode === 'practice') {
    P.practiceKicks++;
    if (goal) P.practiceGoals++;
  }
  if (goal) P.goals++;
  if (goal && weather && weather in P.wxGoals) P.wxGoals[weather]++;
  if (goal && outcome.label === 'SPILLED IT!') P.spills++;
  if (b.includes('KNUCKLEBALL')) P.knuckles++;
  if (b.includes('CHIPPED')) P.chips++;
  if (goal && shotType && shotType in P.typeGoals) P.typeGoals[shotType]++;
  if (b.includes('TOP BINS')) P.topBins++;
  if (b.includes('BANANA')) P.bananas++;
  if (b.includes('ROCKET')) P.rockets++;
  if (b.includes('OFF THE POST')) P.postIns++;
  if (b.includes('UNDER THE WALL')) P.underWall++;
  if (outcome.kind === 'WOODWORK' || b.includes('OFF THE POST')) P.woodwork++;
  if (outcome.kind === 'SAVED') P.saves++;
  if (outcome.kind === 'BLOCKED') P.blocks++;
  if (outcome.kind === 'MISS') P.misses++;
  if (mode === 'daily' && goal && kickIndex === 4) P.showdowns++;

  // Practice and challenges earn half XP so the daily stays the main event.
  const xp = Math.round(outcome.pts * (mode === 'daily' ? 1 : 0.5)) + (mode === 'daily' ? 10 : 2) + bonusXp;
  prog.xp += xp;

  let runOfGoals = 0;
  if (mode === 'daily' && dayResults) {
    let run = 0;
    for (const r of dayResults) {
      run = r.kind === 'GOAL' ? run + 1 : 0;
      runOfGoals = Math.max(runOfGoals, run);
    }
  }
  if (dayDone) {
    const goals = dayResults.filter((r) => r.kind === 'GOAL').length;
    const score = dayResults.reduce((s, r) => s + r.pts, 0);
    P.dailyDone++;
    P.dist[goals]++;
    if (goals === 5) P.perfect++;
    P.bestDaily = Math.max(P.bestDaily, score);
    prog.xp += 50; // completion bonus
  }
  let cup = null;
  if (dayDone && dayKey) {
    const wk = weekSummary(save, dayKey);
    P.bestWeek = Math.max(P.bestWeek, wk.total);
    if (wk.complete && P.lastCup !== wk.week) {
      P.lastCup = wk.week;
      P.cupsWon++;
      prog.xp += 250; // lifting the cup
      cup = wk;
    }
  }

  const achievements = checkAchievements(save, { runOfGoals });
  const lvlAfter = levelInfo(prog.xp).level;
  const items = ALL_ITEMS().filter((i) => isUnlocked(save, i) && !before.has(`${i.kind}:${i.id}`));
  return { xp, levelUp: lvlAfter > lvlBefore ? lvlAfter : null, achievements, items, cup };
}

/** Re-check streak achievements after the streak changes. */
export function checkStreaks(save) {
  ensureProgress(save);
  return checkAchievements(save, null);
}

export function equipped(save) {
  const e = ensureProgress(save).equipped;
  const pick = (list, id) => list.find((i) => i.id === id && isUnlocked(save, i)) || list[0];
  return {
    ball: pick(BALLS, e.ball), trail: pick(TRAILS, e.trail), stadium: pick(STADIUMS, e.stadium), kit: pick(KITS, e.kit),
  };
}

/** Record the end of a challenge run. mode: 'keeper' | 'targets'. */
export function finishChallenge(save, mode, score) {
  const P = ensureProgress(save).stats;
  const key = mode === 'keeper' ? 'keeperBest' : 'targetsBest';
  const prev = P[key];
  P[key] = Math.max(prev, score);
  if (mode === 'keeper') P.keeperRuns++;
  else P.targetRuns++;
  return { best: P[key], newBest: score > prev && score > 0, achievements: checkAchievements(save, null) };
}
