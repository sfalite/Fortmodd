# Fortmodd v51 — Owner Developer Suite and World Systems

**Current build.** v51 builds on the v49 tactical-map release, removes the Modu-compatible bridge by returning to the v49 base, and adds the owner-only developer suite, map POI draft editor, ECS-style entity inspector, enhanced NPC alert memory, and a new lightning-storm event. It keeps the v48 browser-freeze optimizations, v44 parachute behavior, Yuka + PathFinding.js, PixiJS 8, `@pixi/sound`, Rapier 2D, the storm, and previous features.

## v49 — Character scale and full tactical map

- Player and bot visuals are 25% larger; simulation collision sizes and physics are unchanged.
- Camera zoom is 1.45 on desktop and 1.28 on narrow screens. Mouse aiming/build-coordinate conversion uses the same zoom helper.
- The minimap is no longer drawn in the HUD. Press M to open or close a large centered tactical map with coastline, terrain/biomes, roads, obstacles, chests, POI labels, coordinate grid, loot, vehicles, NPCs, walls, dynamic events, storm, plane, pings, and live player/bot markers. The MAP + LEGEND section is preserved and extended with keys for live markers.
- FPS/ping and kill feed are repositioned after removal of the minimap. Firing input is disabled while the full map is open.
- The full map is a client-side overlay only; gameplay simulation and multiplayer state are not changed.
- Validation limits: source and JSON checks and ZIP integrity are checked locally; the official modd.io test suite and live browser/multiplayer session have not been run.

---


## v48 — Browser freeze and frame-time reduction

- **PixiJS display-list pooling:** the renderer no longer removes every root child and empties all clip containers on each animation frame. It reuses pooled `Graphics`, `Text`, `Sprite`, mask, and clip objects in stable child order, and trims only unused trailing children after a frame. The fast path checks the expected child at the current slot instead of calling `children.indexOf()` for every primitive.
- **Static terrain cache:** terrain-map signatures are recomputed at round/phase boundaries instead of rebuilding biome/road strings on every RAF.
- **Render-state debris smoothing:** removed per-frame `filter` → `Map` → `map` allocations by smoothing physical debris in one pass and only copying when a visual correction is needed.
- **Worker snapshot handling:** correction capture consumes vehicle/NPC/prop/debris arrays directly instead of mapping each entity to a temporary object; debris filtering is done in loops. Loot/audio and career-change detection now compare small in-memory snapshots instead of doing `JSON.stringify()` and `JSON.parse()` on almost every state callback.
- **Scene indexes:** spatial signatures hash numeric bucket coordinates directly without converting every cell coordinate into temporary strings. Current-ID maps update in place and prune only when membership changes.
- **DOM writes:** cursor and spectator controls update DOM properties only when values actually change.
- **Deterministic simulation:** bot navigation geometry is hashed once per simulation frame even when multiple bots request routes in the same tick. Rapier entity collections reuse cached sorted views until member references/order change, preserving the deterministic sort order. Destroyed-building shape keys no longer allocate/sort a copied list of destroyed parts every physics tick.
- The supplied report is for **v54**, while the latest source ZIP/repository available for inspection was **v47**. The minified names `LM()`, `Kn()` and `g2()` do not identify Fortmodd source functions without the v54 bundle/source map. The report also appears to mix seconds and milliseconds for the worst frame, so verify units in the original export. These changes fix verifiable hot paths in the available source and might not include code added to v54.
- **Validation limits:** TypeScript is checked with temporary ambient declarations for unavailable runtime packages; JSON/manifests and ZIP integrity are checked. This environment has not run official `moddio test`, a browser profiler, or a live player-minute benchmark, so the actual freeze reduction must be confirmed after importing v48.


---

## v47 — Parachute immunity guard

- The authoritative `damagePlayer` entry point now returns immediately while `target.parachuting` is true. This blocks damage from bullets, explosive splash, NPC attacks, storm/overtime damage, and any other systems routed through the shared damage function.
- The guard runs before health/shield changes, damage statistics, hit feedback, kill attribution, and healing interruption are updated.
- Existing vehicle impact damage and NPC targeting already exclude parachuting actors; those guards are retained.
- Immunity ends when the authoritative parachute timer expires and the player/bot transitions to landed (`parachuting = false`). The airplane state itself is not made invulnerable by this change.
- **Validation limits:** source-level assertions, JSON/lockfile checks, TypeScript check (if the available project compiler allows without the SDK runtime), and ZIP integrity are checked locally. No official modd.io determinism test or live multiplayer session was run.

---

# Fortmodd v46 — Bot Navigation AI (PathFinding.js + Yuka)

**Current build.** This version is based on v44, so it restores the previous parachute visuals, camera zoom and damage behavior, without the v45 top-down red canopy, altitude-based camera zoom, relative airborne player scaling, or global airborne damage immunity. It preserves the v44 mouse-guided, faster 9-second descent, storm overlay, sound, Rapier physics, and the earlier gameplay features.


## v46 — bot navigation libraries

- Added **PathFinding.js 0.4.18** to plan grid-based routes around buildings, trees, rocks, other solid terrain, and player-built walls while the bots move toward loot, chests, and general objectives. The navigation grid is cached from deterministic map geometry and refreshed when geometry changes.
- Added **Yuka 0.7.8** for fixed-step seek steering along navigation waypoints. Rapier remains authoritative for collisions and final movement; the AI libraries only decide the bots' requested movement direction.
- Bots use PathFinding.js + Yuka both when approaching distant combat targets and when navigating toward loot/chests/objectives. Close-range strafing/retreat, target selection, aiming and firing decisions are preserved.
- No Solo/Duo/Squad selection was added.
- **Validation limits:** TypeScript, package manifests, JSON, navigation integration assertions, and ZIP integrity are checked locally. The official modd.io determinism test and an in-game multiplayer run remain to be performed.

