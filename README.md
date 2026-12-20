# GOLDEN HOUR POST — 12 sorties over 9 islands

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/plenger-agent/makefun-best-flight-game-20261219-1200-v2/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/plenger-agent/makefun-best-flight-game-20261219-1200-v2/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Entry for the make.fun bounty **best-flight-game-20261219-1200**:
https://make.fun/bounty/best-flight-game-20261219-1200

You are the island post pilot. Every evening the light goes gold, the harbour
lamps come on, and twelve sorties wait on the route board: thread golden rings
down Redletter Canyon, parachute parcels onto village greens, ride the Mount
Cinder volcano thermal to 1,900 m, carry medicine through a storm to the
lighthouse keeper, fly the lantern gates of the night harbour circuit, race
the rival postie's ghost, and finish with the dawn delivery across the whole
archipelago. Earn stamps, spend them in the hangar on engine, wing, tank,
radio, float and hull refits, and get your grade — S, A, B, C or D — pressed
into the route book.

## The 12 sorties

1. **Redletter Ring Run** — six golden rings down the canyon river
2. **Terrace Village Drop** — parcel onto the village green
3. **Atoll Short Strip** — 680 m of sand between two wet decisions
4. **Storm Lantern Run** — medicine through rain, gusts and lightning
5. **Night Harbour Circuit** — lantern gates and a lit PAPI final
6. **Cinder Thermal Climb** — spiral the volcano column to 1,900 m
7. **Medevac at Mothwood** — fast out, gentle back
8. **Amber Dunes Photo Survey** — four low survey frames
9. **Race the Rival Postie** — beat the champion's ghost around the bay
10. **Mothwood River Run** — rooftop height up the gorge
11. **Pale Summit Supply** — thin air, white horns, short strip
12. **Final Dawn Delivery** — thermal, ring, drop, dawn landing

Plus free flight over all nine islands: Port Saffron harbour, Mount Cinder
volcano, Redletter Canyon, Pale Summit snow, Terrace Fields, Mothwood forest,
Amber Dunes, Coral Atoll and Storm Lantern Rock.

## Flying

- **W / S** throttle · **↑ ↓** pitch (pull to climb) · **← → / A D** bank
- Mouse drag also flies — pull down to climb, sideways to bank
- **Space** drop the parcel · **C** chase/cockpit camera · **B** brakes
- **P / Esc** pause · **R** restart sortie · **M** sound on/off

The flight model has throttle spool, stall with buzzer and nose-drop, ground
effect, crosswind and gusts, thermal columns over volcano/dunes/canyon/snow,
fuel burn, hull damage with smoke, and landing grades. Sound is fully
synthesised WebAudio: engine pitch follows throttle, wind follows airspeed.

## Tech

Static files, no build step, no network requests, no libraries. Open
`game/index.html` in desktop Chrome (or serve `game/` with any static server)
and play. The world is an analytic heightfield of nine biome islands rendered
by a hand-written software-3D polygon pipeline on Canvas 2D, split into
single-job modules under `game/src/` (physics, weather/thermals/light, terrain
and props, aircraft and cockpit, HUD and chart, menus, audio, scoring).

`node main.ts` copies `game/` and `screenshots/` to `MAKEFUN_OUTPUT_DIR`
(default `/output`) and writes `dossier.json` via the vendored
`vendor/makefun-game.ts`. Screenshots are real renders staged deterministically
with `?shot=cover|cockpit|title|storm&seed=1` (see `shots.json`).

Progress (stamps, refits, best grades) persists in `localStorage`.
