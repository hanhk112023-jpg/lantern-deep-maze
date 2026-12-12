// Procedural maze generation and pathfinding for Lantern Deep.
// A maze is a grid of cells; each cell knows which of its four walls stand.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

// Recursive-backtracker maze, then braid: knock out extra walls so the
// maze has loops and a wrong turn is a detour, not always a dead end.
export function generateMaze(cols, rows, rng, braidChance) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];
  const stack = [at(0, 0)];
  at(0, 0).seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cur.x + d.dx, cur.y + d.dy) }))
      .filter((o) => o.next && !o.next.seen);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur.walls[d.wall] = false;
    next.walls[d.opposite] = false;
    next.seen = true;
    stack.push(next);
  }
  for (const cell of cells) {
    if (rng() > braidChance) continue;
    const standing = DIRS.filter((d) => cell.walls[d.wall] && at(cell.x + d.dx, cell.y + d.dy));
    if (!standing.length) continue;
    const d = standing[Math.floor(rng() * standing.length)];
    cell.walls[d.wall] = false;
    at(cell.x + d.dx, cell.y + d.dy).walls[d.opposite] = false;
  }
  return { cols, rows, cells, at };
}

// Breadth-first distances from one cell, honouring locked doors.
// doors: Map from "x,y>nx,ny" (both directions stored) to door objects.
export function distancesFrom(maze, sx, sy, doors) {
  const dist = new Map();
  const queue = [[sx, sy]];
  dist.set(sx + ',' + sy, 0);
  while (queue.length) {
    const [x, y] = queue.shift();
    const cell = maze.at(x, y);
    for (const d of DIRS) {
      if (cell.walls[d.wall]) continue;
      const nx = x + d.dx, ny = y + d.dy;
      const key = nx + ',' + ny;
      if (dist.has(key)) continue;
      const door = doors && doors.get(x + ',' + y + '>' + nx + ',' + ny);
      if (door && door.locked) continue;
      dist.set(key, dist.get(x + ',' + y) + 1);
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// A* path between two cells; returns a list of {x, y} cell centres or null.
export function findPath(maze, sx, sy, tx, ty, doors) {
  const open = [{ x: sx, y: sy, g: 0, f: 0, parent: null }];
  const best = new Map([[sx + ',' + sy, 0]]);
  const heuristic = (x, y) => Math.abs(x - tx) + Math.abs(y - ty);
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur.x === tx && cur.y === ty) {
      const path = [];
      for (let n = cur; n; n = n.parent) path.unshift({ x: n.x, y: n.y });
      return path;
    }
    const cell = maze.at(cur.x, cur.y);
    for (const d of DIRS) {
      if (cell.walls[d.wall]) continue;
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      const door = doors && doors.get(cur.x + ',' + cur.y + '>' + nx + ',' + ny);
      if (door && door.locked) continue;
      const g = cur.g + 1;
      const key = nx + ',' + ny;
      if (best.has(key) && best.get(key) <= g) continue;
      best.set(key, g);
      open.push({ x: nx, y: ny, g, f: g + heuristic(nx, ny), parent: cur });
    }
  }
  return null;
}
