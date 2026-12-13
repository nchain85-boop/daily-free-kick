import './style.css';
import { AIM_GAIN, SIM_DT, GOAL_H, KEEPER_Z } from './constants.js';
import { utcDayKey, dayNumber, msUntilNextDay, formatCountdown } from './daily.js';
import { dailyRounds, dailyWeather, practiceRound, keeperRound, targetRound } from './rounds.js';
import { makeBall } from './physics.js';
import { analyzeSwipe, computeLaunch, SHOT_TYPES } from './aim.js';
import { KEEPER_TYPES, createKeeper, idleKeeper, animateKeeper } from './keeper.js';
import { createShot, stepShot, isDramatic } from './shot.js';
import { makeCamera, makeLookCamera, aimCamera, placeCamera, project, unprojectToGoalPlane } from './camera.js';
import { drawScene } from './render.js';
import { Sound, vibrate } from './audio.js';
import { loadSave, persist, currentStreak, completeDay } from './storage.js';
import { clamp } from './rng.js';
import { ensureProgress, applyKick, checkStreaks, equipped, finishChallenge, weekSummary } from './progress.js';
import { renderLevel, renderStats, renderAchievements, renderLocker, renderCup } from './sheets.js';
import { initPWA } from './pwa.js';
import { renderShareCard, canvasToFile, compactPath } from './sharecard.js';
import { commentaryFor } from './commentary.js';
import { WEATHER, windAt, gustLevel, gustVector } from './weather.js';
import { DRILLS, drillRound, drillPassed, trainingSave } from './training.js';
import { TOUR, VENUES, tourRound, starsFor, tourSave, totalStars, venueUnlocked, levelUnlocked } from './tour.js';
import { createKicker, startRunUp, snapToStrike, setKickerMood, updateKicker, kickerView } from './kicker.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const DAILY_KICKS = 5;
const TARGET_TIME = 60;
const CHALLENGE = (m) => m === 'keeper' || m === 'targets';
const EMOJI = { TOP: '🎯', GOAL: '⚽', WOODWORK: '🟨', SAVED: '🧤', BLOCKED: '🧱', MISS: '⬜' };
const finePointer = window.matchMedia('(pointer: fine)').matches;

const save = loadSave();
ensureProgress(save);
let look = equipped(save);
Sound.setEnabled(save.settings.sound);

const G = {
  mode: 'daily',
  dayKey: utcDayKey(),
  rounds: [],
  results: [],
  score: 0,
  round: null,
  cam: null,
  keeper: null,
  ball: null,
  shot: null,
  phase: 'aim', // aim | runup | flight | result | replay | done
  kicker: null,
  aim: null,
  particles: [],
  time: 0,
  goalAt: -99,
  introAt: -99,
  acc: 0,
  timeScale: 1,
  hitStop: 0,
  shake: 0,
  postFlash: 0,
  resultTimer: 0,
  practiceKicks: 0,
  practiceGoals: 0,
  excite: 0, // crowd excitement 0..1
  mood: null, // keeper reaction
  rec: [], // frames recorded for the replay
  replay: null,
  // Challenge modes
  kicks: 0,
  timeLeft: TARGET_TIME,
  timerOn: false,
  over: false,
  chShots: [],
  run: 0, // goals in a row this session (drives the crowd)
  moodAt: 0,
  wxClock: 0, // drives gusts before the kick; the shot starts from it
  shotType: 'curl',
};

let W = 0;
let H = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (G.round) {
    const old = G.cam;
    G.cam = makeCamera(G.round, W, H);
    if (old) {
      G.cam.dolly = old.dolly;
      G.cam.side = old.side;
      placeCamera(G.cam);
    }
  }
}
window.addEventListener('resize', () => { resize(); placeHint(); });
resize();

// ---------------------------------------------------------------- modes

function dayRecord() {
  return save.days[G.dayKey];
}

function loadDaily() {
  G.mode = 'daily';
  G.run = 0;
  G.dayKey = utcDayKey();
  G.rounds = dailyRounds(G.dayKey);
  const rec = dayRecord();
  if (rec && rec.pending) {
    // The page was closed mid-kick: that kick counts as a miss.
    rec.results.push({ kind: 'MISS', label: 'ABANDONED', pts: 0, bonuses: [], title: G.rounds[rec.results.length].title });
    rec.pending = false;
    finishDayIfDone(rec);
    persist(save);
  }
  G.results = rec ? [...rec.results] : [];
  G.score = rec ? rec.score : 0;
  if (G.results.length >= DAILY_KICKS) {
    setupKick(G.rounds[DAILY_KICKS - 1]);
    G.phase = 'done';
    hideAimUi();
  } else {
    setupKick(G.rounds[G.results.length]);
  }
  renderHud();
}

let practiceSeed = (Math.random() * 4294967296) >>> 0;
function loadPractice() {
  G.mode = 'practice';
  G.run = 0;
  G.results = [];
  G.score = 0;
  G.practiceKicks = 0;
  G.practiceGoals = 0;
  nextPracticeRound();
}

function nextPracticeRound() {
  practiceSeed = (practiceSeed * 1664525 + 1013904223) >>> 0;
  setupKick(practiceRound(practiceSeed, G.practiceKicks));
}

function loadTraining(i) {
  const D = DRILLS[i];
  G.mode = 'training';
  G.run = 0;
  G.results = [];
  G.score = 0;
  G.drillIndex = i;
  setShotType(D.type, true);
  setupKick(drillRound(D, i));
}

function nextDrill() {
  const i = G.drillIndex + 1;
  if (i < DRILLS.length) {
    loadTraining(i);
    return;
  }
  toast('Training complete! Try the World Tour next.');
  loadTour(TOUR[0]);
}

/** The swipe that would pass this drill, in screen space. */
function ghostGeom() {
  const g = G.round.drill && G.round.drill.ghost;
  const bs = ballScreen();
  const tp = g && project(G.cam, g.x, g.y, 0);
  if (!bs || !tp) return null;
  const ex = bs.x + (tp.x - bs.x) / AIM_GAIN;
  const ey = bs.y + (tp.y - bs.y) / AIM_GAIN;
  const cx = ex - bs.x;
  const cy = ey - bs.y;
  const len = Math.hypot(cx, cy);
  // Invert analyzeSwipe: the bow that gives this curl.
  const bow = g.curl ? (-g.curl / 4 - Math.sign(g.curl) * 0.035) * len : 0;
  const nx = -cy / len;
  const ny = cx / len;
  const kx = bs.x + cx / 2 + nx * bow * 2;
  const ky = bs.y + cy / 2 + ny * bow * 2;
  const dur = len / H / (0.5 + 2.3 * g.power);
  const at = (s) => ({
    x: (1 - s) * (1 - s) * bs.x + 2 * (1 - s) * s * kx + s * s * ex,
    y: (1 - s) * (1 - s) * bs.y + 2 * (1 - s) * s * ky + s * s * ey,
  });
  return { bs, kx, ky, ex, ey, dur, at };
}

/** The ghost finger: loops the swipe that would pass this drill. */
function drawGhost() {
  const geo = ghostGeom();
  if (!geo) return;
  const { bs, kx, ky, ex, ey, dur, at } = geo;
  const cycle = dur + 1.4;
  const t = (G.time % cycle) - 0.5;
  const u = Math.max(0, Math.min(1, t / dur));
  const fade = t > dur ? Math.max(0, 1 - (t - dur) / 0.8) : t < 0 ? 0.4 : 1;
  ctx.save();
  ctx.globalAlpha = 0.35 * Math.max(0.4, fade);
  ctx.setLineDash([5, 8]);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bs.x, bs.y);
  ctx.quadraticCurveTo(kx, ky, ex, ey);
  ctx.stroke();
  ctx.setLineDash([]);
  if (t >= 0) {
    ctx.globalAlpha = 0.85 * fade;
    ctx.strokeStyle = '#38f29d';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let j = 0; j <= 20; j++) {
      const p = at((u * j) / 20);
      if (j) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
    const f = at(u);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38f29d';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function loadTour(L) {
  G.mode = 'tour';
  G.run = 0;
  G.results = [];
  G.score = 0;
  G.tourLevel = L;
  G.practiceKicks = 0;
  G.practiceGoals = 0;
  setupKick(tourRound(L));
  toast(`${L.venue + 1}-${L.num} ${L.name}: ${L.tip}`);
}

