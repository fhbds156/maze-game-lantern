// Screenshot scenes behind ?shot=title|play|deep|clear. Each one plays the
// real rules forward from a fresh world with a pathfinding autopilot — walk
// to gems, fetch the key, head for the gate — so every frame is what a real
// run looks like at that moment, and the same seed gives the same frame.

import { STEP } from './config.js';
import { findPath } from './maze.js';
import { SCREEN } from './render.js';
import { createWorld, nextLevel, portalCells } from './world.js';

/** Walk the keeper along the shortest path to a cell; returns steps taken. */
function walkTo(world, target, maxSteps) {
  let steps = 0;
  while (steps < maxSteps && !world.state.cleared && !world.state.over) {
    const player = world.state.player;
    const path = findPath(
      world.state.maze,
      Math.floor(player.x), Math.floor(player.y),
      target.x, target.y, portalCells(world.state),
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

/** Visit the nearest untaken gems, one after another, refuelling on the
 *  way when the oil runs low — as a real keeper would. */
function tourGems(world, count) {
  for (let i = 0; i < count; i += 1) {
    if (world.state.oil < 42) {
      const player = world.state.player;
      let flask = null;
      let flaskLength = Infinity;
      for (const candidate of world.state.flasks) {
        if (candidate.taken) continue;
        const path = findPath(
          world.state.maze,
          Math.floor(player.x), Math.floor(player.y),
          Math.floor(candidate.x), Math.floor(candidate.y),
          portalCells(world.state),
        );
        if (path && path.length < flaskLength) { flaskLength = path.length; flask = candidate; }
      }
      if (flask) walkTo(world, { x: Math.floor(flask.x), y: Math.floor(flask.y) }, 60 * 45);
    }
    const player = world.state.player;
    let best = null;
    let bestLength = Infinity;
    for (const gem of world.state.gems) {
      if (gem.taken) continue;
      const path = findPath(
        world.state.maze,
        Math.floor(player.x), Math.floor(player.y),
        Math.floor(gem.x), Math.floor(gem.y), portalCells(world.state),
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
  let pathPreview = [];

  if (name === 'title') {
    // A real run's opening behind the title: a gem pocketed, corridors
    // explored, the lantern lit — the maze sells itself through the glass.
    tourGems(world, 1);
    walkToward(world, world.state.key.cell, 5);
    screen = SCREEN.title;
  } else if (name === 'deep') {
    // Level 9, Violetdeep: seven wardens, spike traps, a portal pair, and
    // oil running thin. Tour the dead ends, then run for the key.
    world.startLevel(9, { score: 5240, gemsTotal: 31, timeTotal: 640 });
    tourGems(world, 4);
    walkToward(world, world.state.key.cell, 20);
    screen = SCREEN.play;
  } else if (name === 'clear') {
    // Finish level 2 beautifully: every gem, then key, then gate — the
    // medal row on the panel is earned, not staged.
    world.startLevel(2, { score: 640, gemsTotal: 4, timeTotal: 74 });
    tourGems(world, world.state.gems.length);
    walkTo(world, world.state.key.cell, 60 * 60);
    walkTo(world, world.state.gate, 60 * 60);
    screen = SCREEN.clear;
  } else {
    // The cover: mid-run on level 3, key in hand, a fresh gem still
    // chaining the combo, wardens closing, the glowing gate in frame.
    world.startLevel(3, { score: 1210, gemsTotal: 8, timeTotal: 138 });
    tourGems(world, 2);
    walkTo(world, world.state.key.cell, 60 * 60);
    // One last gem — the one nearest the gate — so the combo is still
    // burning in the frame as the keeper closes on the exit.
    let lastGem = null;
    let lastGemDist = Infinity;
    for (const gem of world.state.gems) {
      if (gem.taken) continue;
      const dist = Math.hypot(gem.x - world.state.gate.x - 0.5, gem.y - world.state.gate.y - 0.5);
      if (dist < lastGemDist) { lastGemDist = dist; lastGem = gem; }
    }
    if (lastGem) walkTo(world, { x: Math.floor(lastGem.x), y: Math.floor(lastGem.y) }, 60 * 45);
    // Stop with the gate arch itself in frame, a few corridors still to run.
    for (let i = 0; i < 60 * 40; i += 1) {
      const player = world.state.player;
      const gateDist = Math.hypot(world.state.gate.x + 0.5 - player.x, world.state.gate.y + 0.5 - player.y);
      if (gateDist <= 3.4 || world.state.cleared || world.state.over) break;
      walkToward(world, world.state.gate, STEP);
    }
    screen = SCREEN.play;
    // The dotted click-to-move route to the gate, as a player would see it.
    const player = world.state.player;
    pathPreview = findPath(
      world.state.maze,
      Math.floor(player.x), Math.floor(player.y),
      world.state.gate.x, world.state.gate.y, portalCells(world.state),
    ) || [];
  }

  const player = world.state.player;
  return { world, screen, camera: { x: player.x, y: player.y }, pathPreview };
}

export { nextLevel };
