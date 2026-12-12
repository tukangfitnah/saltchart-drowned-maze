# Saltchart — The Drowned Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/tukangfitnah/saltchart-drowned-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/tukangfitnah/saltchart-drowned-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Saltchart is a maze game about charting a drowned reef before your lamp dies. Across five depths — The Shallows, Coral Galleries, The Sunken Market, Warden Deep and The Drowned Throne — you swim a seeded, braided maze, find the brass key, and reach the chained EXIT gate. The parchment chart inks in as you go, uncharted reef stays sunk in gloom, and every run is timed, step-counted and scored in a HUD that never leaves the screen.

## How it plays

- **Goal always visible:** depth, goal, timer, steps, score, pearls and hearts across the top; lamp oil, the filling chart, the shrine shop and guardian counters down the side.
- **Three guardians, three counters:** the Gloom Eel hunts lamplight (dim your lamp with `F` and it dozes), the Chime Crab freezes solid at a conch blast (`Space`, 8s recharge), and the Mirror Stalker moves one cell for every step you take and never while you stand still — loop it around a block.
- **An economy with a sink:** pearls are the faucet, lamp oil is the recurring sink. Oil burns as you swim; tide shrines sell refills (6 pearls), a Bright Lens upgrade that charts further (12), Quiet Soles that dull the eel's senses (10), and mended hearts (14).
- **Wrong turns cost:** dead ends burn oil and steps against the clock, guardians send you back to the depth's start minus a heart and two pearls, and charting more of each depth pays a chart bonus.
- **Feel:** smooth eased swimming, particles, floating score text, screen shake, a conch shockwave ring, and fully procedural WebAudio — footsteps, pearl chimes, conch blasts and a sparse bubble arpeggio, all synthesized, no audio files.
- **Controls:** `WASD`/arrow keys to swim, or click any charted cell to pathfind there. `F` dim lamp, `Space` conch, `1`–`4` shop, `P` pause, `H` help, `M` mute, `R` restart.

## Structure

Plain static files under `game/`, no build step, no libraries, no network requests — open `game/index.html` in desktop Chrome, or run `node serve.ts` and visit `http://localhost:8080`. The source is split by job: `game/src/maze.js` (seeded generation, braiding, BFS paths), `game/src/enemies.js` (the three guardians and their counters), `game/src/render.js` (maze, diver, guardians, parchment minimap — all art drawn in code), `game/src/audio.js` (procedural WebAudio), and `game/src/main.js` (run state, economy, input, HUD, screens). Deterministic screenshot states live behind `?shot=start|play|shop|win&seed=7` (see `shots.json`); the four screenshots in `screenshots/` are real renders of those states.

`node main.ts` hands the entry in: it copies `game/` and `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts`.
