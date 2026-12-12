# Lanterndeep — a maze of oil and stone

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/fhbds156/maze-game-lantern/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/fhbds156/maze-game-lantern/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

An entry for the make.fun bounty **"Make the best maze game"**
([best-maze-game-20261212-1200](https://make.fun/bounty/best-maze-game-20261212-1200)).

You are the lantern keeper, descending through stone mazes that grow bigger
and hungrier every level. Find the **brass key** hidden where the detour
hurts most, then reach the **glowing gate** — before your oil runs out.
Your oil is both your clock and your light: as it drains, the lantern's
reach shrinks, and a wrong turn burns time you can see. Oil flasks refill
the flame, gems hide in dead ends, and **wardens** — floating stone masks —
patrol the corridors and hunt the smell of your flame; a touch burns oil
and throws you back. The **map fills in as you explore**, marking the key
and the gate once their ground is known. Every run is timed, stepped and
scored, with bonuses for leftover oil and beating par.

Chain pickups into a **combo** — each gem, flask or key inside the window
multiplies the next one's score up to ×5. From level 2, **spike traps**
rise and fall on a visible cycle in the corridors, and a **portal pair**
links two far corners of the maze for a bold shortcut home. Clear a level
beautifully to earn **medals** — Flawless (untouched), Treasure (every
gem), Swift (under par), Cartographer (90% of the map) — each worth bonus
points on the clear panel. Pick a **difficulty** on the title screen
(Calm / Standard / Hungry, the last paying score ×1.5), or press **Y** for
the **daily maze**: one seed for every keeper, all day. A red edge arrow
warns of hunting wardens off-screen, and the lantern vignette pulses as
the oil gutters.

## How to play

- **WASD / arrow keys** — move (smooth, slide along walls)
- **Mouse click** — pathfind and walk to that corridor (dotted route preview)
- **Touch swipe** — set a heading; tap to walk there
- **1 / 2 / 3** on the title — Calm / Standard / Hungry difficulty
- **Y** on the title — today's daily maze
- **P** pause · **R** restart level · **M** mute

Levels cycle through five depths — Mossgate, Emberhall, Frostvault,
Violetdeep, Sandcrypt — each with its own palette, more wardens, and a
faster-draining lantern. Sound is procedural WebAudio (no audio files):
footsteps, chimes, a cave drone, and a fanfare at the gate.

## Run it

No build step, no dependencies, no network requests. Serve `game/` with any
static server, or use the bundled one (Node 22+):

```sh
node serve.ts        # then open http://localhost:8080
```

Screenshot scenes (real rules, pathfinding autopilot, fixed seed):
`?shot=play&seed=9`, `?shot=title&seed=7`, `?shot=deep&seed=20`,
`?shot=clear&seed=7` — see `shots.json`.

## Hand it in (make.fun)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the kit's `vendor/makefun-game.ts`.

## Layout

- `game/index.html` — the page; everything else is ES modules under `game/src/`
  - `config.js` — tuning, palettes, level recipes
  - `random.js` — seeded RNG (same seed, same maze)
  - `maze.js` — generation (backtracker + braiding), BFS pathfinding
  - `world.js` — the rules: oil, wardens, pickups, combos, traps, portals, medals, scoring
  - `render.js` — canvas drawing: lantern darkness, minimap, HUD, screens
  - `input.js` — keyboard / mouse / touch
  - `audio.js` — procedural WebAudio sound
  - `shots.js` — deterministic screenshot scenes
  - `main.js` — boot, fixed-step loop, click-to-move, screen state
- `main.ts` — the make.fun hand-in program
- `serve.ts` — tiny local static server
- `screenshots/` — 4 screenshots of the game (first is the cover)

MIT licensed. Original code, art and sound; no external assets.
