# Kestrel Reach

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/milad1377/space-exploration-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/milad1377/space-exploration-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Kestrel Reach** — a space exploration game. Pilot the survey ship
*Kestrel* through a young star system: chart six worlds, scan twelve
anomalies, manage fuel and hull, dodge asteroids and solar flares, and
find the Signal hiding at the edge of the Reach.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html` —
the game is plain static files with no build step and no network requests.

## How to play

- **W A S D / arrows** — steer and thrust (the ship drifts, so plan your burns)
- **Click empty space** — set a course; the autopilot flies there
- **Click a world or an anomaly** — fly to it and scan it on arrival
- **E or Space** — scan an anomaly in range
- **M** — star chart · **P** — pause · **B** — call the rescue tug when stranded
- **R / T while docked** — refuel / repair · **X** — mute

Dock at **Wayfarer Anchorage** to refuel and repair (both cost credits).
Every scan pays credits and logs a discovery. Scan all twelve anomalies
and the Signal reveals itself — scan it to complete the mission. Hull at
zero ends the run; an empty tank strands you until the rescue tug arrives.

## Worlds of the Reach

| World | Kind | What hides there |
| --- | --- | --- |
| Ember | Lava world | Magma Falls, Ashen Spire |
| Verdant | Ocean world | Tide Gardens, Storm Eye |
| Cinder | Desert world | Buried Ruins, Glass Dunes |
| Goliath | Gas giant | Great Storm, Ring Shepherds |
| Frostfall | Ice moon | Frozen Sea, Ice Caves |
| The Hollow | Shattered belt | Wayfarer-9 Derelict, Ore Field |

Hazards: the asteroid belt around the Hollow, solar flares every minute,
and the star's own heat. The mission log (bottom left) records every
discovery, and the minimap and star chart always show where the unscanned
anomalies are.

## Tech

- Pure static files under `game/` — no build step, no network requests, all
  sound and music synthesized live with WebAudio (engine hum, scan pings,
  discovery chimes, ambient pad).
- `main.ts` (Node 22, standard library only) copies `game/` and
  `screenshots/` to `/output` and writes `dossier.json` with the kit's
  `buildDossier`.
- `verify.mjs` wins the full mission headlessly (Playwright) on seeds 1, 7
  and 42 and captures the screenshots; `?autopilot=1` watches the ship
  play the whole mission itself, `?seed=N` picks another Reach.
- Screenshots in `screenshots/` are real renders of the game in Chrome:
  `1-start.jpg` the title screen, `2-play.jpg` mid-survey, `3-discovery.jpg`
  scanning the Signal, `4-end.jpg` the mission-complete screen.

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
