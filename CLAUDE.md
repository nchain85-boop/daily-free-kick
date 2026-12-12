# Daily Free Kick — Project Rules

An arcade free-kick mini-game for phones (and desktop). Five new kicks every
day, the same for everyone, plus endless practice. Static site, hosted on
GitHub Pages.

## Rules

1. **No external services or CDNs.** No Google Fonts, analytics, CDN scripts or
   remote assets. Everything is bundled by Vite. System font stack only.
   Sounds are synthesised with Web Audio; graphics are drawn on a canvas.
2. **The daily challenge is seeded from the UTC date** (`src/daily.js`). Never
   use the device's local date for anything that decides which kicks are played.
3. **One physics path.** The game, the keeper's prediction and the balance
   check (`scripts/sim-check.mjs`) all use `src/physics.js`. Keep the
   simulation deterministic for a given round and launch; no `Math.random()`
   in physics, rounds or the keeper (use the seeded RNG in `src/rng.js`).
4. **World units are metres and seconds.** See the axis note in `src/constants.js`.
5. After changing physics, rounds, aiming or the keeper, run `npm run check`
   and make sure every daily kick is still scoreable.

## Layout

- `src/constants.js` — dimensions and tuning knobs
- `src/rounds.js` — daily/practice kick generation (wall, wind, keeper, weather)
- Shot types live in `SHOT_TYPES` in `src/aim.js`. `computeLaunch(..., type)` returns
  `launch.type` and, for a knuckleball, `launch.knuckle` (wobble parameters hashed from the
  launch). The wobble runs in `stepBall` only; `flyToPlane` (keeper and aim predictions)
  leaves it out. The balance check only fires curlers.
- `src/tour.js` — World Tour level specs (`LEVELS`), `tourRound`, star rules and unlocks.
  Each level builds its round from a fixed seed, so it never changes between visits.
  Saved under `save.tour.stars`.
- `src/training.js` — the five drills, their pass checks and the ghost swipe
  parameters. `ghostGeom()` in main.js inverts `analyzeSwipe`, so copying the ghost
  at its own speed reproduces its aim, curl and power.
- `src/weather.js` — weather table, rolls and `windAt` (gusts). Weather is rolled from
  its own seed (`dfk-wx:<day>` for the daily, the keeper seed for other rounds), so it never
  changes a round's wall, wind or distance. Gusts depend on the shot clock plus
  `launch.gustT0` (the pre-kick weather clock when the ball was struck), which keeps
  the flight deterministic for a given round and launch. Rain also changes the turf in
  `groundContact` and lets the keeper spill.
- `src/physics.js` — ball flight (drag, Magnus, wind), bounces, collisions
- `src/aim.js` — swipe → aim point, power and curl → launch velocity
- `src/keeper.js` — goalkeeper tracking, dive and save logic (+ cosmetic animation).
  `KEEPER_TYPES` holds the personalities (Rock, Gambler, Giant, Cat). A round's type
  comes from its own seeded stream (`keeper.seed`) so adding types never shifts the
  rest of the round.
- `src/figure.js` — jointed figure poses and drawing (keeper, wall)
- `src/kicker.js` — the kicker (seen from behind): run-up, strike, celebrations; cosmetic only
- `src/commentary.js` — one line of commentary per kick (cosmetic)
- `src/sharecard.js` — renders the shareable result image (score, results, shot paths on the goal)
- `src/progress.js` — XP, levels, achievements, cosmetic unlocks (balls, trails, stadiums)
- `src/sheets.js` — renders the Stats, Badges and Locker sheets
- `src/pwa.js` — service worker registration and the install card
- `public/sw.js` — hand-written service worker; the build fills in its precache list and build id (see `vite.config.js`)
- `public/manifest.webmanifest`, `public/icons/` — app manifest and icons (PNGs rendered from `icon.svg` / `maskable.svg`)
- `src/shot.js` — one kick: wall, keeper, woodwork, net, outcome and scoring
- `src/camera.js`, `src/render.js` — perspective camera and canvas drawing
- `src/audio.js` — procedural sound and vibration
- `src/storage.js` — localStorage save, streaks
- `src/main.js` — game loop, input, HUD and menus

## Commands

- `npm install`
- `npm run dev` — dev server (also on your LAN, for testing on a phone)
- `npm run build` — production build into `dist/`
- `npm run check` — headless balance check of the daily kicks
