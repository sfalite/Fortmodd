# Fortmodd v35 — Camera Zoom Correction

## Change
- Corrected camera zoom direction after the previous update used values below 1, which zoomed out.
- Desktop scale: 0.82 → 1.20.
- Narrow/mobile scale: 0.72 → 1.05.
- Camera continues to follow the local player or spectator target, and the build cursor uses the same helper for world-coordinate conversion.
- No gameplay simulation, physics or network code changed in this version.

## Local checks
- Parsed project `package.json` successfully.
- Confirmed `cameraZoomForWidth` remains shared by render viewport and build cursor conversion.
- Confirmed both zoom values are greater than 1, so the visible world area becomes smaller and the player appears closer.
- ZIP integrity verified after packaging.

## Not tested here
- No live modd.io/browser session or official `npx moddio test` was run in this environment. Please verify camera framing and building cursor placement in the browser runtime.