const starStr = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

function renderTour() {
  const T = tourSave(save);
  const total = totalStars(save);
  $('tour-count').textContent = `${total} of ${TOUR.length * 3} stars`;
  const root = $('tour-venues');
  root.innerHTML = '';
  VENUES.forEach((V, vi) => {
    const open = venueUnlocked(save, vi);
    const levels = TOUR.filter((L) => L.venue === vi);
    const got = levels.reduce((s, L) => s + (T.stars[L.id] || 0), 0);
    const sec = document.createElement('section');
    sec.className = `venue${open ? '' : ' locked'}`;
    sec.innerHTML = '<div class="venue-head"><div><b></b><small></small></div><span class="vstars"></span></div><div class="levels"></div>';
    sec.querySelector('b').textContent = `${vi + 1}. ${V.name}`;
    sec.querySelector('small').textContent = open ? V.blurb : `Needs ${V.need} stars to open`;
    sec.querySelector('.vstars').textContent = open ? `★ ${got}/15` : `🔒 ${V.need}★`;
    const grid = sec.querySelector('.levels');
    for (const L of levels) {
      const b = document.createElement('button');
      const ok = levelUnlocked(save, L);
      const n = T.stars[L.id] || 0;
      b.className = `lvl${G.mode === 'tour' && G.tourLevel === L ? ' current' : ''}`;
      b.disabled = !ok;
      b.innerHTML = `<b>${ok ? L.num : '🔒'}</b><small></small><i>${'★'.repeat(n)}<span class="off">${'★'.repeat(3 - n)}</span></i>`;
      b.querySelector('small').textContent = L.name;
      b.addEventListener('click', () => {
        if (!canSwitch()) return;
        closeSheets();
        hideCallout();
        loadTour(L);
      });
      grid.appendChild(b);
    }
    root.appendChild(sec);
  });
}

function openTour() {
  renderTour();
  openSheet('tour');
}

function nextTourLevel() {
  const L = G.tourLevel;
  const next = TOUR[L.i + 1];
  if (next && levelUnlocked(save, next)) loadTour(next);
  else openTour();
}

function loadChallenge(mode) {
  G.mode = mode;
  G.run = 0;
  G.results = [];
  G.score = 0;
  G.kicks = 0;
  G.over = false;
  G.chShots = [];
  G.timeLeft = TARGET_TIME;
  G.timerOn = false;
  nextChallengeRound();
}

function nextChallengeRound() {
  practiceSeed = (practiceSeed * 1664525 + 1013904223) >>> 0;
  setupKick(G.mode === 'keeper' ? keeperRound(practiceSeed, G.kicks) : targetRound(practiceSeed, G.kicks));
}

function setupKick(round) {
  if (round.target) round.target.hit = false;
  const wxId = round.weather ? round.weather.id : 'clear';
  if (!G.round || !G.round.weather || G.round.weather.id !== wxId) {
    Sound.weather(wxId);
    if (wxId !== 'clear') toast(`${WEATHER[wxId].icon} ${WEATHER[wxId].name}: ${WEATHER[wxId].blurb}`);
  }
  G.round = round;
  G.cam = makeCamera(round, W, H);
  // A short fade up and push-in to open each kick.
  G.cam.zoom = 0.965;
  G.introAt = G.time;
  G.goalAt = -99;
  G.keeper = createKeeper(round);
  G.kicker = createKicker(round);
  G.ball = makeBall(round.ball.x, round.ball.z);
  G.shot = null;
  G.aim = null;
  G.phase = 'aim';
  G.acc = 0;
  G.timeScale = 1;
  G.postFlash = 0;
  G.maxTravel = 0;
  G.mood = null;
  G.rec = [];
  G.replay = null;
  document.body.classList.remove('replaying');
  hideCommentary();
  if (G.run >= 2 && G.mode !== 'targets') Sound.chant(G.run - 1);
  $('actions').hidden = true;
  $('banner').classList.remove('hide');
  const firstKick = G.mode === 'daily' ? G.results.length === 0 : G.mode === 'practice' ? G.practiceKicks === 0 : G.mode === 'tour' || G.mode === 'training' ? false : G.kicks === 0;
  $('hint').classList.toggle('hide', !firstKick);
  renderHud();
}

// ---------------------------------------------------------------- input

function pointerPos(e) {
  return { x: e.clientX, y: e.clientY, t: e.timeStamp || performance.now() };
}

function ballScreen() {
  return project(G.cam, G.ball.x, G.ball.y, G.ball.z);
}

function aimTarget(a) {
  const bs = ballScreen();
  if (!bs) return null;
  const p = unprojectToGoalPlane(G.cam, bs.x + a.cx * AIM_GAIN, bs.y + a.cy * AIM_GAIN);
  const t = p || { x: 0, y: 6 };
  const maxY = SHOT_TYPES[G.shotType].maxY || 5.5;
  return { x: clamp(t.x, -9, 9), y: clamp(t.y, 0.11, maxY) };
}

canvas.addEventListener('pointerdown', (e) => {
  Sound.unlock();
  if (G.phase === 'replay') {
    endReplay();
    return;
  }
  if (G.phase === 'result') {
    if (G.mode === 'daily' || CHALLENGE(G.mode)) advance();
    return;
  }
  if (G.phase === 'done' && CHALLENGE(G.mode)) {
    openSheet('over');
    return;
  }
  if (G.phase !== 'aim' || G.aim) return;
  const goalLine = project(G.cam, 0, 0, 0);
  if (goalLine && e.clientY < goalLine.y) return; // swipes must start below the goal
  canvas.setPointerCapture?.(e.pointerId);
  G.aim = {
    id: e.pointerId,
    samples: [pointerPos(e)],
    target: null,
    curl: 0,
    power: 0,
    showGuide: save.settings.guide,
  };
});

canvas.addEventListener('pointermove', (e) => {
  const a = G.aim;
  if (!a || e.pointerId !== a.id) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) a.samples.push(pointerPos(ev));
  if (a.samples.length > 160) a.samples.splice(1, a.samples.length - 160);
  const s = analyzeSwipe(a.samples, H);
  if (s) {
    a.target = aimTarget(s);
    a.curl = s.curl * SHOT_TYPES[G.shotType].curl;
    a.power = s.power;
  }
});

function endSwipe(e, cancelled) {
  const a = G.aim;
  if (!a || e.pointerId !== a.id) return;
  G.aim = null;
  if (cancelled) return;
  a.samples.push(pointerPos(e));
  const s = analyzeSwipe(a.samples, H);
  if (!s) {
    if (a.samples.length > 2) toast(finePointer ? 'Drag up toward the goal and let go' : 'Swipe up toward the goal');
    return;
  }
  shoot(s);
}
canvas.addEventListener('pointerup', (e) => endSwipe(e, false));
canvas.addEventListener('pointercancel', (e) => endSwipe(e, true));

function shoot(s) {
  const target = aimTarget(s);
  if (!target) return;
  runUp(target, s.power, s.curl);
}

/** The swipe decides the shot; the kicker runs up and strikes it. */
function runUp(target, power, curl) {
  if (G.phase !== 'aim') return;
  if (G.mode === 'targets' && G.timeLeft <= 0) return;
  if (G.mode === 'targets') G.timerOn = true;
  G.phase = 'runup';
  hideAimUi();
  markPending();
  startRunUp(G.kicker, () => launchShot(target, power, curl, true));
}

