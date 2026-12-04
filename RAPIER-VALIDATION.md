# Fortmodd v27 — Rapier integration validation

## Implemented in this archive
- Replaced the v26 Planck pilot with the official `@moddio/sim/rapier` adapter.
- Added the deterministic Rapier compatibility package to `npm/package.json` and `npm/package-lock.json`; no vendored WASM/runtime folder was added.
- Added dynamic player/NPC bodies, oriented vehicle bodies, map/environment/buildable-wall colliders, non-blocking pickup/chest sensors, collision groups and deterministic body cleanup.
- Kept the existing `predict: 'world'` setting and existing manual parachute/projectile/effects logic.

## Checks performed here
- TypeScript parser/compile pass using temporary ambient declarations for external SDK modules (not real SDK typechecking).
- JSON parse check for root package, SDK dependency package and lockfile.
- Static checks that the old Planck import/driver and `stepPlayerPhysics` references are gone.
- ZIP integrity check.

## Not performed here
- `npx moddio test` and `npx moddio engines`.
- Import/build through the real modd.io SDK, including installing its actual dependencies.
- Live two-client gameplay verification.

These tests are still required before publishing. Physics is applied to solid/collidable gameplay entities; bullets, parachutes, debris and purely visual effects keep the existing simulation paths in this step.
