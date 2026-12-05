# Fortmodd v39 — Native browser audio

- Removed the `@pixi/sound` import and replaced its playback logic with the existing browser-native `HTMLAudioElement` audio pools.
- Removed `@pixi/sound` from `npm/package.json` and `npm/package-lock.json`; PixiJS 8 and Rapier 2D remain installed.
- Kept the procedural world renderer; Tiled remains removed.
- Static validation: TypeScript source markers and audio references checked, package JSON and lockfile parse, no `@pixi/sound` dependency/import remains, and ZIP integrity checked.
- Not tested here: official `npx moddio test`, modd.io browser bundle, audible playback, or a live multiplayer room.
