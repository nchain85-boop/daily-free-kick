import { previousDayKey } from './daily.js';

const KEY = 'daily_free_kick_v2';

const DEFAULTS = {
  version: 2,
  days: {}, // dayKey -> { results: [], score, completed }
  streak: { current: 0, best: 0, lastDay: null },
  settings: { sound: true, haptics: true, guide: true },
  seenTutorial: false,
  practice: { kicks: 0, goals: 0 },
};

export function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || raw.version !== 2) return structuredClone(DEFAULTS);
    return {
      ...structuredClone(DEFAULTS),
      ...raw,
      streak: { ...DEFAULTS.streak, ...raw.streak },
      settings: { ...DEFAULTS.settings, ...raw.settings },
      practice: { ...DEFAULTS.practice, ...raw.practice },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function persist(save) {
  // Keep the last 120 days of history.
  const keys = Object.keys(save.days).sort();
  while (keys.length > 120) delete save.days[keys.shift()];
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* storage full or blocked (private mode) */
  }
}

/** The streak as it stands today: it lapses if yesterday was missed. */
export function currentStreak(save, today) {
  const { lastDay, current } = save.streak;
  if (lastDay === today || lastDay === previousDayKey(today)) return current;
  return 0;
}

export function completeDay(save, today) {
  const s = save.streak;
  if (s.lastDay === today) return;
  s.current = s.lastDay === previousDayKey(today) ? s.current + 1 : 1;
  s.best = Math.max(s.best, s.current);
  s.lastDay = today;
}
