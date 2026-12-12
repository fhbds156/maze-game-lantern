// The rules of Lanterndeep, with no drawing in sight: levels are stocked by
// walking distance (key far, gate farthest), oil is both clock and lantern
// radius, wardens patrol until they smell the flame, and every pickup, touch
// and clear is reported as an event the renderer and sound can react to.

import { OIL, PLAYER, SCORE, levelRecipe } from './config.js';
import {
  EAST, NORTH, SOUTH, WEST,
  bfsDistances, cellIndex, deadEnds, farthestCell, findPath, generateMaze,
} from './maze.js';
import { makeRng } from './random.js';

export const EVENT = {
  gem: 1, flask: 2, key: 4, unlock: 8, hurt: 16, clear: 32, dark: 64, step: 128,
};

const WARDEN_SMELL = 5.2; // cells: inside this a warden hunts instead of patrolling
const WARDEN_SPEED = 2.55; // cells per second, a shade slower than the player
const WARDEN_HUNT_SPEED = 3.35;

/** A fresh run: level 1, no score, oil full. seed fixes every maze. */
export function createWorld(seed = 1) {
  const world = {
    seed,
    level: 0,
    score: 0,
    gemsTotal: 0,
    timeTotal: 0,
    state: null,
    startLevel(level, carry) { setupLevel(world, level, carry); },
    step(dt, input) { return stepWorld(world, dt, input); },
  };
  setupLevel(world, 1, { score: 0, gemsTotal: 0, timeTotal: 0 });
  return world;
}

/** Stock a level: maze, start, key, gate, gems, flasks and wardens. */
function setupLevel(world, level, carry) {
  const recipe = levelRecipe(level);
  const rng = makeRng(`${world.seed}:level:${level}`);
  const maze = generateMaze(recipe.cols, recipe.rows, rng, recipe.braid);

  const start = { x: 0, y: recipe.rows - 1 };
  const gate = farthestCell(maze, start.x, start.y, rng);
  const fromStart = bfsDistances(maze, start.x, start.y).dist;
  const fromGate = bfsDistances(maze, gate.x, gate.y).dist;

  // The key hides where the detour hurts most: far from both start and gate,
  // preferring a dead end so finding it feels like a discovery.
  const ends = deadEnds(maze, rng, [start, gate]);
  let key = null;
  let keyScore = -1;
  const keyCandidates = ends.length > 0 ? ends : maze.cells.map((c) => ({ x: c.x, y: c.y }));
  for (const cell of keyCandidates) {
    const i = cellIndex(maze, cell.x, cell.y);
    const score = Math.min(fromStart[i], fromGate[i]) + rng.range(0, 3);
    if (score > keyScore) { keyScore = score; key = cell; }
  }

  const taken = new Set([start, gate, key].map((c) => cellIndex(maze, c.x, c.y)));
  const hiding = ends.filter((c) => !taken.has(cellIndex(maze, c.x, c.y)));
  const open = rng.shuffle(maze.cells
    .filter((c) => !taken.has(cellIndex(maze, c.x, c.y)) && fromStart[cellIndex(maze, c.x, c.y)] > 4)
    .map((c) => ({ x: c.x, y: c.y })));
  const spots = [...hiding, ...open];

  const gems = [];
  for (let i = 0; i < recipe.gems && spots.length > 0; i += 1) {
    const cell = spots.shift();
    taken.add(cellIndex(maze, cell.x, cell.y));
    gems.push({ x: cell.x + 0.5, y: cell.y + 0.5, taken: false, phase: rng.range(0, 6.28) });
  }
  const flasks = [];
  for (let i = 0; i < recipe.flasks && spots.length > 0; i += 1) {
    const cell = spots.shift();
    taken.add(cellIndex(maze, cell.x, cell.y));
    flasks.push({ x: cell.x + 0.5, y: cell.y + 0.5, taken: false, phase: rng.range(0, 6.28) });
  }

  // Wardens wake far from the start, spread out, each with a patrol loop.
  const wardenSpots = open
    .filter((c) => fromStart[cellIndex(maze, c.x, c.y)] > recipe.cols * 0.7)
    .sort((a, b) => fromStart[cellIndex(maze, b.x, b.y)] - fromStart[cellIndex(maze, a.x, a.y)]);
  const wardens = [];
  for (let i = 0; i < recipe.wardens && wardenSpots.length > 0; i += 1) {
    const cell = wardenSpots.splice(Math.floor(rng.range(0, Math.max(1, wardenSpots.length / 2))), 1)[0];
    wardens.push({
      x: cell.x + 0.5, y: cell.y + 0.5, home: cell,
      path: [], pathIndex: 0, repath: rng.range(0, 0.5),
      hunting: false, phase: rng.range(0, 6.28), facing: 1,
    });
  }

  world.level = level;
  world.score = carry.score;
  world.gemsTotal = carry.gemsTotal;
  world.timeTotal = carry.timeTotal;
  world.state = {
    recipe, maze,
    start, gate, key: { x: key.x + 0.5, y: key.y + 0.5, cell: key, taken: false },
    gems, flasks, wardens,
    player: {
      x: start.x + 0.5, y: start.y + 0.5, vx: 0, vy: 0,
      facing: 1, moving: 0, invulnerable: 0, cellX: start.x, cellY: start.y,
    },
    hasKey: false,
    oil: OIL.start,
    time: 0,
    steps: 0,
    gemsFound: 0,
    explored: new Uint8Array(recipe.cols * recipe.rows),
    exploredCount: 0,
    particles: [],
    floaters: [],
    shake: 0,
    hurtFlash: 0,
    clearBonus: null,
    over: false,
    cleared: false,
    rng: makeRng(`${world.seed}:fx:${level}`),
  };
  markExplored(world.state);
}

