# Fortmodd v48 — Performance validation

## Changes
- PixiJS pooled Graphics/Text/Sprite/mask/clip objects keep their active display-list order between frames; unused trailing children are pruned rather than clearing the entire scene graph.
- Terrain biome/road signature checks run at round/phase boundaries, not every RAF.
- Physical-debris smoothing avoids temporary filter/map/remap allocations on each render frame.
- Worker callback entity-correction capture operates on existing arrays; loot/audio/career snapshots no longer stringify and parse JSON every state callback; spatial hashing avoids numeric-string allocations; live scene maps update in-place.
- Cursor and spectator DOM writes are guarded.
- Bot navigation geometry hash is cached per simulation frame. Rapier's ID-sorted collections are cached with source-reference validation, preserving deterministic ordering. Destroyed-part shape key no longer sorts an allocated copy each tick.

## Report interpretation
The user-supplied telemetry is from modd.io **v54**, but the latest source package that could be inspected in this session was **v47**. The report also mixes apparent duration units: the prompt describes a long frame of about 2.9 seconds, while the tabular entries say `2.898 ms` and `2.818 ms`; verify the original export units before comparing results. The minified names `LM()`, `Kn()` and `g2()` do not map directly to Fortmodd source without a v54 source map/bundle. The most concrete rendering bottleneck found in the available source was `PixiCanvasContext.clearRect()`, which called `root.removeChildren()` plus `removeChildren()` on every clip container on every RAF, then reattached the pooled nodes during drawing. Other repeated allocations were found in debris smoothing, scene-map refresh, and path/physics helper functions.

## Checks
- TypeScript source check using temporary ambient declarations for SDK/runtime modules: **passed** (`tsc --noEmit --strict false`).
- JSON manifests: checked separately.
- ZIP integrity: checked separately.
- Not run: official `moddio test`, live-browser performance profiler, cross-client deterministic test, or real modd.io session. Do not interpret this as a measured FPS/freeze reduction until v48 is imported and telemetry is captured again.
