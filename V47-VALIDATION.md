# v47 validation report

## Implemented
- Added a central authoritative damage immunity guard: `damagePlayer` exits before all side effects when `target.parachuting` is true.
- This covers the shared damage path for bullets, explosive damage, NPC attacks, storm/overtime damage, and vehicle impacts. Additional existing checks already skip parachuting players for vehicle impact and NPC target selection.
- Immunity ends on the existing authoritative landing transition when `parachuteFrames <= 0` and `parachuting` is set to false.
- Preserved v46 parachute visuals/zoom/control, PathFinding.js 0.4.18, Yuka 0.7.8, PixiJS 8, @pixi/sound 6.0.3, and Rapier 2D.

## Checks run
- Source assertions for central parachute damage guard and that it precedes all mutation of health/shield/damage metadata.
- JSON parsing and version consistency for `package.json`, `npm/package.json`, and `npm/package-lock.json`.
- ZIP archive integrity check.

## Not tested here
- Official `npx moddio test` / `moddio engines`.
- Live browser test confirming immunity against every damage source, and confirming damage returns on the first tick after landing.
