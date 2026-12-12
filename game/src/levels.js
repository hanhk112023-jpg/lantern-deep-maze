// Level shapes and item placement: each depth is bigger, darker and
// meaner, and the exit hides behind locked doors from depth 2 on.

import { generateMaze, distancesFrom, findPath, makeRng } from './maze.js';

export function levelConfig(depth) {
  const size = Math.min(13 + depth * 2, 31);
  return {
    depth,
    cols: size,
    rows: Math.max(11, size - 2),
    braid: Math.max(0.05, 0.22 - depth * 0.02),
    doors: depth < 2 ? 0 : Math.min(1 + Math.floor(depth / 2), 4),
    gems: 4 + depth,
    traps: depth < 2 ? 0 : 2 + depth * 2,
    oilFlasks: 2 + Math.floor(depth / 2),
    torches: 3 + depth,
    compassCharges: 3,
    parSeconds: 45 + depth * 35,
  };
}

function shuffled(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Build one depth: maze, start, exit, locked doors on the solution route,
// a bronze key reachable before each door, and the scattered pickups.
export function buildLevel(depth, seed) {
  const cfg = levelConfig(depth);
  const rng = makeRng(seed * 7919 + depth * 104729);
  const maze = generateMaze(cfg.cols, cfg.rows, rng, cfg.braid);
  const start = { x: 0, y: cfg.rows - 1 };
  const dist = distancesFrom(maze, start.x, start.y, null);
  let exit = start, far = -1;
  for (const [key, d] of dist) {
    if (d > far) { far = d; const [x, y] = key.split(',').map(Number); exit = { x, y }; }
  }
  const solution = findPath(maze, start.x, start.y, exit.x, exit.y, null) || [];

  const doors = new Map();
  const doorList = [];
  const keys = [];
  if (cfg.doors > 0 && solution.length > 12) {
    for (let i = 0; i < cfg.doors; i++) {
      const at = Math.floor(solution.length * (0.45 + 0.5 * (i / Math.max(1, cfg.doors))));
      const a = solution[Math.min(at, solution.length - 2)];
      const b = solution[Math.min(at + 1, solution.length - 1)];
      if (a.x === b.x && a.y === b.y) continue;
      const door = { ax: a.x, ay: a.y, bx: b.x, by: b.y, locked: true };
      doors.set(a.x + ',' + a.y + '>' + b.x + ',' + b.y, door);
      doors.set(b.x + ',' + b.y + '>' + a.x + ',' + a.y, door);
      doorList.push(door);
    }
    // One key per door, placed in the region reachable with doors locked,
    // away from the start so finding it is a real detour.
    const reach = distancesFrom(maze, start.x, start.y, doors);
    const spots = shuffled(
      [...reach.entries()]
        .filter(([key, d]) => d > 6 && key !== exit.x + ',' + exit.y)
        .map(([key]) => key.split(',').map(Number)),
      rng,
    );
    for (let i = 0; i < doorList.length && spots.length; i++) {
      const [x, y] = spots.pop();
      keys.push({ x, y, taken: false });
    }
    // If a key could not be placed, unlock that door rather than soft-lock.
    while (keys.length < doorList.length) doorList[keys.length].locked = false;
  }

  const occupied = new Set([start.x + ',' + start.y, exit.x + ',' + exit.y]);
  for (const k of keys) occupied.add(k.x + ',' + k.y);
  const freeCells = shuffled(
    maze.cells.filter((c) => !occupied.has(c.x + ',' + c.y)).map((c) => ({ x: c.x, y: c.y })),
    rng,
  );
  const take = (n) => {
    const out = [];
    while (out.length < n && freeCells.length) {
      const c = freeCells.pop();
      if (occupied.has(c.x + ',' + c.y)) continue;
      occupied.add(c.x + ',' + c.y);
      out.push({ x: c.x, y: c.y, taken: false });
    }
    return out;
  };

  return {
    cfg, maze, start, exit, solution, doors, doorList, keys,
    gems: take(cfg.gems),
    traps: take(cfg.traps),
    oil: take(cfg.oilFlasks),
    torches: take(cfg.torches).map((t) => ({ ...t, lit: false })),
  };
}
