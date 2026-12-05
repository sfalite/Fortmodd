# Fortmodd v45 validation

## Implemented
- Replaced the previous small yellow canopy with a large, top-down light-red canopy and visual suspension lines above the player's character. Local parachute canopy renders extra large.
- Added camera zoom scaling during descent: up to 2.2x the base zoom when parachute time begins, returning smoothly to standard zoom as `parachuteFrames` decreases. Mouse world-position calculation uses the same zoom.
- Remote parachutists scale relative to the local player's remaining parachute time: less time remaining means smaller visuals, more time means larger visuals. Scale is clamped to 0.58–1.45.
- Added a central invulnerability guard to `damagePlayer` while a player is in-plane or parachuting, covering bullet damage, explosions, storm damage, vehicle impact damage and NPC attacks that route through the function. Players become damageable again once the simulation sets `parachuting` to false on landing.
- Updated package version and README to v45; preserved the v44 storm tint and all previous features.

## Checks performed
- TypeScript static check using temporary declarations for dependencies unavailable in this workspace.
- JSON parse checks for package metadata and SDK configuration.
- Targeted source assertions for canopy color/shape, zoom progression, relative player scale, and the damage guard.
- ZIP archive integrity checked with `unzip -t`.

## Not performed
- No official `npx moddio test` / `moddio engines` run and no actual browser or live multiplayer test. The visual scale/zoom and invulnerability still need confirmation in modd.io.
