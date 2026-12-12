// Saltchart maze generation: seeded recursive-backtracker with braided loops,
// breadth-first distances, and shortest paths used by the player click-to-walk
// and by every guardian that hunts through the corridors.

export const DIRS = [
  { x: 0, y: -1, wall: 0, opposite: 2, name: 'north' },
  { x: 1, y: 0, wall: 1, opposite: 3, name: 'east' },
  { x: 0, y: 1, wall: 2, opposite: 0, name: 'south' },
  { x: -1, y: 0, wall: 3, opposite: 1, name: 'west' },
];

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function insideMaze(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function neighboursOf(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const open = [];
  for (const dir of DIRS) {
    if (!cell.walls[dir.wall] && insideMaze(maze, x + dir.x, y + dir.y)) {
      open.push({ x: x + dir.x, y: y + dir.y, dir });
    }
  }
  return open;
}

export function generateMaze(cols, rows, seed, braidChance) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: [true, true, true, true], visited: false });
    }
  }
  const maze = { cols, rows, cells, seed };
  const stack = [cells[cellIndex(maze, 0, rows - 1)]];
  stack[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS
      .map((dir) => ({ dir, next: insideMaze(maze, current.x + dir.x, current.y + dir.y)
        ? cells[cellIndex(maze, current.x + dir.x, current.y + dir.y)] : null }))
      .filter((option) => option.next && !option.next.visited);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const chosen = options[Math.floor(rng() * options.length)];
    current.walls[chosen.dir.wall] = false;
    chosen.next.walls[chosen.dir.opposite] = false;
    chosen.next.visited = true;
    stack.push(chosen.next);
  }
  // Braiding knocks extra holes in dead ends so a chase can be escaped by
  // looping around a block instead of dying in a cul-de-sac.
  for (const cell of cells) {
    const wallCount = cell.walls.filter(Boolean).length;
    if (wallCount !== 3 || rng() > braidChance) continue;
    const closed = DIRS.filter((dir) => cell.walls[dir.wall]
      && insideMaze(maze, cell.x + dir.x, cell.y + dir.y));
    if (closed.length === 0) continue;
    const dir = closed[Math.floor(rng() * closed.length)];
    cell.walls[dir.wall] = false;
    cells[cellIndex(maze, cell.x + dir.x, cell.y + dir.y)].walls[dir.opposite] = false;
  }
  for (const cell of cells) cell.visited = false;
  return maze;
}

export function distancesFrom(maze, startX, startY) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: startX, y: startY }];
  dist[cellIndex(maze, startX, startY)] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const here = queue[head];
    for (const next of neighboursOf(maze, here.x, here.y)) {
      const idx = cellIndex(maze, next.x, next.y);
      if (dist[idx] !== -1) continue;
      dist[idx] = dist[cellIndex(maze, here.x, here.y)] + 1;
      queue.push(next);
    }
  }
  return dist;
}

export function pathBetween(maze, fromX, fromY, toX, toY) {
  if (fromX === toX && fromY === toY) return [];
  const cameFrom = new Map();
  const seen = new Set([cellIndex(maze, fromX, fromY)]);
  const queue = [{ x: fromX, y: fromY }];
  for (let head = 0; head < queue.length; head += 1) {
    const here = queue[head];
    if (here.x === toX && here.y === toY) break;
    for (const next of neighboursOf(maze, here.x, here.y)) {
      const idx = cellIndex(maze, next.x, next.y);
      if (seen.has(idx)) continue;
      seen.add(idx);
      cameFrom.set(idx, here);
      queue.push(next);
    }
  }
  if (!seen.has(cellIndex(maze, toX, toY))) return null;
  const path = [];
  let cursor = { x: toX, y: toY };
  while (!(cursor.x === fromX && cursor.y === fromY)) {
    path.unshift(cursor);
    cursor = cameFrom.get(cellIndex(maze, cursor.x, cursor.y));
  }
  return path;
}

export function farthestCell(maze, dist, excluded) {
  let best = null;
  for (const cell of maze.cells) {
    const idx = cellIndex(maze, cell.x, cell.y);
    if (excluded.has(idx)) continue;
    if (!best || dist[idx] > dist[cellIndex(maze, best.x, best.y)]) best = cell;
  }
  return { x: best.x, y: best.y };
}

export function pickSpreadCells(maze, dist, count, rng, excluded, minDist, maxDist) {
  const pool = maze.cells
    .filter((cell) => {
      const d = dist[cellIndex(maze, cell.x, cell.y)];
      return d >= minDist && d <= maxDist && !excluded.has(cellIndex(maze, cell.x, cell.y));
    })
    .map((cell) => ({ x: cell.x, y: cell.y }));
  const picked = [];
  while (pool.length > 0 && picked.length < count) {
    const at = Math.floor(rng() * pool.length);
    const cell = pool.splice(at, 1)[0];
    if (picked.some((other) => Math.abs(other.x - cell.x) + Math.abs(other.y - cell.y) < 3)) continue;
    picked.push(cell);
  }
  return picked;
}

export function hashCell(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