---

# Fortmodd v44 — Blue Storm Overlay and Mouse-Guided Parachute

**This is the current build.** It retains PixiJS 8, `@pixi/sound` 6.0.3, Rapier 2D, the v41 plane-passenger visual correction, v42 vehicle-contact damage safeguards, and the higher render resolution. No Solo/Duo/Squad mode selector was added.


## v44 — Storm overlay and parachute improvements

- **Restored the translucent blue storm outside the safe circle.** The PixiJS Canvas-style renderer does not fully implement Canvas `evenodd` fill semantics, which caused the previous compound rectangle/circle path to lose the outside tint. The zone is now drawn as radial polygons clipped to the world rectangle, so the interior safe circle remains clear while the exterior map gets a transparent blue overlay. The effect is skipped while the circle contains the full map to avoid needless draw work.
- **Mouse-guided parachute steering.** During descent, human players glide toward the world position under the cursor. WASD remains a fallback if the cursor is very close to the character; bots keep their AI steering.
- **Faster glide and longer control window.** Parachute control speed increases from 3.8 to 5.8 world units per simulation tick, and the steering duration increases from 70 frames (3.5 seconds) to 180 frames (9 seconds). Movement stays inside the island's safe land margin. HUD instructions now explain mouse steering.
- Preserves v43 gameplay features, PixiJS 8, `@pixi/sound` 6.0.3, Rapier 2D, the airplane passenger interpolation fix, the vehicle-contact damage guard, higher render resolution and `predict: 'world'`.
- **Validation limits:** source-level TypeScript checks with temporary declarations for unavailable SDK/render packages, JSON parsing, targeted source assertions, and ZIP integrity are checked locally. A real browser visual test and live modd.io parachute/multiplayer tests have not been run here.

---

## v43 — The seven requested feature upgrades

- **Phased safe zone:** the storm now contracts in four readable stages with short regroup windows, then enters a final overtime collapse. The HUD names each phase and displays the next phase timer.
- **Usable healing inventory:** pick up medkits (up to 3) and bandages (up to 5). Press **H** to apply one while standing still. A medkit heals up to 55 HP after 2.5 seconds; a bandage heals up to 22 HP after 1.25 seconds. Moving, firing, entering a vehicle/plane, parachuting, or taking damage interrupts the use. Bots can also use their healing inventory.
- **Map pings:** press **C** to mark the world position under the cursor. The marker appears in the world and on the minimap for 11 seconds; a 1.5-second cooldown prevents accidental ping spam. In the current free-for-all rules pings are private to the player who placed them, not shared with other players.
- **Vehicle maintenance:** repair kits add up to 45 HP with **V** and fuel cans add up to 350 fuel with **F**, while near a vehicle or while seated in it. Kits/cans stack to 3. Existing vehicle health, fuel, damage smoke and fire visuals remain.
- **Weapon loot rarity:** common through legendary rarity is shown by floor-loot glow/color and weapon-slot borders. Higher weapon rarity adds a modest deterministic damage bonus; general chest/event loot favors ammo, healing and common weapons, while high-end weapons have lower odds. Chests and events can roll rarity upgrades/downgrades.
- **More destructible environment:** bushes now have low durability and can be shot away without stopping bullets; they drop a small amount of wood. Trees, rocks, cacti, buildings, crates, barrels and other destructibles keep their established effects and rewards.
- **Expanded round statistics:** the winner table includes kills, damage dealt, damage taken, survival time (including the airplane/parachute phase), and loot collected. Player ranking remains visible in the row order. Career persistence from v36 stays in place.

### Controls added in v43

- **H** — use medkit or bandage (healing takes time and is interrupted by movement, firing or damage).
- **C** — place a private marker at the cursor position.
- **V** — repair a nearby/current vehicle with a repair kit.
- **F** — refuel a nearby/current vehicle with a fuel can.

See `V43-VALIDATION.md` for checks performed and remaining live-test limitations.

---

## v42 — Vehicle contact damage fix and higher resolution

- **Safer car contact:** a vehicle can damage players/NPCs only when it has a valid seated driver and is moving at a clear impact speed (6 pixels per tick or higher). Unoccupied cars that coast or are nudged by foot traffic no longer cause damage. The damage check also hugs the actual vehicle collider more closely, and impact damage cooldown is longer to prevent rapid repeated hits.
- **Higher render resolution:** PixiJS output and text rasterization now use a 1.5× minimum and a 2× maximum device-pixel ratio (previously capped at 1.35×), improving sharpness even when the display reports a 1× scale while avoiding uncapped rendering cost.
- **Sharper terrain:** cached ground chunks render at 0.75× scale instead of 0.5×, preserving more grass/road/biome detail. This moderately increases cache memory use; actors and HUD were already rendered at the renderer's active resolution.
- Preserves `@pixi/sound` 6.0.3, airplane passenger interpolation fix, v40 combat feedback, Elite Cache event, audio settings, spectator controls, Rapier physics, and `predict: 'world'`.
- **Validation limits:** source-level TypeScript check, JSON and lockfile checks, and ZIP integrity are checked locally. A live modd.io run and impact testing with multiple clients still need to be performed in the actual game.

# Fortmodd v42 — Vehicle Contact Fix and Resolution Update

## v41 — Airplane passenger sync and @pixi/sound restored

