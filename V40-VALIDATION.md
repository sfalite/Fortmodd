# Fortmodd v40 validation notes

## Implemented
- Added server-authoritative critical-hit metadata and 1.5× damage for 8% of non-explosive bullets.
- Added client-side floating damage numbers, critical-hit styling, a directional damage indicator, and a short elimination feed.
- Added a timed `elite_cache` dynamic event and purple elite chest with six rare/epic drops.
- Added browser-persisted master, weapon, and effect volume sliders plus a mute control using native `HTMLAudioElement` playback.
- Added previous/next spectating controls and left/right arrow-key switching.
- Added a capped ping-adaptive render interpolation buffer and smoothed displayed ping readings, without changing simulation inputs or `predict: 'world'`.

## Checks completed
- TypeScript source check passed with `tsc --noEmit --strict false` and temporary ambient declarations for the modd.io/Pixi modules missing from this extracted workspace.
- Package and game JSON files parsed successfully.
- Confirmed the runtime package files contain no `@pixi/sound` dependency and no Tiled runtime files/preview references.
- ZIP integrity check passed with `unzip -t`.

## Not tested here
- Official `npx moddio test` or `npx moddio engines`.
- Bundling/running inside modd.io or checking the game in an actual browser room.
- Live multiplayer interpolation behavior under measured packet loss/latency.
- Actual audio playback/autoplay policy and UI layout across devices.
