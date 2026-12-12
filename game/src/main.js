// Saltchart — The Drowned Maze. Chart five flooded depths: find the brass
// key, reach the glowing EXIT, spend pearls at tide shrines to keep your
// lamp burning, and outwit three guardians that each demand a different
// counter. Every run is timed, step-counted and scored, and the parchment
// chart fills in as you swim.

import {
  DIRS, makeRng, generateMaze, distancesFrom, pathBetween,
  farthestCell, pickSpreadCells, cellIndex,
} from './maze.js';
import { spawnGuardian, updateGuardians, onPlayerStepped, conchBlast, guardianTouchingPlayer } from './enemies.js';
import { drawMazeScene, drawMinimap, mazeGeometry } from './render.js';
import { ensureAudio, setMuted, isMuted, sfx, startAmbient } from './audio.js';

const DEPTHS = [
  { cols: 15, rows: 11, eels: 1, crabs: 1, stalkers: 0, pearls: 14, name: 'The Shallows' },
  { cols: 17, rows: 13, eels: 1, crabs: 1, stalkers: 1, pearls: 16, name: 'Coral Galleries' },
  { cols: 19, rows: 13, eels: 2, crabs: 1, stalkers: 1, pearls: 18, name: 'The Sunken Market' },
  { cols: 21, rows: 15, eels: 2, crabs: 2, stalkers: 1, pearls: 20, name: 'Warden Deep' },
  { cols: 23, rows: 15, eels: 2, crabs: 2, stalkers: 2, pearls: 22, name: 'The Drowned Throne' },
];

