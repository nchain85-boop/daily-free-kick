// Stats, badges and locker sheets.
import {
  ACHIEVEMENTS, BALLS, KITS, TRAILS, STADIUMS, MEDALS, weekSummary, levelInfo, xpForLevel, isUnlocked, unlockText, ensureProgress,
} from './progress.js';
import { drawBallPreview, drawKitPreview, THEMES } from './render.js';
import { currentStreak } from './storage.js';
import { utcDayKey, previousDayKey, msUntilNextWeek, formatCountdown } from './daily.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderLevel(save) {
  const p = ensureProgress(save);
  const L = levelInfo(p.xp);
  $('lvl-name').textContent = `Level ${L.level}`;
  $('lvl-xp').textContent = `${L.into.toLocaleString()} / ${L.span.toLocaleString()} XP`;
  $('lvl-bar').style.width = `${Math.round(L.pct * 100)}%`;
  $('ach-count').textContent = `${Object.keys(p.achievements).length}/${ACHIEVEMENTS.length}`;
}

export function renderStats(save) {
  const p = ensureProgress(save);
  const P = p.stats;
  const L = levelInfo(p.xp);
  $('stats-level').textContent = `Level ${L.level} · ${p.xp.toLocaleString()} XP`;
  const today = utcDayKey();
  const done = Object.values(save.days).filter((d) => d.completed);
  const avg = done.length ? Math.round(done.reduce((s, d) => s + d.score, 0) / done.length) : 0;
  const pct = P.kicks ? Math.round((100 * P.goals) / P.kicks) : 0;

  const maxDist = Math.max(1, ...P.dist);
  const todayRec = save.days[today];
  const todayGoals = todayRec && todayRec.completed ? todayRec.results.filter((r) => r.kind === 'GOAL').length : -1;
  const dist = P.dist.map((n, g) => `
    <div class="dist-row"><span>${g}</span>
      <div class="fill${g === todayGoals ? ' hi' : ''}" style="width:${Math.max(8, (100 * n) / maxDist)}%">${n}</div>
    </div>`).join('');

  // Last 14 days of daily scores, oldest first.
  const keys = [];
  let k = today;
  for (let i = 0; i < 14; i++) {
    keys.unshift(k);
    k = previousDayKey(k);
  }
  const scores = keys.map((key) => (save.days[key] && save.days[key].completed ? save.days[key].score : null));
  const maxScore = Math.max(300, ...scores.filter((x) => x !== null));
  const bars = scores.map((sc, i) => (sc === null
    ? `<div class="none" style="height:3px" title="${keys[i]}: not played"></div>`
    : `<div style="height:${Math.max(4, (100 * sc) / maxScore)}%" title="${keys[i]}: ${sc} pts"></div>`)).join('');

  $('stats-body').innerHTML = `
    <div class="stat-grid">
      <div><b>${P.dailyDone}</b><small>Dailies played</small></div>
      <div><b>${pct}%</b><small>Shots scored</small></div>
      <div><b>${P.goals}</b><small>Total goals</small></div>
      <div><b>${P.bestDaily}</b><small>Best daily</small></div>
      <div><b>${avg}</b><small>Average daily</small></div>
      <div><b>${currentStreak(save, today)}<span style="font-size:13px;color:var(--muted)"> / ${save.streak.best}</span></b><small>Streak / best</small></div>
    </div>
    <p class="section-title">Goals per daily</p>
    <div class="dist">${dist}</div>
    <p class="section-title">Last 14 days</p>
    <div class="days" role="img" aria-label="Daily scores for the last 14 days">${bars}</div>
    <div class="days-axis"><span>2 weeks ago</span><span>Today</span></div>
    <p class="section-title">Highlights</p>
    <div class="chips">
      <span>🎯 ${P.topBins} top bins</span>
      <span>🍌 ${P.bananas} bananas</span>
      <span>🚀 ${P.rockets} rockets</span>
      <span>🟨 ${P.woodwork} woodwork</span>
      <span>🐍 ${P.underWall} under the wall</span>
      <span>🌟 ${P.perfect} perfect days</span>
    </div>
    <p class="fine">Practice: ${P.practiceGoals} goals from ${P.practiceKicks} kicks</p>
    <p class="fine">Beat the Keeper best: ${P.keeperBest} · Target Practice best: ${P.targetsBest}</p>
    <p class="fine">Weekly Cups won: ${P.cupsWon} · Best week: ${P.bestWeek} pts</p>`;
}

