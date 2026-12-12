// Lantern Deep — boot, game state, movement with wall collision, pickups,
// traps, doors, the lantern oil clock, and the shot modes used for the
// entry screenshots (?shot=cover|deep|title|win&seed=N).

import { buildLevel } from './levels.js';
import { findPath } from './maze.js';
import { Renderer, VIEW, CELL } from './render.js';
import { Input } from './input.js';
import { Particles } from './particles.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const renderer = new Renderer(ctx);
const input = new Input(canvas);
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const baseSeed = Number(params.get('seed') || 7);

const game = {
  state: 'title',
  depth: 1,
  bestDepth: 1,
  level: null,
  player: { x: 0.5, y: 0.5, facing: { x: 1, y: 0 }, moving: false },
  path: [],
  explored: new Set(),
  chalk: new Set(),
  elapsed: 0,
  steps: 0,
  lastCell: '',
  keysHeld: 0,
  gemsGot: 0,
  oil: 1,
  lanternRadius: 5.2,
  compassCharges: 3,
  compassUntil: 0,
  score: 0,
  lastStars: 0,
  shake: { x: 0, y: 0 },
  shakeTime: 0,
  toast: null,
  now: 0,
  particles: new Particles(),
  stepSoundAt: 0,
  trapCooldown: 0,
};

try {
  game.bestDepth = Number(localStorage.getItem('lantern-deep-best') || 1);
} catch { /* hosted pages may block storage; the game still runs */ }

function toast(text) {
  game.toast = { text, until: game.now + 2.4 };
}

function startDepth(depth, seed) {
  game.depth = depth;
  game.level = buildLevel(depth, seed);
  game.player.x = game.level.start.x + 0.5;
  game.player.y = game.level.start.y + 0.5;
  game.player.facing = { x: 1, y: 0 };
  game.path = [];
  game.explored = new Set();
  game.chalk = new Set();
  game.elapsed = 0;
  game.steps = 0;
  game.lastCell = '';
  game.keysHeld = 0;
  game.gemsGot = 0;
  game.oil = 1;
  game.compassCharges = game.level.cfg.compassCharges;
  game.compassUntil = 0;
  game.trapCooldown = 0;
  markExplored();
}

function markExplored() {
  const px = Math.floor(game.player.x), py = Math.floor(game.player.y);
  const radius = 2;
  for (let y = py - radius; y <= py + radius; y++) {
    for (let x = px - radius; x <= px + radius; x++) {
      if (game.level.maze.at(x, y)) game.explored.add(x + ',' + y);
    }
  }
  for (const torch of game.level.torches) {
    if (torch.lit) {
      for (let y = torch.y - 2; y <= torch.y + 2; y++) {
        for (let x = torch.x - 2; x <= torch.x + 2; x++) {
          if (game.level.maze.at(x, y)) game.explored.add(x + ',' + y);
        }
      }
    }
  }
  const total = game.level.maze.cols * game.level.maze.rows;
  game.exploredRatio = game.explored.size / total;
}

// Can the player centre stand at (x, y)? Walls are line segments on cell
// edges; keep a body radius away from every standing wall nearby, and
// treat a locked door's edge as a wall until it opens.
function canStand(x, y) {
  const r = 0.30;
  const { maze } = game.level;
  const cx = Math.floor(x), cy = Math.floor(y);
  for (let gy = cy - 1; gy <= cy + 1; gy++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      const cell = maze.at(gx, gy);
      if (!cell) {
        if (x < r || y < r || x > maze.cols - r || y > maze.rows - r) return false;
        continue;
      }
      const edges = [];
      if (cell.walls.n) edges.push([gx, gy, gx + 1, gy]);
      if (cell.walls.s) edges.push([gx, gy + 1, gx + 1, gy + 1]);
      if (cell.walls.w) edges.push([gx, gy, gx, gy + 1]);
      if (cell.walls.e) edges.push([gx + 1, gy, gx + 1, gy + 1]);
      for (const [x1, y1, x2, y2] of edges) {
        const dx = x2 - x1, dy = y2 - y1;
        const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
        const px = x1 + t * dx, py = y1 + t * dy;
        if (Math.hypot(x - px, y - py) < r) return false;
      }
    }
  }
  for (const door of game.level.doorList) {
    if (!door.locked) continue;
    const mx = (door.ax + door.bx) / 2 + 0.5;
    const my = (door.ay + door.by) / 2 + 0.5;
    const vertical = door.ax !== door.bx;
    const along = vertical ? Math.abs(y - my) : Math.abs(x - mx);
    const across = vertical ? Math.abs(x - mx) : Math.abs(y - my);
    if (along < 0.5 && across < r) return false;
  }
  return true;
}