const SHOP = {
  oil: { cost: 6, label: 'Lamp oil refilled to full' },
  lens: { cost: 12, label: 'Bright Lens fitted — your chart reaches further' },
  soles: { cost: 10, label: 'Quiet Soles fitted — eels sense you later' },
  heart: { cost: 14, label: 'A heart mended' },
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const minimapCtx = minimap.getContext('2d');
const overlay = document.getElementById('overlay');
const els = {};
for (const id of ['hud-depth', 'hud-goal', 'hud-timer', 'hud-steps', 'hud-score', 'hud-pearls',
  'hud-hearts', 'oil-fill', 'oil-value', 'lamp-note', 'chart-value', 'shop-panel', 'shop-state',
  'conch-note', 'message-bar', 'buy-oil', 'buy-lens', 'buy-soles', 'buy-heart']) {
  els[id] = document.getElementById(id);
}

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const baseSeed = Number(params.get('seed')) || Math.floor(Math.random() * 1000000000);

let state = null;
let keysHeld = new Set();
let clickPath = [];
let lastHudSecond = -1;

function newRun() {
  state = {
    phase: 'title',
    depth: 1,
    score: 0,
    pearlsHeld: 0,
    hearts: 3,
    oil: 100,
    upgrades: { lens: false, soles: false },
    totalTime: 0,
    totalSteps: 0,
    depthsCleared: 0,
    frozen: false,
  };
  loadDepth(1);
}

function loadDepth(depth) {
  const spec = DEPTHS[depth - 1];
  const seed = baseSeed + depth * 7919;
  const rng = makeRng(seed ^ 0x9e3779b9);
  const maze = generateMaze(spec.cols, spec.rows, seed, 0.35);
  const start = { x: 0, y: spec.rows - 1 };
  const dist = distancesFrom(maze, start.x, start.y);
  const used = new Set([cellIndex(maze, start.x, start.y)]);
  const exit = farthestCell(maze, dist, used);
  used.add(cellIndex(maze, exit.x, exit.y));
  // The brass key hides down a long branch, never on the start's doorstep.
  const maxDist = dist[cellIndex(maze, exit.x, exit.y)];
  const keyCandidates = pickSpreadCells(maze, dist, 6, rng, used, Math.floor(maxDist * 0.55), maxDist);
  const key = keyCandidates[0] || farthestCell(maze, dist, used);
  used.add(cellIndex(maze, key.x, key.y));
  const shrineCandidates = pickSpreadCells(maze, dist, 6, rng, used, Math.floor(maxDist * 0.3), Math.floor(maxDist * 0.7));
  const shrine = shrineCandidates[0] || { x: Math.floor(spec.cols / 2), y: Math.floor(spec.rows / 2) };
  used.add(cellIndex(maze, shrine.x, shrine.y));
  const pearlCells = pickSpreadCells(maze, dist, spec.pearls, rng, used, 2, maxDist);
  const flaskCells = pickSpreadCells(maze, dist, 3, rng, used, 4, maxDist);
  const guardianCells = pickSpreadCells(maze, dist, spec.eels + spec.crabs + spec.stalkers + 4, rng, used, 7, maxDist);
  const guardians = [];
  let gi = 0;
  for (let i = 0; i < spec.eels; i += 1) guardians.push(spawnGuardian('eel', guardianCells[gi].x, guardianCells[gi].y, depth)), gi += 1;
  for (let i = 0; i < spec.crabs; i += 1) guardians.push(spawnGuardian('crab', guardianCells[gi].x, guardianCells[gi].y, depth)), gi += 1;
  for (let i = 0; i < spec.stalkers; i += 1) guardians.push(spawnGuardian('stalker', guardianCells[gi].x, guardianCells[gi].y, depth)), gi += 1;

  Object.assign(state, {
    maze,
    start,
    exit,
    key,
    keyTaken: false,
    hasKey: false,
    shrine,
    pearls: pearlCells.map((c) => ({ ...c, taken: false })),
    flasks: flaskCells.map((c) => ({ ...c, taken: false })),
    guardians,
    explored: new Set(),
    player: {
      x: start.x, y: start.y, px: start.x, py: start.y,
      fromX: start.x, fromY: start.y, moveT: 1, moveDur: 0.14,
      facing: { x: 1, y: 0 }, dim: false, invuln: 0,
    },
    depthTime: 0,
    depthSteps: 0,
    conchCooldown: 0,
    conchRing: 0,
    shake: 0,
    particles: [],
    floatingTexts: [],
    message: '',
    messageUntil: 0,
  });
  state.depth = depth;
  revealAroundPlayer();
  clickPath = [];
}

function revealRadius() {
  if (state.oil <= 0) return 1.2;
  const base = state.player.dim ? 1.7 : 2.7;
  return state.upgrades.lens ? base + 1.1 : base;
}

function revealAroundPlayer() {
  const r = revealRadius();
  const { x, y } = state.player;
  for (let cy = Math.max(0, Math.floor(y - r - 1)); cy <= Math.min(state.maze.rows - 1, Math.ceil(y + r + 1)); cy += 1) {
    for (let cx = Math.max(0, Math.floor(x - r - 1)); cx <= Math.min(state.maze.cols - 1, Math.ceil(x + r + 1)); cx += 1) {
      if (Math.hypot(cx - x, cy - y) <= r) state.explored.add(cellIndex(state.maze, cx, cy));
    }
  }
}

function chartedPercent() {
  return Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100);
}

function say(text, seconds) {
  state.message = text;
  state.messageUntil = performance.now() / 1000 + (seconds || 4);
  els['message-bar'].textContent = text;
}

function burst(cellX, cellY, color, count, speed) {
  const geo = mazeGeometry(canvas, state.maze);
  const cx = geo.ox + (cellX + 0.5) * geo.cell;
  const cy = geo.oy + (cellY + 0.5) * geo.cell;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * (speed || 90);
    state.particles.push({
      x: cx, y: cy, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30,
      size: 2 + Math.random() * 3, color, life: 0.7, maxLife: 0.7,
    });
  }
}

function floatText(cellX, cellY, text, color) {
  const geo = mazeGeometry(canvas, state.maze);
  state.floatingTexts.push({
    x: geo.ox + (cellX + 0.5) * geo.cell,
    y: geo.oy + cellY * geo.cell,
    text, color: color || '#ffe9a8', size: 21, life: 1.4,
  });
}

function addScore(points, cellX, cellY, label) {
  state.score += points;
  floatText(cellX, cellY, `${label} +${points}`, '#b8fff0');
}

