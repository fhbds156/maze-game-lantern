// Drawing Lanterndeep: a scrolling stone maze lit by one swinging lantern.
// Explored corridors stay faintly remembered under the darkness, the minimap
// fills cell by cell as you walk, and the HUD counts time, steps, oil, gems
// and score — everything the run is judged by, readable at a glance.

import {
  CELL, COMBO, DIFFICULTIES, DISPLAY_FONT, FIELD, FONT, OIL, PALETTE, themeForLevel,
} from './config.js';
import { EAST, NORTH, SOUTH, WEST, cellIndex } from './maze.js';
import { cellHash } from './random.js';
import { lanternRadius, objectiveText, trapRise } from './world.js';

export const SCREEN = { title: 'title', play: 'play', clear: 'clear', over: 'over', pause: 'pause' };

let darknessCanvas = null;

/** Camera centre in cell coordinates, eased toward the player by main.js. */
export function cameraFor(state, view) {
  const mazeW = state.recipe.cols;
  const mazeH = state.recipe.rows;
  const viewW = FIELD.width / CELL;
  const viewH = FIELD.height / CELL;
  const clampAxis = (value, maze, span) => (maze <= span
    ? maze / 2
    : Math.min(maze - span / 2 + 0.6, Math.max(span / 2 - 0.6, value)));
  return {
    x: clampAxis(view.x, mazeW, viewW),
    y: clampAxis(view.y, mazeH, viewH),
  };
}

