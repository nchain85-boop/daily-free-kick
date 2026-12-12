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

/** Monday (UTC) of the week containing key. Weeks run Monday to Sunday. */
export function weekStartKey(key) {
  const ms = keyToMs(key);
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // 0 = Monday
  return utcDayKey(new Date(ms - dow * DAY_MS));
}

/** The seven day keys of key's week, Monday first. */
export function weekKeys(key) {
  const start = keyToMs(weekStartKey(key));
  return Array.from({ length: 7 }, (_, i) => utcDayKey(new Date(start + i * DAY_MS)));
}

/** Milliseconds until the next Monday 00:00 UTC. */
export function msUntilNextWeek(now = Date.now()) {
  const key = utcDayKey(new Date(now));
  return keyToMs(weekStartKey(key)) + 7 * DAY_MS - now;
}