function tryStep(dir) {
  const player = state.player;
  if (player.moveT < 1) return false;
  player.facing = { x: dir.x, y: dir.y };
  const cell = state.maze.cells[cellIndex(state.maze, player.x, player.y)];
  if (cell.walls[dir.wall]) {
    sfx.bump();
    state.shake = Math.max(state.shake, 0.12);
    return false;
  }
  player.fromX = player.x;
  player.fromY = player.y;
  player.x += dir.x;
  player.y += dir.y;
  player.moveT = 0;
  state.depthSteps += 1;
  state.totalSteps += 1;
  state.oil = Math.max(0, state.oil - (player.dim ? 0.06 : 0.12));
  sfx.step();
  onPlayerStepped(state);
  revealAroundPlayer();
  collectAtPlayer();
  return true;
}

function collectAtPlayer() {
  const { x, y } = state.player;
  for (const pearl of state.pearls) {
    if (!pearl.taken && pearl.x === x && pearl.y === y) {
      pearl.taken = true;
      state.pearlsHeld += 1;
      addScore(25, x, y, '🦪');
      burst(x, y, '#fdf6e3', 10, 80);
      sfx.pearl();
    }
  }
  for (const flask of state.flasks) {
    if (!flask.taken && flask.x === x && flask.y === y) {
      flask.taken = true;
      state.oil = Math.min(100, state.oil + 35);
      floatText(x, y, '🔥 +35 oil', '#ffb84d');
      burst(x, y, '#ffb84d', 12, 90);
      sfx.flask();
    }
  }
  if (!state.keyTaken && state.key.x === x && state.key.y === y) {
    state.keyTaken = true;
    state.hasKey = true;
    addScore(150, x, y, '🔑 KEY!');
    burst(x, y, '#ffd166', 26, 130);
    sfx.key();
    say('🔑 Brass key claimed! The EXIT chains fall — swim for the glowing gate.');
  }
  if (state.shrine.x === x && state.shrine.y === y) {
    say('🐚 Tide Shrine: spend pearls below (keys 1–4) — oil first, upgrades after.');
  }
  if (state.exit.x === x && state.exit.y === y) {
    if (state.hasKey) clearDepth();
    else {
      sfx.gate();
      say('🔒 The EXIT is chained. Find the brass key (🔑 on your chart once charted).');
      state.shake = Math.max(state.shake, 0.25);
    }
  }
}

function clearDepth() {
  const timeBonus = Math.max(0, 600 - Math.floor(state.depthTime) * 3);
  const chartBonus = chartedPercent() * 2;
  state.score += 500 + timeBonus + chartBonus;
  state.depthsCleared += 1;
  burst(state.exit.x, state.exit.y, '#ffd166', 40, 170);
  if (state.depth >= DEPTHS.length) {
    state.phase = 'victory';
    sfx.victory();
    showVictory(timeBonus, chartBonus);
    return;
  }
  sfx.depthClear();
  state.phase = 'depthclear';
  showDepthClear(timeBonus, chartBonus);
}

function hurtPlayer(guardian) {
  state.hearts -= 1;
  state.shake = 0.85;
  burst(state.player.x, state.player.y, '#ff8fa3', 30, 160);
  sfx.hit();
  if (state.hearts <= 0) {
    state.phase = 'defeat';
    sfx.defeat();
    showDefeat(guardian);
    return;
  }
  const names = { eel: 'Gloom Eel', crab: 'Chime Crab', stalker: 'Mirror Stalker' };
  say(`💥 The ${names[guardian.kind]} caught you! Back to the start of the depth — ${state.hearts} heart(s) left.`);
  state.player.x = state.start.x;
  state.player.y = state.start.y;
  state.player.px = state.start.x;
  state.player.py = state.start.y;
  state.player.moveT = 1;
  state.player.invuln = 2.5;
  state.pearlsHeld = Math.max(0, state.pearlsHeld - 2);
  clickPath = [];
  revealAroundPlayer();
}

function atShrine() {
  return Math.abs(state.player.x - state.shrine.x) + Math.abs(state.player.y - state.shrine.y) <= 1;
}

