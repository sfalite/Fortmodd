# v46 validation report

## Implemented
- Restored the parachute visuals, camera zoom, and damage behavior from the v44 base; the v45-only light-red canopy, altitude zoom/scale effect, and global airborne damage immunity are not included.
- Added `pathfinding@0.4.18` and `yuka@0.7.8` in `npm/package.json` and matching lockfile entries (including `heap@0.2.5`, a PathFinding.js dependency).
- Added TypeScript ambient declarations for the two packages, which do not provide the module typings used by this project.
- Bot objective and distant-combat approach navigation use A* paths around blocking map geometry. Yuka fixed-step seek steering smooths those waypoints; target selection, aim/fire logic, and close-range strafe/retreat decisions remain unchanged.
- The navigation grid cache uses a deterministic geometry signature and retains at most three grids. Route arrays and steering direction are plain serializable bot state.

## Checks run
- TypeScript syntax/type check with temporary declarations for unavailable modd.io and Pixi runtime modules.
- `package.json`, `npm/package.json`, and `npm/package-lock.json` parse as JSON and declare matching versions.
- Source assertions verify pathfinding is used for objective and distant-combat movement, Yuka steering is connected to those routes, and v45-only canopy/altitude-camera changes are absent from the v44 base.
- ZIP archive integrity check.

## Not tested here
- Official `npx moddio test` or `moddio engines`.
- Live browser behavior with the actual modd.io room runtime, especially dependency bundling and bots pathing around every obstacle type.
