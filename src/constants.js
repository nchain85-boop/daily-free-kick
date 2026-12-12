// World units: metres, seconds, radians.
// Axes: x = across the goal (+ is right as seen from the kicker),
//       y = up, z = distance out from the goal line (goal line is z = 0,
//       the ball starts at positive z and travels toward negative z).

export const GOAL_HALF_W = 3.66;
export const GOAL_H = 2.44;
export const POST_R = 0.06;
export const NET_DEPTH = 2.0;

export const BALL_R = 0.11;
export const GRAVITY = 9.81;
export const DRAG_K = 0.012; // 0.5 * rho * Cd * A / m
export const MAGNUS_K = 0.0052; // lift per (rad/s * m/s)
export const SPIN_DECAY = 0.15; // 1/s

export const WALL_DIST = 9.15;
export const PLAYER_SPACING = 0.5;
export const PLAYER_R = 0.25;
export const WALL_JUMP_V = 3.0; // m/s take-off speed

export const KEEPER_Z = 0.35;

// Shot tuning
export const MIN_SPEED = 20;
export const MAX_SPEED = 31;
export const NOMINAL_SPEED = 25;
export const MAX_SIDESPIN = 70; // rad/s
export const POWER_HEIGHT_EFFECT = 0.35; // 0 = power never changes height, 1 = full physics
export const CURL_COMP = 0.85; // share of the curl the aim compensates for
export const AIM_GAIN = 1.35; // swipe length -> aim distance on screen

export const SIM_DT = 1 / 480;

export const POINTS = {
  GOAL: 100,
  WOODWORK: 25,
  bonus: {
    'TOP BINS': 50,
    'UNDER THE WALL': 50,
    'OFF THE POST': 25,
    BANANA: 25,
    ROCKET: 15,
    'ALL WEATHER': 15,
    KNUCKLEBALL: 30,
    'LOW DRIVE': 20,
    CHIPPED: 25,
  },
};