function setShotType(type, force = false) {
  if (!SHOT_TYPES[type] || (!force && (G.phase !== 'aim' || G.aim))) return;
  G.shotType = type;
  save.settings.shotType = type;
  persist(save);
  for (const b of document.querySelectorAll('#shot-types .st')) {
    const on = b.dataset.type === type;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  Sound.tick?.();
}

for (const b of document.querySelectorAll('#shot-types .st')) {
  b.addEventListener('click', () => {
    const was = G.shotType;
    setShotType(b.dataset.type);
    if (G.shotType !== was) toast(SHOT_BLURB[G.shotType]);
  });
}

const SHOT_BLURB = {
  curl: '🌀 Curl: bend it round the wall',
  knuckle: '🦋 Knuckle: no spin, it wobbles in the air (+30)',
  driven: '⚡ Driven: hard and flat with topspin. Keep it low (+20)',
  chip: '🪂 Chip: soft and high, drops over the wall (+25)',
};

function markPending() {
  if (G.mode !== 'daily') return;
  const rec = save.days[G.dayKey] || (save.days[G.dayKey] = { results: [], score: 0, completed: false });
  rec.pending = true;
  persist(save);
}

function launchShot(target, power, curl, fromRunUp = false) {
  if (!fromRunUp) snapToStrike(G.kicker);
  const s = { power, curl };
  const launch = computeLaunch(G.round.ball.x, G.round.ball.z, target, power, curl, G.shotType);
  launch.gustT0 = G.wxClock;
  const shot = createShot(G.round, launch);
  shot.keeper.x0 = G.keeper.hipX;
  shot.keeper.hipX = G.keeper.hipX;
  G.shot = shot;
  G.keeper = shot.keeper;
  G.ball = shot.ball;
  G.phase = 'flight';
  G.acc = 0;
  hideAimUi();
  kickFx(s.power);
  Sound.kick(s.power);
  vibrate(12, save.settings.haptics);
  markPending();
}

let commentaryTimer = 0;
function commentate(line) {
  const el = $('commentary');
  clearTimeout(commentaryTimer);
  if (!line) return;
  commentaryTimer = setTimeout(() => {
    el.textContent = line;
    el.classList.add('show');
    commentaryTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }, 450);
}

function hideCommentary() {
  clearTimeout(commentaryTimer);
  $('commentary').classList.remove('show');
}

function hideAimUi() {
  $('hint').classList.add('hide');
  $('banner').classList.add('hide');
}

// ---------------------------------------------------------------- results

/** Target Practice scoring: how close to the target the ball went in. */
function targetResult(o) {
  const tg = G.round.target;
  const c = G.shot.crossed;
  if (o.kind !== 'GOAL' || !c) return { ...o, pts: 0, bonuses: [] };
  const d = Math.hypot(c.x - tg.x, c.y - tg.y);
  if (d <= tg.r * 0.45 + 0.11) {
    tg.hit = true;
    return { ...o, label: 'BULLSEYE!', pts: 150, bonuses: [] };
  }
  if (d <= tg.r + 0.11) {
    tg.hit = true;
    return { ...o, label: 'ON TARGET!', pts: 100, bonuses: [] };
  }
  return { ...o, label: 'OFF TARGET', pts: 20, bonuses: [] };
}

function onOutcome(o) {
  if (G.mode === 'targets') o = targetResult(o);
  G.phase = 'result';
  G.resultTimer = o.kind === 'GOAL' ? 2.4 : 1.9;
  const goal = o.kind === 'GOAL';
  const color = goal ? '#38f29d' : o.kind === 'WOODWORK' ? '#fbbf24' : o.kind === 'MISS' ? '#cbd5e1' : '#fb7185';
  const subs = [];
  if (o.pts) subs.push({ text: `+${o.pts}`, pts: true });
  for (const b of o.bonuses) if (`${b}!` !== o.label) subs.push({ text: b });
  showCallout(o.label, color, subs);

  G.mood = goal ? 'sad' : o.kind === 'SAVED' || o.kind === 'BLOCKED' ? 'happy' : null;
  G.moodAt = G.time;
  G.run = goal ? G.run + 1 : 0;
  Sound.crowdLevel(Math.min(1, G.run / 4));
  commentate(commentaryFor(o, { dist: G.round.dist, run: G.run, mode: G.mode, weather: G.round.weather && G.round.weather.id }));
  if (G.mode === 'targets') setKickerMood(G.kicker, o.pts >= 100 ? 'pump' : goal ? null : 'near');
  else setKickerMood(G.kicker, goal ? (o.top ? 'top' : 'goal') : o.kind === 'BLOCKED' ? null : 'near');
  G.excite = goal ? 1 : o.near || o.kind === 'WOODWORK' || o.kind === 'SAVED' ? 0.45 : 0.1;
  if (goal) {
    G.goalAt = G.time;
    G.cam.zoom = 1.05;
    Sound.goal(o.top);
    vibrate([20, 40, 60], save.settings.haptics);
    if (G.mode !== 'targets' || o.pts >= 150) burstConfetti();
  } else if (o.near || o.kind === 'WOODWORK') {
    Sound.ooh();
  } else if (o.kind === 'MISS') {
    Sound.groan();
  }

  const entry = {
    kind: o.kind, label: o.label, pts: o.pts, bonuses: o.bonuses, top: !!o.top, title: G.round.title,
    path: shotPath(),
  };
  if (CHALLENGE(G.mode)) {
    G.kicks++;
    G.chShots.push({ kind: entry.kind, label: entry.label, pts: entry.pts, path: entry.path, n: G.kicks });
    if (G.mode === 'keeper') {
      if (goal) G.score++;
      else G.over = true;
      G.resultTimer = goal ? 1.5 : 1.8;
    } else {
      G.score += o.pts;
      G.resultTimer = 0.9;
    }
    reward(applyKick(save, { weather: G.round.weather && G.round.weather.id, shotType: G.shot && G.shot.launch.type, mode: G.mode, outcome: o }), []);
    persist(save);
  } else if (G.mode === 'daily') {
    G.results.push(entry);
    G.score += o.pts;
    const rec = save.days[G.dayKey] || (save.days[G.dayKey] = { results: [], score: 0, completed: false });
    rec.results = [...G.results];
    rec.score = G.score;
    rec.pending = false;
    const dayDone = finishDayIfDone(rec);
    reward(applyKick(save, { weather: G.round.weather && G.round.weather.id, shotType: G.shot && G.shot.launch.type,
      mode: 'daily', outcome: o, kickIndex: G.results.length - 1, dayResults: G.results, dayDone, dayKey: G.dayKey,
    }), dayDone ? checkStreaks(save) : []);
    persist(save);
  } else if (G.mode === 'training') {
    const D = G.round.drill;
    const passed = drillPassed(D, o, G.shot.crossed);
    if (passed && G.round.target) G.round.target.hit = true;
    const TS = trainingSave(save);
    const fresh = passed && !TS.done[D.id];
    if (passed) TS.done[D.id] = true;
    showCallout(passed ? 'DRILL PASSED!' : o.label, passed ? '#38f29d' : color, [{ text: passed ? (fresh ? '+50 XP' : 'Nice') : 'Try again' }]);
    reward(applyKick(save, { mode: 'training', outcome: o, bonusXp: fresh ? 50 : 0 }), []);
    persist(save);
    $('actions').hidden = false;
  } else if (G.mode === 'tour') {
    const L = G.tourLevel;
    const T = tourSave(save);
    const res = starsFor(L, o, G.shot.launch.type, G.shot.crossed);
    const before = T.stars[L.id] || 0;
    const gained = Math.max(0, res.stars - before);
    if (gained) T.stars[L.id] = res.stars;
    const P = save.progress.stats;
    P.tourStars = totalStars(save);
    if (L.i === TOUR.length - 1 && res.stars) P.tourWon = 1;
    if (o.kind === 'GOAL' || res.stars) {
      subs.length = 0;
      subs.push({ text: starStr(res.stars), pts: true });
      if (gained) subs.push({ text: `+${gained} NEW` });
      showCallout(o.label, color, subs);
    }
    reward(applyKick(save, { weather: G.round.weather && G.round.weather.id, shotType: G.shot.launch.type, mode: 'tour', outcome: o, bonusXp: gained * 50 }), []);
    G.score += o.pts;
    persist(save);
    if (!goal) $('actions').hidden = false;
  } else {
    reward(applyKick(save, { weather: G.round.weather && G.round.weather.id, shotType: G.shot && G.shot.launch.type, mode: 'practice', outcome: o }), []);
    G.practiceKicks++;
    if (goal) G.practiceGoals++;
    G.score += o.pts;
    save.practice.kicks++;
    if (goal) save.practice.goals++;
    persist(save);
    if (!goal) $('actions').hidden = false;
  }
  if (o.pts) {
    const chip = document.querySelector('.chip.score');
    chip.classList.remove('bump');
    void chip.offsetWidth;
    chip.classList.add('bump');
  }
  renderHud();
}

/** The shot's flight (for the share card), up to where it was decided. */
function shotPath() {
  record();
  const S = G.shot;
  if (!S) return null;
  // Stop at the goal line, or at the first touch (wall or keeper).
  const endT = S.crossed ? S.crossed.t : S.touchT ?? S.t;
  return compactPath(G.rec, endT);
}

function finishDayIfDone(rec) {
  rec.score = rec.results.reduce((s, r) => s + r.pts, 0);
  if (rec.results.length >= DAILY_KICKS && !rec.completed) {
    rec.completed = true;
    completeDay(save, G.dayKey);
    return true;
  }
  return false;
}

function advance() {
  if (G.phase !== 'result') return;
  hideCallout();
  if (!CHALLENGE(G.mode) && G.shot && G.shot.outcome && G.shot.outcome.kind === 'GOAL' && !G.replay) {
    startReplay();
    return;
  }
  nextKick();
}

function nextKick() {
  if (CHALLENGE(G.mode)) {
    if (G.over || (G.mode === 'targets' && G.timeLeft <= 0)) showOver();
    else nextChallengeRound();
    return;
  }
  if (G.mode === 'daily') {
    if (utcDayKey() !== G.dayKey && G.results.length < DAILY_KICKS) {
      toast('New daily kicks are here!');
      loadDaily();
      return;
    }
    if (G.results.length >= DAILY_KICKS) {
      G.phase = 'done';
      openCard();
    } else {
      setupKick(G.rounds[G.results.length]);
    }
  } else if (G.mode === 'tour') {
    nextTourLevel();
  } else if (G.mode === 'training') {
    nextDrill();
  } else {
    nextPracticeRound();
  }
}

$('btn-next').addEventListener('click', () => {
  if (G.phase === 'replay') endReplay(true);
  else if (G.phase === 'result') {
    hideCallout();
    nextKick();
  }
});
$('btn-replay').addEventListener('click', () => {
  if (G.phase === 'result' && G.rec.length) startReplay();
});
$('btn-retry').addEventListener('click', () => {
  if (!['practice', 'tour', 'training'].includes(G.mode) || G.phase === 'flight' || G.phase === 'runup') return;
  hideCallout();
  setupKick(G.round);
});

// ---------------------------------------------------------------- rewards

const notes = [];
let noteBusy = false;

function notify(msg) {
  notes.push(msg);
  if (!noteBusy) nextNote();
}

function nextNote() {
  const msg = notes.shift();
  if (!msg) {
    noteBusy = false;
    return;
  }
  noteBusy = true;
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(nextNote, 250);
  }, 2200);
}

