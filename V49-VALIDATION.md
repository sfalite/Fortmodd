# Fortmodd v49 validation

## Changes
- Enlarged player and bot rendering by 25% without changing simulation hitboxes or physics.
- Increased camera zoom to 1.45 desktop / 1.28 narrow screens. Input-to-world conversion uses the same shared zoom helper.
- Removed the always-visible minimap. Press M to open/close a large tactical map with a preserved `MAP + LEGEND` section.
- Expanded the map with cached high-resolution coastline/terrain/biomes/roads/obstacles/chests plus coordinate grid, POI labels, loot, vehicles, NPCs, building walls, active event, storm ring, plane, pings and player markers. The MAP + LEGEND panel includes dynamic marker keys.
- Repositioned FPS/ping and kill-feed UI after removing the minimap. Firing is suppressed while the map overlay is open.

## Checks performed
- TypeScript source edits and version metadata reviewed.
- JSON files parsed.
- ZIP archive integrity checked.

## Not yet tested
- The official `npx moddio test` suite and live browser/multiplayer behavior were not run in this environment.