function toScreen(camera, x, y) {
  return {
    x: FIELD.width / 2 + (x - camera.x) * CELL,
    y: FIELD.height / 2 + (y - camera.y) * CELL,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatTime(seconds) {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Draw one whole frame: maze, actors, darkness, HUD and any screen panel. */
export function drawFrame(ctx, world, view) {
  const state = world.state;
  const theme = themeForLevel(world.level);
  const camera = cameraFor(state, view.camera);
  const shakeX = state.shake > 0 ? Math.sin(view.now * 71) * state.shake * 9 : 0;
  const shakeY = state.shake > 0 ? Math.cos(view.now * 83) * state.shake * 7 : 0;

  ctx.fillStyle = theme.backdrop;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawFloor(ctx, state, theme, camera);
  drawTraps(ctx, state, camera, view.now);
  drawPortals(ctx, state, camera, view.now);
  drawGate(ctx, state, theme, camera, view.now);
  drawPickups(ctx, state, camera, view.now);
  drawPathPreview(ctx, view, camera);
  drawWardens(ctx, state, camera, view.now);
  drawPlayer(ctx, state, camera, view.now);
  drawParticles(ctx, state, camera);
  ctx.restore();

  drawDarkness(ctx, world, camera, view.now);
  drawFloaters(ctx, state, camera);
  if (view.screen === SCREEN.play) drawDangerCues(ctx, world, camera, view.now);
  if (state.hurtFlash > 0) {
    const gradient = ctx.createRadialGradient(640, 360, 240, 640, 360, 760);
    gradient.addColorStop(0, 'rgba(255,60,40,0)');
    gradient.addColorStop(1, `rgba(255,60,40,${0.34 * state.hurtFlash})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  if (view.screen !== SCREEN.title) drawHud(ctx, world, theme, view);
  if (view.screen === SCREEN.title) drawTitle(ctx, world, theme, view);
  if (view.screen === SCREEN.clear) drawClearPanel(ctx, world, theme);
  if (view.screen === SCREEN.over) drawOverPanel(ctx, world, theme);
  if (view.screen === SCREEN.pause) drawPausePanel(ctx, theme);
}

/** Stone floor tiles with seeded speckle, then the walls as capped blocks. */
function drawFloor(ctx, state, theme, camera) {
  const { cols, rows } = state.recipe;
  const x0 = Math.max(0, Math.floor(camera.x - FIELD.width / CELL / 2) - 1);
  const x1 = Math.min(cols - 1, Math.ceil(camera.x + FIELD.width / CELL / 2) + 1);
  const y0 = Math.max(0, Math.floor(camera.y - FIELD.height / CELL / 2) - 1);
  const y1 = Math.min(rows - 1, Math.ceil(camera.y + FIELD.height / CELL / 2) + 1);

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const p = toScreen(camera, x, y);
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
      ctx.fillRect(p.x, p.y, CELL + 1, CELL + 1);
      // Seeded grit and the odd cracked flagstone; identical every frame.
      ctx.fillStyle = theme.speckle;
      for (let i = 0; i < 3; i += 1) {
        const gx = p.x + 6 + cellHash(x, y, i * 3 + 1) * (CELL - 12);
        const gy = p.y + 6 + cellHash(x, y, i * 3 + 2) * (CELL - 12);
        ctx.fillRect(gx, gy, 3, 3);
      }
      if (cellHash(x, y, 77) > 0.86) {
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x + 8, p.y + CELL - 10);
        ctx.lineTo(p.x + CELL * 0.45, p.y + CELL * 0.55);
        ctx.lineTo(p.x + CELL - 12, p.y + CELL * 0.62);
        ctx.stroke();
      }
    }
  }

  // Walls: a dark face, a lit cap offset upward, and moss on the cap. Drawn
  // per segment so corners join into one readable hedge of stone.
  const segments = [];
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const cell = state.maze.cells[cellIndex(state.maze, x, y)];
      if (cell.walls[NORTH]) segments.push([x, y, x + 1, y]);
      if (cell.walls[WEST]) segments.push([x, y, x, y + 1]);
      if (x === cols - 1 && cell.walls[EAST]) segments.push([x + 1, y, x + 1, y + 1]);
      if (y === rows - 1 && cell.walls[SOUTH]) segments.push([x, y + 1, x + 1, y + 1]);
    }
  }
  const thickness = CELL * 0.33;
  ctx.lineCap = 'round';
  for (const pass of [0, 1, 2]) {
    for (const [ax, ay, bx, by] of segments) {
      const a = toScreen(camera, ax, ay);
      const b = toScreen(camera, bx, by);
      ctx.beginPath();
      if (pass === 0) { // shadowed face
        ctx.strokeStyle = theme.wallFace;
        ctx.lineWidth = thickness;
        ctx.moveTo(a.x, a.y + 5);
        ctx.lineTo(b.x, b.y + 5);
      } else if (pass === 1) { // lit cap
        ctx.strokeStyle = theme.wallTop;
        ctx.lineWidth = thickness * 0.82;
        ctx.moveTo(a.x, a.y - 3);
        ctx.lineTo(b.x, b.y - 3);
      } else { // bright rim along the cap's heart
        ctx.strokeStyle = theme.wallEdge;
        ctx.lineWidth = 3.6;
        ctx.globalAlpha = 0.85;
        ctx.moveTo(a.x, a.y - 6);
        ctx.lineTo(b.x, b.y - 6);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  // Moss tufts seeded on wall caps.
  ctx.fillStyle = theme.moss;
  for (const [ax, ay, bx, by] of segments) {
    const seed = cellHash(Math.round(ax * 2 + bx), Math.round(ay * 2 + by), 31);
    if (seed < 0.45) continue;
    const t = 0.2 + seed * 0.6;
    const p = toScreen(camera, ax + (bx - ax) * t, ay + (by - ay) * t);
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 6, 4.5, 0, Math.PI * 2);
    ctx.arc(p.x + 6, p.y - 4, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/** Spike traps: a riveted floor plate whose spikes slide up on a cycle.
 *  Raised steel glints warning-red at the tips; sunken, only holes show. */
function drawTraps(ctx, state, camera, now) {
  for (const trap of state.traps) {
    const p = toScreen(camera, trap.x, trap.y);
    if (p.x < -CELL || p.y < -CELL || p.x > FIELD.width + CELL || p.y > FIELD.height + CELL) continue;
    const rise = trapRise(state, trap);
    // The plate.
    ctx.fillStyle = '#2c3038';
    roundRect(ctx, p.x - 24, p.y - 24, 48, 48, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,140,0.28)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, p.x - 24, p.y - 24, 48, 48, 7); ctx.stroke();
    ctx.fillStyle = '#454c59';
    for (const [rx, ry] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
      ctx.beginPath(); ctx.arc(p.x + rx, p.y + ry, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    // Nine spikes in a 3x3 bed.
    for (let gy = -1; gy <= 1; gy += 1) {
      for (let gx = -1; gx <= 1; gx += 1) {
        const sx = p.x + gx * 14;
        const sy = p.y + gy * 14 + 6;
        const height = 4 + rise * 17;
        ctx.fillStyle = '#12151c';
        ctx.beginPath(); ctx.ellipse(sx, sy + 2, 4.6, 2.4, 0, 0, Math.PI * 2); ctx.fill();
        if (rise > 0.03) {
          const steel = ctx.createLinearGradient(sx, sy - height, sx, sy);
          steel.addColorStop(0, rise > 0.9 ? '#ffb3a0' : '#cfd8e6');
          steel.addColorStop(1, '#5a6474');
          ctx.fillStyle = steel;
          ctx.beginPath();
          ctx.moveTo(sx - 4.4, sy + 2);
          ctx.lineTo(sx, sy - height);
          ctx.lineTo(sx + 4.4, sy + 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (rise > 0.9) {
      // Warning glint while the spikes are fully up.
      const glint = 0.35 + Math.sin(now * 6 + trap.phase * 4) * 0.2;
      ctx.fillStyle = `rgba(255,93,93,${glint})`;
      ctx.beginPath(); ctx.arc(p.x, p.y - 14, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Portal rings: twin violet swirls, runes orbiting, light pooling below. */
function drawPortals(ctx, state, camera, now) {
  for (const portal of state.portals) {
    const p = toScreen(camera, portal.x, portal.y);
    if (p.x < -CELL * 2 || p.y < -CELL * 2 || p.x > FIELD.width + CELL * 2 || p.y > FIELD.height + CELL * 2) continue;
    const pulse = 0.8 + Math.sin(now * 3 + portal.phase) * 0.2;
    const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, CELL * 1.25);
    glow.addColorStop(0, `rgba(190,140,255,${0.5 * pulse})`);
    glow.addColorStop(1, 'rgba(150,100,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - CELL * 1.25, p.y - CELL * 1.25, CELL * 2.5, CELL * 2.5);
    // Swirling rings, counter-rotating.
    for (const [radius, width, speed, alpha] of [[24, 5, 1.7, 0.95], [16.5, 4, -2.6, 0.8], [9.5, 3.4, 3.8, 0.9]]) {
      ctx.strokeStyle = `rgba(211,166,255,${alpha})`;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      for (let arc = 0; arc < 3; arc += 1) {
        const start = now * speed + portal.phase + (arc * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, start, start + 1.55);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(243,230,255,0.95)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.6, 0, Math.PI * 2); ctx.fill();
    // Orbiting rune sparks.
    ctx.fillStyle = '#e3c2ff';
    for (let i = 0; i < 5; i += 1) {
      const angle = now * 2.2 + portal.phase + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(angle) * 29, p.y + Math.sin(angle) * 29, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Danger cues over the darkness: a guttering-flame vignette when the oil
 * runs low, and a red edge arrow pointing at the nearest hunting warden
 * so an off-screen hunter is never a surprise.
 */
function drawDangerCues(ctx, world, camera, now) {
  const state = world.state;
  if (state.oil < OIL.lowWarning && !state.cleared && !state.over) {
    const pulse = 0.16 + Math.sin(now * 5.2) * 0.07;
    const vignette = ctx.createRadialGradient(640, 360, 250, 640, 360, 780);
    vignette.addColorStop(0, 'rgba(120,20,10,0)');
    vignette.addColorStop(1, `rgba(120,20,10,${pulse})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  }
  let nearest = null;
  let nearestDist = Infinity;
  for (const warden of state.wardens) {
    if (!warden.hunting) continue;
    const dist = Math.hypot(warden.x - state.player.x, warden.y - state.player.y);
    if (dist < nearestDist) { nearestDist = dist; nearest = warden; }
  }
  if (!nearest) return;
  const p = toScreen(camera, nearest.x, nearest.y);
  const onScreen = p.x > 70 && p.x < FIELD.width - 70 && p.y > 70 && p.y < FIELD.height - 70;
  if (onScreen) return;
  const angle = Math.atan2(p.y - 360, p.x - 640);
  const ex = Math.min(FIELD.width - 44, Math.max(44, 640 + Math.cos(angle) * 560));
  const ey = Math.min(FIELD.height - 44, Math.max(44, 360 + Math.sin(angle) * 300));
  const pulse = 0.75 + Math.sin(now * 7) * 0.25;
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(angle);
  ctx.fillStyle = `rgba(255,93,93,${pulse})`;
  ctx.beginPath();
  ctx.moveTo(17, 0); ctx.lineTo(-9, -11); ctx.lineTo(-4, 0); ctx.lineTo(-9, 11);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = `rgba(255,150,140,${pulse})`;
  ctx.font = `700 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('WARDEN', ex, ey + 28);
  ctx.textAlign = 'left';
}

/** The exit gate: a glowing arch, chained until the brass key turns. */
function drawGate(ctx, state, theme, camera, now) {
  const p = toScreen(camera, state.gate.x + 0.5, state.gate.y + 0.5);
  const pulse = 0.75 + Math.sin(now * 2.6) * 0.25;
  const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, CELL * 1.7);
  glow.addColorStop(0, state.hasKey ? `rgba(95,242,200,${0.5 * pulse})` : 'rgba(95,242,200,0.16)');
  glow.addColorStop(1, 'rgba(95,242,200,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - CELL * 1.7, p.y - CELL * 1.7, CELL * 3.4, CELL * 3.4);

  const w = CELL * 0.78;
  const h = CELL * 0.96;
  if (state.hasKey) {
    // A beam of gate-light spearing up through the dark: the way out,
    // visible over the walls once the key has turned.
    const beam = ctx.createLinearGradient(p.x, p.y - h / 2 - 190, p.x, p.y);
    beam.addColorStop(0, 'rgba(95,242,200,0)');
    beam.addColorStop(1, `rgba(95,242,200,${0.34 * pulse})`);
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(p.x - 13, p.y - h / 2 + 8);
    ctx.lineTo(p.x - 30, p.y - h / 2 - 190);
    ctx.lineTo(p.x + 30, p.y - h / 2 - 190);
    ctx.lineTo(p.x + 13, p.y - h / 2 + 8);
    ctx.closePath();
    ctx.fill();
    // Motes rising inside the beam.
    ctx.fillStyle = 'rgba(216,255,242,0.8)';
    for (let i = 0; i < 6; i += 1) {
      const rise = ((now * 34 + i * 37) % 170);
      const sway = Math.sin(now * 2 + i * 1.7) * (5 + rise * 0.08);
      ctx.globalAlpha = 0.85 * (1 - rise / 170);
      ctx.beginPath();
      ctx.arc(p.x + sway, p.y - h / 2 - rise, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Pillars and arch.
  ctx.fillStyle = '#24313d';
  roundRect(ctx, p.x - w / 2, p.y - h / 2, 9, h, 4); ctx.fill();
  roundRect(ctx, p.x + w / 2 - 9, p.y - h / 2, 9, h, 4); ctx.fill();
  ctx.strokeStyle = state.hasKey ? PALETTE.exit : '#4d7a6e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(p.x, p.y - h / 2 + 12, w / 2 - 4, Math.PI, 0);
  ctx.stroke();
  // The doorway itself: bright when open, dark glass when locked.
  const door = ctx.createLinearGradient(p.x, p.y - h / 2, p.x, p.y + h / 2);
  if (state.hasKey) {
    door.addColorStop(0, '#d8fff2');
    door.addColorStop(0.6, '#5ff2c8');
    door.addColorStop(1, '#1d9e7c');
  } else {
    door.addColorStop(0, '#17352f');
    door.addColorStop(1, '#0b1f1c');
  }
  ctx.fillStyle = door;
  ctx.beginPath();
  ctx.moveTo(p.x - w / 2 + 9, p.y + h / 2);
  ctx.lineTo(p.x - w / 2 + 9, p.y - h / 2 + 12);
  ctx.arc(p.x, p.y - h / 2 + 12, w / 2 - 9, Math.PI, 0);
  ctx.lineTo(p.x + w / 2 - 9, p.y + h / 2);
  ctx.closePath();
  ctx.fill();
  if (!state.hasKey) {
    // Chains and a brass padlock: the way out, visibly worth finding a key for.
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(p.x - w / 2 + 8, p.y - 12); ctx.lineTo(p.x + w / 2 - 8, p.y + 12);
    ctx.moveTo(p.x + w / 2 - 8, p.y - 12); ctx.lineTo(p.x - w / 2 + 8, p.y + 12);
    ctx.stroke();
    ctx.fillStyle = PALETTE.brass;
    roundRect(ctx, p.x - 8, p.y - 4, 16, 14, 3); ctx.fill();
    ctx.strokeStyle = PALETTE.brass;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 4, 6, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#3a2a08';
    ctx.beginPath(); ctx.arc(p.x, p.y + 3, 2.6, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', p.x, p.y + 4);
  }
  // Rune stones at the threshold.
  ctx.fillStyle = theme.accent;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(p.x + side * (w / 2 + 5), p.y + h / 2 - 4, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Gems, oil flasks and the brass key, each bobbing over its own glow. */
function drawPickups(ctx, state, camera, now) {
  for (const gem of state.gems) {
    if (gem.taken) continue;
    const p = toScreen(camera, gem.x, gem.y);
    const bob = Math.sin(now * 2.4 + gem.phase) * 3;
    const glow = ctx.createRadialGradient(p.x, p.y + bob, 2, p.x, p.y + bob, 26);
    glow.addColorStop(0, 'rgba(110,231,255,0.45)');
    glow.addColorStop(1, 'rgba(110,231,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 26, p.y - 26 + bob, 52, 52);
    ctx.fillStyle = PALETTE.gem;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 11 + bob);
    ctx.lineTo(p.x + 8, p.y + bob);
    ctx.lineTo(p.x, p.y + 12 + bob);
    ctx.lineTo(p.x - 8, p.y + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 11 + bob);
    ctx.lineTo(p.x + 8, p.y + bob);
    ctx.lineTo(p.x, p.y + bob);
    ctx.closePath();
    ctx.fill();
  }
  for (const flask of state.flasks) {
    if (flask.taken) continue;
    const p = toScreen(camera, flask.x, flask.y);
    const bob = Math.sin(now * 2 + flask.phase) * 2.5;
    const glow = ctx.createRadialGradient(p.x, p.y + bob, 2, p.x, p.y + bob, 30);
    glow.addColorStop(0, 'rgba(255,179,71,0.5)');
    glow.addColorStop(1, 'rgba(255,179,71,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 30, p.y - 30 + bob, 60, 60);
    // A little oil flask: round body, neck, cork, flame-bright fill.
    ctx.fillStyle = '#7a4a1e';
    ctx.beginPath(); ctx.arc(p.x, p.y + 4 + bob, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.flame;
    ctx.beginPath(); ctx.arc(p.x, p.y + 6 + bob, 7.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d3a16';
    ctx.fillRect(p.x - 3.4, p.y - 12 + bob, 6.8, 8);
    ctx.fillStyle = '#c9a15e';
    ctx.fillRect(p.x - 4.4, p.y - 15 + bob, 8.8, 4.4);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(p.x - 3.4, p.y + 1 + bob, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  if (!state.key.taken) {
    const p = toScreen(camera, state.key.x, state.key.y);
    const bob = Math.sin(now * 2.2) * 3;
    const glow = ctx.createRadialGradient(p.x, p.y + bob, 2, p.x, p.y + bob, 40);
    glow.addColorStop(0, 'rgba(255,214,110,0.65)');
    glow.addColorStop(1, 'rgba(255,214,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 40, p.y - 40 + bob, 80, 80);
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.rotate(-0.5 + Math.sin(now * 1.6) * 0.08);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.arc(-9, 0, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(16, 0); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 0); ctx.lineTo(10, 7);
    ctx.moveTo(16, 0); ctx.lineTo(16, 9);
    ctx.stroke();
    ctx.restore();
  }
}

/** Dotted route preview while click-to-move is walking the keeper. */
function drawPathPreview(ctx, view, camera) {
  if (!view.pathPreview || view.pathPreview.length === 0) return;
  ctx.fillStyle = 'rgba(255,214,110,0.75)';
  for (let i = 0; i < view.pathPreview.length; i += 1) {
    const node = view.pathPreview[i];
    const p = toScreen(camera, node.x + 0.5, node.y + 0.5);
    ctx.beginPath();
    ctx.arc(p.x, p.y, i === view.pathPreview.length - 1 ? 6 : 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Wardens: floating stone masks whose eyes redden when they hunt. */
function drawWardens(ctx, state, camera, now) {
  for (const warden of state.wardens) {
    // Afterimage trail: violet wisps, red-tinged while hunting.
    for (let i = warden.trail.length - 1; i >= 2; i -= 2) {
      const ghost = warden.trail[i];
      const gp = toScreen(camera, ghost.x, ghost.y);
      const fade = 1 - i / warden.trail.length;
      ctx.fillStyle = ghost.hunting
        ? `rgba(255,93,93,${0.16 * fade})`
        : `rgba(150,130,200,${0.13 * fade})`;
      ctx.beginPath();
      ctx.ellipse(gp.x, gp.y, 13 * fade + 3, 17 * fade + 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const p = toScreen(camera, warden.x, warden.y);
    const hover = Math.sin(now * 2.1 + warden.phase) * 3.5;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 20, 15, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createLinearGradient(p.x, p.y - 24 + hover, p.x, p.y + 22 + hover);
    body.addColorStop(0, warden.hunting ? '#5a4a72' : '#453d5e');
    body.addColorStop(1, '#241d38');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(p.x - 15, p.y + 18 + hover);
    ctx.quadraticCurveTo(p.x - 19, p.y - 16 + hover, p.x, p.y - 24 + hover);
    ctx.quadraticCurveTo(p.x + 19, p.y - 16 + hover, p.x + 15, p.y + 18 + hover);
    ctx.quadraticCurveTo(p.x + 8, p.y + 11 + hover, p.x, p.y + 19 + hover);
    ctx.quadraticCurveTo(p.x - 8, p.y + 11 + hover, p.x - 15, p.y + 18 + hover);
    ctx.closePath();
    ctx.fill();
    // Horns.
    ctx.strokeStyle = '#d8cfb8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + side * 10, p.y - 19 + hover);
      ctx.quadraticCurveTo(p.x + side * 21, p.y - 26 + hover, p.x + side * 19, p.y - 34 + hover);
      ctx.stroke();
    }
    // Eyes and a stitched mouth.
    const eye = warden.hunting ? PALETTE.danger : '#ffb37f';
    ctx.fillStyle = eye;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(p.x + side * 6.4, p.y - 6 + hover, 3.1, warden.hunting ? 4.2 : 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (warden.hunting) {
      const glow = ctx.createRadialGradient(p.x, p.y - 6 + hover, 2, p.x, p.y - 6 + hover, 30);
      glow.addColorStop(0, 'rgba(255,93,93,0.4)');
      glow.addColorStop(1, 'rgba(255,93,93,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - 30, p.y - 36 + hover, 60, 60);
    }
    ctx.strokeStyle = 'rgba(216,207,184,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x - 7, p.y + 6 + hover);
    ctx.lineTo(p.x + 7, p.y + 6 + hover);
    ctx.stroke();
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(p.x + i * 3.4, p.y + 3.4 + hover);
      ctx.lineTo(p.x + i * 3.4, p.y + 8.6 + hover);
      ctx.stroke();
    }
  }
}

/** The keeper: hooded cloak, swinging lantern, scarf trailing behind. */
function drawPlayer(ctx, state, camera, now) {
  const player = state.player;
  const p = toScreen(camera, player.x, player.y);
  const bob = Math.abs(Math.sin(now * 9)) * 3.2 * player.moving;
  const blink = player.invulnerable > 0 && Math.floor(now * 12) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y + 6);
  ctx.scale(1.34, 1.34);
  ctx.translate(-p.x, -(p.y + 6));
  ctx.globalAlpha = blink ? 0.45 : 1;

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 19, 15, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Scarf, trailing opposite the facing.
  ctx.strokeStyle = '#e86a5d';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - player.facing * 4, p.y - 8 - bob);
  ctx.quadraticCurveTo(
    p.x - player.facing * 18, p.y - 4 - bob + Math.sin(now * 6) * 2.4,
    p.x - player.facing * 26, p.y + 3 - bob + Math.cos(now * 5.2) * 3,
  );
  ctx.stroke();

  // Cloak.
  const cloak = ctx.createLinearGradient(p.x, p.y - 24 - bob, p.x, p.y + 19 - bob);
  cloak.addColorStop(0, PALETTE.cloak);
  cloak.addColorStop(1, PALETTE.cloakDark);
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(p.x - 13, p.y + 18 - bob);
  ctx.quadraticCurveTo(p.x - 15, p.y - 14 - bob, p.x, p.y - 23 - bob);
  ctx.quadraticCurveTo(p.x + 15, p.y - 14 - bob, p.x + 13, p.y + 18 - bob);
  ctx.quadraticCurveTo(p.x + 6, p.y + 13 - bob, p.x, p.y + 18 - bob);
  ctx.quadraticCurveTo(p.x - 6, p.y + 13 - bob, p.x - 13, p.y + 18 - bob);
  ctx.closePath();
  ctx.fill();
  // Hood opening and face.
  ctx.fillStyle = '#123b37';
  ctx.beginPath();
  ctx.ellipse(p.x + player.facing * 1.5, p.y - 13 - bob, 8.6, 9.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.ellipse(p.x + player.facing * 2.4, p.y - 11.5 - bob, 6.2, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26313d';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(p.x + player.facing * 2.4 + side * 2.9, p.y - 12.4 - bob, 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(120,70,40,0.8)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(p.x + player.facing * 2.4, p.y - 8.6 - bob, 2.4, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Belt and the key, once carried.
  ctx.strokeStyle = '#7a4a1e';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(p.x - 10, p.y + 4 - bob);
  ctx.lineTo(p.x + 10, p.y + 4 - bob);
  ctx.stroke();
  if (state.hasKey) {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(p.x - player.facing * 9, p.y + 8 - bob, 3.6, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - player.facing * 6, p.y + 10 - bob);
    ctx.lineTo(p.x - player.facing * 1, p.y + 13 - bob);
    ctx.stroke();
  }

  // The lantern, swinging from the forward hand.
  const swing = Math.sin(now * (player.moving > 0.1 ? 7.5 : 2.2)) * (0.14 + player.moving * 0.16);
  const handX = p.x + player.facing * 13;
  const handY = p.y + 1 - bob;
  const lampX = handX + Math.sin(swing) * 15 + player.facing * 3;
  const lampY = handY + Math.cos(swing) * 15;
  ctx.strokeStyle = '#8a6a3a';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(lampX, lampY - 8);
  ctx.stroke();
  const flame = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 34);
  flame.addColorStop(0, 'rgba(255,243,196,0.95)');
  flame.addColorStop(0.35, 'rgba(255,179,71,0.55)');
  flame.addColorStop(1, 'rgba(255,179,71,0)');
  ctx.fillStyle = flame;
  ctx.fillRect(lampX - 34, lampY - 34, 68, 68);
  ctx.fillStyle = '#4a3418';
  roundRect(ctx, lampX - 6.5, lampY - 9, 13, 17, 3); ctx.fill();
  ctx.fillStyle = PALETTE.flameCore;
  roundRect(ctx, lampX - 4, lampY - 5.5, 8, 11, 2); ctx.fill();
  ctx.fillStyle = PALETTE.flame;
  ctx.beginPath();
  ctx.ellipse(lampX, lampY + 1.5, 2.6, 4.4 + Math.sin(now * 11) * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawParticles(ctx, state, camera) {
  for (const particle of state.particles) {
    const p = toScreen(camera, particle.x, particle.y);
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, particle.size * CELL * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, state, camera) {
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = 'center';
  for (const floater of state.floaters) {
    const p = toScreen(camera, floater.x, floater.y);
    ctx.globalAlpha = Math.min(1, floater.life);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(floater.text, p.x + 1.5, p.y + 1.5);
    ctx.fillStyle = floater.colour;
    ctx.fillText(floater.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

/**
 * Darkness with a lantern hole punched in it. Explored cells keep a faint
 * memory-glow so backtracking reads, while the unexplored stays truly dark;
 * the gate and key glimmer through once their cell has been explored.
 */
function drawDarkness(ctx, world, camera, now) {
  const state = world.state;
  if (!darknessCanvas) {
    darknessCanvas = document.createElement('canvas');
    darknessCanvas.width = FIELD.width;
    darknessCanvas.height = FIELD.height;
  }
  const dark = darknessCanvas.getContext('2d');
  dark.globalCompositeOperation = 'source-over';
  dark.clearRect(0, 0, FIELD.width, FIELD.height);
  dark.fillStyle = 'rgba(4, 7, 15, 0.90)';
  dark.fillRect(0, 0, FIELD.width, FIELD.height);
  dark.globalCompositeOperation = 'destination-out';

  // Memory of explored corridors.
  const { cols, rows } = state.recipe;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!state.explored[y * cols + x]) continue;
      const p = toScreen(camera, x + 0.5, y + 0.5);
      if (p.x < -CELL || p.y < -CELL || p.x > FIELD.width + CELL || p.y > FIELD.height + CELL) continue;
      const memory = dark.createRadialGradient(p.x, p.y, 2, p.x, p.y, CELL * 0.85);
      memory.addColorStop(0, 'rgba(0,0,0,0.62)');
      memory.addColorStop(1, 'rgba(0,0,0,0)');
      dark.fillStyle = memory;
      dark.fillRect(p.x - CELL, p.y - CELL, CELL * 2, CELL * 2);
    }
  }

  // The lantern itself, flickering harder as the oil runs low.
  const player = toScreen(camera, state.player.x, state.player.y);
  const low = state.oil < OIL.lowWarning;
  const flicker = 1 + Math.sin(now * 9.3) * 0.018 + Math.sin(now * 23.7) * (low ? 0.05 : 0.012);
  const radius = lanternRadius(state) * CELL * flicker;
  const hole = dark.createRadialGradient(player.x, player.y, radius * 0.12, player.x, player.y, radius);
  hole.addColorStop(0, 'rgba(0,0,0,1)');
  hole.addColorStop(0.55, 'rgba(0,0,0,0.96)');
  hole.addColorStop(0.82, 'rgba(0,0,0,0.55)');
  hole.addColorStop(1, 'rgba(0,0,0,0)');
  dark.fillStyle = hole;
  dark.fillRect(player.x - radius, player.y - radius, radius * 2, radius * 2);

  ctx.drawImage(darknessCanvas, 0, 0);

  // Warm light pooling on the stone around the flame.
  const warm = ctx.createRadialGradient(player.x, player.y, 6, player.x, player.y, radius * 0.92);
  warm.addColorStop(0, 'rgba(255,190,90,0.20)');
  warm.addColorStop(0.6, 'rgba(255,160,70,0.08)');
  warm.addColorStop(1, 'rgba(255,160,70,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(player.x - radius, player.y - radius, radius * 2, radius * 2);

  // Beacons through the dark: once explored, the gate (and the key, until
  // carried) glimmer faintly, so the way out is always worth steering for.
  const beacon = (cellX, cellY, colour) => {
    const p = toScreen(camera, cellX + 0.5, cellY + 0.5);
    if (p.x < -60 || p.y < -60 || p.x > FIELD.width + 60 || p.y > FIELD.height + 60) return;
    const pulse = 0.65 + Math.sin(now * 3.1) * 0.35;
    const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 52);
    glow.addColorStop(0, colour.replace('A', String(0.55 * pulse)));
    glow.addColorStop(1, colour.replace('A', '0'));
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 52, p.y - 52, 104, 104);
  };
  if (state.hasKey || state.explored[state.gate.y * cols + state.gate.x]) {
    beacon(state.gate.x, state.gate.y, 'rgba(95,242,200,A)');
  }
  if (!state.key.taken && state.explored[state.key.cell.y * cols + state.key.cell.x]) {
    beacon(state.key.cell.x, state.key.cell.y, 'rgba(255,214,110,A)');
  }
}

/** Top-left run panel, oil bar, objective, and the filling minimap. */
function drawHud(ctx, world, theme, view) {
  const state = world.state;
  ctx.textAlign = 'left';

  // Run panel.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, 16, 14, 372, 104, 14); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  roundRect(ctx, 16, 14, 372, 104, 14); ctx.stroke();

  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 21px ${DISPLAY_FONT}`;
  ctx.fillText(`Level ${world.level} · ${theme.name}`, 34, 44);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText(`Time ${formatTime(state.time)}`, 34, 72);
  ctx.fillText(`Steps ${state.steps}`, 150, 72);
  ctx.fillText(`Score ${world.score}`, 252, 72);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText(`Par ${formatTime(state.recipe.parSeconds)}`, 34, 96);
  ctx.fillText(`Map ${Math.round((state.exploredCount / (state.recipe.cols * state.recipe.rows)) * 100)}%`, 150, 96);
  ctx.fillStyle = state.hasKey ? PALETTE.gold : PALETTE.muted;
  ctx.fillText(state.hasKey ? 'Key carried' : 'Key hidden', 252, 96);

  // Oil bar with a flame; it pulses red when the lantern is guttering.
  const barX = 16;
  const barY = 128;
  const barW = 372;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, barX, barY, barW, 40, 12); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  roundRect(ctx, barX, barY, barW, 40, 12); ctx.stroke();
  const low = state.oil < OIL.lowWarning;
  const pulse = low ? 0.72 + Math.sin(view.now * 7) * 0.28 : 1;
  ctx.fillStyle = low ? `rgba(255,93,93,${pulse})` : PALETTE.flame;
  ctx.beginPath();
  ctx.ellipse(barX + 24, barY + 21, 6, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.flameCore;
  ctx.beginPath();
  ctx.ellipse(barX + 24, barY + 24, 3, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, barX + 44, barY + 12, barW - 116, 16, 8); ctx.fill();
  const oilGradient = ctx.createLinearGradient(barX + 44, 0, barX + barW - 72, 0);
  oilGradient.addColorStop(0, low ? '#ff5d5d' : '#ff8a3d');
  oilGradient.addColorStop(1, PALETTE.gold);
  ctx.fillStyle = oilGradient;
  const oilW = Math.max(0, (barW - 116) * (state.oil / OIL.start));
  if (oilW > 4) { roundRect(ctx, barX + 44, barY + 12, oilW, 16, 8); ctx.fill(); }
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText(`Oil ${Math.ceil(state.oil)}`, barX + barW - 64, barY + 26);

  // Gems and objective, under the oil.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, 16, 176, 372, 38, 12); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  roundRect(ctx, 16, 176, 372, 38, 12); ctx.stroke();
  ctx.fillStyle = PALETTE.gem;
  ctx.beginPath();
  ctx.moveTo(36, 187); ctx.lineTo(43, 195); ctx.lineTo(36, 204); ctx.lineTo(29, 195);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText(`${state.gemsFound}/${state.gems.length} gems`, 52, 201);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(objectiveText(state), 372, 201);
  ctx.textAlign = 'left';

  // Combo streak chip: the multiplier and its draining window.
  if (state.combo.count >= 2) {
    const multiplier = Math.min(state.combo.count, COMBO.maxMultiplier);
    const chipW = 196;
    ctx.fillStyle = 'rgba(58,38,8,0.88)';
    roundRect(ctx, 16, 222, chipW, 40, 12); ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.6;
    roundRect(ctx, 16, 222, chipW, 40, 12); ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(`Combo ×${multiplier}`, 32, 248);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 132, 238, 64, 7, 3.5); ctx.fill();
    ctx.fillStyle = PALETTE.flame;
    const comboW = 64 * Math.max(0, state.combo.timer / COMBO.windowSeconds);
    if (comboW > 3) { roundRect(ctx, 132, 238, comboW, 7, 3.5); ctx.fill(); }
  }

  drawMinimap(ctx, world, theme, view.now);

  // Controls hint, bottom centre, quiet.
  ctx.fillStyle = 'rgba(10,15,24,0.62)';
  roundRect(ctx, FIELD.width / 2 - 330, FIELD.height - 44, 660, 32, 10); ctx.fill();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 13.5px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('WASD / arrows move · click a corridor to walk there · P pause · R restart · M mute', FIELD.width / 2, FIELD.height - 23);
  ctx.textAlign = 'left';
}

/** The map that fills as you go: explored corridors, key, gate, keeper. */
function drawMinimap(ctx, world, theme, now) {
  const state = world.state;
  const { cols, rows } = state.recipe;
  const maxW = 252;
  const maxH = 196;
  const cell = Math.min(maxW / cols, maxH / rows);
  const mapW = cols * cell;
  const mapH = rows * cell;
  const x0 = FIELD.width - mapW - 34;
  const y0 = 44;

  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x0 - 14, y0 - 30, mapW + 28, mapH + 46, 14); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  roundRect(ctx, x0 - 14, y0 - 30, mapW + 28, mapH + 46, 14); ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('MAP — fills as you explore', x0, y0 - 10);

  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(x0, y0, mapW, mapH);
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!state.explored[y * cols + x]) continue;
      ctx.fillStyle = theme.wallEdge;
      ctx.globalAlpha = 0.95;
      ctx.fillRect(x0 + x * cell + 0.6, y0 + y * cell + 0.6, cell - 1.2, cell - 1.2);
      ctx.globalAlpha = 1;
    }
  }
  // Walls of explored cells, so corridors read as corridors.
  ctx.strokeStyle = 'rgba(6,10,16,0.85)';
  ctx.lineWidth = Math.max(1.4, cell * 0.24);
  ctx.beginPath();
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!state.explored[y * cols + x]) continue;
      const cellWalls = state.maze.cells[cellIndex(state.maze, x, y)].walls;
      const px = x0 + x * cell;
      const py = y0 + y * cell;
      if (cellWalls[NORTH]) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (cellWalls[WEST]) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (x === cols - 1 && cellWalls[EAST]) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (y === rows - 1 && cellWalls[SOUTH]) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  const marker = (cellX, cellY, colour, radius) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x0 + (cellX + 0.5) * cell, y0 + (cellY + 0.5) * cell, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  // Key and gate appear once their ground has been explored (or the key held).
  if (!state.key.taken && state.explored[state.key.cell.y * cols + state.key.cell.x]) {
    marker(state.key.cell.x, state.key.cell.y, PALETTE.gold, Math.max(3, cell * 0.34));
  }
  if (state.explored[state.gate.y * cols + state.gate.x] || state.hasKey) {
    const pulse = 1 + Math.sin(now * 4) * 0.22;
    marker(state.gate.x, state.gate.y, PALETTE.exit, Math.max(3.4, cell * 0.38) * pulse);
  }
  for (const warden of state.wardens) {
    const wx = Math.floor(warden.x);
    const wy = Math.floor(warden.y);
    if (state.explored[wy * cols + wx] && warden.hunting) marker(wx, wy, PALETTE.danger, Math.max(2.6, cell * 0.3));
  }
  // Explored traps prick the map in rust; portal twins glow violet.
  for (const trap of state.traps) {
    if (state.explored[trap.cell.y * cols + trap.cell.x]) {
      marker(trap.cell.x, trap.cell.y, '#e07a4a', Math.max(2.2, cell * 0.24));
    }
  }
  for (const portal of state.portals) {
    if (state.explored[portal.cell.y * cols + portal.cell.x]) {
      marker(portal.cell.x, portal.cell.y, '#d3a6ff', Math.max(3, cell * 0.34));
    }
  }
  // The keeper, ringed so the eye lands on it first.
  const px = x0 + state.player.x * cell;
  const py = y0 + state.player.y * cell;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(px, py, Math.max(4.4, cell * 0.46), 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = PALETTE.flame;
  ctx.beginPath(); ctx.arc(px, py, Math.max(3, cell * 0.32), 0, Math.PI * 2); ctx.fill();
}