const KIND = { ball: 'ball', trail: 'trail', stadium: 'stadium' };

function reward(res, extraAch) {
  const achs = [...res.achievements, ...extraAch];
  // Let the goal callout breathe before the toasts start.
  setTimeout(() => {
    if (res.cup) {
      notify(`🏆 Weekly Cup lifted! ${res.cup.total} pts this week`);
      Sound.levelUp();
    }
    if (res.levelUp) {
      notify(`⬆️ Level ${res.levelUp}!`);
      Sound.levelUp();
    }
    for (const a of achs) notify(`${a.icon} Badge earned: ${a.name}`);
    for (const it of res.items) notify(`🔓 New ${KIND[it.kind]} unlocked: ${it.name}`);
  }, 1200);
  look = equipped(save);
}

// ---------------------------------------------------------------- replay

function record() {
  const shot = G.shot;
  const k = G.keeper;
  G.rec.push({
    t: shot.t,
    ball: { x: G.ball.x, y: G.ball.y, z: G.ball.z, rot: G.ball.rot },
    keeper: { ...k, anim: k.anim && { ...k.anim } },
    net: shot.net,
    wallHit: shot.wallHit,
    mood: G.mood,
    kicker: kickerView(G.kicker),
  });
  if (G.rec.length > 900) G.rec.shift();
}

function startReplay() {
  if (!G.rec.length) return;
  const b0 = G.rec[0].ball;
  // A raised camera high behind the kicker, like a TV replay: it shows the
  // curl, the wall and the stand behind the goal.
  const F = Math.min(W * 1.5, H * 0.95);
  const cam = makeLookCamera(W, H, b0.x * 0.6, 9, b0.z + 15, b0.x * 0.5, 1, b0.z * 0.5, F);
  const last = G.rec[G.rec.length - 1].t;
  const end = G.shot.crossed ? Math.min(last, G.shot.crossed.t + 0.9) : last;
  G.replay = { cam, t: G.rec[0].t, end, i: 0 };
  G.phase = 'replay';
  hideCallout();
  $('actions').hidden = true;
  document.body.classList.add('replaying');
}

function endReplay(skipToNext = false) {
  if (G.phase !== 'replay') return;
  document.body.classList.remove('replaying');
  G.phase = 'result';
  if (G.mode === 'daily' || skipToNext) {
    nextKick();
  } else {
    $('actions').hidden = false;
  }
}

function replayFrame(rdt) {
  const R = G.replay;
  R.t += rdt * 0.55;
  while (R.i < G.rec.length - 1 && G.rec[R.i + 1].t <= R.t) R.i++;
  const f = G.rec[R.i];
  // Follow the ball, leading toward the goal, and zoom in as it travels.
  const lx = f.ball.x * 0.8;
  const ly = Math.min(f.ball.y, 2) * 0.6;
  const lz = f.ball.z * 0.75;
  if (R.lx === undefined) Object.assign(R, { lx, ly, lz });
  const k = Math.min(1, rdt * 4);
  R.lx += (lx - R.lx) * k;
  R.ly += (ly - R.ly) * k;
  R.lz += (lz - R.lz) * k;
  aimCamera(R.cam, R.lx, R.ly, R.lz);
  const dist = Math.hypot(f.ball.x - R.cam.x, f.ball.y - R.cam.y, f.ball.z - R.cam.z);
  const zoomT = clamp(dist / 13, 1, 3);
  R.cam.zoom += (zoomT - R.cam.zoom) * Math.min(1, rdt * 3);
  const trail = [];
  for (let j = Math.max(0, R.i - 50); j <= R.i; j += 2) trail.push(G.rec[j].ball);
  return { f, trail, done: R.t >= R.end };
}

// ---------------------------------------------------------------- fx

function kickFx(power) {
  const p = project(G.cam, G.ball.x, 0, G.ball.z);
  if (p) {
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 60 + Math.random() * 160;
      G.particles.push({
        x: p.x + (Math.random() - 0.5) * 10, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, size: 3 + Math.random() * 3,
        color: Math.random() < 0.7 ? '#2f8f4e' : '#5c4026', life: 0.5 + Math.random() * 0.3, max: 0.8, g: 700,
      });
    }
  }
  G.cam.zoom = 1 + 0.025 + power * 0.025;
  G.excite = Math.max(G.excite, 0.15);
}