- Restored `@pixi/sound` 6.0.3 for PixiJS 8 and moved weapon/effect playback plus looping minigun audio back to the Pixi sound backend. Master, weapon, effects, and mute controls still apply through the existing settings UI.
- Fixed plane passenger rendering: passengers are no longer interpolated independently from the plane. Each passenger follows the same buffered plane position with their fixed seat offset, then switches to the parachute position only when the simulation changes their state. This avoids the visual drift that can make passengers appear to leave and re-enter the plane.
- Kept all v40 features: combat feedback/kill feed, Elite Cache supply event, saved audio settings, spectator target cycling, and adaptive remote-entity smoothing.
- Validation: TypeScript syntax/transpile, JSON and dependency-lock consistency, targeted plane-buffer invariants, no Tiled files, and ZIP integrity checked locally. The official modd.io determinism test and live multiplayer flight/audio checks have not been run in this environment.

# Fortmodd v41 — Plane Passenger Sync and Pixi Sound

## v40 — All five gameplay and stability improvements

- **Combat feedback:** critical hits can occur on non-explosive shots, use a brighter projectile trail and deal 1.5× damage; floating damage numbers, a directional damage arrow, and a timed elimination feed make fights easier to read.
- **Dynamic objectives:** the existing supply drops, loot surges and convoy events remain. A new purple elite cache descends visibly and opens into six rare/epic loot items, encouraging players to contest the landing area.
- **Audio settings:** in-game settings control master volume, weapon volume and gameplay-effect volume independently. Audio can be muted; preferences are saved in this browser. Audio remains native `HTMLAudioElement` rather than `@pixi/sound`.
- **Spectator controls:** eliminated players can switch the camera among living players with the on-screen previous/next controls or the left/right arrow keys.
- **Multiplayer rendering:** added a small ping-adaptive interpolation buffer for remote players, vehicles, NPCs, physics props, debris and the plane. Ping display readings are smoothed; simulation state and `predict: 'world'` remain unchanged. The buffering is visual only and uses a capped delay to limit input-feel cost.
- **Validation limits:** TypeScript checks with temporary declarations for absent modd.io/Pixi runtime packages, static JSON parsing, dependency-reference checks, and ZIP integrity checks passed locally. No official `npx moddio test`, embedded browser run, or live two-player session was available; network smoothing and combat feedback still need gameplay verification in a real room.

## v35 camera framing fix
- Corrected the previous zoom direction: desktop camera scale is now **1.20** (from 0.82), and narrow/mobile camera scale is **1.05** (from 0.72). Values above 1 zoom in and show less of the world around the player.
- The camera remains centered on the followed player (or the spectated living player).
- Aim/build cursor world-coordinate conversion uses the same camera zoom helper to keep build placement aligned.
- All v34 audio synchronization, vehicle impact, PixiJS rendering, map caching, biome rendering, CSP compatibility and Quick Play fixes are retained.

# Fortmodd v32 — PixiJS Rendering Performance Update

**Build v0.32 — caches static terrain into PixiJS texture chunks, reduces per-frame graphics work, caps high-DPI rendering cost, and keeps the v31 terrain fix plus v30 CSP/Quick Play fixes.**

A 2D, top-down battle-royale prototype built for the modd.io SDK. It is an original browser-game implementation inspired by the broad battle-royale format, using simple shapes instead of external copyrighted art.

## v32 rendering performance update

- **Cached static terrain chunks:** the island base, biomes, grass flecks, roads and shoreline are rasterized once per visible 1024×1024 world chunk into a half-resolution offscreen canvas, then rendered by PixiJS as texture sprites. The animated ocean stays dynamic below the land layer. This replaces repeated per-frame reconstruction of hundreds of ground/biome/road graphics with a small number of cached sprites.
- **Automatic cache refresh:** chunk textures are invalidated if the procedural biome or road layout changes, so a new map is not stuck showing stale terrain.
- **Lower GPU pixel cost:** PixiJS backing-buffer resolution is capped at 1.35× instead of 2× on high-DPI screens, keeping anti-aliasing enabled while reducing the number of rendered pixels.
- **Less geometry and gradient work:** quadratic and cubic curve tessellation is reduced, radial-gradient approximations use 10 rings instead of 24, and ocean waves use a wider spacing. Biome flecks and grass specks are reduced slightly in the cached ground to preserve detail while reducing draw work.
- **Text and sprite reuse:** repeated Canvas-style text measurements are cached, pooled text only changes when content/style changes, and reused sprites only replace textures when the texture differs. Duplicate re-adds of text and sprites were removed.
- **Visual tradeoff:** the cached ground texture uses half resolution to reduce memory and upload bandwidth; buildings, actors, vehicles, the HUD, effects and other dynamic objects remain rendered by PixiJS at the active renderer resolution. The first visit to a terrain chunk may briefly cost more while its cache is built; later frames reuse the texture.
- **Validation limits:** local TypeScript checks with temporary SDK declarations, JSON parsing, and ZIP integrity checks passed. No live modd.io FPS measurement or official `npx moddio test` was available here, so the FPS improvement is an engineering optimization, not a measured benchmark claim.

## v30 startup hotfix

- Imports `pixi.js/unsafe-eval` before initializing PixiJS. This is the official PixiJS 8 compatibility subpath and applies the renderer/shader/uniform polyfills for environments that block `new Function`/eval.
- Fixes the menu recovery path: if no client game worker exists, Quick Play and room join actions use the initial join flow even when `atMenu()` did not finish earlier. This prevents Quick Play from silently doing nothing after a boot failure.
- The server list refresh remains independent, so it can display rooms while the renderer initializes or a startup error is being diagnosed.
- Validation caveat: source-level TypeScript checks with temporary SDK declarations and package/ZIP integrity checks were performed; an official modd.io bundle and live multiplayer join still need to be tested in the platform.

## Features in this build

