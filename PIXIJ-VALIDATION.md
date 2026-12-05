# Fortmodd v29 — PixiJS full-renderer validation

## Implemented
- Added `pixi.js@8.23.0` to `npm/package.json` and the runtime dependency lockfile.
- Added `client/pixi-renderer.ts`, a pooled Canvas-style compatibility adapter backed by PixiJS `Application`, `Container`, `Graphics`, `Text`, and `Sprite` objects.
- Routed the full existing game-canvas rendering path through PixiJS: map, ocean/biomes, buildings and props, vehicles, players/bots/NPCs, loot, walls, effects, weather, minimap, telemetry, debug/collider overlays and phase/victory UI.
- Preserved the existing modd.io simulation, Rapier integration, input controls, game logic and DOM-based server menu/brand overlay.
- Keeps a DOM status message visible if PixiJS initialization itself fails.
- Added additive blending support for the existing `lighter` effect path and dashed path strokes. Radial gradients and Canvas shadow blur remain approximations.

## Local checks completed
- `tsc --noEmit` passed for `client/main.ts` and `client/pixi-renderer.ts` using temporary ambient declarations for `pixi.js` and `@moddio/client/browser`. This is not a check against the real published PixiJS/SDK type declarations.
- `package.json`, `npm/package.json`, `npm/package-lock.json`, `moddio.json`, and `tsconfig.json` parse as JSON.
- Static source checks confirm the primary game canvas is passed to PixiJS and the game renderer no longer calls `getContext('2d')` on that canvas. The minimap background cache and text measurement use off-screen canvases only.
- ZIP integrity checked after packaging.

## Not verified here
- npm could not download packages in this environment because registry DNS/network access was unavailable; therefore the package lock was not checked by a real `npm install`/`npm ci`.
- The official `npx moddio test` and actual modd.io bundler have not run.
- No browser-based visual regression test or live multiplayer session was available. Rendering fidelity, clipping/masks, layering, browser GPU fallback, mobile sizing and frame rate must be checked in the actual modd.io runtime before publishing.

## Known compatibility limitations
- The Canvas-style adapter approximates radial gradients with layered circles and shadow blur with strokes. It supports additive `lighter` blending; other non-default compositing modes are best effort.
- `lineDashOffset` and source-rectangle cropping for `drawImage` are not implemented (the current game does not use source cropping on the primary canvas).
- The static minimap base is still rasterized in an off-screen Canvas 2D canvas and then drawn into the PixiJS scene as a texture; live minimap markers are PixiJS objects.
- The HTML server menu and brand overlay intentionally remain normal DOM UI. The complete game viewport scene itself is rendered by PixiJS.


## v30 hotfix notes

- Added `import 'pixi.js/unsafe-eval'` before all runtime PixiJS imports. PixiJS 8.23.0 officially exports `./unsafe-eval` and its module applies renderer/shader/uniform polyfills specifically for environments that block `new Function`/eval. Source checked against the published PixiJS 8.23.0 package metadata.
- Quick Play treats `!currentGame` as an initial join even when `initialMenu` was not set, covering the stale visible menu after an earlier boot rejection.
- Full browser execution in modd.io has not been performed from this environment; confirm with a real room join after importing.


## v30 CSP startup fix

The PixiJS 8.23.0 compatibility module `pixi.js/unsafe-eval` is imported before `pixi.js` renderer symbols. The published module was checked and it overrides unsafe-eval checks plus installs shader, uniform, UBO, and particle update polyfills. Quick Play now takes the initial room-join path whenever `currentGame` is absent, including after an earlier startup failure. The real modd.io bundler and live join have not been run here.