/** Lantern radius in cells: full oil reaches far, a guttering flame barely. */
export function lanternRadius(state) {
  return 1.5 + (state.oil / OIL.start) * 2.2;
}

/** Mark every cell the lantern light touches as explored (the map fills). */
function markExplored(state) {
  const radius = lanternRadius(state) * 0.84;
  const px = state.player.x;
  const py = state.player.y;
  const x0 = Math.max(0, Math.floor(px - radius));
  const x1 = Math.min(state.recipe.cols - 1, Math.ceil(px + radius));
  const y0 = Math.max(0, Math.floor(py - radius));
  const y1 = Math.min(state.recipe.rows - 1, Math.ceil(py + radius));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = x + 0.5 - px;
      const dy = y + 0.5 - py;
      if (dx * dx + dy * dy > radius * radius) continue;
      const i = y * state.recipe.cols + x;
      if (!state.explored[i]) { state.explored[i] = 1; state.exploredCount += 1; }
    }
  }
}

/** Half-thickness of a wall segment, in cells; corridors stay a cell wide. */
export const WALL_HALF = 0.09;

/**
 * Circle-versus-wall-segments collision: move, then push the circle out of
 * every nearby wall box (each wall is a thin box centred on a cell edge).
 * Two relaxation passes settle corners, so sliding along a wall feels smooth
 * and a dead end can be felt coming before it stops you.
 */
function moveWithCollision(state, body, dx, dy, radius) {
  body.x += dx;
  body.y += dy;
  const { maze } = state;
  for (let pass = 0; pass < 2; pass += 1) {
    const cx = Math.floor(body.x);
    const cy = Math.floor(body.y);
    for (let y = cy - 1; y <= cy + 1; y += 1) {
      for (let x = cx - 1; x <= cx + 1; x += 1) {
        if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
        const cell = maze.cells[cellIndex(maze, x, y)];
        if (cell.walls[NORTH]) pushOut(body, x - WALL_HALF, y - WALL_HALF, x + 1 + WALL_HALF, y + WALL_HALF, radius);
        if (cell.walls[WEST]) pushOut(body, x - WALL_HALF, y - WALL_HALF, x + WALL_HALF, y + 1 + WALL_HALF, radius);
        if (x === maze.cols - 1 && cell.walls[EAST]) pushOut(body, x + 1 - WALL_HALF, y - WALL_HALF, x + 1 + WALL_HALF, y + 1 + WALL_HALF, radius);
        if (y === maze.rows - 1 && cell.walls[SOUTH]) pushOut(body, x - WALL_HALF, y + 1 - WALL_HALF, x + 1 + WALL_HALF, y + 1 + WALL_HALF, radius);
      }
    }
  }
  body.x = Math.min(maze.cols - radius, Math.max(radius, body.x));
  body.y = Math.min(maze.rows - radius, Math.max(radius, body.y));
}

/** Push a circle of the given radius out of an axis-aligned box. */
function pushOut(body, x0, y0, x1, y1, radius) {
  const nearestX = Math.min(x1, Math.max(x0, body.x));
  const nearestY = Math.min(y1, Math.max(y0, body.y));
  const dx = body.x - nearestX;
  const dy = body.y - nearestY;
  const distanceSq = dx * dx + dy * dy;
  if (distanceSq >= radius * radius) return;
  if (distanceSq > 1e-9) {
    const distance = Math.sqrt(distanceSq);
    body.x = nearestX + (dx / distance) * radius;
    body.y = nearestY + (dy / distance) * radius;
    return;
  }
  // Centre inside the box: leave by the shallowest side.
  const left = body.x - x0;
  const right = x1 - body.x;
  const top = body.y - y0;
  const bottom = y1 - body.y;
  const shallowest = Math.min(left, right, top, bottom);
  if (shallowest === left) body.x = x0 - radius;
  else if (shallowest === right) body.x = x1 + radius;
  else if (shallowest === top) body.y = y0 - radius;
  else body.y = y1 + radius;
}

