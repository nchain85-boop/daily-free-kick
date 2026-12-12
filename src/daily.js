// The daily challenge rolls over at midnight UTC so everyone in the world
// plays the same five kicks and shared results compare like for like.

export const LAUNCH_DAY = '2026-12-12';
const DAY_MS = 86400000;

export function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

const keyToMs = (key) => Date.parse(`${key}T00:00:00Z`);

export function dayNumber(key) {
  return Math.round((keyToMs(key) - keyToMs(LAUNCH_DAY)) / DAY_MS) + 1;
}

export function previousDayKey(key) {
  return utcDayKey(new Date(keyToMs(key) - DAY_MS));
}

export function msUntilNextDay(now = Date.now()) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now;
}

export function formatCountdown(ms) {
  const mins = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
