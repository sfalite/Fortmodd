# Fortmodd v36 — SDK Cloud Saves, Rooms and Reconnect

## Changes
- Added platform-backed career-profile saves through `ctx.out({ save, player })` and `server.ts` `room.save.get/set` hooks.
- Added `careerLoaded` room event so the saved profile is loaded into the authoritative simulation on join.
- Career progression is now tracked in the deterministic simulation: wins, matches, kills, damage, best round stats, POI visits, loot/progression pickups, driving time and unlock titles.
- Save payload is small and contains career counters only; live inventory, match secrets and physics objects are not saved.
- Save updates are throttled to at most every 100 frames for ordinary progress, with immediate saves for round/win milestones and a flush on disconnect/leave when a save is dirty.
- Added simulation disconnect/reconnect hooks: neutralize held inputs while disconnected and reset transient inputs on reconnect.
- Enhanced the server menu using the official `pageRooms`, `joinRoom`, and `switchRoom` APIs already in use: nearest region badge and server version label.
- Added `test:engines` script for cross-engine determinism checks.

## Validation performed locally
- JSON parse validation for `moddio.json`, root `package.json`, and `npm/package.json`.
- TypeScript syntax/type check using temporary ambient declarations for SDK modules, because this environment does not have the complete modd.io SDK installed.
- ZIP integrity check.

## Not verified here
- `npx moddio test`, `npx moddio engines`, `npx moddio play` and a live multi-client modd.io session were not executed.
- Cloud saves must be verified on the published game: join, gain progress, leave, rejoin (including a different server), and check that the career profile is restored.