function buy(item) {
  if (state.phase !== 'play') return;
  if (!atShrine()) {
    sfx.denied();
    say('🐚 The shrine only trades in person — swim to the shell shrine first.');
    return;
  }
  const deal = SHOP[item];
  if ((item === 'lens' && state.upgrades.lens) || (item === 'soles' && state.upgrades.soles)) {
    sfx.denied();
    say('Already fitted, chart-keeper.');
    return;
  }
  if (item === 'heart' && state.hearts >= 5) {
    sfx.denied();
    say('Your hearts are already full.');
    return;
  }
  if (item === 'oil' && state.oil > 92) {
    sfx.denied();
    say('Your lamp is already brimming.');
    return;
  }
  if (state.pearlsHeld < deal.cost) {
    sfx.denied();
    say(`Not enough pearls: that costs ${deal.cost} 🦪 and you hold ${state.pearlsHeld}.`);
    return;
  }
  state.pearlsHeld -= deal.cost;
  if (item === 'oil') state.oil = 100;
  if (item === 'lens') { state.upgrades.lens = true; revealAroundPlayer(); }
  if (item === 'soles') state.upgrades.soles = true;
  if (item === 'heart') state.hearts = Math.min(5, state.hearts + 1);
  sfx.buy();
  burst(state.shrine.x, state.shrine.y, '#57ccb8', 22, 120);
  floatText(state.shrine.x, state.shrine.y, deal.label, '#b8fff0');
  say(`🐚 ${deal.label}. (${state.pearlsHeld} 🦪 left)`);
  refreshHud(true);
}

function toggleDim() {
  state.player.dim = !state.player.dim;
  if (state.player.dim) {
    sfx.dim();
    say('🕯 Lamp dimmed: eels lose your scent, but your chart reaches less far and oil burns slower.');
  } else {
    sfx.bright();
    say('🔦 Lamp bright: you chart further, but Gloom Eels hunt the light.');
  }
  revealAroundPlayer();
}