function tryMove(dx, dy) {
  const p = game.player;
  let moved = false;
  if (dx !== 0 && canStand(p.x + dx, p.y)) { p.x += dx; moved = true; }
  if (dy !== 0 && canStand(p.x, p.y + dy)) { p.y += dy; moved = true; }
  return moved;
}

function cellOfPlayer() {
  return { x: Math.floor(game.player.x), y: Math.floor(game.player.y) };
}

function screenToCell(sx, sy) {
  const wx = game.player.x + (sx - VIEW.x - VIEW.w / 2) / CELL;
  const wy = game.player.y + (sy - VIEW.y - VIEW.h / 2) / CELL;
  return { x: Math.floor(wx), y: Math.floor(wy) };
}

function updatePlaying(dt) {
  game.elapsed += dt;
  game.oil = Math.max(0.08, game.oil - dt / 150);
  game.lanternRadius = 3.6 + game.oil * 3.6;
  game.trapCooldown = Math.max(0, game.trapCooldown - dt);
  if (game.shakeTime > 0) {
    game.shakeTime -= dt;
    game.shake.x = (Math.random() - 0.5) * 14 * game.shakeTime * 4;
    game.shake.y = (Math.random() - 0.5) * 14 * game.shakeTime * 4;
  } else {
    game.shake.x = 0; game.shake.y = 0;
  }

  const move = input.moveVector();
  const click = input.consumeClick();
  if (click && click.x >= VIEW.x && click.x <= VIEW.x + VIEW.w && click.y >= VIEW.y && click.y <= VIEW.y + VIEW.h) {
    const target = screenToCell(click.x, click.y);
    const here = cellOfPlayer();
    const path = findPath(game.level.maze, here.x, here.y, target.x, target.y, game.level.doors);
    if (path && path.length > 1) {
      game.path = path.slice(1);
      toast('Path marked — follow the amber dots');
    } else {
      toast('No open route there (locked door?)');
      sfx.locked();
    }
  }
  if (move.active) game.path = [];

  const speed = (input.sprinting ? 5.4 : 3.6) * dt;
  let vx = 0, vy = 0;
  if (move.active) {
    vx = move.x * speed;
    vy = move.y * speed;
    game.player.facing = { x: move.x, y: move.y };
  } else if (game.path.length) {
    const target = game.path[0];
    const tx = target.x + 0.5, ty = target.y + 0.5;
    const dx = tx - game.player.x, dy = ty - game.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.08) {
      game.path.shift();
    } else {
      vx = (dx / dist) * Math.min(speed, dist);
      vy = (dy / dist) * Math.min(speed, dist);
      game.player.facing = { x: dx / dist, y: dy / dist };
    }
  }
  const wasMoving = game.player.moving;
  game.player.moving = (vx !== 0 || vy !== 0) && tryMove(vx, vy);
  if ((vx !== 0 || vy !== 0) && !game.player.moving && wasMoving) sfx.bump();
  if (game.player.moving) {
    game.particles.trail(
      VIEW.x + VIEW.w / 2, VIEW.y + VIEW.h / 2, 'rgba(255,183,71,0.8)');
    if (game.now > game.stepSoundAt) {
      sfx.step();
      game.stepSoundAt = game.now + (input.sprinting ? 0.22 : 0.34);
    }
  }

  const cell = cellOfPlayer();
  const cellKey = cell.x + ',' + cell.y;
  if (cellKey !== game.lastCell) {
    if (game.lastCell) game.steps++;
    game.lastCell = cellKey;
    markExplored();
  }

  if (input.consumePressed(' ')) {
    if (game.chalk.has(cellKey)) game.chalk.delete(cellKey);
    else { game.chalk.add(cellKey); sfx.chalk(); toast('Chalk mark — dead ends stay marked'); }
  }
  if (input.consumePressed('q')) {
    if (game.compassCharges > 0) {
      game.compassCharges--;
      game.compassUntil = game.now + 3;
      sfx.compass();
      toast('The compass needle points to the exit');
    } else {
      toast('Compass spent — trust the map');
      sfx.locked();
    }
  }
  if (input.consumePressed('r')) {
    startDepth(game.depth, baseSeed + game.depth * 131 + Math.floor(game.now));
    toast('Depth ' + game.depth + ' reshaped — try again');
  }

  checkPickups(cell);
  checkDoors();
  checkTraps(cell);
  checkTorches();

  const e = game.level.exit;
  if (cell.x === e.x && cell.y === e.y) winDepth();
}