- A procedural 6,000 × 4,500 island map with an ocean coastline, randomized settlement positions, small/medium/large/giant enterable buildings with interior rooms and corridors, desert and snow biomes, forests, wetlands, connecting dirt roads, trees, cactus, rocks, ruins, lakes and indoor/outdoor loot chests.
- A main menu that lists Fortmodd rooms in modd.io's available regions (North America, South America, Europe, and Asia), with quick-join, join-region, create-region-server, refresh, and in-game server switching.
- A waiting screen displays **WAITING FOR PLAYERS...**. Two named bots, **Starta** and **Bothan**, join rooms with one or two human players and are removed when three or more human players are connected.
- Multiplayer movement and mouse aiming through modd.io's deterministic simulation. The character and weapon point toward the mouse, and `predict: 'world'` remains enabled so local shots and hits feel immediate.
- **Rapier 2D physics:** the deterministic modd.io SDK driver now simulates player/NPC collisions, vehicle movement and actor pushing, with solid colliders for buildings, trees, rocks, lakes, player-built walls and map boundaries. Loot and chests get non-blocking pickup sensors. The existing `predict: 'world'` mode is retained.
- Expanded weapon roster: pistol, heavy pistol, assault rifle, carbine, SMG, burst rifle, marksman rifle, sniper rifle, shotgun, minigun, grenade launcher, grenade, and energy blaster. Each has its own magazine, damage, firing interval, projectile speed, spread, and reload time. Explosive items create visible blast effects and use a dedicated synthetic game SFX.
- Starta and Bothan attack any nearby living opponent, including each other, so they do not automatically team up against humans.
- Health and shield, large shields, health packs, ammo boxes, wood, coins, temporary speed boosts, storm protection, a loot magnet, new weapon drops, grenade/blast effects, pickup audio, a shrinking storm, and wooden-wall building.
- Chest rewards are resolved immediately on the same interaction tick. Hold **E** and the closest chest or ground item is activated as soon as it is within 112 units (the loot magnet temporarily extends the range); the more generous reach avoids precise positioning and there is no pickup cooldown. The local input remains predicted with `predict: 'world'`.
- Chest opening now requires a clear line of sight: building walls, player-built walls, trees, rocks, cactus, and other solid map objects block interaction. Bots use the same visibility test when choosing a chest target.
- Biomes are rolled anew for every round: desert, snow, forest, and wetlands each receive one to three randomized elliptical regions with independently randomized positions, dimensions, and rotations; grassland fills the remaining map.
- Kills, deaths, and damage dealt reset at each new round, while cumulative wins are preserved and synchronized by player ID.
- A distinct color per player for each round. Colors remain stable during that round and are reassigned when the next round begins.
- A visible ten-second countdown, airplane drop route, steerable parachute, and ten-second winner-screen countdown before the next round. Eliminated players become spectators and stay out until the next round; when one survivor remains, a winner screen appears. After six minutes, overtime storm damage pressures the remaining players to finish the round.
- Full tactical map (press **M**), names, inventory slots, health bars, and touch controls supplied by the SDK.

This is still a playable foundation rather than a full Fortnite feature set: it has an arcade plane-and-parachute drop, but no full building editor or teams yet. The server menu lists **Fortmodd's rooms** across modd.io regions; it does not list servers belonging to other games on the platform.


## PixiJS 8 full-scene renderer (v29)

- The entire game canvas now renders through the PixiJS scene graph: world/ocean/biomes/roads, POIs, obstacles/buildings, health bars, city devices, physics props, vehicles, NPCs, player avatars, loot/chests, walls, bullets/effects, weather, full tactical map overlay (opened with M), telemetry, F3 debug/collider guides, inventory and phase/winner overlays.
- Existing Canvas-style drawing functions are routed through `client/pixi-renderer.ts`, a compatibility layer translating their paths, fills, strokes, transforms, text and cached map texture into pooled Pixi `Graphics`, `Text` and `Sprite` display objects. PixiJS is the actual canvas renderer (WebGL preferred, Canvas renderer fallback), not just a separate effects layer.
- `client/main.ts` no longer acquires a native 2D context from the game canvas. PixiJS manages the canvas backing buffer and high-DPI resolution; game coordinates remain in CSS pixels to preserve mouse input and camera math. The HTML server menu and brand overlay remain DOM-based intentionally.
- PixiJS 8.23.0 is pinned in `npm/package.json`; its runtime dependencies are pinned in the accompanying lockfile. No vendored `dist` folder or manually copied graphics runtime was added.
- Known rendering tradeoffs in the Canvas compatibility adapter: radial gradients are approximated with concentric circles, line-dash offsets are not implemented, compositing modes other than ordinary drawing and additive `lighter` are best-effort, shadow blur is approximated, and full-map base artwork is rasterized to an off-screen canvas then displayed as a Pixi texture. These do not route the primary scene through the old 2D context.
- **Validation limits:** the actual modd.io bundler/browser and live multiplayer renderer have not been run in this environment. Test `npx moddio test`, open a live room and inspect full-map clipping, MAP + LEGEND, HUD, player/vehicle/NPC layering, mobile sizing and FPS before publishing.

## Rapier 2D integration (v27)

- Uses the official modd.io SDK physics adapter, `@moddio/sim/rapier`, and the deterministic compatibility build `@dimforge/rapier2d-deterministic-compat` pinned in `npm/package.json`. The compatibility build embeds its WASM payload in the JavaScript distribution, so no giant `dist`/WASM folder is manually copied into the repository.
- Uses a scale of 32 game pixels per Rapier world unit and a fixed 1/20-second physics timestep. The existing `predict: 'world'` networking mode remains unchanged.
- **Dynamic bodies:** active players and NPCs use circles; cars, trucks, buses and boats use oriented box colliders and respond to the physics world. Players riding in a vehicle follow its body rather than receiving a duplicate player collider.
- **Static colliders:** building-wall segments preserve doors/interior passages and refresh when destructible segments change; trees, rocks, cactus, lakes, farms, crates, landmarks, placed wooden walls and map/land boundaries have matching shapes and collision groups. Bushes remain traversable. Boats are filtered so they can cross the coastline and do not collide with land-only boundaries.
- **Pickup sensors:** ground loot and chests have non-blocking Rapier sensor bodies. Existing proximity/line-of-sight rules remain responsible for the pickup interaction itself. Parachute motion, bullets/hit resolution, explosions, debris and purely visual effects keep their existing simulation logic in this version rather than receiving solid rigid bodies; this avoids duplicating the projectile and visual-effects systems during the first full-world physics conversion.
- Entity body handles are stored as numeric IDs in simulation state. Bodies are created in stable entity-ID order; removed/dead entities are cleaned from the physics world. Physics actors are paused/removed during waiting, countdown, elimination, respawn, the plane and parachute states as appropriate.
- **Validation status:** a local TypeScript parser/syntax check with temporary declarations passed, the package JSON files parse, and the ZIP archive is checked for integrity. The official `npx moddio test`, cross-engine determinism checks, and a real two-client room test have not been run in this environment and must be performed after importing the ZIP into the modd.io SDK setup.

