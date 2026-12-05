# Fortmodd v32 — performance validation

## Changes

- Static map rendering in `drawGround` now uses an on-demand cache of 1024×1024 world chunks drawn into 512×512 transparent canvases. Each cache stores the land base, biome fills and detail, grass tiles/specks, roads, and shoreline. Cached chunks are drawn as PixiJS texture sprites; ocean fill/waves and the rest of the world remain dynamic.
- Cache is invalidated when the biome/road signature changes. Maximum possible island chunk count is 6×5 (30 chunks), at about 1 MiB of raw canvas pixels per chunk before GPU copies.
- PixiJS high-DPI resolution cap lowered from 2× to 1.35×, keeping antialias enabled.
- Reduced tessellation of quadratic/cubic curves, radial gradient rings from 24 to 10, ocean wave density, and detail flecks in cached terrain.
- Added bounded text-width cache, avoids changing a pooled Text node's text/style when unchanged, avoids replacing a Sprite texture when it is unchanged, and removed duplicate `addChild` calls for Text/Sprite nodes.
- Kept current rendering pipeline, PixiJS unsafe-eval compatibility import, Quick Play flow, Rapier physics, DOM server menu, and gameplay simulation intact.

## Local checks

- `tsc --noEmit` over `sim.ts`, `server.ts`, `client/main.ts`, and `client/pixi-renderer.ts` passed using temporary ambient declarations for the SDK packages (not included in the shipped ZIP).
- `package.json`, `npm/package.json`, `npm/package-lock.json`, `moddio.json`, and `tsconfig.json` parsed as JSON.
- ZIP integrity check passed; project folders/files are stored at the archive root.
- Static source check confirms that the dynamic game uses cached chunks in `drawGround`, while the ocean remains animated below transparent land textures.

## Not verified

- The official `npx moddio test`/bundler and live browser runtime were not available in this environment.
- No measured before/after FPS benchmark was recorded. The update reduces repeated terrain Graphics construction, GPU pixel count on high-DPI screens and repeated text/gradient work, but actual gains depend on browser/device and must be checked in the modd.io game.
- Confirm biome edges, road continuity across chunk boundaries, minimap, HUD and FPS after importing. First-time chunk cache creation may create a brief spike as the player enters new map areas.