/** Grass and dust kicked up where the keeper lands. Cosmetic only. */
function landPuff(x) {
  const p = project(G.cam, x, 0, KEEPER_Z);
  if (!p) return;
  const s = Math.max(0.5, p.s / 40);
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const sp = (40 + Math.random() * 90) * s;
    G.particles.push({
      x: p.x + (Math.random() - 0.5) * 30 * s, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, size: (2 + Math.random() * 2.5) * s,
      color: Math.random() < 0.6 ? '#2f8f4e' : '#8b7355', life: 0.45 + Math.random() * 0.3, max: 0.75, g: 500 * s,
    });
  }
}

function burstConfetti() {
  const c = G.shot && G.shot.crossed;
  const p = c ? project(G.cam, c.x, c.y, 0) : { x: W / 2, y: H * 0.35 };
  const cols = ['#38f29d', '#fbbf24', '#38bdf8', '#f8fafc', '#fb7185', '#a78bfa'];
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 120 + Math.random() * 380;
    G.particles.push({
      x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 260,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, size: 5 + Math.random() * 6,
      color: cols[i % cols.length], life: 1.6 + Math.random() * 0.8, max: 2.4, g: 620,
    });
  }
}

function sparks(x, y, z) {
  const p = project(G.cam, x, y, z);
  if (!p) return;
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 80 + Math.random() * 220;
    G.particles.push({
      x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: a, vr: 0,
      size: 6, color: '#fde68a', life: 0.35 + Math.random() * 0.2, max: 0.5, g: 300,
    });
  }
}

function handleEvents(shot) {
  for (const ev of shot.events) {
    switch (ev.type) {
      case 'bounce': Sound.bounce(Math.abs(ev.v)); break;
      case 'wall':
        Sound.wall();
        G.shake = Math.max(G.shake, 0.35);
        G.hitStop = 0.05;
        vibrate(25, save.settings.haptics);
        break;
      case 'keeper':
        Sound.save(ev.kind);
        G.shake = Math.max(G.shake, 0.45);
        G.hitStop = 0.07;
        vibrate(30, save.settings.haptics);
        break;
      case 'post':
        Sound.post();
        G.shake = Math.max(G.shake, 0.7);
        G.hitStop = 0.08;
        G.postFlash = 1;
        sparks(shot.ball.x, shot.ball.y, 0);
        vibrate([30, 30, 30], save.settings.haptics);
        break;
      case 'net': Sound.net(); break;
      default:
    }
  }
  shot.events.length = 0;
}

// ---------------------------------------------------------------- loop