## Physics & Multiplayer Overhaul (v28)

- **Pushable props:** the procedural map now includes movable crates and barrels with proper Rapier rigid bodies, rotation, friction, bounce, hit points and loot/debris on destruction. Props remain as inexpensive fixed colliders when distant and become dynamic near living players; an activation/release hysteresis prevents constant body recreation around the distance threshold.
- **Physical destruction fragments:** a small, capped set of building/object fragments uses Rapier bodies and collides with actors and solid geometry; the remaining particles stay renderer-only to protect performance. The number of live physical fragments is capped at 28.
- **Vehicle handling:** cars, trucks, buses and boats accelerate toward the requested direction instead of switching instantly to full target speed. Coasting, different acceleration values, gradual turning, rain/snow traction changes, collision response and vehicle-to-prop pushing are preserved through Rapier.
- **Remote smoothing:** renderer-only correction offsets now cover remote vehicles, NPCs, nearby physics props and physical fragments as well as players/plane corrections. Simulation state remains authoritative and `predict: 'world'` is unchanged; no second client prediction timeline is added.
- **Interactive city devices:** each settlement can generate physical open/close gates, traffic signals and paired lift pads. Press **E** close to a gate to open/close it, close to a signal to switch the light, or at a lift pad to travel to its paired pad. A gate cannot close through an actor. Traffic lights change state automatically as well.
- **Weather visuals and handling:** active rain, snow, sand and fog now add lightweight screen-space weather effects when the camera is close enough. Rain and snow influence player pace and vehicle traction/acceleration inside the event area.
- **Performance work:** renderer viewport culling remains active; dynamic props are activated only within nearby player sectors; physical debris is capped; body count/dynamic/static counts are sampled once per second instead of walking the entire Rapier world every simulation tick. Static map structures keep consolidated collider bodies where possible.
- **F3 collision diagnostics:** besides FPS, ping, simulation Hz, render time and correction distance, the overlay now displays Rapier body counts, dynamic/static counts, actors, props, physical fragments and city-device totals. When F3 is enabled, approximate collider outlines are drawn over players, NPCs, vehicles, props, walls, gates and solid terrain features.
- **Validation limits:** the source passes a local TypeScript no-emit check using temporary type declarations, JSON files parse, and the ZIP integrity is checked. The SDK's official `moddio test` determinism run and a real two-client modd.io session have not been run in this environment; test vehicle pushing, gates/lifts, weather transitions and collision restoration in the platform after importing.

## Big World Update (v25)

- **Unique points of interest:** randomized towns and named districts including a harbor, airfield, quarry, research site, snowy town, desert outpost, forest village and market; landmarks appear on the world and minimap.
- **Drivable vehicles:** randomized cars, trucks, buses and boats with seats, fuel, damage, collision and an in-game vehicle HUD. Press E nearby to enter/exit, then steer with WASD.
- **Loot rarity:** common, uncommon, rare, epic and legendary drops use distinct colors and glows; chest and event rewards roll a rarity grade.
- **Dynamic weather:** rain fronts and fog banks now join sandstorms and snowfall, with animated area effects and small movement changes inside each active weather area.
- **NPCs:** guards, scouts and merchants wander near settlements, react differently to nearby players and the storm, and can offer healing for coins. Defeated NPCs drop supplies.
- **Persistent career progression:** the modd.io cloud save stores wins, matches, total kills, total damage, best kills/damage, POI visits, loot finds, time spent driving and title unlocks. The authoritative simulation tracks these values and loads/saves them by player account.
- **Advanced destruction:** direct hits can break individual exterior or interior building wall segments so gaps are opened; buildings still have overall structural integrity. Destroyed trees leave a temporary fallen trunk, while other destruction keeps distinct debris and loot.
- **F3 diagnostics:** shows FPS, ping, simulation rate, render time, visible/total entity counts and renderer correction counts/distances. This helps collect evidence for multiplayer jitter without changing `predict: 'world'`.

The main simulation still uses `predict: 'world'`. Viewport culling is visual only; off-screen entities continue to exist and simulate on the server. The v27 archive has not been tested in a live modd.io multiplayer room. Verify player/NPC pushing, obstacle blocking, vehicle collisions, entry/exit, respawns, and synchronization with two test clients after import.



## v39 — Native browser audio restored

- Removed `@pixi/sound` from the source imports, npm dependencies, and lockfile.
- Restored browser-native `HTMLAudioElement` audio pools for weapon shots, reloads, deaths, pickups, and explosions, plus a separate continuous minigun loop per shooter with distance-based volume attenuation.
- Kept the v38 removal of Tiled: the game uses only its procedural world renderer. PixiJS 8 rendering, Rapier 2D physics, camera framing, cloud saves, and the official server-list integration remain unchanged.
- Validation: source references, dependency manifests, JSON validity, and ZIP integrity were checked locally. The official modd.io test and a live browser/multiplayer session have not been run here.

