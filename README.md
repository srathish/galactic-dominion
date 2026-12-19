# Galactic Dominion

A turn-based 4X strategy game. You start with a unified Earth in 2026 and grow, over about a million years of game time, into whatever kind of galactic civilization you choose.

This build has a compact, working version of every phase in the roadmap (0 to 8). It is a prototype of the whole arc, not the finished premium game the master brief describes. `docs/DEVELOPMENT_LOG.md` says exactly what was tested and what is thin or missing.

## Run it on localhost

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run build` | Type-checks and builds the game into `dist/` |
| `npm run preview` | Serves the built game at http://localhost:4173 |
| `npm test` | Runs the engine tests |
| `npm run sim -- --seeds 1,2,3 --turns 300 --galaxy tiny` | Plays headless campaigns and prints measured results |
| `node scripts/screenshot.mjs` | Plays 120 turns in headless Chrome and captures every scale (needs `npm run preview` running) |
| `node scripts/verify.mjs` | Checks the main interactions in headless Chrome |

## How to play

The goal box above the minimap always shows the next thing to try. In short:

1. Press R and choose research. Select a city, pick a district, click a highlighted tile. To expand a city, select an unclaimed tile next to it and buy it with credits.
2. Research Reusable rockets, build a Spaceport, then build a Probe in that city.
3. Use the bar under the resources to switch between a world's surface, its star system and the galaxy.
4. In the system view, tick a ship, press Move and click a world. Probes survey; colony ships found settlements; constructors build outposts, gates and megastructures.
5. Research Fusion propulsion and then Generation ships, Hyperspace navigation or Warp drive to reach other stars.
6. Meet other civilizations, sign treaties or fight them, choose what humanity becomes, and pursue any of nine victories.

7. Chart the star at the rim that has a rift (a teal ring on the galaxy map) and your ships can cross to another galaxy: Andromeda, Triangulum or Centaurus A, each with its own civilizations. The galaxy button at the top of the screen switches between their maps.

### Orders by text

Press T (or /) and type an order instead of clicking. It is a built-in parser, not an AI service, and it never starts a war by itself.

- `send 5 ships to attack Xanve`, `move all destroyers from Sol to Zepharn`, `send everything home`
- `conquer the Aetherian Concord with all battleships` starts a campaign: those ships take that civilization's systems until you say `call off the campaign`; a fleet of 40 or more splits into task forces and takes several at once. `attack all of Andromeda` does the same against everyone you are at war with in a galaxy
- `declare war on the Sylari Union`, `make peace with the Ilmari`
- `build 10 battleships`, `build a Dyson sphere at Sol`, `build a gate at Wynune`
- `put all constructors on auto`, `research warp drive`, `end 5 turns`, `status`, `show Andromeda`
- `cancel that` takes back your last typed order: everything is restored if nothing has happened since, otherwise the ships it sent are stopped

Controls: drag or W A S D to move, wheel or pinch to zoom, right-drag or Q and E to rotate, Space to end the turn, R for research, G for the galaxy, Escape to back out.

In the browser console, `__dominion.autoplay(50)` lets the built-in governor play 50 turns for you.

## Where things are

- `src/engine` is the deterministic simulation. No rendering code; runs headless.
- `src/data` holds terrain, districts, technologies, ships, civilizations, governments, megastructures and the calendar as plain data.
- `src/rendering` is the 3D world: planet surfaces, star systems and the galaxy.
- `src/ui` is the interface. `src/state` connects the engine to React, saves and sound.
- `docs` holds the design documents.
