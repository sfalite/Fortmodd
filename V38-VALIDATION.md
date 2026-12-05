# Fortmodd v38 — Historical validation (superseded by v39)

- v38 removed the Tiled-only integration code, map files, tileset image, synchronization script, and workflow documentation.
- v38 briefly preserved `@pixi/sound` 6.0.3. Version 39 removes that dependency and restores browser-native `HTMLAudioElement` audio.
- The procedural world rendering path remained the only map path.
- Historical note: v38 was not tested with the official `npx moddio test`, a live browser session, or audible playback under browser autoplay restrictions.