## v38 historical cleanup

- Removed the Tiled map preview integration, its map and tileset assets, helper script, and workflow documentation.
- v38 briefly used `@pixi/sound`; v39 removes that dependency and restores browser-native audio.

## Controls

- **WASD / arrow keys** — move
- **Mouse** — aim; hold left mouse button to fire
- **E** — interact with nearby chests or loot, enter/exit vehicles, ask a merchant for healing, open/close gates, switch traffic lights, or use a lift pad
- **Q** — build a wooden wall (10 wood)
- **G** — drop the selected weapon onto the ground
- **R** — reload
- **1 / 2 / 3 or click a slot** — select an inventory slot; quick taps are latched across multiple input samples
- **Space** — jump from the plane; steer the parachute with WASD

## Project structure

```text
Fortmodd/
  moddio.json
  sim.ts
  server.ts
  tsconfig.json
  package.json
  npm/
    package.json
    package-lock.json
  README.md
  assets/
    fire_pistol.mp3
    fire_rifle.mp3
    fire_shotgun.mp3
    fire_minigun.mp3
    reload.mp3
    man_scream1.mp3
    item_pickup.wav
    explosion.wav
  client/
    index.html
    main.ts
    style.css
```

## Run with the modd.io SDK

Use Node.js 22 or later in a local development environment, from this project folder:

```bash
npm install
npx moddio@latest dev
```

Run the SDK's determinism and multiplayer checks after changes:

```bash
npx moddio@latest test
```

To publish after signing in with the modd.io CLI:

```bash
npx moddio@latest login --site https://www.modd.io
npx moddio@latest publish
```

Publishing is not performed by this archive. The game still needs to be imported into your project/repository and tested in modd.io.

## Importing into your GitHub repository

1. Download and extract `Fortmodd.zip`.
2. Upload the **contents** of the `Fortmodd` folder to the root of your repository (so `moddio.json` and `sim.ts` are at the repository root, not buried in another nested folder).
3. Import or connect that repository in modd.io.
4. Test with one or two human players to check for Starta and Bothan, and three or more humans to verify that both bots are removed. Use the refresh button in the server menu to reload the current Fortmodd room list. If your modd.io game already has a slug, set the optional `"game"` field in `moddio.json` to that exact slug before publishing.

The archive intentionally omits `node_modules`, generated build output, and login tokens.

## Bots

The simulation automatically maintains two named bot opponents (Starta and Bothan) when one or two human players are connected, and removes both when 3 or more human players are connected. Starta and Bothan move toward chests and loot, collect items, choose the nearest living opponent regardless of whether that opponent is human or bot, and fire their weapons. In the battle-royale round rules, an eliminated bot also stays out until the next round. Rifle fire has a 100 ms interval, pistol 250 ms, shotgun 600 ms, and the new SMG, sniper, burst rifle, and heavy pistol have separate tunable firing rates. The SDK predicts the deterministic world locally so shots and hits appear immediately for the shooter. Bot entities live in the deterministic simulation state and are removed when the room has no human players. Shooting responsiveness uses whole-world prediction (`predict: 'world'`) plus weapon-specific firing intervals. This version deliberately leaves that prediction setting unchanged.


## New update — map, drop route, utility loot, and controls

- The map is now 6,000 × 4,500 with additional towns, farms, lakes, ruins, warehouses, trees, rocks, bushes, and an airfield/road network.
- Every round starts with a plane crossing the map. Press Space to jump; steer during the parachute descent with WASD. Players who do not jump are automatically dropped when the plane finishes its route.
- New utility pickups: Speed Boost (15 seconds), Storm Guard (45 seconds), Loot Magnet (15 seconds), and Coins. They appear in chests and are applied immediately on pickup. Inventory slot changes now accept both keyboard shortcuts and direct clicks, with short key presses latched between simulation ticks.


This release includes additional virtual weapon classes, projectile blast effects for grenade and launcher pickups, utility loot, and procedural map generation.


## Update v0.8 — spectators and responsive input

- Eliminations are permanent for the current round: eliminated players enter spectator mode, the camera follows the last living player, and the winner is shown when only one survivor remains. The next round resets eliminations.
- Rounds no longer end simply because six minutes elapsed. Overtime storm damage continues until a last survivor remains.
- Keyboard actions (Space, 1–3, Q, R, and E tap) are latched for several input samples so short presses are less likely to be lost between client frames and the 20 Hz simulation. Inventory slot selection is idempotent and also allows selecting an empty slot.
- Historical note: v0.8 predated the Rapier integration. Fortmodd v27 and v28 use the deterministic Rapier 2D adapter provided by the modd.io SDK.


## Update v0.9 — minimap markers and weapon audio

- The top-right minimap now marks chests, ground loot, houses, warehouses, trees, rocks, bushes, lakes, towers, ruins, farms, and crates, with a compact legend. Player markers, the plane, and the storm boundary remain visible above the map detail.
- Added the three supplied local audio assets for the client: `fire_pistol.mp3`, `fire_rifle.mp3`, and `fire_shotgun.mp3`.
- Pistol and heavy pistol use `fire_pistol`; assault rifle, SMG, sniper rifle, and burst rifle use `fire_rifle`; shotgun uses `fire_shotgun`. A small audio voice pool supports repeated shots without tying audio playback to remote players.
- Historical note: no Rapier dependency was included in v0.9; the deterministic SDK-backed Rapier integration was introduced in v27 and expanded in v28.


## Update v0.10 — spatial audio and floor-weapon inventory