function spawnParticles(state, x, y, count, colour, speed, life, size) {
  for (let i = 0; i < count; i += 1) {
    const angle = state.rng.range(0, Math.PI * 2);
    const v = state.rng.range(speed * 0.3, speed);
    state.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.4,
      life: state.rng.range(life * 0.5, life), maxLife: life, colour, size: state.rng.range(size * 0.6, size),
    });
  }
  if (state.particles.length > 420) state.particles.splice(0, state.particles.length - 420);
}

function addFloater(state, x, y, text, colour) {
  state.floaters.push({ x, y, text, colour, life: 1.25 });
}

/** Advance wardens: patrol between far cells, hunt when the flame is near. */
function stepWardens(world, dt) {
  const state = world.state;
  const player = state.player;
  let events = 0;
  for (const warden of state.wardens) {
    const dx = player.x - warden.x;
    const dy = player.y - warden.y;
    const distance = Math.hypot(dx, dy);
    warden.hunting = distance < WARDEN_SMELL;
    warden.repath -= dt;
    if (warden.repath <= 0 || warden.pathIndex >= warden.path.length) {
      warden.repath = warden.hunting ? 0.45 : 1.2;
      const fromX = Math.floor(warden.x);
      const fromY = Math.floor(warden.y);
      let target;
      if (warden.hunting) {
        target = { x: Math.floor(player.x), y: Math.floor(player.y) };
      } else {
        const cell = state.rng.pick(state.maze.cells);
        target = { x: cell.x, y: cell.y };
      }
      warden.path = findPath(state.maze, fromX, fromY, target.x, target.y) || [];
      warden.pathIndex = 0;
    }
    const speed = warden.hunting ? WARDEN_HUNT_SPEED : WARDEN_SPEED;
    let budget = speed * dt;
    while (budget > 0 && warden.pathIndex < warden.path.length) {
      const node = warden.path[warden.pathIndex];
      const tx = node.x + 0.5;
      const ty = node.y + 0.5;
      const ddx = tx - warden.x;
      const ddy = ty - warden.y;
      const d = Math.hypot(ddx, ddy);
      if (d < 0.02) { warden.pathIndex += 1; continue; }
      const step = Math.min(budget, d);
      warden.x += (ddx / d) * step;
      warden.y += (ddy / d) * step;
      if (Math.abs(ddx) > 0.05) warden.facing = ddx > 0 ? 1 : -1;
      budget -= step;
      if (step >= d) warden.pathIndex += 1;
    }
    if (state.rng.chance(dt * 6)) {
      spawnParticles(state, warden.x, warden.y + 0.25, 1, 'rgba(120,110,160,0.5)', 0.25, 0.9, 0.09);
    }
    // A touch burns oil and throws the keeper back; grace follows.
    if (distance < 0.52 && player.invulnerable <= 0 && !state.cleared) {
      state.oil = Math.max(0, state.oil - OIL.wardenTouch);
      player.invulnerable = PLAYER.invulnerable;
      state.shake = 0.45;
      state.hurtFlash = 1;
      const push = 0.85;
      moveWithCollision(state, player, (dx / (distance || 1)) * push, (dy / (distance || 1)) * push, PLAYER.radius);
      spawnParticles(state, player.x, player.y, 22, '#ff8a5d', 2.4, 0.7, 0.07);
      addFloater(state, player.x, player.y - 0.6, `-${OIL.wardenTouch} oil`, '#ff9a7a');
      events |= EVENT.hurt;
    }
  }
  return events;
}

/**
 * One fixed step. input is {x, y} desired direction (keyboard, swipe or the
 * click-to-move follower in main.js). Returns an EVENT bitmask.
 */
