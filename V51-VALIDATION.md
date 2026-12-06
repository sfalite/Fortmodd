# Fortmodd v51 — validation notes

## Base and Modu removal
- Based on v49, the latest available package without the Modu-compatible bridge.
- Removed the Modu bridge/worker/tools entirely by using the v49 base.
- Kept modd.io SDK, PixiJS 8, Rapier 2D, Yuka, PathFinding.js and @pixi/sound.

## Changes
- Added an owner-only developer suite. F8 and the suite button are available only when the local player's displayed name is exactly `free2win` (case-insensitive comparison).
- Added live client performance diagnostics and a rolling frame-render-time graph; heap metrics appear only if the browser exposes `performance.memory`. Network bytes are explicitly not guessed because the SDK does not expose them here.
- Added an ECS-style read index for inspecting entity categories and positions without replacing the authoritative simulation or duplicating physics.
- Added a world/event director inspector and JSON world-summary export, including a reproducible fingerprint of the current generated map.
- Added a map POI JSON editor. It validates coordinates, radius, IDs and entry count; Download JSON works locally, while Save Draft uses `project.saveFile` and depends on modd.io editor-preview permissions. Saving creates a draft data file and does not publish automatically or mutate the current authoritative match.
- Expanded NPC combat memory: guards/scouts remember a player who damaged them for a limited time and can react at a longer range.
- Added an authoritative lightning-storm dynamic event with visual flashes and a marked weather area.
- Kept the existing procedural map generation, Yuka + PathFinding bot navigation, dynamic event director and PixiJS weather rendering; the new suite inspects these systems instead of creating duplicate engines.
- Enabled the `maps/` folder for preview draft writes in `moddio.json`.

## Checks
- ZIP structure, JSON files and source text were checked locally.
- TypeScript was run with the globally available compiler. The project cannot fully type-check in this container because the modd.io SDK and runtime dependencies are not installed; the output shows missing module/type declarations from the environment.
- `npm install --package-lock-only` for an additional bitECS package timed out, so no unverified package was added. The inspector uses a lightweight in-project ECS-style index instead of adding an unresolved dependency.
- Official `moddio test`, `moddio engines`, browser gameplay and live multiplayer were not run. Please test the ZIP in modd.io Preview before publishing.
