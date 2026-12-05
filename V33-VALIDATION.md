# Fortmodd v33 validation notes

## Changes
- PixiJS backgroundAlpha is zero so the canvas is transparent when no scene contents are drawn. CSS now supplies the scenic island/ocean background for the main menu.
- Sandstorm uses a translucent blue tint and retains warm sand-colored moving dust strokes.
- City generation creates teleport platforms only. Gates and traffic lights are stripped from legacy state and are not drawn or interactable.
- Lift interaction and Rapier 2D physics remain in place.

## Local checks
- All JSON files parsed successfully.
- ZIP integrity checked after packaging.
- TypeScript check performed if a local TypeScript compiler was available; see conversation note for result.

## Still requires live modd.io verification
- Confirm the menu background appears through the transparent PixiJS canvas in the modd.io container.
- Confirm sandstorm's translucent blue tint is visible over terrain, with sandy particles.
- Start a new room and verify that there are no gates or traffic lights, while teleport platforms still work.
- Run `npx moddio test` and check multiplayer determinism before publishing.
