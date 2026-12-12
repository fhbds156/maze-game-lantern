// Screenshot scenes behind ?shot=title|play|deep|clear. Each one plays the
// real rules forward from a fresh world with a pathfinding autopilot — walk
// to gems, fetch the key, head for the gate — so every frame is what a real
// run looks like at that moment, and the same seed gives the same frame.

import { STEP } from './config.js';
import { findPath } from './maze.js';
import { SCREEN } from './render.js';
import { createWorld, nextLevel } from './world.js';

/** Walk the keeper along the shortest path to a cell; returns steps taken. */
function walkTo(world, target, maxSteps) {
  let steps = 0;
  while (steps < maxSteps && !world.state.cleared && !world.state.over) {
    const player = world.state.player;
    const path = findPath(
      world.state.maze,
      Math.floor(player.x), Math.floor(player.y),
      target.x, target.y,
    );
    if (!path || path.length === 0) break;
    const node = path[0];
    const dx = node.x + 0.5 - player.x;
    const dy = node.y + 0.5 - player.y;
    world.step(STEP, { x: dx, y: dy });
    steps += 1;
    if (Math.floor(player.x) === target.x && Math.floor(player.y) === target.y
      && Math.hypot(player.x - target.x - 0.5, player.y - target.y - 0.5) < 0.3) break;
  }
  return steps;
}

/** Walk toward a cell for at most `seconds`, stopping mid-route. */
function walkToward(world, target, seconds) {
  return walkTo(world, target, Math.floor(seconds / STEP));
}

/** Visit the nearest untaken gems, one after another. */
function tourGems(world, count) {
  for (let i = 0; i < count; i += 1) {
    const player = world.state.player;
    let best = null;
    let bestLength = Infinity;
    for (const gem of world.state.gems) {
      if (gem.taken) continue;
      const path = findPath(
        world.state.maze,
        Math.floor(player.x), Math.floor(player.y),
        Math.floor(gem.x), Math.floor(gem.y),
      );
      if (path && path.length < bestLength) { bestLength = path.length; best = gem; }
    }
    if (!best) break;
    walkTo(world, { x: Math.floor(best.x), y: Math.floor(best.y) }, 60 * 45);
  }
}

/**
 * Stage a named scene and return { world, screen, camera } ready to draw.
 * The camera sits on the keeper, exactly as in play.
 */
export function stageShot(name, seed) {
  const world = createWorld(seed);
  let screen = SCREEN.play;

  if (name === 'title') {
    // A few steps into level 1, lantern lit, behind the title.
    walkToward(world, world.state.key.cell, 2.4);
    screen = SCREEN.title;
  } else if (name === 'deep') {
    // Down to level 5 the honest way is long; start there directly, then
    // tour the dead ends until the oil runs low and wardens close in.
    world.startLevel(5, { score: 1840, gemsTotal: 11, timeTotal: 212 });
    tourGems(world, 3);
    walkToward(world, world.state.key.cell, 16);
    screen = SCREEN.play;
  } else if (name === 'clear') {
    // Finish level 2 for real: gems, key, gate, bonus panel.
    world.startLevel(2, { score: 640, gemsTotal: 4, timeTotal: 74 });
    tourGems(world, 2);
    walkTo(world, world.state.key.cell, 60 * 60);
    walkTo(world, world.state.gate, 60 * 60);
    screen = SCREEN.clear;
  } else {
    // The cover: mid-run on level 3, key in hand, gate ahead, map half lit.
    world.startLevel(3, { score: 1210, gemsTotal: 8, timeTotal: 138 });
    tourGems(world, 2);
    walkTo(world, world.state.key.cell, 60 * 60);
    // Stop with the glowing gate in frame, a few corridors still to run.
    for (let i = 0; i < 60 * 40; i += 1) {
      const player = world.state.player;
      const gateDist = Math.hypot(world.state.gate.x + 0.5 - player.x, world.state.gate.y + 0.5 - player.y);
      if (gateDist <= 4.4 || world.state.cleared || world.state.over) break;
      walkToward(world, world.state.gate, STEP);
    }
    screen = SCREEN.play;
  }

  const player = world.state.player;
  return { world, screen, camera: { x: player.x, y: player.y } };
}

export { nextLevel };