function stepWorld(world, dt, input) {
  const state = world.state;
  if (state.over || state.cleared) {
    stepParticles(state, dt);
    return 0;
  }
  let events = 0;
  state.time += dt;
  world.timeTotal += dt;

  // Oil is the clock: it drains always, faster the deeper you go.
  state.oil -= (OIL.drainPerSecond + (world.level - 1) * OIL.drainPerLevel) * dt;
  if (state.oil <= 0) {
    state.oil = 0;
    state.over = true;
    return EVENT.dark;
  }

  const player = state.player;
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  const length = Math.hypot(input.x, input.y);
  const nx = length > 0.01 ? input.x / Math.max(1, length) : 0;
  const ny = length > 0.01 ? input.y / Math.max(1, length) : 0;
  player.vx = nx * PLAYER.speed;
  player.vy = ny * PLAYER.speed;
  player.moving = length > 0.01 ? Math.min(1, player.moving + dt * 8) : Math.max(0, player.moving - dt * 8);
  if (Math.abs(nx) > 0.1) player.facing = nx > 0 ? 1 : -1;
  moveWithCollision(state, player, player.vx * dt, player.vy * dt, PLAYER.radius);

  const cellX = Math.floor(player.x);
  const cellY = Math.floor(player.y);
  if (cellX !== player.cellX || cellY !== player.cellY) {
    player.cellX = cellX;
    player.cellY = cellY;
    state.steps += 1;
    events |= EVENT.step;
  }
  markExplored(state);

  // Lantern motes drifting up through the light.
  if (state.rng.chance(dt * 14)) {
    spawnParticles(state, player.x + state.rng.range(-0.3, 0.3), player.y - 0.1, 1, 'rgba(255,200,110,0.8)', 0.35, 1.1, 0.045);
  }

  // Pickups.
  for (const gem of state.gems) {
    if (gem.taken || Math.hypot(gem.x - player.x, gem.y - player.y) > 0.55) continue;
    gem.taken = true;
    state.gemsFound += 1;
    world.gemsTotal += 1;
    world.score += SCORE.gem;
    spawnParticles(state, gem.x, gem.y, 16, '#6ee7ff', 1.8, 0.8, 0.06);
    addFloater(state, gem.x, gem.y - 0.5, `+${SCORE.gem}`, '#9beeff');
    events |= EVENT.gem;
  }
  for (const flask of state.flasks) {
    if (flask.taken || Math.hypot(flask.x - player.x, flask.y - player.y) > 0.55) continue;
    flask.taken = true;
    state.oil = Math.min(OIL.start, state.oil + OIL.flask);
    world.score += SCORE.flask;
    spawnParticles(state, flask.x, flask.y, 18, '#ffb347', 1.6, 0.9, 0.07);
    addFloater(state, flask.x, flask.y - 0.5, `+${OIL.flask} oil`, '#ffcf87');
    events |= EVENT.flask;
  }
  if (!state.key.taken && Math.hypot(state.key.x - player.x, state.key.y - player.y) < 0.6) {
    state.key.taken = true;
    state.hasKey = true;
    world.score += SCORE.key;
    spawnParticles(state, state.key.x, state.key.y, 26, '#ffd66e', 2.2, 1, 0.07);
    addFloater(state, state.key.x, state.key.y - 0.6, 'Brass key!', '#ffe29a');
    events |= EVENT.key;
  }

  events |= stepWardens(world, dt);
  if (state.oil <= 0) { state.over = true; return events | EVENT.dark; }

  // The gate: locked without the key, an exit with it.
  const gateDistance = Math.hypot(state.gate.x + 0.5 - player.x, state.gate.y + 0.5 - player.y);
  if (gateDistance < 0.62) {
    if (state.hasKey) {
      state.cleared = true;
      const oilBonus = Math.round(state.oil) * SCORE.oilBonusPerPoint;
      const parBonus = Math.max(0, Math.round(state.recipe.parSeconds - state.time)) * SCORE.parBonusPerSecond;
      state.clearBonus = { base: SCORE.levelClear, oilBonus, parBonus, total: SCORE.levelClear + oilBonus + parBonus };
      world.score += state.clearBonus.total;
      spawnParticles(state, state.gate.x + 0.5, state.gate.y + 0.5, 60, '#5ff2c8', 3, 1.4, 0.08);
      spawnParticles(state, player.x, player.y, 30, '#ffd66e', 2.4, 1.2, 0.07);
      events |= EVENT.clear;
    } else if (!state.lockedHintAt || state.time - state.lockedHintAt > 2.5) {
      state.lockedHintAt = state.time;
      addFloater(state, state.gate.x + 0.5, state.gate.y - 0.1, 'Locked — find the brass key', '#ffd66e');
      events |= EVENT.unlock;
    }
  }

  stepParticles(state, dt);
  state.shake = Math.max(0, state.shake - dt * 1.6);
  state.hurtFlash = Math.max(0, state.hurtFlash - dt * 2.2);
  return events;
}

function stepParticles(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) { state.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy = p.vy * 0.92 - 0.35 * dt;
  }
  for (let i = state.floaters.length - 1; i >= 0; i -= 1) {
    const f = state.floaters[i];
    f.life -= dt;
    f.y -= dt * 0.55;
    if (f.life <= 0) state.floaters.splice(i, 1);
  }
}

/** Carry score and totals into the next level down. */
export function nextLevel(world) {
  setupLevel(world, world.level + 1, {
    score: world.score, gemsTotal: world.gemsTotal, timeTotal: world.timeTotal,
  });
}

/** Objective line for the HUD, in the keeper's own words. */
export function objectiveText(state) {
  if (state.cleared) return 'The gate sighs open…';
  if (state.over) return 'The flame is out.';
  if (!state.hasKey) return 'Find the brass key';
  return 'Reach the glowing gate';
}