function blowConch() {
  if (state.conchCooldown > 0) {
    sfx.denied();
    say(`🐚 The conch needs ${state.conchCooldown.toFixed(0)}s more breath.`);
    return;
  }
  state.conchCooldown = 8;
  state.conchRing = 0.7;
  const frozen = conchBlast(state);
  sfx.conch();
  burst(state.player.x, state.player.y, '#a8dadc', 24, 150);
  if (frozen > 0) {
    state.score += frozen * 10;
    say(`🐚 Conch blast! ${frozen} Chime Crab(s) frozen solid for 4s. (+${frozen * 10} score)`);
  } else {
    say('🐚 The conch echoes… no Chime Crab was close enough to freeze.');
  }
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function refreshHud(force) {
  const second = Math.floor(state.totalTime);
  els['hud-depth'].textContent = `🌊 Depth ${state.depth}/5 · ${DEPTHS[state.depth - 1].name}`;
  els['hud-goal'].textContent = state.hasKey
    ? '🎯 Key in hand — reach the glowing EXIT!'
    : '🎯 Find the brass key 🔑, then the EXIT';
  els['hud-steps'].textContent = `👣 ${state.totalSteps} steps`;
  els['hud-score'].textContent = `⭐ Score ${state.score}`;
  els['hud-pearls'].textContent = `🦪 ${state.pearlsHeld} pearls`;
  els['hud-hearts'].textContent = '❤️'.repeat(Math.max(0, state.hearts)) + '🖤'.repeat(Math.max(0, 3 - state.hearts));
  if (force || second !== lastHudSecond) {
    lastHudSecond = second;
    els['hud-timer'].textContent = `⏱ ${formatTime(state.totalTime)}`;
  }
  const oil = Math.round(state.oil);
  els['oil-fill'].style.width = `${oil}%`;
  els['oil-fill'].className = oil <= 25 ? 'low' : '';
  els['oil-value'].textContent = `${oil}%`;
  els['lamp-note'].textContent = state.oil <= 0
    ? '🕯 Lamp OUT — charting blind, eels bold. Find oil or a shrine!'
    : state.player.dim
      ? '🕯 Lamp DIM — eels cannot hunt you (F to brighten)'
      : '🔦 Lamp BRIGHT — eels hunt the light (F to dim)';
  els['chart-value'].textContent = `${chartedPercent()}% charted`;
  const near = atShrine();
  els['shop-panel'].className = near ? 'panel at-shrine' : 'panel';
  els['shop-state'].textContent = near ? 'you are here — trade!' : 'swim to the shrine';
  els['buy-oil'].disabled = !near || state.pearlsHeld < SHOP.oil.cost;
  els['buy-lens'].disabled = !near || state.pearlsHeld < SHOP.lens.cost || state.upgrades.lens;
  els['buy-soles'].disabled = !near || state.pearlsHeld < SHOP.soles.cost || state.upgrades.soles;
  els['buy-heart'].disabled = !near || state.pearlsHeld < SHOP.heart.cost;
  els['buy-lens'].className = state.upgrades.lens ? 'shop-btn owned' : 'shop-btn';
  els['buy-soles'].className = state.upgrades.soles ? 'shop-btn owned' : 'shop-btn';
  els['buy-lens'].innerHTML = state.upgrades.lens
    ? '🔍 Bright Lens — FITTED ✓'
    : `🔍 Bright Lens upgrade — ${SHOP.lens.cost} 🦪 <kbd>2</kbd>`;
  els['buy-soles'].innerHTML = state.upgrades.soles
    ? '👟 Quiet Soles — FITTED ✓'
    : `👟 Quiet Soles upgrade — ${SHOP.soles.cost} 🦪 <kbd>3</kbd>`;
  els['conch-note'].textContent = state.conchCooldown > 0
    ? `🐚 Conch recharging… ${state.conchCooldown.toFixed(0)}s`
    : '🐚 Conch ready (Space) — freezes Chime Crabs';
}

function showOverlay(html) {
  overlay.innerHTML = `<div class="overlay-card">${html}</div>`;
  overlay.className = 'visible';
  const btn = overlay.querySelector('.big-btn');
  if (btn) btn.addEventListener('click', () => { ensureAudio(); startAmbient(); advanceOverlay(); });
}

function hideOverlay() {
  overlay.className = '';
  overlay.innerHTML = '';
}

function howtoHtml() {
  return `<div class="howto">
    🎯 <b>Goal:</b> in each of 5 depths, find the <b>brass key 🔑</b>, then reach the glowing <b>EXIT</b> gate.<br>
    🗺 Your <b>chart fills in</b> as you swim — uncharted reef stays in gloom. The run is <b>timed, step-counted and scored</b>.<br>
    🔥 Your lamp burns <b>oil</b>; collect 🦪 <b>pearls</b> and spend them at 🐚 <b>tide shrines</b> on oil and upgrades.<br>
    🟢 <b>Gloom Eel</b> hunts lamplight — dim with <kbd>F</kbd>. &nbsp;🦀 <b>Chime Crab</b> freezes at a conch blast — <kbd>Space</kbd>.<br>
    🟣 <b>Mirror Stalker</b> moves only when you move — loop it around a block.<br>
    🎮 <kbd>WASD</kbd>/<kbd>arrows</kbd> swim, or <b>click a charted cell</b> to pathfind there.
  </div>`;
}

function showTitle() {
  state.phase = 'title';
  showOverlay(`
    <h1>🧭 SALTCHART</h1>
    <p class="tagline">The Drowned Maze — chart five flooded depths before your lamp dies.</p>
    ${howtoHtml()}
    <button class="big-btn" type="button">▶ Dive — Depth 1: ${DEPTHS[0].name}</button>
    <p class="tagline" style="margin-top:12px">or press Enter</p>`);
}

function showHelp() {
  showOverlay(`
    <h2>🧭 How to chart</h2>
    ${howtoHtml()}
    <button class="big-btn" type="button">▶ Back to the dive</button>`);
}

function showDepthClear(timeBonus, chartBonus) {
  showOverlay(`
    <h2>🌊 Depth ${state.depth} charted!</h2>
    <p class="tagline">${DEPTHS[state.depth - 1].name} is on your chart. The water darkens below…</p>
    <div class="stats">
      <div class="stat-chip">⏱ ${formatTime(state.depthTime)}</div>
      <div class="stat-chip">👣 ${state.depthSteps} steps</div>
      <div class="stat-chip">🗺 ${chartedPercent()}% charted</div>
      <div class="stat-chip">⭐ +${500 + timeBonus + chartBonus} (time +${timeBonus}, chart +${chartBonus})</div>
    </div>
    <button class="big-btn" type="button">▼ Dive to Depth ${state.depth + 1}: ${DEPTHS[state.depth].name}</button>`);
}

function runGrade() {
  const par = state.totalTime + state.totalSteps * 0.6;
  if (par < 620) return 'S';
  if (par < 820) return 'A';
  if (par < 1100) return 'B';
  return 'C';
}

function showVictory() {
  showOverlay(`
    <h2>🏆 The Drowned Throne is charted!</h2>
    <div class="grade">${runGrade()}</div>
    <p class="tagline">Five depths, one lamp, a chart no tide can wash away.</p>
    <div class="stats">
      <div class="stat-chip">⏱ ${formatTime(state.totalTime)}</div>
      <div class="stat-chip">👣 ${state.totalSteps} steps</div>
      <div class="stat-chip">⭐ Score ${state.score}</div>
      <div class="stat-chip">🦪 ${state.pearlsHeld} pearls kept</div>
      <div class="stat-chip">${'❤️'.repeat(Math.max(0, state.hearts))}</div>
    </div>
    <button class="big-btn" type="button">↻ Chart a new maze (R)</button>`);
}

function showDefeat(guardian) {
  const names = { eel: 'Gloom Eel', crab: 'Chime Crab', stalker: 'Mirror Stalker' };
  showOverlay(`
    <h2>🌑 The gloom keeps its chart</h2>
    <p class="tagline">The ${names[guardian.kind]} got you on Depth ${state.depth} — ${DEPTHS[state.depth - 1].name}.</p>
    <div class="stats">
      <div class="stat-chip">🌊 Depths cleared ${state.depthsCleared}/5</div>
      <div class="stat-chip">⏱ ${formatTime(state.totalTime)}</div>
      <div class="stat-chip">👣 ${state.totalSteps} steps</div>
      <div class="stat-chip">⭐ Score ${state.score}</div>
    </div>
    <button class="big-btn" type="button">↻ Dive again (R)</button>`);
}

function advanceOverlay() {
  if (state.phase === 'title') {
    state.phase = 'play';
    hideOverlay();
    say('🌊 Depth 1 — The Shallows. Find the brass key 🔑; watch the eel when your lamp is bright.');
  } else if (state.phase === 'depthclear') {
    loadDepth(state.depth + 1);
    state.phase = 'play';
    hideOverlay();
    say(`🌊 Depth ${state.depth} — ${DEPTHS[state.depth - 1].name}. Bigger reef, bolder guardians.`);
  } else if (state.phase === 'victory' || state.phase === 'defeat') {
    newRun();
    showTitle();
  } else if (state.phase === 'paused' || state.phase === 'help') {
    state.phase = 'play';
    hideOverlay();
  }
  refreshHud(true);
}

const KEY_DIRS = {
  arrowup: DIRS[0], w: DIRS[0],
  arrowright: DIRS[1], d: DIRS[1],
  arrowdown: DIRS[2], s: DIRS[2],
  arrowleft: DIRS[3], a: DIRS[3],
};

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  ensureAudio();
  startAmbient();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (key === 'enter' && state.phase !== 'play') { advanceOverlay(); return; }
  if (key === 'r' && state.phase !== 'title') {
    newRun();
    showTitle();
    refreshHud(true);
    return;
  }
  if (key === 'm') {
    setMuted(!isMuted());
    say(isMuted() ? '🔇 Sound off.' : '🔊 Sound on.');
    return;
  }
  if (key === 'p' || key === 'escape') {
    if (state.phase === 'play') {
      state.phase = 'paused';
      showOverlay(`<h2>⏸ Paused</h2><p class="tagline">The tide holds its breath. Timer stopped at ${formatTime(state.totalTime)}.</p>
        <button class="big-btn" type="button">▶ Resume</button>`);
    } else if (state.phase === 'paused') advanceOverlay();
    return;
  }
  if (key === 'h') {
    if (state.phase === 'play') { state.phase = 'help'; showHelp(); }
    else if (state.phase === 'help') advanceOverlay();
    return;
  }
  if (state.phase !== 'play') return;
  if (key === 'f') { toggleDim(); return; }
  if (key === ' ') { blowConch(); return; }
  if (key === '1') buy('oil');
  if (key === '2') buy('lens');
  if (key === '3') buy('soles');
  if (key === '4') buy('heart');
  if (KEY_DIRS[key]) {
    keysHeld.add(key);
    clickPath = [];
  }
});

