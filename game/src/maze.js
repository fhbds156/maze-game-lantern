// Maze generation and pathfinding. A maze is a grid of cells, each with four
// walls (north, east, south, west). Carving uses an iterative recursive
// backtracker, then "braiding" knocks through some dead ends so a wrong turn
// can loop back instead of always costing a full retreat — but the key and
// the gate are placed by true walking distance, so the route still matters.

export const NORTH = 0;
export const EAST = 1;
export const SOUTH = 2;
export const WEST = 3;
export const DIRS = [
  { dx: 0, dy: -1, wall: NORTH, opposite: SOUTH },
  { dx: 1, dy: 0, wall: EAST, opposite: WEST },
  { dx: 0, dy: 1, wall: SOUTH, opposite: NORTH },
  { dx: -1, dy: 0, wall: WEST, opposite: EAST },
];

export function cellIndex(maze, x, y) { return y * maze.cols + x; }
export function inBounds(maze, x, y) { return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows; }

/** The open neighbours of a cell: [{x, y, dir}] through knocked-down walls. */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRS) {
    if (!cell.walls[dir.wall]) out.push({ x: x + dir.dx, y: y + dir.dy, dir });
  }
  return out;
}

/** How many walls a cell still has; three means a dead end. */
export function wallCount(cell) {
  return (cell.walls[0] ? 1 : 0) + (cell.walls[1] ? 1 : 0)
    + (cell.walls[2] ? 1 : 0) + (cell.walls[3] ? 1 : 0);
}

/**
 * Generate a maze of cols x rows with the given rng. braid is the fraction of
 * dead ends that get an extra opening, turning some cul-de-sacs into loops.
 */
export function generateMaze(cols, rows, rng, braid = 0.12) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: [true, true, true, true], visited: false });
    }
  }
  const maze = { cols, rows, cells };

  // Iterative recursive backtracker from a random start cell.
  const start = cells[rng.int(0, cells.length - 1)];
  const stack = [start];
  start.visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (!inBounds(maze, nx, ny)) continue;
      const next = cells[cellIndex(maze, nx, ny)];
      if (!next.visited) options.push({ dir, next });
    }
    if (options.length === 0) { stack.pop(); continue; }
    const { dir, next } = rng.pick(options);
    current.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }

  // Braid: open a second way out of some dead ends, never through the border.
  for (const cell of cells) {
    if (wallCount(cell) !== 3 || !rng.chance(braid)) continue;
    const closed = DIRS.filter((dir) => cell.walls[dir.wall]
      && inBounds(maze, cell.x + dir.dx, cell.y + dir.dy));
    if (closed.length === 0) continue;
    const dir = rng.pick(closed);
    cell.walls[dir.wall] = false;
    cells[cellIndex(maze, cell.x + dir.dx, cell.y + dir.dy)].walls[dir.opposite] = false;
  }

  for (const cell of cells) cell.visited = false;
  return maze;
}

/**
 * Breadth-first distances from (sx, sy) to every reachable cell.
 * Returns { dist: Int32Array (-1 = unreachable), prev: Int32Array }.
 * `blocked` is an optional Set of cell indices never entered (portal
 * rings: pathfinding routes around them, only feet may use them).
 */
export function bfsDistances(maze, sx, sy, blocked = null) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const prev = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [cellIndex(maze, sx, sy)];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head];
    const x = index % maze.cols;
    const y = Math.floor(index / maze.cols);
    for (const next of openNeighbours(maze, x, y)) {
      const ni = cellIndex(maze, next.x, next.y);
      if (dist[ni] !== -1) continue;
      if (blocked && blocked.has(ni)) continue;
      dist[ni] = dist[index] + 1;
      prev[ni] = index;
      queue.push(ni);
    }
  }
  return { dist, prev };
}

/** Shortest cell path from (sx, sy) to (tx, ty), start excluded, target last.
 *  Blocked cells are routed around, unless the target itself is blocked. */
export function findPath(maze, sx, sy, tx, ty, blocked = null) {
  if (sx === tx && sy === ty) return [];
  let effectiveBlocked = blocked;
  if (blocked && blocked.has(cellIndex(maze, tx, ty))) {
    effectiveBlocked = new Set(blocked);
    effectiveBlocked.delete(cellIndex(maze, tx, ty));
  }
  const { dist, prev } = bfsDistances(maze, sx, sy, effectiveBlocked);
  let index = cellIndex(maze, tx, ty);
  if (dist[index] === -1) return null;
  const path = [];
  while (index !== -1 && index !== cellIndex(maze, sx, sy)) {
    path.push({ x: index % maze.cols, y: Math.floor(index / maze.cols) });
    index = prev[index];
  }
  path.reverse();
  return path;
}

/** The cell farthest (by walking distance) from (sx, sy), ties broken by rng. */
export function farthestCell(maze, sx, sy, rng) {
  const { dist } = bfsDistances(maze, sx, sy);
  let best = -1;
  let candidates = [];
  for (let i = 0; i < dist.length; i += 1) {
    if (dist[i] > best) { best = dist[i]; candidates = [i]; }
    else if (dist[i] === best) candidates.push(i);
  }
  const index = rng.pick(candidates);
  return { x: index % maze.cols, y: Math.floor(index / maze.cols), distance: best };
}

/** All dead-end cells except the given ones, shuffled: good hiding places. */
export function deadEnds(maze, rng, exclude = []) {
  const banned = new Set(exclude.map((c) => cellIndex(maze, c.x, c.y)));
  const ends = maze.cells
    .filter((cell) => wallCount(cell) === 3 && !banned.has(cellIndex(maze, cell.x, cell.y)))
    .map((cell) => ({ x: cell.x, y: cell.y }));
  return rng.shuffle(ends);
}

/**
 * A solid-tile view of the maze for collision: (2*cols+1) x (2*rows+1) tiles
 * where odd/odd tiles are cell floors and everything else is wall unless the
 * passage between two cells was carved. Tile (tx, ty) covers the square
 * [tx/2, tx/2+0.5) in cell coordinates.
 */
export function solidTiles(maze) {
  const tw = maze.cols * 2 + 1;
  const th = maze.rows * 2 + 1;
  const solid = new Uint8Array(tw * th).fill(1);
  for (const cell of maze.cells) {
    solid[(cell.y * 2 + 1) * tw + (cell.x * 2 + 1)] = 0;
    if (!cell.walls[EAST]) solid[(cell.y * 2 + 1) * tw + (cell.x * 2 + 2)] = 0;
    if (!cell.walls[SOUTH]) solid[(cell.y * 2 + 2) * tw + (cell.x * 2 + 1)] = 0;
  }
  return { tw, th, solid };
}

/** Is the tile containing cell-coordinate point (x, y) solid? */
export function tileSolid(tiles, x, y) {
  const tx = Math.floor(x * 2);
  const ty = Math.floor(y * 2);
  if (tx < 0 || ty < 0 || tx >= tiles.tw || ty >= tiles.th) return true;
  return tiles.solid[ty * tiles.tw + tx] === 1;
}
