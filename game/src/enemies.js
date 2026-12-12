// The three guardians of the drowned maze, each with a different counter:
//  - Gloom Eel hunts your lamplight: dim the lamp (F) and it loses you.
//  - Chime Crab patrols toward you but freezes solid at a conch blast (Space).
//  - Mirror Stalker moves one cell for every step you take, and never while
//    you stand still: plan the loop that shakes it, waiting will not help.

import { neighboursOf, pathBetween } from './maze.js';

export const GUARDIAN_INFO = {
  eel: {
    name: 'Gloom Eel',
    counter: 'Hunts lamplight — dim your lamp with F to shake it.',
    color: '#7ee787',
  },
  crab: {
    name: 'Chime Crab',
    counter: 'Freezes solid when you blow the conch with Space.',
    color: '#ff9e64',
  },
  stalker: {
    name: 'Mirror Stalker',
    counter: 'Moves only when you move — loop it around a block.',
    color: '#c792ea',
  },
};

export function spawnGuardian(kind, x, y, depth) {
  return {
    kind,
    x,
    y,
    px: x,
    py: y,
    fromX: x,
    fromY: y,
    moveT: 1,
    moveDur: kind === 'eel' ? 0.42 : 0.6,
    wait: Math.random() * 0.4,
    frozen: 0,
    alert: false,
    wanderSeed: Math.floor(Math.random() * 100000),
    speedScale: 1 + (depth - 1) * 0.08,
    trail: [],
  };
}

function beginStep(guardian, next, duration) {
  guardian.fromX = guardian.x;
  guardian.fromY = guardian.y;
  guardian.x = next.x;
  guardian.y = next.y;
  guardian.moveT = 0;
  guardian.moveDur = duration;
}

function stepTowardPlayer(state, guardian, duration) {
  const path = pathBetween(state.maze, guardian.x, guardian.y, state.player.x, state.player.y);
  if (path && path.length > 0) {
    beginStep(guardian, path[0], duration);
    return true;
  }
  return false;
}

function wanderStep(state, guardian, duration) {
  const options = neighboursOf(state.maze, guardian.x, guardian.y);
  if (options.length === 0) return;
  const back = options.filter((o) => !(o.x === guardian.fromX && o.y === guardian.fromY));
  const pool = back.length > 0 ? back : options;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  beginStep(guardian, pick, duration);
}

export function updateGuardians(state, dt, events) {
  for (const guardian of state.guardians) {
    if (guardian.moveT < 1) {
      guardian.moveT = Math.min(1, guardian.moveT + dt / guardian.moveDur);
      const t = guardian.moveT;
      const ease = t * t * (3 - 2 * t);
      guardian.px = guardian.fromX + (guardian.x - guardian.fromX) * ease;
      guardian.py = guardian.fromY + (guardian.y - guardian.fromY) * ease;
      if (guardian.kind === 'eel') {
        guardian.trail.unshift({ x: guardian.px, y: guardian.py });
        if (guardian.trail.length > 14) guardian.trail.pop();
      }
      continue;
    }
    guardian.px = guardian.x;
    guardian.py = guardian.y;
    if (guardian.frozen > 0) {
      guardian.frozen = Math.max(0, guardian.frozen - dt);
      continue;
    }
    if (guardian.kind === 'stalker') continue; // moves only on player steps
    guardian.wait -= dt;
    if (guardian.wait > 0) continue;

    const distToPlayer = Math.abs(guardian.x - state.player.x) + Math.abs(guardian.y - state.player.y);
    if (guardian.kind === 'eel') {
      const senseRange = state.upgrades.soles ? 6 : 9;
      const hunting = !state.player.dim && state.oil > 0 && distToPlayer <= senseRange;
      if (hunting && !guardian.alert) events.push({ type: 'eel-alert', guardian });
      guardian.alert = hunting;
      if (hunting) {
        const pace = (state.upgrades.soles ? 0.5 : 0.4) / guardian.speedScale;
        if (!stepTowardPlayer(state, guardian, pace)) wanderStep(state, guardian, 0.7);
        guardian.wait = 0.02;
      } else {
        // Dim lamp: the eel dozes and drifts, half speed and aimless.
        wanderStep(state, guardian, 0.85);
        guardian.wait = 0.55;
      }
    } else if (guardian.kind === 'crab') {
      guardian.alert = distToPlayer <= 7;
      if (guardian.alert) {
        if (!stepTowardPlayer(state, guardian, 0.58 / guardian.speedScale)) wanderStep(state, guardian, 0.7);
        guardian.wait = 0.1;
      } else {
        wanderStep(state, guardian, 0.75);
        guardian.wait = 0.35;
      }
    }
  }
}

// Called once per completed player step: the Mirror Stalker answers.
export function onPlayerStepped(state) {
  for (const guardian of state.guardians) {
    if (guardian.kind !== 'stalker' || guardian.frozen > 0) continue;
    if (guardian.moveT < 1) continue;
    const dist = Math.abs(guardian.x - state.player.x) + Math.abs(guardian.y - state.player.y);
    guardian.alert = dist <= 8;
    if (dist <= 10) stepTowardPlayer(state, guardian, 0.3);
    else wanderStep(state, guardian, 0.45);
  }
}

export function conchBlast(state) {
  let frozenCount = 0;
  for (const guardian of state.guardians) {
    if (guardian.kind !== 'crab') continue;
    const dist = Math.abs(guardian.x - state.player.x) + Math.abs(guardian.y - state.player.y);
    if (dist <= 6) {
      guardian.frozen = 4;
      frozenCount += 1;
    }
  }
  return frozenCount;
}

export function guardianTouchingPlayer(state) {
  if (state.player.invuln > 0) return null;
  for (const guardian of state.guardians) {
    const dx = guardian.px - state.player.px;
    const dy = guardian.py - state.player.py;
    if (dx * dx + dy * dy < 0.22) return guardian;
  }
  return null;
}