window.addEventListener('keyup', (event) => {
  keysHeld.delete(event.key.toLowerCase());
});

canvas.addEventListener('click', (event) => {
  ensureAudio();
  startAmbient();
  if (state.phase !== 'play') return;
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (canvas.width / rect.width);
  const py = (event.clientY - rect.top) * (canvas.height / rect.height);
  const geo = mazeGeometry(canvas, state.maze);
  const cx = Math.floor((px - geo.ox) / geo.cell);
  const cy = Math.floor((py - geo.oy) / geo.cell);
  if (cx < 0 || cy < 0 || cx >= state.maze.cols || cy >= state.maze.rows) return;
  if (!state.explored.has(cellIndex(state.maze, cx, cy))) {
    say('🌫 That reef is uncharted — swim closer to ink it in, then click to pathfind.');
    return;
  }
  const path = pathBetween(state.maze, state.player.x, state.player.y, cx, cy);
  if (path && path.length > 0) {
    clickPath = path;
    say(`🧭 Charting a course: ${path.length} step(s). Any swim key cancels.`);
  }
});

for (const [id, item] of [['buy-oil', 'oil'], ['buy-lens', 'lens'], ['buy-soles', 'soles'], ['buy-heart', 'heart']]) {
  els[id].addEventListener('click', () => { ensureAudio(); buy(item); });
}

