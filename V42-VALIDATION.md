# Fortmodd v42 validation

- Release: v0.42.0 / `Fortmodd-v42-vehicle-contact-resolution.zip`.
- Vehicle impact damage now requires a valid occupant/driver, vehicle speed of at least 6 pixels per tick, and near-contact with the vehicle body. Unoccupied coasting/pushed cars cannot damage actors; impact cooldown increased from 16 to 24 ticks.
- PixiJS renderer and Pixi text resolution cap increased from 1.35× to 2× device pixel ratio. Static ground cache scale increased from 0.5× to 0.75×.
- `@pixi/sound` 6.0.3 and the existing v41 audio wiring remain unchanged.
- Checks run: TypeScript transpile/syntax check, JSON parsing, dependency-lock consistency, targeted vehicle-damage conditions, resolution-reference checks, and ZIP integrity.
- Not run: official `npx moddio test`, `moddio engines`, live browser/multiplayer match, in-game impact calibration, or performance profiling on high-DPI hardware.
