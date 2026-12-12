// One line of commentary after each kick. Cosmetic only, so it may use
// Math.random freely (nothing here touches physics or the daily seed).

let lastLine = '';
// Pick a line, avoiding the one used last time.
const pick = (arr) => {
  const options = arr.length > 1 ? arr.filter((l) => l !== lastLine) : arr;
  lastLine = options[Math.floor(Math.random() * options.length)];
  return lastLine;
};

const LINES = {
  topbins: [
    'Right into the top corner! The keeper never had a prayer.',
    'Top bins! You could hang a picture on that.',
    'Where the owl sleeps! Absolutely unstoppable.',
    'In off the stanchion, top corner. Sensational.',
  ],
  banana: [
    'Look at the bend on that! It went round the wall like it had a map.',
    'Curled in beautifully. That ball was swerving all over the place.',
    'What a banana kick! Physics teachers everywhere are taking notes.',
  ],
  rocket: [
    'Absolute rocket! The net is still shaking.',
    'Struck with venom. The keeper barely moved.',
    'That was hit like a missile. Nobody was stopping that.',
  ],
  postin: [
    'Off the post and in! Fortune favours the brave.',
    'Kisses the woodwork and nestles in the net. Lovely.',
  ],
  underwall: [
    'Under the wall! They jumped and got punished for it.',
    'Cheeky! Rolled it straight under the jumping wall.',
  ],
  offkeeper: [
    'The keeper got a hand to it, but not enough!',
    'Fingertips from the keeper, but it still goes in!',
  ],
  goal: [
    'Goal! Calm, composed, clinical.',
    'Picks the spot and finds the net. Lovely technique.',
    'Into the net it goes! The crowd are on their feet.',
    "That's a goal! The wall can only watch.",
  ],
  long: [
    'From {d} metres! That is a special strike.',
    'Scored from {d} metres out. Remember the name.',
  ],
  run3: [
    "That's {n} in a row! Can anyone stop this?",
    '{n} goals on the bounce. The crowd are singing your name.',
  ],
  caught: [
    'Held! The keeper reads it well and gathers comfortably.',
    'Straight into the gloves. Too close to the keeper.',
    'Good handling from the keeper. No drama.',
  ],
  tipped: [
    'What a save! Fingertips to turn it away.',
    'Brilliant stop! Full stretch to keep that out.',
    'The keeper flies across and tips it wide. World class.',
  ],
  blocked: [
    'Straight into the wall. They stood firm.',
    'Blocked! The wall did its job there.',
    'Charged down. Needed a bit more bend or a bit more height.',
  ],
  woodwork: [
    'Off the woodwork! Inches away.',
    'Clang! The frame of the goal saves the keeper.',
    'It rattles the bar! So close.',
  ],
  over: [
    'Over the bar. Into the stand it goes.',
    'Too much on it. That one is in row Z.',
    'Skied it. Just needed to get over the ball a touch more.',
  ],
  wide: [
    'Wide of the post. Not enough curl to bring it back.',
    'Dragged wide. That one will sting.',
    'Just past the post! The crowd thought it was in.',
  ],
  short: ['Fell short. Needed a lot more on that.', 'Under-hit. It barely troubled anyone.'],
  near: [
    'Agonisingly close! The keeper was beaten.',
    'Whistles past the post! So nearly a wonder goal.',
  ],
  knuckle: [
    'A knuckleball! It danced all over the place and the keeper was left guessing.',
    'No spin, all wobble. That ball had a mind of its own.',
    'Struck clean through the valve. It moved twice in the air!',
  ],
  driven: [
    'Driven low and hard. It skimmed the turf all the way in.',
    'Kept it down and drilled it into the bottom corner.',
  ],
  chip: [
    'A delicate chip! Floated over everyone and dropped in.',
    'The cheek of it! Lofted over the wall and under the bar.',
  ],
  spill: [
    "Spilled it! The wet ball squirmed through the gloves and in!",
    'The keeper got a hand to it but it was like holding a bar of soap. Goal!',
  ],
  rain: [
    'Skidded through on the wet turf. Perfect for these conditions.',
    'In the pouring rain, that is a gem of a finish.',
  ],
  fog: [
    'Out of the murk and into the net! Did anyone actually see that?',
    'The keeper never saw it coming through the fog.',
  ],
  gusty: [
    'Timed with the wind perfectly. The gust carried it home.',
    'Read the wind like a sailor. Into the net it goes.',
  ],
  bullseye: ['Bullseye! Right in the middle of the target.', 'Dead centre. Pinpoint accuracy.'],
  ontarget: ['On target. Nicely placed.', "Hit the ring. That'll do."],
  offtarget: ['In the net, but nowhere near the target.', 'A goal, but the target wanted it elsewhere.'],
};

/**
 * o: the kick outcome; ctx: { dist, run, mode }.
 * Returns one line, or null.
 */
export function commentaryFor(o, ctx) {
  const b = o.bonuses || [];
  let pool;
  if (ctx.mode === 'targets') {
    pool = o.pts >= 150 ? LINES.bullseye : o.pts >= 100 ? LINES.ontarget : o.kind === 'GOAL' ? LINES.offtarget : null;
    if (!pool) pool = o.kind === 'WOODWORK' ? LINES.woodwork : o.label.includes('OVER') ? LINES.over : LINES.wide;
  } else if (o.kind === 'GOAL') {
    if (ctx.run >= 3 && Math.random() < 0.6) pool = LINES.run3;
    else if (b.includes('KNUCKLEBALL')) pool = LINES.knuckle;
    else if (b.includes('CHIPPED')) pool = LINES.chip;
    else if (b.includes('TOP BINS')) pool = LINES.topbins;
    else if (b.includes('UNDER THE WALL')) pool = LINES.underwall;
    else if (b.includes('OFF THE POST')) pool = LINES.postin;
    else if (o.label.includes('SPILLED')) pool = LINES.spill;
    else if (o.label.includes('KEEPER')) pool = LINES.offkeeper;
    else if (ctx.weather && LINES[ctx.weather] && Math.random() < 0.5) pool = LINES[ctx.weather];
    else if (b.includes('BANANA')) pool = LINES.banana;
    else if (b.includes('ROCKET')) pool = LINES.rocket;
    else if (b.includes('LOW DRIVE')) pool = LINES.driven;
    else if (ctx.dist >= 25) pool = LINES.long;
    else pool = LINES.goal;
  } else if (o.kind === 'SAVED') {
    pool = o.label === 'CAUGHT!' ? LINES.caught : LINES.tipped;
  } else if (o.kind === 'BLOCKED') {
    pool = LINES.blocked;
  } else if (o.kind === 'WOODWORK') {
    pool = LINES.woodwork;
  } else if (o.near) {
    pool = LINES.near;
  } else {
    pool = o.label.includes('OVER') ? LINES.over : o.label.includes('SHORT') ? LINES.short : LINES.wide;
  }
  return pick(pool).replace('{d}', String(Math.round(ctx.dist))).replace('{n}', String(ctx.run));
}