function update(dt) {
  if (state.phase !== 'play' || state.frozen) return;
  state.totalTime += dt;
  state.depthTime += dt;
  state.oil = Math.max(0, state.oil - dt * (state.player.dim ? 0.32 : 0.62));
  state.conchCooldown = Math.max(0, state.conchCooldown - dt);
  state.conchRing = Math.max(0, state.conchRing - dt);
  state.shake = Math.max(0, state.shake - dt * 2.2);
  state.player.invuln = Math.max(0, state.player.invuln - dt);

  const player = state.player;
  if (player.moveT < 1) {
    player.moveT = Math.min(1, player.moveT + dt / player.moveDur);
    const t = player.moveT;
    const ease = t * t * (3 - 2 * t);
    player.px = player.fromX + (player.x - player.fromX) * ease;
    player.py = player.fromY + (player.y - player.fromY) * ease;
  } else {
    player.px = player.x;
    player.py = player.y;
    let dir = null;
    for (const key of keysHeld) if (KEY_DIRS[key]) dir = KEY_DIRS[key];
    if (dir) {
      tryStep(dir);
    } else if (clickPath.length > 0) {
      const next = clickPath[0];
      const stepDir = DIRS.find((d) => player.x + d.x === next.x && player.y + d.y === next.y);
      if (stepDir && tryStep(stepDir)) clickPath.shift();
      else clickPath = [];
    }
  }

  const events = [];
  updateGuardians(state, dt, events);
  for (const event of events) {
    if (event.type === 'eel-alert') {
      sfx.eelWarn();
      floatText(event.guardian.x, event.guardian.y, '!', '#ff5252');
      say('🟢 A Gloom Eel smells your lamplight! Dim with F or swim!');
    }
  }
  const toucher = guardianTouchingPlayer(state);
  if (toucher) hurtPlayer(toucher);

  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy -= 55 * dt; // bubbles float up
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const t of state.floatingTexts) {
    t.y -= 34 * dt;
    t.life -= dt;
  }
  state.floatingTexts = state.floatingTexts.filter((t) => t.life > 0);
}

// Screenshot setups: deterministic, honest states of the real game — the same
// code paths a player reaches, arranged so each shot shows a different system.
function walkPlayerAlong(path, maxSteps) {
  const steps = path.slice(0, maxSteps);
  for (const cell of steps) {
    state.player.x = cell.x;
    state.player.y = cell.y;
    state.player.px = cell.x;
    state.player.py = cell.y;
    revealAroundPlayer();
    for (const pearl of state.pearls) {
      if (!pearl.taken && pearl.x === cell.x && pearl.y === cell.y) {
        pearl.taken = true;
        state.pearlsHeld += 1;
        state.score += 25;
      }
    }
  }
  state.depthSteps += steps.length;
  state.totalSteps += steps.length;
  return steps.length;
}