let last = performance.now();
function frame(now) {
  const rdt = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.time += rdt;
  if (G.phase === 'aim' || G.phase === 'runup' || G.phase === 'done') {
    G.wxClock += rdt;
    if (G.round.weather && G.round.weather.gust) renderWind(G.round);
  }
  const showTypes = G.phase === 'aim' && !G.aim;
  if (showTypes !== G.typesShown) {
    G.typesShown = showTypes;
    $('shot-types').classList.toggle('hide', !showTypes);
  }
  const gust = G.round.weather && G.round.weather.gust;
  if (gust) {
    const gt = G.shot && G.phase !== 'aim' ? G.shot.t + (G.shot.launch.gustT0 || 0) : G.wxClock;
    Sound.gust(gustLevel(gust, gt));
  }

  const crouch = G.keeper.anim ? G.keeper.anim.crouch : 0;
  const preKick = G.phase === 'aim' || G.phase === 'done' || G.phase === 'runup';
  if (preKick) idleKeeper(G.keeper, G.time, crouch);
  if (preKick) {
    animateKeeper(G.keeper, {
      dt: rdt, time: G.time, aiming: !!G.aim || G.phase === 'runup', mood: null, settled: false,
    });
  }
  if (G.phase !== 'replay') {
    updateKicker(G.kicker, G.phase === 'flight' || G.phase === 'result' ? rdt * G.timeScale : rdt, G.time);
  }

  const shot = G.shot;
  if (shot && (G.phase === 'flight' || G.phase === 'result')) {
    if (G.hitStop > 0) {
      G.hitStop -= rdt;
    } else {
      const target = G.phase === 'flight' && isDramatic(shot) ? 0.3 : 1;
      G.timeScale += (target - G.timeScale) * Math.min(1, rdt * (target < G.timeScale ? 14 : 4));
      G.acc += rdt * G.timeScale;
      let guard = 0;
      while (G.acc >= SIM_DT && guard++ < 400) {
        stepShot(shot, SIM_DT);
        G.acc -= SIM_DT;
        if (shot.events.length) handleEvents(shot);
        if (shot.outcome && G.phase === 'flight') onOutcome(shot.outcome);
      }
    }
    animateKeeper(G.keeper, {
      dt: rdt * G.timeScale, time: G.time, aiming: false, mood: G.mood,
      settled: !!shot.outcome || G.ball.z < KEEPER_Z - 0.3,
    });
    if (G.phase !== 'replay' && G.keeper.anim && G.keeper.anim.state === 'down' && !G.keeper.puffed) {
      G.keeper.puffed = true;
      landPuff(G.keeper.hipX + Math.sign(G.keeper.theta) * 0.4);
    }
    if (G.phase !== 'replay') record();
    // Camera follows the ball a little.
    const travelled = G.round.ball.z - G.ball.z;
    G.maxTravel = Math.max(G.maxTravel || 0, travelled);
    const dollyT = clamp(G.maxTravel * 0.2, 0, 3);
    const sideT = clamp((G.ball.x - G.round.ball.x) * 0.12, -1.5, 1.5);
    G.cam.dolly += (dollyT - G.cam.dolly) * Math.min(1, rdt * 2.5);
    G.cam.side += (sideT - G.cam.side) * Math.min(1, rdt * 2.5);
    placeCamera(G.cam);
  }

  if (G.mode === 'targets' && G.timerOn && G.phase !== 'done' && !sheetOpen()) {
    G.timeLeft = Math.max(0, G.timeLeft - rdt);
    if (G.timeLeft <= 0 && G.phase === 'aim') showOver();
    renderTimer();
  }

  if (G.phase === 'result' && (G.mode === 'daily' || CHALLENGE(G.mode) || (G.mode !== 'training' && G.shot && G.shot.outcome.kind === 'GOAL' && !G.replay))) {
    G.resultTimer -= rdt;
    if (G.resultTimer <= 0) advance();
  }

  G.cam.shakeX = (Math.random() - 0.5) * G.shake * 14;
  G.cam.shakeY = (Math.random() - 0.5) * G.shake * 10;
  G.shake *= Math.exp(-rdt * 7);
  if (G.shake < 0.01) G.shake = 0;
  G.postFlash = Math.max(0, G.postFlash - rdt * 2.5);
  G.cam.zoom += (1 - G.cam.zoom) * Math.min(1, rdt * 3);
  G.excite += ((G.phase === 'flight' ? 0.12 : 0) - G.excite) * Math.min(1, rdt * 0.6);

  for (const p of G.particles) {
    p.vy += p.g * rdt;
    p.x += p.vx * rdt;
    p.y += p.vy * rdt;
    p.vx *= 0.985;
    p.rot += p.vr * rdt;
    p.life -= rdt;
  }
  G.particles = G.particles.filter((p) => p.life > 0);

  const crowd = { excite: G.excite, time: G.time, cele: G.phase === 'result' ? clamp(1 - (G.time - G.goalAt) / 4.5, 0, 1) : 0 };
  const pointSide = G.round.wall.players.length ? G.round.wall.side : 0;
  if (G.phase === 'replay') {
    const { f, trail, done } = replayFrame(rdt);
    drawScene(ctx, {
      cam: G.replay.cam,
      round: G.round,
      keeper: f.keeper,
      ball: f.ball,
      t: f.t,
      net: f.net,
      trail,
      wallHit: f.wallHit,
      aim: null,
      particles: [],
      postFlash: 0,
      crowd,
      time: G.time,
      theme: G.mode === 'tour' ? VENUES[G.tourLevel.venue].theme : look.stadium.id,
      ballStyle: look.ball,
      trailStyle: look.trail,
      kicker: f.kicker,
      kit: look.kit,
      keeperEnv: { time: G.time, shotT: f.t, mood: f.mood, pointSide: 0 },
      wind: windAt(G.round, f.t + (G.shot.launch.gustT0 || 0)),
    });
    if (done) endReplay();
  } else {
    drawScene(ctx, {
      cam: G.cam,
      round: G.round,
      keeper: G.keeper,
      ball: G.ball,
      t: shot ? shot.t : null,
      net: shot && shot.net,
      trail: shot && shot.trail,
      wallHit: shot && shot.wallHit,
      aim: G.phase === 'aim' ? G.aim : null,
      particles: G.particles,
      postFlash: G.postFlash,
      crowd,
      time: G.time,
      theme: G.mode === 'tour' ? VENUES[G.tourLevel.venue].theme : look.stadium.id,
      ballStyle: look.ball,
      trailStyle: look.trail,
      kicker: kickerView(G.kicker),
      kit: look.kit,
      wallMood: G.mood && G.phase === 'result' ? { mood: G.mood, k: clamp((G.time - G.moodAt - 0.25) * 2.5, 0, 1) } : null,
      keeperEnv: { time: G.time, shotT: shot ? shot.t : 0, mood: G.mood, pointSide },
      wind: windAt(G.round, shot ? shot.t + (shot.launch.gustT0 || 0) : G.wxClock),
    });
    if (G.mode === 'training' && G.phase === 'aim' && !G.aim) drawGhost();
    const fade = 1 - (G.time - G.introAt) / 0.35;
    if (fade > 0) {
      ctx.fillStyle = `rgba(3, 8, 12, ${(fade * fade * 0.85).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- HUD

function emojiFor(r) {
  if (r.kind === 'GOAL') return r.top ? EMOJI.TOP : EMOJI.GOAL;
  return EMOJI[r.kind] || EMOJI.MISS;
}

const mph = (v) => Math.round(v * 2.237);

/** The wind readout. In gusts it shows the live wind and the peak. */
let lastWindText = '';
function renderWind(r) {
  const w = windAt(r, G.wxClock);
  const speed = Math.hypot(w.x, w.z);
  const g = r.weather && r.weather.gust;
  const c = G.cam;
  const wr = w.x * c.rx + w.z * c.rz;
  const wf = w.x * c.fx + w.z * c.fz;
  let text = speed < 0.5 ? 'Calm' : `${mph(speed)} mph`;
  if (g) {
    const v = gustVector(r);
    const lo = Math.hypot(r.wind.x, r.wind.z);
    const hi = Math.hypot(r.wind.x + v.x, r.wind.z + v.z);
    text = `${mph(speed)} mph (${mph(Math.min(lo, hi))}–${mph(Math.max(lo, hi))})`;
  }
  if (text !== lastWindText) {
    $('wind-label').textContent = text;
    lastWindText = text;
  }
  $('wind-arrow').style.transform = `rotate(${(Math.atan2(wr, wf) * 180) / Math.PI}deg)`;
  $('wind-arrow').style.opacity = speed < 0.5 ? '0.35' : '1';
}

/** Keep the swipe hint just above the banner, however many lines it has. */
function placeHint() {
  const top = $('banner').getBoundingClientRect().top;
  if (top > 0) $('hint').style.bottom = `${Math.round(window.innerHeight - top + 10)}px`;
}

function renderGoalLine(r) {
  const el = $('kick-goal');
  const L = r && r.tour;
  el.classList.toggle('wrap', !!(r && r.drill));
  if (r && r.drill) {
    el.innerHTML = '<b></b> <span></span>';
    el.querySelector('b').textContent = r.drill.icon;
    el.querySelector('span').textContent = r.drill.text;
    return;
  }
  if (!L) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = `<b>★★★</b> · <span></span>`;
  el.querySelector('span').textContent = `${L.pts}+ pts · ${L.ch.text}`;
}

function nextTourLabel() {
  const next = G.tourLevel && TOUR[G.tourLevel.i + 1];
  return next && levelUnlocked(save, next) ? 'Next level' : 'Tour map';
}

function renderWeatherLine(r) {
  const el = $('kick-weather');
  const W = r && r.weather && WEATHER[r.weather.id];
  if (!W || W.id === 'clear') {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = '<b></b> · <span></span>';
  el.querySelector('b').textContent = `${W.icon} ${W.name}`;
  el.querySelector('span').textContent = W.blurb;
}

function sheetOpen() {
  return SHEETS.some((id) => !$(id).hidden);
}

let lastTimerText = '';
function renderTimer() {
  const el = $('timer');
  if (!el) return;
  const t = Math.ceil(G.timeLeft);
  const text = `⏱ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  if (text !== lastTimerText) {
    el.textContent = text;
    el.classList.toggle('low', G.timeLeft <= 10);
    lastTimerText = text;
  }
}

const MODE_NAMES = { practice: 'Practice', keeper: 'Beat the Keeper', targets: 'Target Practice' };

function renderHud() {
  if (CHALLENGE(G.mode)) {
    renderChallengeHud();
    return;
  }
  $('score-label').textContent = 'PTS';
  const daily = G.mode === 'daily';
  const tour = G.mode === 'tour' && G.tourLevel;
  const train = G.mode === 'training';
  $('mode-title').textContent = daily ? `Daily #${dayNumber(G.dayKey)}` : tour ? 'World Tour' : train ? 'Training' : 'Practice';
  $('mode-sub').textContent = daily
    ? `New kicks in ${formatCountdown(msUntilNextDay())}`
    : tour ? `${VENUES[tour.venue].name} · ${totalStars(save)}★`
      : train ? `Drill ${G.drillIndex + 1} of ${DRILLS.length}`
        : `${G.practiceGoals}/${G.practiceKicks} scored`;
  $('score').textContent = String(G.score);

  const dots = $('dots');
  dots.classList.toggle('practice', !daily && G.mode !== 'training');
  if (daily) {
    dots.innerHTML = '';
    for (let i = 0; i < DAILY_KICKS; i++) {
      const s = document.createElement('span');
      const r = G.results[i];
      s.textContent = r ? emojiFor(r) : String(i + 1);
      if (!r && i === G.results.length && G.phase !== 'done') s.className = 'now';
      dots.appendChild(s);
    }
  } else if (train) {
    const done = trainingSave(save).done;
    dots.innerHTML = '';
    DRILLS.forEach((D, i) => {
      const s = document.createElement('span');
      s.textContent = done[D.id] ? '✓' : D.icon;
      if (i === G.drillIndex) s.className = 'now';
      dots.appendChild(s);
    });
  } else if (tour) {
    dots.innerHTML = `<span class="tour-stars">${starStr(tourSave(save).stars[tour.id] || 0)}</span>`;
  } else {
    dots.innerHTML = `<span>Kick ${G.practiceKicks + (G.phase === 'result' ? 0 : 1)}</span>`;
  }

  const r = G.round;
  if (r) {
    $('kick-tag').textContent = daily ? `KICK ${Math.min(G.results.length + 1, DAILY_KICKS)}/${DAILY_KICKS}` : tour ? `TOUR ${tour.venue + 1}-${tour.num}` : train ? `DRILL ${G.drillIndex + 1}/${DRILLS.length}` : 'PRACTICE';
    $('kick-title').textContent = r.title;
    $('kick-dist').textContent = `${Math.round(r.dist)} m`;
    renderWind(r);
    const n = r.wall.players.length;
    $('kick-wall').textContent = n ? `${n}-man wall` : 'No wall';
  }
  renderKeeperLine(r);
  renderWeatherLine(r);
  renderGoalLine(r);
  placeHint();
  $('hint-text').textContent = finePointer
    ? 'Drag from the ball toward the goal. Flick fast for power'
    : 'Swipe from the ball toward the goal';
  const solo = ['practice', 'tour', 'training'].includes(G.mode);
  $('btn-retry').hidden = !solo;
  $('btn-replay').hidden = !solo;
  $('btn-next').textContent = G.mode === 'tour' ? nextTourLabel()
    : train ? (G.drillIndex + 1 < DRILLS.length ? 'Next drill' : 'Finish') : 'Next kick';
}

function renderKeeperLine(r) {
  const el = $('kick-keeper');
  if (!r || r.noKeeper) {
    el.innerHTML = '';
    return;
  }
  const T = KEEPER_TYPES[r.keeper.type] || KEEPER_TYPES.steady;
  el.innerHTML = `<i style="background:${T.color}"></i><b></b> · <span></span>`;
  el.querySelector('b').textContent = T.name;
  el.querySelector('span').textContent = T.blurb;
}

function renderChallengeHud() {
  const keeper = G.mode === 'keeper';
  const P = save.progress.stats;
  $('mode-title').textContent = MODE_NAMES[G.mode];
  $('mode-sub').textContent = `Best ${keeper ? P.keeperBest : P.targetsBest}`;
  $('score-label').textContent = keeper ? 'GOALS' : 'PTS';
  $('score').textContent = String(G.score);
  const dots = $('dots');
  dots.classList.add('practice');
  if (keeper) {
    dots.innerHTML = `<span>Goal ${G.score + 1}</span>`;
  } else {
    dots.innerHTML = '<span class="timer" id="timer"></span>';
    lastTimerText = '';
    renderTimer();
  }
  const r = G.round;
  if (r) {
    $('kick-tag').textContent = keeper ? 'SUDDEN DEATH' : 'TARGETS';
    $('kick-title').textContent = keeper ? `Keeper rating ${Math.round(r.keeper.agility * 100)}` : 'Hit the target';
    $('kick-dist').textContent = `${Math.round(r.dist)} m`;
    renderWind(r);
    $('kick-wall').textContent = keeper ? 'No wall' : 'Empty net';
  }
  renderKeeperLine(r);
  renderWeatherLine(r);
  renderGoalLine(r);
  placeHint();
  $('btn-retry').hidden = true;
  $('btn-replay').hidden = true;
}

function showOver() {
  if (G.phase === 'done') return;
  G.phase = 'done';
  hideAimUi();
  hideCallout();
  const keeper = G.mode === 'keeper';
  const res = finishChallenge(save, G.mode, G.score);
  persist(save);
  reward({ xp: 0, levelUp: null, achievements: res.achievements, items: [] }, []);
  $('over-eyebrow').textContent = keeper ? 'Game over' : "Time's up";
  $('over-title').textContent = MODE_NAMES[G.mode];
  $('over-big').textContent = String(G.score);
  $('over-unit').textContent = keeper ? (G.score === 1 ? 'goal in a row' : 'goals in a row') : 'points';
  const best = $('over-best');
  best.textContent = res.newBest ? '★ New best!' : `Best ${res.best}`;
  best.classList.toggle('new', res.newBest);
  const hits = G.chShots.filter((s) => s.pts >= 100).length;
  $('over-note').textContent = keeper
    ? 'Every goal pushes the ball further out and sharpens the keeper.'
    : `${hits} target${hits === 1 ? '' : 's'} hit from ${G.kicks} kick${G.kicks === 1 ? '' : 's'}.`;
  if (res.newBest) Sound.levelUp();
  openSheet('over');
}

function challengeCardOpts() {
  const keeper = G.mode === 'keeper';
  return {
    eyebrow: `Daily Free Kick · ${MODE_NAMES[G.mode]}`,
    title: keeper ? 'Sudden death' : '60-second run',
    big: G.score,
    bigLabel: keeper ? 'GOALS IN A ROW' : 'POINTS',
    chips: [keeper ? `Best ${save.progress.stats.keeperBest}` : `Best ${save.progress.stats.targetsBest}`],
    shots: G.chShots,
    footer: `${location.host}${location.pathname}`.replace(/\/$/, ''),
  };
}

function challengeText() {
  const keeper = G.mode === 'keeper';
  return [
    `Daily Free Kick · ${MODE_NAMES[G.mode]}`,
    keeper ? `${G.score} goals in a row past the keeper 🧤` : `${G.score} points in 60 seconds 🎯`,
    `${location.origin}${location.pathname}`,
  ].join('\n');
}

let calloutTimer = 0;
function showCallout(text, color, subs) {
  const el = $('callout');
  $('callout-big').textContent = text;
  $('callout-big').style.color = color;
  // Long labels shrink to fit narrow phones (heavy caps are ~0.68em wide).
  $('callout-big').style.fontSize = `${Math.round(Math.min(60, Math.max(22, (W * 0.92) / (text.length * 0.68))))}px`;
  $('callout-sub').innerHTML = '';
  for (const s of subs) {
    const span = document.createElement('span');
    span.textContent = s.text;
    if (s.pts) span.className = 'pts';
    $('callout-sub').appendChild(span);
  }
  el.classList.add('show');
  clearTimeout(calloutTimer);
  calloutTimer = setTimeout(hideCallout, 1800);
}

function hideCallout() {
  $('callout').classList.remove('show');
}

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), Math.max(1800, msg.length * 55));
}

