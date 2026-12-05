# Fortmodd v41 validation

- Release: v41.0 / `Fortmodd-v41-plane-sync-pixi-sound.zip`.
- Restored `@pixi/sound` 6.0.3 in `npm/package.json`, matching `npm/package-lock.json`, plus the `Sound` / `sound` imports.
- Native `HTMLAudioElement` audio pools have been replaced by @pixi/sound aliases; the minigun keeps one looping `Sound` instance per active shooter.
- Audio settings (master, weapons, effects, mute) persist with the existing browser key and update Pixi sound pool volumes.
- Airplane passengers use plane-buffer coordinates plus their current seat offset; their individual position-history interpolation is skipped while aboard. The state fed into simulation is not modified.
- The v40 combat feedback, dynamic events, audio settings UI, spectator controls, prediction setting, camera, Rapier, and server integration are retained.
- Static TypeScript syntax/transpile checks, JSON parsing, package-lock consistency, project-content checks, and archive integrity were run locally.
- Not run: official `npx moddio test`, `moddio engines`, live modd.io browser session, browser autoplay/audio validation, or a live two-client airplane drop test.