function burstAtCell(cell, colour, count = 22) {
  const p = renderer.worldToScreen(game, cell.x + 0.5, cell.y + 0.5);
  game.particles.burst(p.x, p.y, count, colour);
}

function checkPickups(cell) {
  for (const gem of game.level.gems) {
    if (!gem.taken && gem.x === cell.x && gem.y === cell.y) {
      gem.taken = true;
      game.gemsGot++;
      sfx.gem();
      burstAtCell(cell, '#5ee7ff');
      toast('Gem ' + game.gemsGot + ' of ' + game.level.gems.length);
    }
  }
  for (const key of game.level.keys) {
    if (!key.taken && key.x === cell.x && key.y === cell.y) {
      key.taken = true;
      game.keysHeld++;
      sfx.key();
      burstAtCell(cell, '#ffc857', 30);
      toast('Bronze key! Walk into a locked door to open it');
    }
  }
  for (const flask of game.level.oil) {
    if (!flask.taken && flask.x === cell.x && flask.y === cell.y) {
      flask.taken = true;
      game.oil = Math.min(1, game.oil + 0.45);
      sfx.oil();
      burstAtCell(cell, '#ffb347');
      toast('Lantern oil — the light pushes back');
    }
  }
}

function checkDoors() {
  for (const door of game.level.doorList) {
    if (!door.locked) continue;
    const mx = (door.ax + door.bx) / 2 + 0.5;
    const my = (door.ay + door.by) / 2 + 0.5;
    if (Math.hypot(game.player.x - mx, game.player.y - my) > 0.85) continue;
    if (game.keysHeld > 0) {
      door.locked = false;
      game.keysHeld--;
      sfx.door();
      game.shakeTime = 0.25;
      burstAtCell({ x: Math.floor(mx), y: Math.floor(my) }, '#e08a3c', 26);
      toast('The bronze door grinds open');
    } else if (!door.warnedAt || game.now - door.warnedAt > 3) {
      door.warnedAt = game.now;
      sfx.locked();
      toast('Locked. A bronze key glints somewhere behind you');
    }
  }
}

function checkTraps(cell) {
  if (game.trapCooldown > 0) return;
  for (const trap of game.level.traps) {
    if (trap.x !== cell.x || trap.y !== cell.y) continue;
    trap.sprung = true;
    game.trapCooldown = 1.2;
    game.elapsed += 3;
    game.shakeTime = 0.45;
    sfx.trap();
    burstAtCell(cell, '#ff5d5d', 26);
    const back = {
      x: game.player.x - game.player.facing.x * 0.8,
      y: game.player.y - game.player.facing.y * 0.8,
    };
    if (canStand(back.x, back.y)) { game.player.x = back.x; game.player.y = back.y; }
    game.path = [];
    toast('Spikes! +3 seconds and thrown back');
  }
}

function checkTorches() {
  for (const torch of game.level.torches) {
    if (torch.lit) continue;
    if (Math.hypot(game.player.x - (torch.x + 0.5), game.player.y - (torch.y + 0.5)) < 1.1) {
      torch.lit = true;
      sfx.torch();
      burstAtCell(torch, '#ffb347', 18);
      markExplored();
      toast('Torch lit — this corner stays on your map');
    }
  }
}

