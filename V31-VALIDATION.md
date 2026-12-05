# Fortmodd v31 — Terrain and biome rendering validation

## Change

The map render pass in `client/main.ts` no longer uses the Canvas-style `clip()` adapter for the ocean-wave pass or the island terrain pass. The PixiJS compatibility layer implements clipping with nested masks, and the runtime symptom reported after v30 was that the biome and other ground details did not appear. The scene now paints ocean waves first, fills the island silhouette over them, then draws generated biomes, ground variation, and roads directly as PixiJS display objects.

The procedural ground-detail tiles are clamped to `LAND_MARGIN` and the corresponding far-side boundaries to prevent grass tile details from drawing onto the ocean after removing the land clip. Map generation already positions biomes and roads inside the island interior. The rest of the renderer, PixiJS CSP import, Quick Play logic, Rapier integration, game UI, and assets are preserved from v30.

## Local validation

- Checked that `client/main.ts` no longer calls the Pixi adapter's `clip()` from `drawGround`.
- Checked the exact `drawGround` save/restore count and preserved the road pass state nesting.
- `package.json`, `npm/package.json`, `npm/package-lock.json`, `moddio.json`, and `tsconfig.json` parse as JSON.
- ZIP integrity checked after packaging.

## Not verified

- The official modd.io build and a live browser visual test could not be run here. Confirm the land silhouette, ocean, biomes, roads, edges, map obstacles, and minimap after importing.
- The diagnosis is based on the Canvas-style clipping/mask path and the reported runtime symptom; the actual modd.io visual output still needs confirmation.