function panel(ctx, w, h) {
  const x = (FIELD.width - w) / 2;
  const y = (FIELD.height - h) / 2;
  ctx.fillStyle = 'rgba(5,8,14,0.55)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.fillStyle = 'rgba(12,18,28,0.94)';
  roundRect(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, h, 20); ctx.stroke();
  return { x, y };
}

/** Title-screen click targets, shared with main.js so taps land true. */
export const TITLE_LAYOUT = {
  enter: { x: FIELD.width / 2 - 190, y: 398, w: 380, h: 58 },
  chips: DIFFICULTIES.map((_, i) => ({
    x: FIELD.width / 2 - 260 + i * 176, y: 472, w: 168, h: 40,
  })),
  daily: { x: FIELD.width / 2 - 190, y: 526, w: 380, h: 36 },
};

/** Title over the live maze: name, promise, difficulty, daily seed, best. */
function drawTitle(ctx, world, theme, view) {
  const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  gradient.addColorStop(0, 'rgba(5,8,14,0.30)');
  gradient.addColorStop(0.55, 'rgba(5,8,14,0.08)');
  gradient.addColorStop(1, 'rgba(5,8,14,0.52)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText('A  M A Z E  O F  O I L  A N D  S T O N E', FIELD.width / 2, 104);
  ctx.font = `700 92px ${DISPLAY_FONT}`;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText('Lanterndeep', FIELD.width / 2 + 3, 192);
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('Lanterndeep', FIELD.width / 2, 188);
  ctx.font = `italic 600 21px ${DISPLAY_FONT}`;
  ctx.fillStyle = theme.accent;
  ctx.fillText('Find the brass key. Feed the flame. Outrun the wardens.', FIELD.width / 2, 228);

  const lines = [
    'Every level is a fresh maze, bigger and hungrier than the last.',
    'Chain gems into combos, dodge spike traps, slip through portal rings.',
    'Clear beautifully for medals: Flawless, Treasure, Swift, Cartographer.',
  ];
  ctx.font = `600 17px ${FONT}`;
  ctx.fillStyle = PALETTE.text;
  lines.forEach((line, i) => ctx.fillText(line, FIELD.width / 2, 272 + i * 27));

  const pulse = 0.82 + Math.sin(view.now * 3.2) * 0.18;
  ctx.fillStyle = `rgba(255,214,110,${pulse})`;
  roundRect(ctx, TITLE_LAYOUT.enter.x, TITLE_LAYOUT.enter.y, TITLE_LAYOUT.enter.w, TITLE_LAYOUT.enter.h, 16); ctx.fill();
  ctx.fillStyle = '#2a1d05';
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText('▶  Enter the maze', FIELD.width / 2, TITLE_LAYOUT.enter.y + 37);

  // Difficulty chips (keys 1/2/3 or tap): Calm, Standard, Hungry.
  DIFFICULTIES.forEach((difficulty, i) => {
    const chip = TITLE_LAYOUT.chips[i];
    const selected = view.difficulty === difficulty.id;
    ctx.fillStyle = selected ? 'rgba(255,214,110,0.92)' : 'rgba(10,15,24,0.72)';
    roundRect(ctx, chip.x, chip.y, chip.w, chip.h, 12); ctx.fill();
    ctx.strokeStyle = selected ? PALETTE.gold : PALETTE.panelEdge;
    ctx.lineWidth = selected ? 2 : 1.2;
    roundRect(ctx, chip.x, chip.y, chip.w, chip.h, 12); ctx.stroke();
    ctx.fillStyle = selected ? '#2a1d05' : PALETTE.text;
    ctx.font = `800 16px ${FONT}`;
    const suffix = difficulty.id === 'hungry' ? ' · score ×1.5' : '';
    ctx.fillText(`${i + 1} ${difficulty.label}${suffix}`, chip.x + chip.w / 2, chip.y + 26);
  });

  // The daily maze: one seed for everyone, today only.
  ctx.fillStyle = 'rgba(10,15,24,0.72)';
  roundRect(ctx, TITLE_LAYOUT.daily.x, TITLE_LAYOUT.daily.y, TITLE_LAYOUT.daily.w, TITLE_LAYOUT.daily.h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(211,166,255,0.55)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, TITLE_LAYOUT.daily.x, TITLE_LAYOUT.daily.y, TITLE_LAYOUT.daily.w, TITLE_LAYOUT.daily.h, 12); ctx.stroke();
  ctx.fillStyle = '#e3c2ff';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText(`Y · Daily maze ${view.dailyLabel || ''} — same maze for everyone`, FIELD.width / 2, TITLE_LAYOUT.daily.y + 24);

  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 14.5px ${FONT}`;
  ctx.fillText('WASD / arrows move · click a corridor to walk there · swipe on touch · P pause · R restart · M mute', FIELD.width / 2, 592);
  if (view.best > 0 || view.bestDepth > 0) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 16px ${FONT}`;
    const depth = view.bestDepth > 0 ? ` · Deepest level ${view.bestDepth}` : '';
    ctx.fillText(`Best score ${view.best}${depth}`, FIELD.width / 2, 626);
  }
  ctx.textAlign = 'left';
}

