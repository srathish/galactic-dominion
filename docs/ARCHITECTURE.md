# Architecture

## Rule one

The simulation does not know that graphics exist. `src/engine` imports only from `src/engine` and `src/data`. It runs in Node for tests and headless campaigns, and in the browser for play.

## Layout

```
src/
  engine/
    types.ts            Plain-JSON state: worlds, bodies, systems, ships, civilizations, research, command log
    rng.ts  hex.ts      Seeded randomness and hex maths
    generation/         world.ts builds any planet surface; galaxy.ts builds stars, lanes, wormholes, planets and rivals
    economy/            Yields, adjacency, supply, outposts, megastructure output, modifiers, Kardashev rating
    space/              Travel graph and routing, ship stats, movement, surveys, discoveries, colonization, megastructures
    combat/             Battles, sieges, conquest
    diplomacy/          Rival behaviour, player diplomacy, the Council, the crisis
    events/             Data-driven events with choices
    victory/            The nine victory checks
    turns/              The turn sequence
    commands/           The only way state changes
    ai/                 Settlement governors and a whole-empire autopilot
    calendar/ persistence/ simulation/
  data/                 Terrain, districts, technologies, space (hulls, weapons, civilizations, governments, evolution, megastructures), advice
  rendering/
    field.ts            Shared height model and instancing
    World.tsx           Terrain, water, rivers, roads, nature, clouds
    Civilization.tsx    Cities, district models, launch effect, overlays
    Space.tsx           Star system view and galaxy map
    Scene.tsx           Canvas, lighting, one strategy camera shared by all three scales
    labels.ts           Name plates pinned to 3D positions
  ui/                   HUD, surface panel, space panel, modal screens, technology web
  state/                Store, save database, synthesized audio
  tests/
scripts/                Headless simulation, screenshots, browser verification
```

## State and commands

`GameState` is one JSON object. The player and the AI change it only through `applyCommand`, which returns an error string or logs the command. That gives three things for free:

- **Saves** are the state plus a version number.
- **Replays** are a seed plus the command log. `replay()` rebuilds the identical state, and a test checks it.
- **Determinism** is testable with `stateHash()`.

The store clones the state before each command so React sees a new object. This is simple and fast enough at the current map size (about 2,000 tiles). It will need structural sharing or a worker when the galaxy arrives.

## Rendering approach

- The terrain is one mesh. Hex corners are shared between the three tiles that meet there, so the ground is continuous and colours blend across tile edges.
- Everything repeated (trees, peaks, buildings, vehicles, smoke) is drawn with instancing: one draw call per shape.
- Building windows are generated in the shader from world position, so no textures are shipped.
- Water and rivers use small GLSL shaders. Shadows come from one sun whose shadow area follows the camera.
- City name plates are DOM elements positioned from the 3D camera each frame.

## Scaling plan

Three scales exist: surface, star system and galaxy. Each is a scene that reads the same state, and only the active one builds geometry. A surface is generated the first time a world is settled and kept from then on. `travelEdges` exposes sub-light, hyperspace, warp, wormhole and gate links as edges with a travel time; `findRoute` runs a deterministic shortest-path search over them.

Rival civilizations are simulated abstractly: an economy number, a technology level, owned systems and real ships. They do not have planet surfaces or use the player's economy. That is the largest gap between this build and the brief.

## Saves

IndexedDB, with a localStorage fallback. The game autosaves at the end of every turn and offers one manual slot. `SAVE_VERSION` is 2. Version 1 saves (Earth only) are refused, since they have no galaxy to load into.