- Reload sound plays when any living player or bot starts reloading. Shot audio is detected for human players and bots, using the supplied pistol, rifle, and shotgun recordings by weapon family.
- The death sound is emitted from the eliminated character's world position, with distance attenuation and left/right panning relative to the local player or current spectator target.
- Opening a chest now spawns its reward on the ground. Press E again to collect the drop; weapon drops preserve their remaining ammo and reserve.
- Weapons can only be collected when an inventory slot is empty. A full three-slot inventory cannot silently replace a weapon.
- Press G to drop the active weapon; the selected slot becomes empty. Eliminated players also drop their carried weapons. Bots pulse interactions so they can open chests and collect ground drops, and can discard a fully exhausted active weapon if all slots are occupied.
- Historical note: no Rapier dependency was included in v0.9; the deterministic SDK-backed Rapier integration was introduced in v27 and expanded in v28. Web Audio spatialisation falls back to normal HTML audio if the browser does not support the spatial nodes.


## Update v0.11 — empty-slot visuals and reliable audio playback

- The held-item graphic is now drawn only when the selected slot contains a weapon. Empty slots are visibly empty for humans and bots.
- Audio files are stored in the project-root `assets/` directory, which modd.io publishes alongside the bundled `main.js`. The client resolves each sound with a relative `new URL("./assets/<file>", import.meta.url)` path. The audio pool preloads and primes media elements on the first user gesture; console errors include the exact missing URL when an asset fails to load.
- Shot sounds are triggered from newly observed projectiles for players and bots, with an ammo-change fallback when a short projectile is missed by a render snapshot. Shotgun pellets are grouped so they do not play one sound per pellet.
- Reload audio triggers when the reload state begins. The death sound detects the transition into a dead/respawning/eliminated state, instead of waiting for the final eliminated flag.
- Audio assets are preloaded after a real user gesture; playback errors and missing-file errors are logged to the browser console for easier diagnosis.
- This update remains Rapier-free. Local type checking uses temporary declarations for the SDK modules because the SDK packages are not bundled into this ZIP; a complete modd.io runtime test is still required.


## Update v0.14 — telemetry, custom reticle, and muzzle sparks

- Added an FPS and MS (ping) card immediately below the top-right minimap and its legend. FPS is averaged from client render callbacks; ping is read from the modd.io SDK's `inspect().report.pingMs` value and displays `--` until the SDK reports a value.
- Replaced the browser cursor over the game canvas with a custom high-contrast crosshair drawn at the pointer position; it subtly changes when the mouse button is held.
- Added short, stylized muzzle-spark effects at the firing player's or bot's held item. Effects are detected from new projectile snapshots with an ammo-change fallback; multiple shotgun pellets in the same firing event do not create a burst of duplicate flashes.
- Kept all five local audio files and the existing relative asset URLs unchanged. The project remains free of Rapier 2D.
- Local static TypeScript checking passed with temporary SDK declarations. The actual network ping value and in-game visuals still need verification in a live modd.io match.


## Update v0.15 — randomized island, biomes, enterable buildings, and loot

- Rebuilds the island layout at the start of every round using the deterministic simulation RNG, changing settlement positions, building footprints and types, nature objects, roads, and chest locations.
- Keeps the ocean surrounding the island, with sandy coastline, waves, and visible snow, desert, forest, wetland, and grassland regions.
- Adds enterable small, medium, large, and giant structures with different styles, corridors, side rooms, interior chests, and matching movement collision.
- Adds carbine, marksman rifle, minigun, grenade launcher, grenade, and energy blaster to the existing virtual arsenal, plus health packs, large shields, ammo boxes, speed boosts, storm protection, loot magnet, and coins. New weapons reuse the matching local fire-sound family; grenade/launcher blasts use the explosion effect, and loot pickup uses the pickup effect.
- Kept the project free of Rapier 2D and did not modify the GitHub repository automatically.


## Update v0.16 — animated ocean and winner statistics

- Ocean wave highlights now drift and swell continuously while the renderer updates, with the island fill covering waves that pass beneath the land.
- The normal mouse pointer appears in menus, waiting/countdown screens, and after elimination. The custom crosshair is shown only while the local player is alive in an active round.
- The winner HUD now remains visible for ten seconds and shows a leaderboard with round kills, damage dealt, and cumulative wins. Wins persist across rounds in the room; kills and damage dealt reset at the start of a new round.
- After the ten-second winner countdown, the next round starts directly, avoiding an additional duplicated ten-second waiting screen.
- No Rapier 2D dependency was added and the existing audio assets and relative paths remain unchanged.


## v18 — Build preview, wall health, and minigun audio

- Press Q to toggle build mode; a transparent blue tile follows the cursor when placement is valid and red when blocked.
- Click an open tile to place a wooden wall for 10 wood, or click an existing wooden wall to recover 10 wood.
- Wooden walls show a health bar and numeric HP below the tile.
- Added the supplied `fire_minigun.mp3` sample as the minigun firing sound with throttling suitable for sustained fire.
- The build cursor is sent to the authoritative simulation as normalized 16-bit world coordinates.


## v19 — Shorter building reach

- Reduced maximum wooden-wall build distance from 420 to 120 world units (about 71% shorter).
- Both the client preview and authoritative simulation use the same range, so the preview turns red outside the shorter reach and the server rejects out-of-range placements too.
- No other build settings, sounds, biomes, or match rules were changed.


## v20 — Destructible buildings and world objects

- Solid map structures now have server-authoritative hit points; building size/style determines durability.
- Bullets and blast-radius damage can break buildings, towers, ruins, farms, crates, trees, rocks, and cacti.
- Damaged objects show an HP bar; destruction creates short-lived debris and selected structures drop wood, coins, or ammo.
- Lakes remain non-destructible. Since v43, bushes are destructible by gunfire while still allowing bullets and players to pass through.
- Added replicated debris state for multiplayer rendering. Rapier 2D remains excluded.


## Dynamic events (v21)