function statRows(ctx, rows, centreX, startY) {
  ctx.font = `600 18px ${FONT}`;
  rows.forEach(([label, value], i) => {
    const y = startY + i * 32;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'right';
    ctx.fillText(label, centreX - 14, y);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'left';
    ctx.fillText(value, centreX + 14, y);
  });
  ctx.textAlign = 'left';
}

/** Level-clear panel: the run counted, bonus by bonus, medals pinned. */
function drawClearPanel(ctx, world, theme) {
  const state = world.state;
  const bonus = state.clearBonus
    || { base: 0, oilBonus: 0, parBonus: 0, medalBonus: 0, medals: [], total: 0 };
  const { y } = panel(ctx, 540, 536);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.exit;
  ctx.font = `700 44px ${DISPLAY_FONT}`;
  ctx.fillText(`Level ${world.level} cleared`, FIELD.width / 2, y + 62);
  ctx.fillStyle = theme.accent;
  ctx.font = `italic 600 17px ${DISPLAY_FONT}`;
  ctx.fillText('The gate sighs open, and the dark lets go.', FIELD.width / 2, y + 92);
  const rows = [
    ['Time', `${formatTime(state.time)}  (par ${formatTime(state.recipe.parSeconds)})`],
    ['Steps', String(state.steps)],
    ['Gems', `${state.gemsFound} of ${state.gems.length}`],
    ['Map explored', `${Math.round((state.exploredCount / (state.recipe.cols * state.recipe.rows)) * 100)}%`],
    ['Best combo', state.combo.best > 1 ? `×${Math.min(state.combo.best, COMBO.maxMultiplier)} chain of ${state.combo.best}` : '—'],
    ['Clear bonus', `+${bonus.base}`],
    ['Oil left bonus', `+${bonus.oilBonus}`],
    ['Under-par bonus', `+${bonus.parBonus}`],
    ['Medal bonus', `+${bonus.medalBonus}`],
    ['Score', String(world.score)],
  ];
  ctx.font = `600 17px ${FONT}`;
  rows.forEach(([label, value], i) => {
    const rowY = y + 128 + i * 29;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'right';
    ctx.fillText(label, FIELD.width / 2 - 14, rowY);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'left';
    ctx.fillText(value, FIELD.width / 2 + 14, rowY);
  });
  // Medal chips: earned ones shine gold, the rest wait in outline.
  const allMedals = ['Flawless', 'Treasure', 'Swift', 'Cartographer'];
  const earned = new Set((bonus.medals || []).map((m) => m.label));
  const chipW = 122;
  const startX = FIELD.width / 2 - (allMedals.length * chipW + 30) / 2;
  allMedals.forEach((label, i) => {
    const chipX = startX + i * (chipW + 10);
    const chipY = y + 428;
    const has = earned.has(label);
    ctx.fillStyle = has ? 'rgba(255,214,110,0.92)' : 'rgba(255,255,255,0.05)';
    roundRect(ctx, chipX, chipY, chipW, 34, 17); ctx.fill();
    ctx.strokeStyle = has ? PALETTE.gold : 'rgba(169,180,196,0.4)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, chipX, chipY, chipW, 34, 17); ctx.stroke();
    ctx.fillStyle = has ? '#2a1d05' : PALETTE.muted;
    ctx.font = `800 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${has ? '★' : '☆'} ${label}`, chipX + chipW / 2, chipY + 22);
  });
  ctx.fillStyle = PALETTE.gold;
  roundRect(ctx, FIELD.width / 2 - 170, y + 474, 340, 48, 14); ctx.fill();
  ctx.fillStyle = '#2a1d05';
  ctx.font = `800 19px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`Descend to level ${world.level + 1}  ▶`, FIELD.width / 2, y + 505);
  ctx.textAlign = 'left';
}

/** Game-over panel: the flame is out, the run is counted. */
function drawOverPanel(ctx, world, theme) {
  const state = world.state;
  const { y } = panel(ctx, 520, 436);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.danger;
  ctx.font = `700 46px ${DISPLAY_FONT}`;
  ctx.fillText('The flame is out', FIELD.width / 2, y + 68);
  ctx.fillStyle = theme.accent;
  ctx.font = `italic 600 17px ${DISPLAY_FONT}`;
  ctx.fillText(`The wardens keep ${theme.name}. For now.`, FIELD.width / 2, y + 98);
  statRows(ctx, [
    ['Reached', `Level ${world.level} · ${theme.name}`],
    ['Score', String(world.score)],
    ['Gems gathered', String(world.gemsTotal)],
    ['Total time', formatTime(world.timeTotal)],
    ['Steps this level', String(state.steps)],
    ['Best combo', state.combo.best > 1 ? `chain of ${state.combo.best}` : '—'],
    ['Map explored', `${Math.round((state.exploredCount / (state.recipe.cols * state.recipe.rows)) * 100)}%`],
  ], FIELD.width / 2, y + 146);
  ctx.fillStyle = PALETTE.gold;
  roundRect(ctx, FIELD.width / 2 - 160, y + 360, 320, 50, 14); ctx.fill();
  ctx.fillStyle = '#2a1d05';
  ctx.font = `800 19px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Light a new lantern  ▶', FIELD.width / 2, y + 392);
  ctx.textAlign = 'left';
}

function drawPausePanel(ctx, theme) {
  const { y } = panel(ctx, 420, 240);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 40px ${DISPLAY_FONT}`;
  ctx.fillText('Paused', FIELD.width / 2, y + 78);
  ctx.fillStyle = theme.accent;
  ctx.font = `italic 600 16px ${DISPLAY_FONT}`;
  ctx.fillText('The flame holds its breath.', FIELD.width / 2, y + 110);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `600 16px ${FONT}`;
  ctx.fillText('P or click to resume · R restart level', FIELD.width / 2, y + 162);
  ctx.textAlign = 'left';
}
