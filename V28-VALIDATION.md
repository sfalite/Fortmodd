# Fortmodd v28 validation report

## Changes included

This build starts from v27 and retains the existing modd.io Rapier adapter and deterministic compatibility package. It adds player-sector activation for dynamic props, physical fragments with a hard cap, vehicle acceleration/coasting/turn smoothing, renderer-only correction smoothing for vehicles/NPCs/props/fragments, interactive gates/signals/lifts, active-weather effects/handling, and expanded F3 physics diagnostics/collider overlays. The README documents each of the eight feature tracks.

## Local checks completed

- TypeScript `--noEmit` passed for `sim.ts`, `server.ts`, and `client/main.ts` using temporary ambient declarations for modd.io/Rapier modules; the temporary declaration file is not included in the release ZIP because SDK packages are not installed in the validation container.
- `package.json`, `npm/package.json`, `npm/package-lock.json`, `moddio.json`, and `tsconfig.json` parse as JSON.
- Static release checks found the Rapier adapter and all eight feature tracks in the expected source files.
- Archive integrity is checked with `unzip -t` as part of packaging.
- File and audio asset paths from v27 remain unchanged; no GitHub writes were made.

## Not verified here

- `npx moddio test` and cross-engine determinism checks were not run because the SDK's packages/CLI are not installed in this container.
- No actual browser rendering or live 2+ player room was available; interactions, physics behavior, weather transitions and smoothing need validation in modd.io.
- The F3 collision display visualizes intended collider shapes; it is not reading the live collider list directly from Rapier.