function winDepth() {
  const par = game.level.cfg.parSeconds;
  const timeBonus = Math.max(0, Math.round((par - game.elapsed) * 4));
  game.score += 500 + timeBonus + game.gemsGot * 120 + Math.round(game.exploredRatio * 300);
  game.lastStars = game.elapsed <= par ? 3 : game.elapsed <= par * 1.6 ? 2 : 1;
  game.state = 'won';
  sfx.win();
  const p = renderer.worldToScreen(game, game.player.x, game.player.y);
  game.particles.burst(p.x, p.y, 90, '#7dff9a', 160, 1.2, 4);
  game.particles.burst(p.x, p.y, 60, '#ffc857', 120, 1.1, 3.4);
  if (game.depth >= game.bestDepth) {
    game.bestDepth = game.depth + 1;
    try { localStorage.setItem('lantern-deep-best', String(game.bestDepth)); } catch { /* ignore */ }
  }
}

// Deterministic demo states for the entry screenshots: real renders of
// this same code, with the run pre-played along the solution route.
function setupShot() {
  if (shot === 'title') {
    startDepth(3, baseSeed);
    autoExplore(0.45);
    game.state = 'title';
  } else if (shot === 'deep') {
    startDepth(5, baseSeed);
    autoExplore(0.62);
    game.state = 'playing';
    game.elapsed = 96.4;
    game.steps = 118;
    game.oil = 0.55;
    game.lanternRadius = 3.6 + game.oil * 3.6;
    toast('Bronze key! Walk into a locked door to open it');
  } else if (shot === 'win') {
    startDepth(4, baseSeed);
    autoExplore(1);
    game.elapsed = 132.7;
    game.steps = 164;
    game.gemsGot = Math.min(5, game.level.gems.length);
    winDepth();
  } else {
    startDepth(3, baseSeed);
    autoExplore(0.5);
    game.state = 'playing';
    game.elapsed = 58.2;
    game.steps = 74;
    game.oil = 0.78;
    game.lanternRadius = 3.6 + game.oil * 3.6;
    game.compassUntil = game.now + 999;
  }
}

function autoExplore(fraction) {
  const solution = game.level.solution;
  const upto = Math.max(1, Math.floor(solution.length * fraction));
  for (let i = 0; i < upto; i++) {
    game.player.x = solution[i].x + 0.5;
    game.player.y = solution[i].y + 0.5;
    markExplored();
  }
  const here = solution[upto - 1];
  const next = solution[Math.min(upto, solution.length - 1)];
  game.player.facing = { x: Math.sign(next.x - here.x) || 1, y: Math.sign(next.y - here.y) };
  game.path = solution.slice(upto, upto + 7);
  for (const torch of game.level.torches) {
    if (game.explored.has(torch.x + ',' + torch.y)) torch.lit = true;
  }
  markExplored();
  const firstKey = game.level.keys.find((k) => !k.taken);
  if (firstKey && fraction > 0.4) { firstKey.taken = true; game.keysHeld = 1; }
  let gems = 0;
  for (const gem of game.level.gems) {
    if (game.explored.has(gem.x + ',' + gem.y) && gems < 3) { gem.taken = true; gems++; }
  }
  game.gemsGot = gems;
}

startDepth(1, baseSeed);
if (shot) setupShot();

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  game.now += dt;
  game.particles.update(dt);

  if (input.consumePressed('m')) {
    setMuted(!isMuted());
    toast(isMuted() ? 'Sound off' : 'Sound on');
  }
  if (game.state === 'title') {
    if (input.consumePressed('enter') || input.consumeClick()) {
      startDepth(1, baseSeed + Math.floor(game.now * 10));
      game.state = 'playing';
      toast('Depth 1 — reach the green EXIT');
    }
  } else if (game.state === 'playing') {
    if (input.consumePressed('p') || input.consumePressed('escape')) game.state = 'paused';
    else updatePlaying(dt);
  } else if (game.state === 'paused') {
    if (input.consumePressed('p') || input.consumePressed('enter') || input.consumePressed('escape')) {
      game.state = 'playing';
    }
  } else if (game.state === 'won') {
    if (input.consumePressed('enter') || input.consumeClick()) {
      startDepth(game.depth + 1, baseSeed + game.depth * 977 + Math.floor(game.now * 10));
      game.state = 'playing';
      toast('Depth ' + game.depth + ' — bigger, darker, meaner');
    }
  }

  renderer.drawGame(game);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
