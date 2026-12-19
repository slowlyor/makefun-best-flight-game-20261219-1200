# makefun-best-flight-game-20261219-1200

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/slowlyor/makefun-best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/slowlyor/makefun-best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Emberwing — Ring Run over Kestrel Vale.** A complete flight game in the
browser, hand-built on a software 3D renderer (flat-shaded polygons on a 2D
canvas, no libraries, no assets, no network). Fly a little ember-striped
tourer over a deterministic island — pine ridge, harbour village, lighthouse,
patchwork vale — from a chase camera or a lit cockpit with round gauges,
airspeed/altitude tapes, compass ribbon, pitch ladder, minimap, fuel and
airframe management, stall behaviour, wind, generated engine/wind sound, and
four sorties: thread 8 rings round the vale, drop cargo crates onto village
pads judging wind drift, fly a crosswind final approach onto runway 36, or
take off from the apron in free flight and land to refuel and repair.

Controls: mouse or A/D + W/S to steer, Shift/Ctrl or wheel for throttle,
Q/E rudder, Space drops cargo (and brakes on the ground), G gear, C camera,
P pause, H handbook, R restart, M mute.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static file server pointed at `game/` works too; the game is plain
files with no build step. `main.ts` is the make.fun hand-in program: it
copies `game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`)
and writes the judge's `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=vxw5vmyv&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
