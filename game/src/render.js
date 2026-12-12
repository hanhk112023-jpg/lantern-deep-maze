// All drawing: the lantern-lit maze, the filling map, the HUD and the
// title / win panels. Palette: drowned teal stone, amber lantern light,
// and one bright green-gold exit that is always findable.

export const VIEW = { x: 24, y: 88, w: 880, h: 688 };
export const PANEL = { x: 928, y: 88, w: 328, h: 688 };
export const CELL = 46;

const COLOURS = {
  bg: '#04141a',
  floorA: '#0d2b33',
  floorB: '#0a232b',
  wall: '#1d4a55',
  wallTop: '#2b6a77',
  water: 'rgba(64, 160, 190, 0.20)',
  exit: '#7dff9a',
  gold: '#ffc857',
  bronze: '#e08a3c',
  gem: '#5ee7ff',
  trap: '#ff5d5d',
  chalk: '#f4f1de',
  text: '#e8f4f1',
  dim: '#8fb8b2',
};

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const tenth = Math.floor((seconds % 1) * 10);
  return m + ':' + String(s).padStart(2, '0') + '.' + tenth;
}

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
  }

  worldToScreen(game, wx, wy) {
    return {
      x: VIEW.x + VIEW.w / 2 + (wx - game.player.x) * CELL + game.shake.x,
      y: VIEW.y + VIEW.h / 2 + (wy - game.player.y) * CELL + game.shake.y,
    };
  }

  drawGame(game) {
    const ctx = this.ctx;
    ctx.fillStyle = COLOURS.bg;
    ctx.fillRect(0, 0, 1280, 800);
    this.drawMaze(game);
    this.drawSidePanel(game);
    this.drawHud(game);
    if (game.state === 'title') this.drawTitle(game);
    if (game.state === 'won') this.drawWin(game);
    if (game.state === 'paused') this.drawPaused(game);
    if (game.toast && game.toast.until > game.now) this.drawToast(game);
  }

  drawMaze(game) {
    const ctx = this.ctx;
    const { maze } = game.level;
    ctx.save();
    ctx.beginPath();
    ctx.rect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    ctx.clip();
    ctx.fillStyle = '#06202a';
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);

    const minCx = Math.max(0, Math.floor(game.player.x - VIEW.w / CELL / 2) - 1);
    const maxCx = Math.min(maze.cols - 1, Math.ceil(game.player.x + VIEW.w / CELL / 2) + 1);
    const minCy = Math.max(0, Math.floor(game.player.y - VIEW.h / CELL / 2) - 1);
    const maxCy = Math.min(maze.rows - 1, Math.ceil(game.player.y + VIEW.h / CELL / 2) + 1);

    // Floors, puddles and chalk marks.
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const p = this.worldToScreen(game, cx, cy);
        ctx.fillStyle = (cx + cy) % 2 ? COLOURS.floorA : COLOURS.floorB;
        ctx.fillRect(p.x, p.y, CELL, CELL);
        if (hash(cx, cy) > 0.78) {
          ctx.fillStyle = COLOURS.water;
          ctx.beginPath();
          ctx.ellipse(p.x + CELL / 2, p.y + CELL / 2, CELL * 0.34, CELL * 0.2, hash(cy, cx), 0, Math.PI * 2);
          ctx.fill();
        }
        if (game.chalk.has(cx + ',' + cy)) {
          ctx.strokeStyle = COLOURS.chalk;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(p.x + 14, p.y + 14);
          ctx.lineTo(p.x + CELL - 14, p.y + CELL - 14);
          ctx.moveTo(p.x + CELL - 14, p.y + 14);
          ctx.lineTo(p.x + 14, p.y + CELL - 14);
          ctx.stroke();
        }
      }
    }

    this.drawItems(game);
    this.drawExit(game);
    this.drawPath(game);

    // Walls: thick rounded stone with a lit top edge.
    ctx.lineCap = 'round';
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const cell = maze.at(cx, cy);
        const p = this.worldToScreen(game, cx, cy);
        const segs = [];
        if (cell.walls.n) segs.push([p.x, p.y, p.x + CELL, p.y]);
        if (cell.walls.w) segs.push([p.x, p.y, p.x, p.y + CELL]);
        if (cy === maze.rows - 1 && cell.walls.s) segs.push([p.x, p.y + CELL, p.x + CELL, p.y + CELL]);
        if (cx === maze.cols - 1 && cell.walls.e) segs.push([p.x + CELL, p.y, p.x + CELL, p.y + CELL]);
        for (const [x1, y1, x2, y2] of segs) {
          ctx.strokeStyle = COLOURS.wall;
          ctx.lineWidth = 11;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.strokeStyle = COLOURS.wallTop;
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(x1, y1 - 2); ctx.lineTo(x2, y2 - 2); ctx.stroke();
        }
      }
    }
    this.drawDoors(game);
    game.particles.draw(ctx);
    this.drawPlayer(game);
    this.drawLanternDark(game);
    ctx.restore();

    ctx.strokeStyle = '#1d4a55';
    ctx.lineWidth = 2;
    ctx.strokeRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  }

  drawItems(game) {
    const ctx = this.ctx;
    const bob = Math.sin(game.now * 3) * 3;
    const centre = (item) => this.worldToScreen(game, item.x + 0.5, item.y + 0.5);
    for (const gem of game.level.gems) {
      if (gem.taken) continue;
      const p = centre(gem);
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = COLOURS.gem;
      ctx.shadowColor = COLOURS.gem;
      ctx.shadowBlur = 14;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
    }
    for (const key of game.level.keys) {
      if (key.taken) continue;
      const p = centre(key);
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.strokeStyle = COLOURS.gold;
      ctx.lineWidth = 4;
      ctx.shadowColor = COLOURS.gold;
      ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(-6, 0, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1, 0); ctx.lineTo(16, 0);
      ctx.moveTo(11, 0); ctx.lineTo(11, 7);
      ctx.moveTo(16, 0); ctx.lineTo(16, 8);
      ctx.stroke();
      ctx.restore();
    }
    for (const flask of game.level.oil) {
      if (flask.taken) continue;
      const p = centre(flask);
      ctx.save();
      ctx.translate(p.x, p.y + bob * 0.6);
      ctx.fillStyle = '#ffb347';
      ctx.shadowColor = '#ffb347';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.quadraticCurveTo(9, 2, 6, 10);
      ctx.quadraticCurveTo(0, 15, -6, 10);
      ctx.quadraticCurveTo(-9, 2, 0, -13);
      ctx.fill();
      ctx.restore();
    }
    for (const torch of game.level.torches) {
      const p = centre(torch);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(-2, -2, 4, 14);
      if (torch.lit) {
        const flicker = 1 + Math.sin(game.now * 11 + torch.x) * 0.15;
        ctx.fillStyle = '#ffb347';
        ctx.shadowColor = '#ff8c42';
        ctx.shadowBlur = 26;
        ctx.beginPath();
        ctx.ellipse(0, -9, 6 * flicker, 10 * flicker, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const trap of game.level.traps) {
      const p = this.worldToScreen(game, trap.x, trap.y);
      ctx.fillStyle = 'rgba(255,93,93,0.13)';
      ctx.fillRect(p.x + 3, p.y + 3, CELL - 6, CELL - 6);
      ctx.fillStyle = trap.sprung ? '#7a3b3b' : COLOURS.trap;
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          const sx = p.x + 10 + i * 13, sy = p.y + CELL - 8 - j * 4;
          ctx.beginPath();
          ctx.moveTo(sx - 4, sy);
          ctx.lineTo(sx, sy - (trap.sprung ? 5 : 13));
          ctx.lineTo(sx + 4, sy);
          ctx.fill();
        }
      }
    }
  }

  drawExit(game) {
    const ctx = this.ctx;
    const e = game.level.exit;
    const p = this.worldToScreen(game, e.x + 0.5, e.y + 0.5);
    const pulse = 1 + Math.sin(game.now * 4) * 0.12;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.shadowColor = COLOURS.exit;
    ctx.shadowBlur = 34;
    ctx.strokeStyle = COLOURS.exit;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 17 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(125,255,154,0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 17 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLOURS.exit;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', 0, -26);
    ctx.restore();
  }

  drawDoors(game) {
    const ctx = this.ctx;
    for (const door of game.level.doorList) {
      const a = this.worldToScreen(game, door.ax + 0.5, door.ay + 0.5);
      const b = this.worldToScreen(game, door.bx + 0.5, door.by + 0.5);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const vertical = door.ax !== door.bx;
      ctx.save();
      ctx.translate(mx, my);
      if (!vertical) ctx.rotate(Math.PI / 2);
      if (door.locked) {
        ctx.fillStyle = '#5a3a1e';
        ctx.fillRect(-6, -CELL / 2 + 2, 12, CELL - 4);
        ctx.fillStyle = COLOURS.bronze;
        for (let i = -1; i <= 1; i++) ctx.fillRect(-6, i * 14 - 2, 12, 4);
        ctx.fillStyle = COLOURS.gold;
        ctx.shadowColor = COLOURS.gold;
        ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#5a3a1e';
        ctx.beginPath(); ctx.arc(0, -1, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(-1.4, 0, 2.8, 5);
      } else {
        ctx.fillStyle = 'rgba(90,58,30,0.55)';
        ctx.fillRect(-6, -CELL / 2 + 2, 5, CELL - 4);
      }
      ctx.restore();
    }
  }

  drawPath(game) {
    if (!game.path || !game.path.length) return;
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,200,87,0.75)';
    for (const cell of game.path) {
      const p = this.worldToScreen(game, cell.x + 0.5, cell.y + 0.5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPlayer(game) {
    const ctx = this.ctx;
    const p = this.worldToScreen(game, game.player.x, game.player.y);
    const bob = game.player.moving ? Math.abs(Math.sin(game.now * 12)) * 3 : 0;
    ctx.save();
    ctx.translate(p.x, p.y - bob);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 15 + bob, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.quadraticCurveTo(15, -6, 12, 14);
    ctx.quadraticCurveTo(0, 19, -12, 14);
    ctx.quadraticCurveTo(-15, -6, 0, -16);
    ctx.fill();
    // Hood and face
    ctx.fillStyle = '#f2c094';
    ctx.beginPath(); ctx.arc(0, -8, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b23c17';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, -9, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
    ctx.fillStyle = '#20303a';
    const look = game.player.facing;
    ctx.beginPath(); ctx.arc(look.x * 3 - 3, -8 + look.y * 2, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(look.x * 3 + 3, -8 + look.y * 2, 1.7, 0, Math.PI * 2); ctx.fill();
    // Lantern in hand
    const lx = 15 + look.x * 4, ly = 4 + Math.sin(game.now * 5) * 1.6;
    ctx.strokeStyle = '#8a6a3b';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, 2); ctx.lineTo(lx, ly - 6); ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.shadowColor = '#ffb347';
    ctx.shadowBlur = 24;
    ctx.fillRect(lx - 5, ly - 6, 10, 13);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#8a6a3b';
    ctx.strokeRect(lx - 5, ly - 6, 10, 13);
    ctx.restore();
  }

  // Darkness with a lantern hole; lit torches punch smaller holes.
  drawLanternDark(game) {
    const ctx = this.ctx;
    const p = this.worldToScreen(game, game.player.x, game.player.y);
    const radius = game.lanternRadius * CELL;
    const grad = ctx.createRadialGradient(p.x, p.y, radius * 0.25, p.x, p.y, radius);
    grad.addColorStop(0, 'rgba(2,10,14,0)');
    grad.addColorStop(0.65, 'rgba(2,10,14,0.22)');
    grad.addColorStop(1, 'rgba(2,10,14,0.66)');
    ctx.fillStyle = grad;
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const torch of game.level.torches) {
      if (!torch.lit) continue;
      const t = this.worldToScreen(game, torch.x + 0.5, torch.y + 0.5);
      const g = ctx.createRadialGradient(t.x, t.y, 4, t.x, t.y, CELL * 2.2);
      g.addColorStop(0, 'rgba(255,160,60,0.30)');
      g.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(t.x - CELL * 2.2, t.y - CELL * 2.2, CELL * 4.4, CELL * 4.4);
    }
    ctx.restore();
    if (game.compassUntil > game.now) {
      const e = game.level.exit;
      const angle = Math.atan2(e.y + 0.5 - game.player.y, e.x + 0.5 - game.player.x);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.fillStyle = COLOURS.exit;
      ctx.shadowColor = COLOURS.exit;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(64, 0); ctx.lineTo(40, -11); ctx.lineTo(46, 0); ctx.lineTo(40, 11);
      ctx.fill();
      ctx.restore();
    }
  }

  drawHud(game) {
    const ctx = this.ctx;
    ctx.fillStyle = '#07222c';
    ctx.fillRect(0, 0, 1280, 72);
    ctx.strokeStyle = '#1d4a55';
    ctx.beginPath(); ctx.moveTo(0, 72); ctx.lineTo(1280, 72); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = COLOURS.gold;
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('LANTERN DEEP', 24, 34);
    ctx.fillStyle = COLOURS.dim;
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Depth ' + game.depth + ' — find the green exit', 24, 57);

    const stat = (x, label, value, colour) => {
      ctx.fillStyle = COLOURS.dim;
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(label, x, 26);
      ctx.fillStyle = colour || COLOURS.text;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText(value, x, 56);
    };
    stat(360, 'TIME', formatTime(game.elapsed), game.elapsed > game.level.cfg.parSeconds ? '#ffb347' : COLOURS.text);
    stat(520, 'STEPS', String(game.steps));
    stat(640, 'KEYS', game.keysHeld + ' / ' + game.level.keys.length, COLOURS.gold);
    stat(760, 'GEMS', game.gemsGot + ' / ' + game.level.gems.length, COLOURS.gem);
    stat(880, 'MAP', Math.round(game.exploredRatio * 100) + '%');
    stat(990, 'COMPASS (Q)', String(game.compassCharges), COLOURS.exit);
    // Lantern oil bar
    ctx.fillStyle = COLOURS.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('LANTERN OIL', 1120, 26);
    ctx.fillStyle = '#12333d';
    ctx.fillRect(1120, 34, 136, 14);
    ctx.fillStyle = game.oil < 0.25 ? '#ff5d5d' : '#ffb347';
    ctx.fillRect(1120, 34, 136 * Math.max(0, Math.min(1, game.oil)), 14);
  }

  drawSidePanel(game) {
    const ctx = this.ctx;
    ctx.fillStyle = '#07222c';
    ctx.fillRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    ctx.strokeStyle = '#1d4a55';
    ctx.strokeRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h);
    ctx.fillStyle = COLOURS.text;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('MAP — fills as you explore', PANEL.x + 16, PANEL.y + 30);
    this.drawMinimap(game);

    const lines = [
      ['Goal', 'Reach the green EXIT portal'],
      ['Keys', 'Bronze keys open locked doors'],
      ['Oil', 'Lantern shrinks as oil burns'],
      ['Spikes', 'Cost +3s and throw you back'],
      ['Torches', 'Walk close to light them'],
    ];
    let y = PANEL.y + 414;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = COLOURS.gold;
    ctx.fillText('HOW IT WORKS', PANEL.x + 16, y);
    y += 8;
    for (const [name, desc] of lines) {
      y += 24;
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillStyle = COLOURS.text;
      ctx.fillText(name, PANEL.x + 16, y);
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillStyle = COLOURS.dim;
      ctx.fillText(desc, PANEL.x + 92, y);
    }
    y += 42;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = COLOURS.gold;
    ctx.fillText('CONTROLS', PANEL.x + 16, y);
    const controls = [
      'WASD / arrows — move    Shift — sprint',
      'Click a corridor — pathfind there',
      'Space — chalk mark    Q — compass',
      'P — pause    M — mute    R — restart',
    ];
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = COLOURS.dim;
    for (const line of controls) { y += 24; ctx.fillText(line, PANEL.x + 16, y); }
  }

  drawMinimap(game) {
    const ctx = this.ctx;
    const { maze } = game.level;
    const boxX = PANEL.x + 16, boxY = PANEL.y + 44, boxW = PANEL.w - 32, boxH = 330;
    const cell = Math.min(boxW / maze.cols, boxH / maze.rows);
    const ox = boxX + (boxW - cell * maze.cols) / 2;
    const oy = boxY + (boxH - cell * maze.rows) / 2;
    ctx.fillStyle = '#04141a';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    for (let cy = 0; cy < maze.rows; cy++) {
      for (let cx = 0; cx < maze.cols; cx++) {
        if (!game.explored.has(cx + ',' + cy)) continue;
        const c = maze.at(cx, cy);
        const px = ox + cx * cell, py = oy + cy * cell;
        ctx.fillStyle = '#17505e';
        ctx.fillRect(px, py, cell, cell);
        ctx.strokeStyle = '#0a2e38';
        ctx.lineWidth = Math.max(1, cell * 0.16);
        ctx.beginPath();
        if (c.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (c.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
        if (c.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        if (c.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
        ctx.stroke();
        if (game.chalk.has(cx + ',' + cy)) {
          ctx.fillStyle = COLOURS.chalk;
          ctx.fillRect(px + cell / 2 - 1.5, py + cell / 2 - 1.5, 3, 3);
        }
      }
    }
    const dot = (x, y, colour, r) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const key of game.level.keys) {
      if (!key.taken && game.explored.has(key.x + ',' + key.y)) dot(key.x, key.y, COLOURS.gold, 3.4);
    }
    for (const torch of game.level.torches) {
      if (torch.lit) dot(torch.x, torch.y, '#ffb347', 2.6);
    }
    const e = game.level.exit;
    if (game.explored.has(e.x + ',' + e.y) || game.compassUntil > game.now) {
      dot(e.x, e.y, COLOURS.exit, 5);
      ctx.strokeStyle = COLOURS.exit;
      ctx.beginPath();
      ctx.arc(ox + (e.x + 0.5) * cell, oy + (e.y + 0.5) * cell, 8 + Math.sin(game.now * 4) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    dot(game.player.x - 0.5, game.player.y - 0.5, '#ffffff', 4);
    ctx.strokeStyle = '#1d4a55';
    ctx.strokeRect(boxX, boxY, boxW, boxH);
  }

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,20,26,0.88)';
    ctx.fillRect(0, 0, 1280, 800);
    ctx.fillStyle = '#07222c';
    ctx.strokeStyle = COLOURS.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.fill();
    ctx.stroke();
  }

  drawTitle(game) {
    const ctx = this.ctx;
    this.panel(300, 130, 680, 540);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLOURS.gold;
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText('LANTERN DEEP', 640, 228);
    ctx.fillStyle = COLOURS.dim;
    ctx.font = '20px Georgia, serif';
    ctx.fillText('escape the drowned maze, one depth at a time', 640, 264);
    ctx.fillStyle = COLOURS.text;
    ctx.font = '18px system-ui, sans-serif';
    const lines = [
      'Your lantern is burning down. Reach the green EXIT',
      'before the dark closes in — grab bronze keys for the',
      'locked doors, chalk your dead ends, light the torches,',
      'and watch the map fill in as you explore.',
      '',
      'WASD / arrows move · Shift sprint · Click to pathfind',
      'Space chalk · Q compass · P pause · M mute',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 640, 322 + i * 30));
    ctx.fillStyle = COLOURS.exit;
    ctx.font = 'bold 26px system-ui, sans-serif';
    const blink = Math.sin(game.now * 4) > -0.85;
    if (blink) ctx.fillText('Press ENTER or click to descend', 640, 606);
    if (game.bestDepth > 1) {
      ctx.fillStyle = COLOURS.dim;
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText('Deepest escape so far: depth ' + game.bestDepth, 640, 640);
    }
  }

  drawWin(game) {
    const ctx = this.ctx;
    this.panel(360, 170, 560, 460);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLOURS.exit;
    ctx.font = 'bold 48px Georgia, serif';
    ctx.fillText('DEPTH ' + game.depth + ' ESCAPED', 640, 252);
    const stars = game.lastStars;
    ctx.font = '44px system-ui, sans-serif';
    ctx.fillStyle = COLOURS.gold;
    ctx.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), 640, 312);
    ctx.fillStyle = COLOURS.text;
    ctx.font = '21px system-ui, sans-serif';
    const rows = [
      'Time  ' + formatTime(game.elapsed) + '   (par ' + formatTime(game.level.cfg.parSeconds) + ')',
      'Steps  ' + game.steps + '      Map explored  ' + Math.round(game.exploredRatio * 100) + '%',
      'Gems  ' + game.gemsGot + ' / ' + game.level.gems.length + '      Score  ' + game.score,
    ];
    rows.forEach((row, i) => ctx.fillText(row, 640, 372 + i * 40));
    ctx.fillStyle = COLOURS.exit;
    ctx.font = 'bold 25px system-ui, sans-serif';
    if (Math.sin(game.now * 4) > -0.85) {
      ctx.fillText('ENTER — descend to depth ' + (game.depth + 1), 640, 552);
    }
  }

  drawPaused(game) {
    const ctx = this.ctx;
    this.panel(460, 300, 360, 200);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLOURS.text;
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText('PAUSED', 640, 388);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = COLOURS.dim;
    ctx.fillText('P or ENTER to keep going', 640, 436);
  }

  drawToast(game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (game.toast.until - game.now) * 2);
    ctx.fillStyle = 'rgba(7,34,44,0.92)';
    ctx.strokeStyle = COLOURS.gold;
    ctx.font = 'bold 19px system-ui, sans-serif';
    const w = ctx.measureText(game.toast.text).width + 64;
    ctx.beginPath();
    ctx.roundRect(640 - w / 2, 716, w, 44, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLOURS.text;
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.toast.text, 640, 744);
    ctx.restore();
  }
}