// ---------------------------------------------------------------- sheets

const SHEETS = ['menu', 'card', 'howto', 'stats', 'achs', 'locker', 'share', 'over', 'tour'];

function openSheet(id) {
  for (const s of SHEETS) $(s).hidden = s !== id;
}

function closeSheets() {
  for (const s of SHEETS) $(s).hidden = true;
  if (!save.seenTutorial) {
    save.seenTutorial = true;
    persist(save);
  }
}

document.querySelectorAll('.backdrop').forEach((b) => {
  b.addEventListener('click', (e) => {
    if (e.target === b || e.target.closest('[data-close]')) closeSheets();
  });
});

function openMenu() {
  for (const m of ['daily', 'practice', 'keeper', 'targets', 'tour', 'training']) $(`mode-${m}`).classList.toggle('on', G.mode === m);
  const td = Object.keys(trainingSave(save).done).length;
  $('best-training').textContent = td ? `${td} of ${DRILLS.length} drills done` : 'Five quick drills';
  const ts = totalStars(save);
  $('best-tour').textContent = ts ? `${ts} of ${TOUR.length * 3} stars` : '30 hand-made free kicks across six venues';
  const P = save.progress.stats;
  $('best-keeper').textContent = P.keeperBest ? `Sudden death · best ${P.keeperBest}` : 'Sudden death, no wall';
  $('best-targets').textContent = P.targetsBest ? `60 seconds · best ${P.targetsBest}` : '60 seconds, empty net';
  $('opt-sound').checked = save.settings.sound;
  $('opt-haptics').checked = save.settings.haptics;
  $('opt-guide').checked = save.settings.guide;
  renderLevel(save);
  openSheet('menu');
}

$('btn-stats').addEventListener('click', () => {
  renderStats(save);
  openSheet('stats');
});
$('btn-achs').addEventListener('click', () => {
  renderAchievements(save);
  openSheet('achs');
});
$('btn-locker').addEventListener('click', () => {
  renderLocker(save, () => {
    look = equipped(save);
    persist(save);
  });
  openSheet('locker');
});

function canSwitch() {
  if ((G.mode === 'daily' || CHALLENGE(G.mode)) && (G.phase === 'flight' || G.phase === 'runup')) {
    toast('Let this kick finish first');
    return false;
  }
  return true;
}

