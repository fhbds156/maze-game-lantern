// Lanterndeep boot and game loop: fixed-step simulation, eased camera,
// click-to-move pathfinding, screen state (title / play / clear / over /
// pause), best-score keeping, and the ?shot= screenshot scenes.

import { playConfirm, playEvents, toggleMute, wakeAudio } from './audio.js';
import { BEST_KEY, CELL, FIELD, STEP } from './config.js';
import { createInput } from './input.js';
import { findPath } from './maze.js';
import { SCREEN, drawFrame } from './render.js';
import { stageShot } from './shots.js';
import { EVENT, createWorld, nextLevel, objectiveText } from './world.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const ctx = canvas.getContext('2d');
canvas.width = FIELD.width;
canvas.height = FIELD.height;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed')) || 1;

function loadBest() {
  try { return Number(window.localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
}
function saveBest(score) {
  try { window.localStorage.setItem(BEST_KEY, String(score)); } catch { /* private mode */ }
}

let best = loadBest();
let world;
let screen;
let camera;
let clickPath = [];
let levelStartCarry = { score: 0, gemsTotal: 0, timeTotal: 0 };

function snapCameraToPlayer() {
  camera = { x: world.state.player.x, y: world.state.player.y };
}

function newRun() {
  const seed = Math.floor(Math.random() * 1_000_000_000) + 1;
  world = createWorld(seed);
  levelStartCarry = { score: 0, gemsTotal: 0, timeTotal: 0 };
  clickPath = [];
  snapCameraToPlayer();
}

function restartLevel() {
  world.startLevel(world.level, { ...levelStartCarry });
  clickPath = [];
  snapCameraToPlayer();
  screen = SCREEN.play;
}

function descend() {
  nextLevel(world);
  levelStartCarry = { score: world.score, gemsTotal: world.gemsTotal, timeTotal: world.timeTotal };
  clickPath = [];
  snapCameraToPlayer();
  screen = SCREEN.play;
}

function confirm() {
  wakeAudio();
  if (screen === SCREEN.title) {
    playConfirm();
    screen = SCREEN.play;
  } else if (screen === SCREEN.clear) {
    playConfirm();
    descend();
  } else if (screen === SCREEN.over) {
    playConfirm();
    newRun();
    screen = SCREEN.play;
  } else if (screen === SCREEN.pause) {
    screen = SCREEN.play;
  }
}

const input = createInput(canvas, {
  onAction(action) {
    wakeAudio();
    if (action === 'confirm') confirm();
    else if (action === 'pause') {
      if (screen === SCREEN.play) screen = SCREEN.pause;
      else if (screen === SCREEN.pause) screen = SCREEN.play;
    } else if (action === 'restart' && screen !== SCREEN.title) {
      restartLevel();
    } else if (action === 'mute') {
      toggleMute();
    }
  },
  onClick(nx, ny) {
    wakeAudio();
    if (screen !== SCREEN.play) { confirm(); return; }
    // Screen point to maze cell, through the same camera the renderer uses.
    const worldX = camera.x + (nx * FIELD.width - FIELD.width / 2) / CELL;
    const worldY = camera.y + (ny * FIELD.height - FIELD.height / 2) / CELL;
    const target = {
      x: Math.min(world.state.recipe.cols - 1, Math.max(0, Math.floor(worldX))),
      y: Math.min(world.state.recipe.rows - 1, Math.max(0, Math.floor(worldY))),
    };
    const player = world.state.player;
    const path = findPath(world.state.maze, Math.floor(player.x), Math.floor(player.y), target.x, target.y);
    if (path && path.length > 0) {
      clickPath = path;
      input.clearSwipe();
      playConfirm();
    }
  },
});

/** Direction for this step: hand steering wins, else follow the click path. */
function currentInput() {
  if (input.steering()) {
    clickPath = [];
    return input.direction();
  }
  if (clickPath.length > 0) {
    const player = world.state.player;
    const node = clickPath[0];
    const dx = node.x + 0.5 - player.x;
    const dy = node.y + 0.5 - player.y;
    if (Math.hypot(dx, dy) < 0.12) {
      clickPath.shift();
      return currentInput();
    }
    return { x: dx, y: dy };
  }
  return { x: 0, y: 0 };
}

let statusAt = 0;
function announce(now) {
  if (now - statusAt < 2) return;
  statusAt = now;
  const state = world.state;
  statusLine.textContent = `Level ${world.level}. ${objectiveText(state)} `
    + `Oil ${Math.ceil(state.oil)}. Time ${Math.floor(state.time)} seconds. Score ${world.score}.`;
}

if (shotName) {
  // Screenshot scene: staged by the real rules, drawn once, held still.
  const staged = stageShot(shotName, seedParam);
  world = staged.world;
  screen = staged.screen;
  camera = staged.camera;
  best = Math.max(best, 2480);
  drawFrame(ctx, world, { screen, camera, now: 12.34, best, pathPreview: [] });
} else {
  newRun();
  screen = SCREEN.title;
  let last = performance.now();
  let accumulator = 0;
  const frame = (nowMs) => {
    const now = nowMs / 1000;
    accumulator += Math.min(0.1, (nowMs - last) / 1000);
    last = nowMs;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (screen === SCREEN.play) {
        const events = world.step(STEP, currentInput());
        playEvents(events, EVENT);
        if (world.state.cleared) {
          screen = SCREEN.clear;
          clickPath = [];
          if (world.score > best) { best = world.score; saveBest(best); }
        } else if (world.state.over) {
          screen = SCREEN.over;
          clickPath = [];
          if (world.score > best) { best = world.score; saveBest(best); }
        }
      } else if (screen === SCREEN.title) {
        // The maze breathes behind the title: wardens patrol, motes drift.
        world.step(STEP, { x: 0, y: 0 });
        if (world.state.over) newRun();
      }
    }
    // Eased camera with a little look-ahead toward the facing.
    const player = world.state.player;
    const targetX = player.x + player.facing * 0.35;
    camera.x += (targetX - camera.x) * 0.08;
    camera.y += (player.y - camera.y) * 0.08;
    drawFrame(ctx, world, { screen, camera, now, best, pathPreview: clickPath });
    announce(now);
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}