export function renderAchievements(save) {
  const p = ensureProgress(save);
  const n = Object.keys(p.achievements).length;
  $('achs-count').textContent = `${n} of ${ACHIEVEMENTS.length}`;
  $('ach-grid').innerHTML = ACHIEVEMENTS.map((a) => {
    const got = p.achievements[a.id];
    return `<div class="ach${got ? '' : ' locked'}">
      <div class="ico" aria-hidden="true">${a.icon}</div>
      <div><b>${esc(a.name)}</b><small>${esc(a.desc)}${got ? ` · ${got}` : ''}</small></div>
    </div>`;
  }).join('');
}

let lockerTab = 'ball';

export function renderLocker(save, onEquip) {
  const p = ensureProgress(save);
  document.querySelectorAll('#locker-tabs button').forEach((b) => {
    b.classList.toggle('on', b.dataset.tab === lockerTab);
    b.onclick = () => {
      lockerTab = b.dataset.tab;
      renderLocker(save, onEquip);
    };
  });
  const list = { ball: BALLS, trail: TRAILS, stadium: STADIUMS, kit: KITS }[lockerTab];
  const grid = $('locker-grid');
  grid.innerHTML = '';
  for (const item of list) {
    const unlocked = isUnlocked(save, item);
    const on = p.equipped[lockerTab] === item.id && unlocked;
    const btn = document.createElement('button');
    btn.className = `item${on ? ' on' : ''}${unlocked ? '' : ' locked'}`;
    btn.setAttribute('aria-pressed', String(on));
    if (lockerTab === 'ball' || lockerTab === 'kit') {
      const c = document.createElement('canvas');
      c.width = 112;
      c.height = 112;
      const g = c.getContext('2d');
      if (lockerTab === 'ball') drawBallPreview(g, 112, item);
      else drawKitPreview(g, 112, item);
      btn.appendChild(c);
    } else {
      const sw = document.createElement('div');
      sw.className = 'swatch';
      if (lockerTab === 'trail') {
        const cols = item.colors.length > 1 ? item.colors.join(', ') : `${item.colors[0]}, ${item.colors[0]}`;
        sw.style.background = `linear-gradient(135deg, #0b1720 0 30%, ${cols})`;
      } else {
        const t = THEMES[item.id];
        sw.style.background = `linear-gradient(${t.sky[0]}, ${t.sky[1]} 35%, ${t.sky[2]} 50%, ${t.stand} 50% 62%, ${t.ground[0]} 62%, ${t.ground[1]})`;
      }
      btn.appendChild(sw);
    }
    const name = document.createElement('span');
    name.textContent = item.name;
    const sub = document.createElement('small');
    sub.textContent = on ? 'Equipped' : unlocked ? 'Tap to equip' : unlockText(item);
    btn.append(name, sub);
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      p.equipped[lockerTab] = item.id;
      onEquip();
      renderLocker(save, onEquip);
    });
    grid.appendChild(btn);
  }
}

export { xpForLevel };

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The Weekly Cup panel: seven days, running total and medal progress. */
export function renderCup(el, save, dayKey) {
  const wk = weekSummary(save, dayKey);
  const top = MEDALS[MEDALS.length - 1].at;
  const days = wk.days.map((d, i) => {
    const cls = d.done ? 'done' : d.today ? 'today' : d.future ? 'future' : 'missed';
    const val = d.done ? d.score : d.today ? '•' : d.future ? '' : '–';
    return `<div class="cup-day ${cls}"><small>${DOW[i]}</small><b>${val}</b></div>`;
  }).join('');
  const marks = MEDALS.map((m) => `<i class="mark${wk.total >= m.at ? ' got' : ''}" style="left:${(100 * m.at) / top}%" title="${m.name} ${m.at}">${m.icon}</i>`).join('');
  const status = wk.complete
    ? '🏆 Cup lifted! All seven dailies done.'
    : `${7 - wk.done} more ${7 - wk.done === 1 ? 'daily' : 'dailies'} to lift the cup${wk.next ? ` · ${wk.next.at - wk.total} pts to ${wk.next.name}` : ''}`;
  const left = formatCountdown(msUntilNextWeek()).replace(/^(\d+)h/, (m, h) => (h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : m));
  el.innerHTML = `
    <div class="cup-head"><b>${wk.medal ? `${wk.medal.icon} ` : ''}Weekly Cup</b><span>${wk.total} pts</span></div>
    <div class="cup-days">${days}</div>
    <div class="cup-bar"><div style="width:${Math.min(100, (100 * wk.total) / top)}%"></div>${marks}</div>
    <p class="cup-note">${status}<br><span>New cup in ${left} · Mondays, midnight UTC</span></p>`;
}
