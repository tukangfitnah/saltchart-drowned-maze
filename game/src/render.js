// Saltchart rendering: the whole drowned maze on one canvas, charted cells
// bright and uncharted ones sunk in blue gloom, a lamp glow around the diver,
// and the parchment minimap that fills in as you swim. All art is drawn in
// code — no images, no fonts, no network.

import { cellIndex, hashCell } from './maze.js';

export function mazeGeometry(canvas, maze) {
  const pad = 18;
  const cell = Math.floor(Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows));
  const width = cell * maze.cols;
  const height = cell * maze.rows;
  return { cell, ox: (canvas.width - width) / 2, oy: (canvas.height - height) / 2, width, height };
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

function drawWaterBackdrop(ctx, canvas, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#0a2e3f');
  grad.addColorStop(0.55, '#07222f');
  grad.addColorStop(1, '#04141f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Drifting motes and rising bubbles, placed by a fixed hash so the water
  // never shimmers randomly between frames.
  for (let i = 0; i < 90; i += 1) {
    const hx = hashCell(i, 7, 31);
    const hy = hashCell(i, 13, 47);
    const rise = ((hy + time * 0.008 * (0.5 + hx)) % 1 + 1) % 1;
    const x = hx * canvas.width + Math.sin(time * 0.6 + i) * 4;
    const y = canvas.height - rise * canvas.height;
    ctx.beginPath();
    ctx.arc(x, y, 1 + hx * 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(160, 225, 255, 0.16)';
    ctx.fill();
  }
  // God-rays slanting down from the surface.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i += 1) {
    const x = canvas.width * (0.14 + i * 0.24) + Math.sin(time * 0.25 + i * 2) * 18;
    const ray = ctx.createLinearGradient(x, 0, x + 130, canvas.height);
    ray.addColorStop(0, 'rgba(120, 210, 235, 0.10)');
    ray.addColorStop(1, 'rgba(120, 210, 235, 0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 74, 0);
    ctx.lineTo(x + 210, canvas.height);
    ctx.lineTo(x + 40, canvas.height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawFloorAndWalls(ctx, state, geo, time) {
  const { maze } = state;
  const { cell, ox, oy } = geo;
  for (const c of maze.cells) {
    const x = ox + c.x * cell;
    const y = oy + c.y * cell;
    const charted = state.explored.has(cellIndex(maze, c.x, c.y));
    const checker = (c.x + c.y) % 2 === 0;
    if (charted) {
      ctx.fillStyle = checker ? '#17506b' : '#14465f';
    } else {
      ctx.fillStyle = checker ? '#0b2c3d' : '#0a2736';
    }
    ctx.fillRect(x, y, cell, cell);
    if (charted) {
      // Sand ripples and shell specks on charted floor.
      const h = hashCell(c.x, c.y, 5);
      ctx.fillStyle = 'rgba(240, 220, 170, 0.20)';
      ctx.beginPath();
      ctx.ellipse(x + cell * (0.25 + h * 0.5), y + cell * 0.78, cell * 0.22, cell * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      if (h > 0.82) {
        ctx.fillStyle = '#ffb7c5';
        ctx.beginPath();
        ctx.arc(x + cell * 0.72, y + cell * 0.3, cell * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Walls as coral-stone blocks: a thick rounded stroke along every closed
  // side, capped where two walls meet so corners read as solid reef.
  const wallW = Math.max(5, cell * 0.2);
  ctx.lineCap = 'round';
  for (const c of maze.cells) {
    const x = ox + c.x * cell;
    const y = oy + c.y * cell;
    const charted = state.explored.has(cellIndex(maze, c.x, c.y));
    const sides = [
      [c.walls[0], x, y, x + cell, y],
      [c.walls[1], x + cell, y, x + cell, y + cell],
      [c.walls[2], x, y + cell, x + cell, y + cell],
      [c.walls[3], x, y, x, y + cell],
    ];
    for (const [closed, x1, y1, x2, y2] of sides) {
      if (!closed) continue;
      ctx.strokeStyle = charted ? '#8a5a44' : '#274b5c';
      ctx.lineWidth = wallW;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = charted ? '#c98a5e' : '#31586b';
      ctx.lineWidth = wallW * 0.55;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    // Seaweed tufts swaying on some charted walls.
    if (charted && hashCell(c.x, c.y, 9) > 0.78 && c.walls[0]) {
      ctx.strokeStyle = 'rgba(84, 199, 140, 0.85)';
      ctx.lineWidth = 2.4;
      for (let blade = -1; blade <= 1; blade += 1) {
        const bx = x + cell * 0.5 + blade * 5;
        const sway = Math.sin(time * 1.8 + c.x + blade) * 3;
        ctx.beginPath();
        ctx.moveTo(bx, y + 2);
        ctx.quadraticCurveTo(bx + sway, y - cell * 0.22, bx + sway * 1.6, y - cell * 0.38);
        ctx.stroke();
      }
    }
  }
  // Outer reef frame.
  ctx.strokeStyle = '#c98a5e';
  ctx.lineWidth = wallW;
  roundRect(ctx, ox - wallW / 2, oy - wallW / 2, geo.width + wallW, geo.height + wallW, 14);
  ctx.stroke();
}

function cellCenter(geo, x, y) {
  return { x: geo.ox + (x + 0.5) * geo.cell, y: geo.oy + (y + 0.5) * geo.cell };
}

function drawExitGate(ctx, state, geo, time) {
  const { x, y } = cellCenter(geo, state.exit.x, state.exit.y);
  const cell = geo.cell;
  const charted = state.explored.has(cellIndex(state.maze, state.exit.x, state.exit.y));
  const pulse = 0.75 + Math.sin(time * 3) * 0.25;
  ctx.save();
  const glow = ctx.createRadialGradient(x, y, 2, x, y, cell * 1.5);
  glow.addColorStop(0, `rgba(255, 209, 102, ${0.5 * pulse})`);
  glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Stone arch with a glowing doorway; chains until the brass key is held.
  ctx.fillStyle = '#5d4037';
  roundRect(ctx, x - cell * 0.42, y - cell * 0.46, cell * 0.84, cell * 0.92, cell * 0.3);
  ctx.fill();
  const door = ctx.createLinearGradient(x, y - cell * 0.4, x, y + cell * 0.45);
  door.addColorStop(0, state.hasKey ? '#ffe9a8' : '#2e6f8e');
  door.addColorStop(1, state.hasKey ? '#ffb84d' : '#17455e');
  ctx.fillStyle = door;
  roundRect(ctx, x - cell * 0.3, y - cell * 0.36, cell * 0.6, cell * 0.8, cell * 0.24);
  ctx.fill();
  if (!state.hasKey) {
    ctx.strokeStyle = '#cfd8dc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - cell * 0.3, y - cell * 0.15);
    ctx.lineTo(x + cell * 0.3, y + cell * 0.18);
    ctx.moveTo(x + cell * 0.3, y - cell * 0.15);
    ctx.lineTo(x - cell * 0.3, y + cell * 0.18);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff3c4';
  ctx.font = `bold ${Math.max(11, cell * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(state.hasKey ? 'EXIT →' : 'EXIT 🔒', x, y - cell * 0.56);
  if (!charted) {
    ctx.fillStyle = 'rgba(255, 227, 150, 0.9)';
    ctx.font = `bold ${Math.max(10, cell * 0.3)}px system-ui, sans-serif`;
    ctx.fillText('?', x, y + cell * 0.12);
  }
  ctx.restore();
}

function drawPickups(ctx, state, geo, time) {
  const cell = geo.cell;
  for (const pearl of state.pearls) {
    if (pearl.taken) continue;
    const { x, y } = cellCenter(geo, pearl.x, pearl.y);
    const bob = Math.sin(time * 2.4 + pearl.x * 1.7 + pearl.y) * 2;
    ctx.save();
    const glow = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, cell * 0.42);
    glow.addColorStop(0, 'rgba(255, 240, 200, 0.75)');
    glow.addColorStop(1, 'rgba(255, 240, 200, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y + bob, cell * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fdf6e3';
    ctx.beginPath();
    ctx.arc(x, y + bob, cell * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - cell * 0.05, y + bob - cell * 0.05, cell * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const flask of state.flasks) {
    if (flask.taken) continue;
    const { x, y } = cellCenter(geo, flask.x, flask.y);
    ctx.save();
    ctx.fillStyle = '#ffb84d';
    roundRect(ctx, x - cell * 0.13, y - cell * 0.05, cell * 0.26, cell * 0.34, 4);
    ctx.fill();
    ctx.fillStyle = '#8d5a2b';
    ctx.fillRect(x - cell * 0.06, y - cell * 0.2, cell * 0.12, cell * 0.16);
    ctx.fillStyle = '#fff3c4';
    ctx.font = `bold ${Math.max(10, cell * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('🛢', x, y + cell * 0.22);
    ctx.restore();
  }
  if (!state.keyTaken) {
    const { x, y } = cellCenter(geo, state.key.x, state.key.y);
    const bob = Math.sin(time * 3) * 3;
    ctx.save();
    const glow = ctx.createRadialGradient(x, y + bob, 1, x, y + bob, cell * 0.6);
    glow.addColorStop(0, 'rgba(255, 200, 60, 0.8)');
    glow.addColorStop(1, 'rgba(255, 200, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y + bob, cell * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = Math.max(3, cell * 0.1);
    ctx.beginPath();
    ctx.arc(x - cell * 0.14, y + bob, cell * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + bob);
    ctx.lineTo(x + cell * 0.34, y + bob);
    ctx.moveTo(x + cell * 0.24, y + bob);
    ctx.lineTo(x + cell * 0.24, y + bob + cell * 0.16);
    ctx.moveTo(x + cell * 0.34, y + bob);
    ctx.lineTo(x + cell * 0.34, y + bob + cell * 0.2);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `bold ${Math.max(10, cell * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('KEY', x, y - cell * 0.34 + bob);
    ctx.restore();
  }
  // The tide shrine: spend pearls here on oil and upgrades.
  const shrine = cellCenter(geo, state.shrine.x, state.shrine.y);
  ctx.save();
  const glow = ctx.createRadialGradient(shrine.x, shrine.y, 2, shrine.x, shrine.y, cell * 0.85);
  glow.addColorStop(0, 'rgba(120, 255, 220, 0.45)');
  glow.addColorStop(1, 'rgba(120, 255, 220, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(shrine.x, shrine.y, cell * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a9d8f';
  roundRect(ctx, shrine.x - cell * 0.34, shrine.y - cell * 0.1, cell * 0.68, cell * 0.42, 6);
  ctx.fill();
  ctx.fillStyle = '#e9fff8';
  ctx.font = `${Math.max(14, cell * 0.52)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('🐚', shrine.x, shrine.y + cell * 0.08);
  ctx.fillStyle = '#b8fff0';
  ctx.font = `bold ${Math.max(10, cell * 0.3)}px system-ui, sans-serif`;
  ctx.fillText('SHRINE', shrine.x, shrine.y - cell * 0.42);
  ctx.restore();
}

function drawGuardian(ctx, state, guardian, geo, time) {
  const { x, y } = cellCenter(geo, guardian.px, guardian.py);
  const cell = geo.cell;
  const charted = state.explored.has(cellIndex(state.maze, guardian.x, guardian.y));
  ctx.save();
  if (!charted && state.phase === 'play') ctx.globalAlpha = 0.35;
  if (guardian.kind === 'eel') {
    // Serpent body along its recent trail, head with glowing eyes.
    for (let i = guardian.trail.length - 1; i >= 0; i -= 2) {
      const seg = cellCenter(geo, guardian.trail[i].x, guardian.trail[i].y);
      const r = cell * 0.2 * (1 - i / (guardian.trail.length + 4));
      ctx.fillStyle = i % 4 === 0 ? '#2f9e5f' : '#37b96c';
      ctx.beginPath();
      ctx.arc(seg.x, seg.y, Math.max(2, r), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#46d17c';
    ctx.beginPath();
    ctx.ellipse(x, y, cell * 0.3, cell * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = guardian.alert ? '#ff5252' : '#123524';
    ctx.beginPath();
    ctx.arc(x + cell * 0.1, y - cell * 0.07, cell * 0.055, 0, Math.PI * 2);
    ctx.arc(x + cell * 0.1, y + cell * 0.07, cell * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8ffe4';
    ctx.font = `bold ${Math.max(9, cell * 0.27)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(guardian.alert ? 'EEL!' : 'eel 💤', x, y - cell * 0.36);
  } else if (guardian.kind === 'crab') {
    const frozen = guardian.frozen > 0;
    ctx.strokeStyle = frozen ? '#a8dadc' : '#e76f51';
    ctx.lineWidth = Math.max(2.5, cell * 0.09);
    for (const side of [-1, 1]) {
      for (let leg = 0; leg < 3; leg += 1) {
        const wiggle = frozen ? 0 : Math.sin(time * 10 + leg * 2 + side) * 2;
        ctx.beginPath();
        ctx.moveTo(x + side * cell * 0.2, y + (leg - 1) * cell * 0.14);
        ctx.lineTo(x + side * cell * 0.44, y + (leg - 1) * cell * 0.24 + wiggle);
        ctx.stroke();
      }
      // Claws.
      ctx.fillStyle = frozen ? '#caf0f8' : '#f4845f';
      ctx.beginPath();
      ctx.arc(x + side * cell * 0.34, y - cell * 0.3, cell * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#07222f';
      ctx.beginPath();
      ctx.moveTo(x + side * cell * 0.34, y - cell * 0.3);
      ctx.lineTo(x + side * cell * 0.52, y - cell * 0.42);
      ctx.lineTo(x + side * cell * 0.5, y - cell * 0.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = frozen ? '#90e0ef' : '#ff9e64';
    ctx.beginPath();
    ctx.ellipse(x, y, cell * 0.34, cell * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#40220f';
    ctx.beginPath();
    ctx.arc(x - cell * 0.11, y - cell * 0.08, cell * 0.05, 0, Math.PI * 2);
    ctx.arc(x + cell * 0.11, y - cell * 0.08, cell * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = frozen ? '#caf0f8' : '#ffe0c2';
    ctx.font = `bold ${Math.max(9, cell * 0.27)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(frozen ? `CRAB ❄ ${guardian.frozen.toFixed(0)}s` : 'crab', x, y - cell * 0.52);
  } else {
    // Mirror Stalker: a violet shadow that copies your rhythm.
    const wobble = Math.sin(time * 4 + guardian.x) * cell * 0.03;
    ctx.fillStyle = 'rgba(88, 40, 140, 0.92)';
    ctx.beginPath();
    ctx.moveTo(x - cell * 0.3, y + cell * 0.38);
    ctx.quadraticCurveTo(x - cell * 0.36, y - cell * 0.3 + wobble, x, y - cell * 0.42 + wobble);
    ctx.quadraticCurveTo(x + cell * 0.36, y - cell * 0.3 + wobble, x + cell * 0.3, y + cell * 0.38);
    for (let tooth = 0; tooth < 4; tooth += 1) {
      ctx.lineTo(x + cell * (0.18 - tooth * 0.12), y + cell * (tooth % 2 ? 0.3 : 0.42));
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e9d5ff';
    ctx.beginPath();
    ctx.arc(x - cell * 0.12, y - cell * 0.12 + wobble, cell * 0.07, 0, Math.PI * 2);
    ctx.arc(x + cell * 0.12, y - cell * 0.12 + wobble, cell * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8b4fe';
    ctx.font = `bold ${Math.max(9, cell * 0.27)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('stalker', x, y - cell * 0.56);
  }
  ctx.restore();
}

function drawDiver(ctx, state, geo, time) {
  const { x, y } = cellCenter(geo, state.player.px, state.player.py);
  const cell = geo.cell;
  const bob = Math.sin(time * 3.2) * 1.6;
  ctx.save();
  if (state.player.invuln > 0 && Math.floor(time * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  // Lamp cone toward facing.
  const facing = state.player.facing;
  const lampR = cell * (state.player.dim ? 1.1 : state.upgrades.lens ? 3.4 : 2.5) * (state.oil > 0 ? 1 : 0.45);
  const glow = ctx.createRadialGradient(x, y + bob, 2, x, y + bob, lampR);
  glow.addColorStop(0, state.player.dim ? 'rgba(255, 214, 140, 0.28)' : 'rgba(255, 214, 140, 0.42)');
  glow.addColorStop(1, 'rgba(255, 214, 140, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y + bob, lampR, 0, Math.PI * 2);
  ctx.fill();
  // Flippers, suit, tank, brass helmet.
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.ellipse(x - cell * 0.16, y + cell * 0.42 + bob, cell * 0.13, cell * 0.07, -0.5, 0, Math.PI * 2);
  ctx.ellipse(x + cell * 0.16, y + cell * 0.42 + bob, cell * 0.13, cell * 0.07, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#118ab2';
  roundRect(ctx, x - cell * 0.2, y - cell * 0.02 + bob, cell * 0.4, cell * 0.42, cell * 0.14);
  ctx.fill();
  ctx.fillStyle = '#06d6a0';
  roundRect(ctx, x + facing.x * cell * 0.16 - cell * 0.07, y + cell * 0.06 + bob, cell * 0.14, cell * 0.3, 4);
  ctx.fill();
  ctx.fillStyle = '#e0a458';
  ctx.beginPath();
  ctx.arc(x, y - cell * 0.18 + bob, cell * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#bfe9ff';
  ctx.beginPath();
  ctx.arc(x + facing.x * cell * 0.05, y - cell * 0.18 + bob, cell * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#073b4c';
  ctx.beginPath();
  ctx.arc(x - cell * 0.06, y - cell * 0.2 + bob, cell * 0.04, 0, Math.PI * 2);
  ctx.arc(x + cell * 0.08, y - cell * 0.2 + bob, cell * 0.04, 0, Math.PI * 2);
  ctx.fill();
  // Hand lamp.
  const lampX = x + facing.x * cell * 0.34;
  const lampY = y + facing.y * cell * 0.3 + cell * 0.12 + bob;
  ctx.fillStyle = state.player.dim ? '#8d6e63' : '#ffe082';
  ctx.beginPath();
  ctx.arc(lampX, lampY, cell * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5d4037';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(9, cell * 0.27)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(state.hasKey ? 'YOU 🔑' : 'YOU', x, y - cell * 0.56 + bob);
  ctx.restore();
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawFloatingTexts(ctx, texts) {
  ctx.save();
  ctx.textAlign = 'center';
  for (const t of texts) {
    ctx.globalAlpha = Math.max(0, Math.min(1, t.life));
    ctx.font = `bold ${t.size}px system-ui, sans-serif`;
    ctx.fillStyle = t.color;
    ctx.strokeStyle = 'rgba(4, 20, 31, 0.85)';
    ctx.lineWidth = 4;
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();
}

export function drawConchRing(ctx, state, geo) {
  if (!state.conchRing) return;
  const { x, y } = cellCenter(geo, state.player.px, state.player.py);
  const t = 1 - state.conchRing / 0.7;
  ctx.save();
  ctx.strokeStyle = `rgba(168, 218, 220, ${0.85 * (1 - t)})`;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, y, geo.cell * (0.4 + t * 5.6), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawMazeScene(ctx, canvas, state, time) {
  const geo = mazeGeometry(canvas, state.maze);
  ctx.save();
  if (state.shake > 0) {
    const mag = state.shake * state.shake * 14;
    ctx.translate(Math.sin(time * 61) * mag, Math.cos(time * 53) * mag * 0.7);
  }
  drawWaterBackdrop(ctx, canvas, time);
  drawFloorAndWalls(ctx, state, geo, time);
  // Start marker.
  const start = cellCenter(geo, state.start.x, state.start.y);
  ctx.fillStyle = 'rgba(184, 255, 240, 0.9)';
  ctx.font = `bold ${Math.max(9, geo.cell * 0.27)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('START', start.x, start.y + geo.cell * 0.42);
  drawPickups(ctx, state, geo, time);
  drawExitGate(ctx, state, geo, time);
  for (const guardian of state.guardians) drawGuardian(ctx, state, guardian, geo, time);
  drawDiver(ctx, state, geo, time);
  drawConchRing(ctx, state, geo);
  drawParticles(ctx, state.particles);
  drawFloatingTexts(ctx, state.floatingTexts);
  ctx.restore();
  return geo;
}

// The parchment chart: only cells you have swum near are inked in, so the
// map visibly fills as you go. Exit and key appear once charted.
export function drawMinimap(ctx, canvas, state) {
  const { maze } = state;
  ctx.save();
  ctx.fillStyle = '#f3e2b8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#b08954';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, canvas.width - 3, canvas.height - 3);
  const pad = 8;
  const cell = Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows);
  const ox = (canvas.width - cell * maze.cols) / 2;
  const oy = (canvas.height - cell * maze.rows) / 2;
  for (const c of maze.cells) {
    if (!state.explored.has(cellIndex(maze, c.x, c.y))) continue;
    const x = ox + c.x * cell;
    const y = oy + c.y * cell;
    ctx.fillStyle = '#fdf3d8';
    ctx.fillRect(x, y, cell, cell);
    ctx.strokeStyle = '#7a5a34';
    ctx.lineWidth = Math.max(1.2, cell * 0.16);
    ctx.beginPath();
    if (c.walls[0]) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
    if (c.walls[1]) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
    if (c.walls[2]) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
    if (c.walls[3]) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
    ctx.stroke();
  }
  const dot = (cx, cy, color, r, label) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
    if (label) {
      ctx.fillStyle = '#5a3d1e';
      ctx.font = `bold ${Math.max(9, cell * 0.9)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(label, ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell + cell * 0.32);
    }
  };
  if (state.explored.has(cellIndex(maze, state.shrine.x, state.shrine.y))) dot(state.shrine.x, state.shrine.y, '#2a9d8f', cell * 0.34, '🐚');
  if (!state.keyTaken && state.explored.has(cellIndex(maze, state.key.x, state.key.y))) dot(state.key.x, state.key.y, '#e8a812', cell * 0.36, '🔑');
  if (state.explored.has(cellIndex(maze, state.exit.x, state.exit.y))) dot(state.exit.x, state.exit.y, '#d1495b', cell * 0.42, '★');
  for (const guardian of state.guardians) {
    if (state.explored.has(cellIndex(maze, guardian.x, guardian.y))) {
      dot(guardian.x, guardian.y, guardian.kind === 'eel' ? '#2f9e5f' : guardian.kind === 'crab' ? '#e76f51' : '#7b2cbf', cell * 0.26);
    }
  }
  dot(state.player.x, state.player.y, '#118ab2', cell * 0.4);
  ctx.strokeStyle = '#073b4c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (state.player.x + 0.5) * cell, oy + (state.player.y + 0.5) * cell, cell * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
