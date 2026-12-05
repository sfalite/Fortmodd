# Fortmodd v43 validation

- Release identifier: `0.43.0` / `Fortmodd-v43-storm-healing-pings-vehicles-stats.zip`.
- Implements phased storm contraction with pause windows and overtime collapse.
- Adds usable medkit/bandage inventory with timed application, interruption on movement/fire/vehicle/plane/parachute/damage, and NPC bot use.
- Adds cursor-position pings to world view and minimap, privately visible to the owner in the current free-for-all rules, with expiry and cooldown.
- Adds repair kits and fuel cans usable on nearby/current vehicles; maintains the existing vehicle HP/fuel/smoke/fire display.
- Maintains rarity colors, adds weapon damage scaling by rarity, and weights general chest/event loot so high-end weapons are less common than utility/ammo loot.
- Makes bushes low-durability destructibles; shots pass through them while damaging them and bushes drop a small wood reward.
- Expands round stats to include eliminations, damage dealt, damage taken, survival duration including plane/parachute time, and collected loot.
- Adds compatibility defaults for players and rooms carrying older state snapshots.
- Kept `@pixi/sound` 6.0.3, PixiJS 8, Rapier 2D, and `predict: 'world'`; did not add Solo/Duo/Squad mode selection and did not edit GitHub.

## Checks performed

- TypeScript static check passed for `sim.ts`, `server.ts`, `client/main.ts` and `client/pixi-renderer.ts` using temporary ambient declarations because the modd.io SDK and renderer packages are not installed in this environment.
- A mocked runtime smoke test initialized the procedural map, joined one human plus both bots, confirmed the new input flags map correctly, and advanced the room into its countdown. This does not simulate live Rapier collisions or a full match.
- Parsed `package.json`, `npm/package.json`, `npm/package-lock.json`, and `moddio.json` as JSON.
- Verified `@pixi/sound` 6.0.3 and PixiJS 8.23.0 dependency/lockfile references.
- Ran targeted source assertions for new controls, inventory, storm phases, pings, vehicle repair/refuel, destructible bushes, score fields, and the absence of Solo/Duo/Squad selection code.
- ZIP integrity checked with `unzip -t`.

## Not performed

- No official `npx moddio test` / `moddio engines` run, browser execution, high-latency room test, or live multiplayer playtest was available. Runtime determinism, real-time healing feel, ping rendering, vehicle maintenance feedback, and performance still require in-game verification.
