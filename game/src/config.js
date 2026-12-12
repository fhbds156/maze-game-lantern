// Every tuning number, colour and level recipe for Lanterndeep in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** Simulation fixed step, seconds: 60 updates a second at any display rate. */
export const STEP = 1 / 60;

/** Pixels per maze cell on screen; the camera scrolls over bigger mazes. */
export const CELL = 62;

export const PLAYER = {
  radius: 0.30, // in cells
  speed: 4.6, // cells per second
  invulnerable: 1.6, // seconds of grace after a warden touch
};

export const OIL = {
  start: 100,
  drainPerSecond: 0.56, // plus a little more every level
  drainPerLevel: 0.04,
  flask: 42, // oil one flask restores
  wardenTouch: 9, // oil a warden's touch burns away
  lowWarning: 24, // below this the lantern gutters and the bar pulses
};

export const SCORE = {
  gem: 50,
  key: 100,
  flask: 10,
  levelClear: 500,
  oilBonusPerPoint: 4, // leftover oil, converted on clearing a level
  parBonusPerSecond: 6, // seconds under par, converted on clearing a level
  medal: 150, // each medal earned on a clear (flawless, treasure, swift, map)
};

/** Pickup streaks: chain gems, flasks and the key inside the window and
 *  each link multiplies the next pickup's score, up to the cap. */
export const COMBO = {
  windowSeconds: 8,
  maxMultiplier: 5,
};

/** Spike traps cycle up and down; crossing raised spikes burns oil. */
export const TRAP = {
  oilBurn: 6,
  cycleSeconds: 2.6,
  raisedSeconds: 1.15,
  slowSeconds: 0.9, // keeper limps briefly after a prick
};

/** A paired portal ring, from level 2 down: step in, arrive at its twin. */
export const PORTAL = {
  cooldownSeconds: 1.6,
};

/** Title-screen difficulty: oil drain, warden pace and score in one knob. */
export const DIFFICULTIES = [
  { id: 'calm', label: 'Calm', drain: 0.78, wardenSpeed: 0.88, score: 1 },
  { id: 'standard', label: 'Standard', drain: 1, wardenSpeed: 1, score: 1 },
  { id: 'hungry', label: 'Hungry', drain: 1.28, wardenSpeed: 1.12, score: 1.5 },
];

export function difficultyById(id) {
  return DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[1];
}

/** How a level is sized and stocked; later levels are bigger and hungrier. */
export function levelRecipe(level) {
  const cols = Math.min(15 + (level - 1) * 2, 33);
  const rows = Math.min(11 + (level - 1) * 2, 25);
  return {
    level,
    cols,
    rows,
    wardens: Math.min(1 + Math.floor((level - 1) / 1), 7),
    gems: 4 + level,
    flasks: 3 + Math.floor(level / 2),
    traps: level < 2 ? 0 : Math.min(2 + level, 9),
    portals: level < 2 ? 0 : 1, // one linked pair per level, from level 2
    braid: 0.10 + Math.min(level, 6) * 0.015, // fraction of dead ends looped open
    parSeconds: Math.round(38 + level * 14 + cols * 0.9),
  };
}

/** One palette per depth band; the exit and lantern stay findable in all. */
export const THEMES = [
  {
    name: 'Mossgate',
    backdrop: '#0a0f16', floorA: '#1d2733', floorB: '#18212c', speckle: '#2b3a4a',
    wallTop: '#3d5a4c', wallFace: '#2a4238', wallEdge: '#55755f', moss: '#6fae7d',
    accent: '#7fe3c0',
  },
  {
    name: 'Emberhall',
    backdrop: '#120b0e', floorA: '#2a1e22', floorB: '#23181d', speckle: '#402a2e',
    wallTop: '#6b4238', wallFace: '#4a2c26', wallEdge: '#8a5a48', moss: '#c47b4a',
    accent: '#ffb37f',
  },
  {
    name: 'Frostvault',
    backdrop: '#081019', floorA: '#1a2a3d', floorB: '#152334', speckle: '#2a4258',
    wallTop: '#44688a', wallFace: '#2f4c68', wallEdge: '#6d97ba', moss: '#a8d4f0',
    accent: '#9fe0ff',
  },
  {
    name: 'Violetdeep',
    backdrop: '#0e0a18', floorA: '#241c38', floorB: '#1d1730', speckle: '#372c52',
    wallTop: '#513d78', wallFace: '#3a2c58', wallEdge: '#7460a0', moss: '#b49ae0',
    accent: '#d3a6ff',
  },
  {
    name: 'Sandcrypt',
    backdrop: '#141008', floorA: '#2e2718', floorB: '#261f12', speckle: '#453a22',
    wallTop: '#77653c', wallFace: '#574a2a', wallEdge: '#9a8552', moss: '#d8c078',
    accent: '#ffe29a',
  },
];

export function themeForLevel(level) {
  return THEMES[(level - 1) % THEMES.length];
}

export const PALETTE = {
  ink: '#070a12',
  panel: 'rgba(10, 15, 24, 0.86)',
  panelEdge: 'rgba(255, 214, 140, 0.35)',
  text: '#f4ecd8',
  muted: '#a9b4c4',
  gold: '#ffd66e',
  brass: '#e8b84b',
  flame: '#ffb347',
  flameCore: '#fff3c4',
  exit: '#5ff2c8',
  danger: '#ff5d5d',
  gem: '#6ee7ff',
  cloak: '#2e8f86',
  cloakDark: '#1d5f59',
};

export const FONT = '"Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif';
export const DISPLAY_FONT = 'Georgia, "Times New Roman", serif';

/** Where the best run is kept between visits (this browser only). */
export const BEST_KEY = 'lanterndeep.best';
export const BEST_DEPTH_KEY = 'lanterndeep.bestDepth';
export const DIFFICULTY_KEY = 'lanterndeep.difficulty';
