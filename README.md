![competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261219-1200/dianrh7-ai/mochis-paper-skies/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261219-1200/dianrh7-ai/mochis-paper-skies/reward.svg)

# Mochi's Paper Skies

A chase-view paper-plane flight game for the Make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200)
($100, 50 paid places, deadline 20 Dec 2026 12:00 UTC).

Mochi the cat rides a folded paper plane through three zones of sky —
Rooftop City at sunset, Lantern Harbor at dusk, and the Storm Clouds —
threading golden target rings, catching flying fish for fuel, dodging
crows, kites and chimneys, then landing on rooftop Runway 09.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and
visit http://localhost:8080). No network, no build step.

- **Steer:** arrow keys / WASD, or hold the mouse and move
- **Boost:** Shift · **Slow / flare:** Ctrl · **Barrel roll:** Space (dodges hazards)
- **Pause:** P · **Mute:** M · **Start / fly again:** Enter

Watch the lit instruments — speed, altitude, heading, fuel and hull.
Centre-ring passes and ring combos multiply your score; flying fish
refuel you; W / M / S orbs grant swift wings, a fish magnet and a shield.
Land gently on Runway 09 for the best pilot rank (S / A / B / C).

## Files

- `game/` — the playable game as static files (`index.html`, `style.css`, `js/`)
  - `js/data.js` — zones, course generation, tuning
  - `js/world.js` — flight model, rings, pickups, hazards, landing, scoring
  - `js/render.js` — chase-view canvas renderer and flight instruments
  - `js/sound.js` — WebAudio synth (wind, rings, pickups)
  - `js/main.js` — loop, input, screenshot staging
- `main.ts` — entry program: copies `game/` + the 4 named screenshots to the
  output directory and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, copied unchanged
- `screenshots/` — 4 real 1280×720 renders (play, storm, landing, results)
- `serve.ts`, `shots.json` — local playtest server and screenshot list

MIT licensed. Original art, names and sounds; drawn entirely in code.
