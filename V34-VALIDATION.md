# Fortmodd v34 validation notes

## Changes
- Minigun sound is managed as a looping audio voice per shooter. The loop starts on a newly observed minigun projectile or ammo decrease, uses spatial attenuation, follows the current shooter position, and stops 240 ms after the last observed firing event. This replaces the old 850 ms sound throttle that retriggered the full 1.25-second sample out of time with firing.
- Added server-authoritative vehicle contact damage after the Rapier physics step. Rotated vehicle bounds are checked against player/bot and NPC centers; speed is captured immediately before collision resolution so the solver's velocity change does not erase the impact. Each vehicle/actor pair has a 16-frame cooldown, and slow/parked vehicles do no damage.
- Reduced camera scale from 1.0/0.85 to 0.82 desktop / 0.72 mobile and synchronized build-cursor conversions.
- Bumped simulation/project version to 34 / 0.34.0.

## Local checks performed
- Parsed all JSON package/config files.
- Verified the minigun throttle reference was removed and all camera zoom sites use the shared zoom helper.
- Checked source for the new vehicle impact routine, cooldowns, and pre-solver speed capture.
- ZIP integrity checked after packaging.

## Not tested here
- Official `npx moddio test` was not run because the modd.io SDK dependencies are not installed/available in this environment.
- No live modd.io multiplayer test was performed. Confirm minigun loop start/stop timing, vehicle collisions/damage, and camera cursor alignment in the browser.