- **Supply drop:** a crate descends under a parachute after an on-map warning, then lands as a gold supply chest that spills several rewards when opened.
- **Loot surge:** a marked area receives a cluster of bonus loot for a limited-time event.
- **Loot convoy:** a moving supply truck with visual escorts crosses the island and drops small loot groups along its route.
- **Localized weather:** a sandstorm appears in a desert biome or a snow squall in a snowy biome. These events animate on the map and temporarily slow movement inside the affected area without dealing damage.
- Events are scheduled from the deterministic game simulation, appear on the minimap and display an event/timer HUD.


## v30 startup compatibility hotfix

- Imports the official `pixi.js/unsafe-eval` compatibility module before initializing PixiJS 8. This replaces the APIs that would otherwise require `new Function` with compatible polyfills for restrictive browser environments.
- Fixes Quick Play recovery when the server menu is visible but the first boot failed before `atMenu()` completed. When there is no active client game worker, Quick Play now follows the initial join + `playInWorker` path instead of becoming a no-op.
- No GitHub changes are made by this ZIP update.


## v32 — PixiJS rendering performance optimization

- Baked static terrain, biome coloring/detail, roads, and shoreline into on-demand, half-resolution map chunks; PixiJS renders each visible chunk as a cached texture sprite.
- Kept animated ocean waves dynamic beneath the transparent cached land chunks.
- Reduced high-DPI rendering resolution, curve segment counts, gradient rings, ocean wave density, repeated text measurement, and unnecessary Text/Sprite updates.
- Validation status is recorded in `V32-VALIDATION.md`; real in-game FPS still needs to be measured in the modd.io browser runtime.


## v31 — PixiJS terrain and biome rendering fix

- Removed the two Canvas clipping operations from the main terrain render pass. The PixiJS compatibility adapter's mask behavior could suppress the land/biome layer in the modd.io renderer.
- Water waves are drawn before the island and naturally covered by the solid land silhouette, avoiding the even-odd ocean mask entirely.
- Biomes, terrain variation and roads are now submitted as regular PixiJS scene objects, without a nested land clip. Map generation already constrains biome ellipses and roads to the island interior.
- Restricted procedural grass tiles to the safe interior bounds (`LAND_MARGIN` through world bounds minus `LAND_MARGIN`) so removing the clip does not paint the tile pattern over the ocean edge.
- The PixiJS 8 scene renderer, `pixi.js/unsafe-eval` compatibility import, Rapier 2D simulation and Quick Play fix remain unchanged.
- Validation: the source change is localized to `drawGround`; package metadata and archive integrity are checked. A real modd.io browser render is still required to confirm the actual visual result; it has not been run in this environment.


## v33 — Menu, Sandstorm & City Cleanup

- PixiJS canvas now clears with transparency so the CSS scenic menu backdrop remains visible while no match snapshot is active.
- Menu backdrop now has an ocean/island/shoreline treatment instead of a nearly black blank canvas.
- Sandstorm uses a translucent blue environmental tint while dust particles remain sandy-colored.
- New maps generate teleport platforms only; city traffic lights and gates are removed from rendering and simulation, including old room snapshots.
- Rapier physics and the existing PixiJS rendering pipeline are retained.

Validation note: this patch is checked locally for source structure, JSON validity, TypeScript diagnostics where available, and ZIP integrity; it has not been run in a live modd.io room here.


## v36 — SDK Cloud Saves & Room Integration

- Career progress is now stored through the modd.io platform save API instead of relying only on browser local storage.
- Career stats are tracked in the deterministic simulation and include wins, matches, kills, damage, best round stats, POI visits, loot finds, vehicle time and title unlocks.
- Server hooks read a player's save on join and persist approved save effects.
- Disconnect/reconnect hooks neutralize held controls and preserve/recover the player's state more safely.
- Server picker highlights the nearest region and displays room version labels using official room-list data.
- Added `npm run test:engines` for cross-engine determinism validation.

See `V36-VALIDATION.md` for checks and limitations.


# v51 — Developer Suite & AI/World Tools

This package is based on v49, the latest available Fortmodd archive without the Modu-compatible bridge. It intentionally does not ship Modu Engine or the v50 Modu bridge. The game continues to use modd.io's authoritative simulation, PixiJS 8, Rapier 2D, Yuka, PathFinding.js and @pixi/sound.

## New in v51

- **Owner-only in-game developer suite (F8):** appears only when the local player's displayed name is `free2win` (case-insensitive). Includes live performance readings, a rolling render-time graph, a world/event inspector, and world-summary export.
- **Map editor:** edits a validated JSON draft of POIs, supports download, and can save `maps/fortmodd-map-draft.json` through the modd.io project API in an authorized editor preview. Saving creates a draft file; it does not publish or change the current authoritative match. `moddio.json` enables `maps/` for preview writes.
- **ECS-style entity index:** a small read model for inspecting entity categories and positions without adding a second physics/simulation runtime.
- **AI memory:** guards and scouts remember the player who damaged them for a limited time and can react at a longer range.
- **Atmospheric effects:** richer rain density and more wind-driven snowfall streaks, while preserving the existing PixiJS-backed weather effects.
- **World/event tools:** fingerprint and export of the generated world plus current dynamic-event state. Existing procedural generation and the dynamic event director remain authoritative in `sim.ts`; a new lightning-storm weather event adds periodic flashes and storm-area visuals.

## Access and limitations

The map editor UI is gated by the local player name `free2win`. The modd.io `project.saveFile` API independently checks whether the room is an authorized editor preview; a matching displayed name alone does not grant server-side project permissions. The editor works with point-of-interest JSON, not arbitrary live obstacle mutation.

This uses an in-project ECS-style index rather than installing the external bitECS package: installing/verifying the additional dependency timed out in the build environment, and an unverified package was not added. Replay remains intentionally excluded.
