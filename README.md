# Fortmodd

A 2D, top-down battle-royale prototype built for the modd.io SDK. It is an original browser-game implementation inspired by the broad battle-royale format, using simple shapes instead of external copyrighted art.

## Features in this build

- A larger 4,800 × 3,600 top-down map with villages, warehouses, towers, ruins, a farm, lakes, crates, roads, grass zones, trees, bushes, rocks, and 74 randomized chests.
- A main menu that lists Fortmodd rooms in modd.io's available regions (North America, South America, Europe, and Asia), with quick-join, join-region, create-region-server, refresh, and in-game server switching.
- A waiting screen displays **WAITING FOR PLAYERS...**. Two named bots, **Starta** and **Bothan**, join rooms with one or two human players and are removed when three or more human players are connected.
- Multiplayer movement and mouse aiming through modd.io's deterministic simulation. The character and weapon point toward the mouse, and `predict: 'world'` remains enabled so local shots and hits feel immediate.
- Seven weapons: pistol, assault rifle, shotgun, SMG, sniper rifle, burst rifle, and heavy pistol, each with its own magazine, damage, firing interval, projectile speed, spread, and reload time.
- Starta and Bothan attack any nearby living opponent, including each other, so they do not automatically team up against humans.
- Health and shield, medkits, ammo, wood, a shrinking storm, and wooden-wall building.
- Chest rewards are resolved immediately on the same interaction tick. Hold **E** and the closest chest or ground item is activated as soon as it is within 112 units; the more generous reach avoids precise positioning and there is no pickup cooldown. The local input remains predicted with `predict: 'world'`.
- Rapier 2D deterministic physics for player movement and collisions against map props, built walls, player bodies, and world boundaries. The SDK bundles the pinned dependency into the simulation; the game does not load Rapier from a runtime CDN.
- A distinct color per player for the current round. The color remains the same after death/respawn and is reassigned only when the next round begins.
- A visible ten-second countdown before the first match, followed by six-minute rounds and a ten-second intermission between rounds. Players keep respawning within a round; each new round resets the map, equipment, stats, and player colors.
- Minimap, names, inventory slots, health bars, and touch controls supplied by the SDK.

This is still a playable foundation rather than a full Fortnite feature set: there is no plane/drop phase, parachute, full building editor, or teams yet. The server menu lists **Fortmodd's rooms** across modd.io regions; it does not list servers belonging to other games on the platform.

## Controls

- **WASD / arrow keys** — move
- **Mouse** — aim; hold left mouse button to fire
- **Hold E** — open a nearby chest or pick up nearby loot immediately; the game interacts as soon as you enter range
- **Q** — build a wooden wall (10 wood)
- **R** — reload
- **1 / 2 / 3** — select an occupied weapon slot

## Rapier: compact local runtime (installer v11)

This source ZIP intentionally does not include the heavy `vendor/.../dist` directory. Before importing this version into GitHub/modd.io, extract it locally and run `Install-Rapier-Local.cmd` once. The script verifies the official `@dimforge/rapier2d-deterministic-compat@0.20.0` tarball, then puts only the JavaScript/MJS runtime, WebAssembly binary, and TypeScript declarations into `vendor/rapier2d-deterministic-compat/runtime`. It omits source maps and the duplicate CommonJS build, updates the package entry points, removes `vendor/.../dist`, and keeps the Rapier import local.

The `.gitignore` uses `/dist/`, which excludes only the generated `dist` directory at the repository root. It does not match nested paths. After the installer finishes, upload the updated project contents; the game will not download Rapier from a runtime CDN. The first installer run requires internet.

`predict: 'world'` is unchanged. The installer does not modify game rules or gameplay controls.

## Project structure

```text
Fortmodd/
  moddio.json
  sim.ts
  package.json
  npm/package.json
  npm/package-lock.json
  scripts/Install-RapierLocal.ps1
  Install-Rapier-Local.cmd
  LOCAL_RAPIER_SETUP.md
  llms.txt
  CLAUDE.md
  server.ts
  tsconfig.json
  client/
    index.html
    main.ts
    style.css
```

## Run with the modd.io SDK

Use Node.js 22 or later in a local development environment, from this project folder:

```bash
npm install
npx moddio@latest dev
```

Run the SDK's determinism and multiplayer checks after changes:

```bash
npx moddio@latest test
```

To publish after signing in with the modd.io CLI:

```bash
npx moddio@latest login --site https://www.modd.io
npx moddio@latest publish
```

Publishing is not performed by this archive. The game still needs to be imported into your project/repository and tested in modd.io.

## Importing into your GitHub repository

1. Download and extract `Fortmodd.zip`.
2. Upload the **contents** of the `Fortmodd` folder to the root of your repository (so `moddio.json` and `sim.ts` are at the repository root, not buried in another nested folder).
3. Import or connect that repository in modd.io.
4. Test with one or two human players to check for Starta and Bothan, and three or more humans to verify that both bots are removed. Use the refresh button in the server menu to reload the current Fortmodd room list. If your modd.io game already has a slug, set the optional `"game"` field in `moddio.json` to that exact slug before publishing.

The archive intentionally omits `node_modules`, generated build output, and login tokens. The Rapier runtime is created in the compact `runtime/` folder when you run `Install-Rapier-Local.cmd`; upload the updated `vendor/rapier2d-deterministic-compat` folder after the installer finishes. No nested folder named `dist` remains.

## Bots

The simulation automatically maintains two named bot opponents (Starta and Bothan) when one or two human players are connected, and removes both when 3 or more human players are connected. Starta and Bothan move toward chests and loot, collect items, choose the nearest living opponent regardless of whether that opponent is human or bot, fire their weapons, and respawn using the same match rules as human players. Rifle fire has a 100 ms interval, pistol 250 ms, shotgun 600 ms, and the new SMG, sniper, burst rifle, and heavy pistol have separate tunable firing rates. The SDK predicts the deterministic world locally so shots and hits appear immediately for the shooter. Bot entities live in the deterministic simulation state and are removed when the room has no human players. Shooting responsiveness uses whole-world prediction (`predict: 'world'`) plus weapon-specific firing intervals. This version deliberately leaves that prediction setting unchanged.