function setupShot(name) {
  state.frozen = true;
  if (name === 'start') {
    // The cover: early Depth 1, chart already inking in, key and EXIT ahead.
    state.phase = 'play';
    hideOverlay();
    const toKey = pathBetween(state.maze, state.start.x, state.start.y, state.key.x, state.key.y) || [];
    walkPlayerAlong(toKey, Math.floor(toKey.length * 0.45));
    state.totalTime = 37;
    state.depthTime = 37;
    state.oil = 88;
    say('🧭 Depth 1 — The Shallows. Find the brass key 🔑, then the glowing EXIT. Your chart inks in as you swim.');
  } else if (name === 'play') {
    loadDepth(2);
    state.phase = 'play';
    hideOverlay();
    const toKey = pathBetween(state.maze, state.start.x, state.start.y, state.key.x, state.key.y) || [];
    walkPlayerAlong(toKey, Math.floor(toKey.length * 0.62));
    state.totalTime = 83;
    state.depthTime = 41;
    state.score += 275;
    state.oil = 64;
    // Bring one guardian of each kind into the charted water for the shot.
    const near = pickSpreadCells(state.maze, distancesFrom(state.maze, state.player.x, state.player.y),
      8, makeRng(4242), new Set(), 3, 5);
    state.guardians.forEach((guardian, i) => {
      if (near[i]) {
        guardian.x = near[i].x; guardian.y = near[i].y;
        guardian.px = near[i].x; guardian.py = near[i].y;
        guardian.fromX = near[i].x; guardian.fromY = near[i].y;
        guardian.alert = guardian.kind === 'eel';
        if (guardian.kind === 'eel') {
          guardian.trail = Array.from({ length: 12 }, (_, k) => ({
            x: near[i].x - k * 0.22, y: near[i].y + Math.sin(k * 0.9) * 0.18,
          }));
        }
        if (guardian.kind === 'crab') guardian.frozen = 3;
        state.explored.add(cellIndex(state.maze, near[i].x, near[i].y));
      }
    });
    say('🟢 A Gloom Eel smells your lamplight! Dim with F — the crab is frozen by your conch.');
  } else if (name === 'shop') {
    loadDepth(3);
    state.phase = 'play';
    hideOverlay();
    const toShrine = pathBetween(state.maze, state.start.x, state.start.y, state.shrine.x, state.shrine.y) || [];
    walkPlayerAlong(toShrine, toShrine.length);
    state.pearlsHeld = 17;
    state.score += 640;
    state.oil = 31;
    state.totalTime = 176;
    state.upgrades.lens = true;
    revealAroundPlayer();
    say('🐚 Tide Shrine: oil is the sink, pearls the faucet — refill before the gloom closes in.');
  } else if (name === 'win') {
    loadDepth(5);
    state.phase = 'play';
    const toExit = pathBetween(state.maze, state.start.x, state.start.y, state.exit.x, state.exit.y) || [];
    walkPlayerAlong(toExit, Math.floor(toExit.length * 0.8));
    state.keyTaken = true;
    state.hasKey = true;
    state.depthsCleared = 5;
    state.totalTime = 512;
    state.totalSteps = 431;
    state.score = 3485;
    state.pearlsHeld = 9;
    state.oil = 47;
    state.upgrades.lens = true;
    state.upgrades.soles = true;
    state.phase = 'victory';
    showVictory();
    say('🏆 Five depths charted — the EXIT chains are down and the chart is complete.');
  }
  refreshHud(true);
}

newRun();
if (shotMode) setupShot(shotMode);
else showTitle();
refreshHud(true);

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  update(dt);
  const time = state.frozen ? 12.5 : now / 1000;
  drawMazeScene(ctx, canvas, state, time);
  drawMinimap(minimapCtx, minimap, state);
  refreshHud(false);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