$('btn-menu').addEventListener('click', openMenu);
$('mode-daily').addEventListener('click', () => {
  if (!canSwitch()) return;
  closeSheets();
  hideCallout();
  loadDaily();
  if (G.phase === 'done') openCard();
});
$('mode-practice').addEventListener('click', () => {
  if (!canSwitch()) return;
  closeSheets();
  hideCallout();
  loadPractice();
});
for (const m of ['keeper', 'targets']) {
  $(`mode-${m}`).addEventListener('click', () => {
    if (!canSwitch()) return;
    closeSheets();
    hideCallout();
    loadChallenge(m);
  });
}
$('mode-tour').addEventListener('click', openTour);
function startTraining() {
  if (!canSwitch()) return;
  closeSheets();
  hideCallout();
  const done = trainingSave(save).done;
  const first = DRILLS.findIndex((D) => !done[D.id]);
  loadTraining(first < 0 ? 0 : first);
}
$('mode-training').addEventListener('click', startTraining);
$('btn-train').addEventListener('click', startTraining);
$('btn-again').addEventListener('click', () => {
  closeSheets();
  loadChallenge(G.mode);
});
$('btn-over-share').addEventListener('click', () => openShare(challengeCardOpts(), challengeText()));

$('btn-practice').addEventListener('click', () => {
  if (!canSwitch()) return;
  closeSheets();
  hideCallout();
  loadPractice();
});
$('opt-sound').addEventListener('change', (e) => {
  save.settings.sound = e.target.checked;
  Sound.setEnabled(save.settings.sound);
  persist(save);
});
$('opt-haptics').addEventListener('change', (e) => {
  save.settings.haptics = e.target.checked;
  persist(save);
});
$('opt-guide').addEventListener('change', (e) => {
  save.settings.guide = e.target.checked;
  persist(save);
});
$('btn-howto').addEventListener('click', () => openSheet('howto'));
$('btn-card').addEventListener('click', openCard);
$('btn-card2').addEventListener('click', openCard);

function openCard() {
  const key = G.dayKey;
  const rec = save.days[key];
  const results = rec ? rec.results : [];
  const rounds = G.mode === 'daily' ? G.rounds : dailyRounds(key);
  $('card-eyebrow').textContent = rec && rec.completed ? 'Full time' : 'In progress';
  $('card-title').textContent = `Daily #${dayNumber(key)}`;
  $('st-score').textContent = String(rec ? rec.score : 0);
  $('st-goals').textContent = `${results.filter((r) => r.kind === 'GOAL').length}/${DAILY_KICKS}`;
  $('st-streak').textContent = String(currentStreak(save, key));
  $('st-best').textContent = String(save.streak.best);
  $('card-strip').textContent = results.map(emojiFor).join('') + '·'.repeat(DAILY_KICKS - results.length);
  const list = $('card-rounds');
  list.innerHTML = '';
  for (let i = 0; i < DAILY_KICKS; i++) {
    const r = results[i];
    const li = document.createElement('li');
    if (!r) li.className = 'pending';
    const left = document.createElement('span');
    left.className = 'r-left';
    left.innerHTML = `<span>${r ? emojiFor(r) : '·'}</span><span></span>`;
    left.lastChild.textContent = `${i + 1}. ${rounds[i].title}`;
    const right = document.createElement('span');
    right.className = 'r-right';
    right.textContent = r ? `${r.pts} pts` : 'To play';
    if (r && r.bonuses.length) {
      const sm = document.createElement('small');
      sm.textContent = r.bonuses.join(' · ');
      right.appendChild(sm);
    } else if (r) {
      const sm = document.createElement('small');
      sm.style.color = 'var(--muted)';
      sm.textContent = r.label.toLowerCase();
      right.appendChild(sm);
    }
    li.append(left, right);
    list.appendChild(li);
  }
  renderCup($('card-cup'), save, key);
  $('card-next').textContent = `Next daily in ${formatCountdown(msUntilNextDay())} · resets at midnight UTC`;
  $('btn-share').disabled = !results.length;
  openSheet('card');
}

function shareText() {
  const rec = save.days[G.dayKey];
  const results = rec ? rec.results : [];
  const goals = results.filter((r) => r.kind === 'GOAL').length;
  const streak = currentStreak(save, G.dayKey);
  const url = `${location.origin}${location.pathname}`;
  const wx = WEATHER[dailyWeather(G.dayKey).id];
  return [
    `Daily Free Kick #${dayNumber(G.dayKey)}${wx.id === 'clear' ? '' : ` ${wx.icon}`}`,
    results.map(emojiFor).join(''),
    `${rec ? rec.score : 0} pts · ${goals}/${DAILY_KICKS} goals${streak > 1 ? ` · 🔥${streak}` : ''}`,
    url,
  ].join('\n');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

let shareFile = null;
let shareTextNow = '';

function dailyCardOpts() {
  const rec = save.days[G.dayKey];
  const results = rec ? rec.results : [];
  const goals = results.filter((r) => r.kind === 'GOAL').length;
  const streak = currentStreak(save, G.dayKey);
  const chips = [`${goals}/${DAILY_KICKS} goals`];
  if (streak > 1) chips.push(`🔥 ${streak} days`);
  const wk = weekSummary(save, G.dayKey);
  if (wk.done > 1) chips.push(`${wk.medal ? wk.medal.icon : '🏆'} ${wk.total} this week`);
  const wx = WEATHER[dailyWeather(G.dayKey).id];
  if (wx.id !== 'clear') chips.push(`${wx.icon} ${wx.name}`);
  const date = new Date(`${G.dayKey}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return {
    eyebrow: `Daily Free Kick · ${date}`,
    title: `Daily #${dayNumber(G.dayKey)}`,
    big: rec ? rec.score : 0,
    bigLabel: 'POINTS',
    chips,
    shots: results.map((r) => ({ kind: r.kind, label: r.label, pts: r.pts, path: r.path })),
    footer: `${location.host}${location.pathname}`.replace(/\/$/, ''),
  };
}

/** Show the share preview for a card. */
async function openShare(opts, text) {
  shareTextNow = text;
  const canvas = renderShareCard(opts);
  $('share-img').src = canvas.toDataURL('image/png');
  openSheet('share');
  shareFile = await canvasToFile(canvas, 'daily-free-kick.png');
}

$('btn-share').addEventListener('click', () => openShare(dailyCardOpts(), shareText()));

$('btn-share-go').addEventListener('click', async () => {
  const text = shareTextNow;
  const file = shareFile;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  // No file sharing (most desktops): save the picture and copy the text.
  if (file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const ok = await copyText(text);
  toast(ok ? 'Image saved and result copied' : 'Image saved');
});

$('btn-copy').addEventListener('click', async () => {
  toast((await copyText(shareTextNow)) ? 'Result copied, paste it anywhere' : 'Could not copy');
});

// ---------------------------------------------------------------- keys & timers

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheets();
  if ((e.key === ' ' || e.key === 'Enter') && (G.phase === 'result' || G.phase === 'replay')) {
    e.preventDefault();
    if (G.phase === 'replay') endReplay(true);
    else advance();
  }
  const typeKey = { 1: 'curl', 2: 'knuckle', 3: 'driven', 4: 'chip' }[e.key];
  if (typeKey && !sheetOpen()) setShotType(typeKey);
  if ((e.key === 'r' || e.key === 'R') && ['practice', 'tour', 'training'].includes(G.mode) && G.phase === 'result') {
    hideCallout();
    setupKick(G.round);
  }
});

setInterval(() => {
  if (G.mode === 'daily' && utcDayKey() !== G.dayKey && (G.phase === 'aim' || G.phase === 'done')) {
    closeSheets();
    toast('New daily kicks are here!');
    loadDaily();
  }
  renderHud();
}, 20000);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) last = performance.now();
});

// ---------------------------------------------------------------- boot

setShotType(save.settings.shotType || 'curl');
loadDaily();
if (!save.seenTutorial) openSheet('howto');
else if (G.phase === 'done') openCard();
requestAnimationFrame(frame);

// Exposed for automated tests only.
window.__dfk = {
  G, launchShot, runUp, setupKick, Sound,
  setTheme: (id) => { look = { ...look, stadium: { ...look.stadium, id } }; },
  ghost: () => {
    const g = ghostGeom();
    return g && { pts: Array.from({ length: 13 }, (_, i) => g.at(i / 12)), dur: g.dur };
  },
};

initPWA({ onInstalled: () => notify('📲 Installed. Find Daily Free Kick on your home screen') });
