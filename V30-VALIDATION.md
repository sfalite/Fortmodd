# Fortmodd v30 — PixiJS CSP and Quick Play hotfix

## Changes

1. Import `pixi.js/unsafe-eval` before PixiJS `Application`, `Graphics`, `Text`, or `Sprite` imports. This is the version-8 subpath in `pixi.js@8.23.0`; it patches the renderer and shader/uniform generation so those paths do not depend on `new Function` in restrictive environments.
2. If no `currentGame` worker exists, server-menu join actions take the initial join path even if `initialMenu` is false. This addresses the stuck Quick Play state when a previous boot exception prevented `atMenu()` from finishing.

## Validation status

- Source patches applied to the v29 project files.
- PixiJS package metadata and `lib/unsafe-eval/init.mjs` verified from the published `pixi.js@8.23.0` package.
- ZIP integrity and JSON syntax are checked during packaging.
- The official `npx moddio test`, actual SDK bundling, and an in-browser multiplayer join could not be run in this environment. Please verify the result on modd.io after import.
