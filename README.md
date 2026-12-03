# Fortmodd

A 2D, top-down battle-royale prototype built for the modd.io SDK. It is an original browser-game implementation inspired by the broad battle-royale format, using simple shapes instead of external copyrighted art.

## Features in this first playable build

- Top-down map with houses, trees, rocks, trails, treasure chests, and loot.
- Multiplayer movement and aiming through the modd.io deterministic simulation.
- Pistol, assault rifle, shotgun, projectiles, damage, eliminations, and short respawns for testing.
- Health and shield, medkits, ammo, wood, and a shrinking storm.
- A basic building mechanic: press **Q** to place a wooden wall for 10 wood.
- Minimap, player names, inventory slots, health bars, and touch controls supplied by the SDK.

This is a first playable foundation, not a complete Fortnite feature set yet: it does not include a plane/drop phase, parachutes, a full building editor, teams, or a winner/round-end screen. Players respawn after five seconds so multiplayer combat can be tested continuously.

## Controls

- **WASD / arrow keys** — move
- **Mouse** — aim; hold left mouse button to fire
- **E** — open a nearby chest or pick up nearby loot
- **Q** — build a wooden wall (10 wood)
- **R** — reload
- **1 / 2 / 3** — select an occupied weapon slot

## Project structure

```text
Fortmodd/
  moddio.json
  sim.ts
  package.json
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
4. Test the draft with two players if possible. If your modd.io game already has a slug, set the optional `"game"` field in `moddio.json` to that exact slug before publishing.

The archive intentionally omits `node_modules`, generated build output, and login tokens.
