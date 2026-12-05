# Fortmodd v38 — PixiJS Sound only cleanup

- Removed all Tiled-only integration code, map files, tileset image, synchronization script, and workflow documentation.
- Preserved the procedural world rendering path and the `@pixi/sound` 6.0.3 dependency.
- Updated the project version to 0.38.0 and removed the `tiled:sync` script.
- Static checks to run before delivery: TypeScript syntax/reference scan, JSON parsing for manifests/lockfile, and ZIP integrity validation.
- Not tested here: official `npx moddio test`, the modd.io bundle build, a live browser session, or audible playback under browser autoplay restrictions.
