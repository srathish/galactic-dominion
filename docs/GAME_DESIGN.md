# Game design

## The pitch

You inherit a unified Earth in 2026: eight billion people, nuclear power, early artificial intelligence and a working space programme. Over roughly a million years of game time you decide what that civilization becomes, and whether it dominates, unifies, transforms or transcends the galaxy.

The feeling to deliver is scale and mystery. You might start at about Type 0.7, find your first wormhole in 2475, finish your first Dyson sphere around the year 18,000, and then meet a Type III civilization that has existed for 600,000 years and noticed humanity long before humanity noticed it. A whole campaign can be the story of catching up.

## Pillars

1. **A living world you look at.** The map is a 3D place with cities, traffic, rivers and weather, and construction changes it visibly.
2. **Decisions that change what you are.** Research is a web, not a ladder. Two campaigns should end with different kinds of civilization.
3. **One simulation at every scale.** Settlement, planet, orbit, solar system and galaxy are views of the same persistent state.
4. **Rules the AI shares.** Rival civilizations use the same commands and the same economy as the player.
5. **Honest pacing.** A nonlinear calendar conveys deep time without breaking construction, movement or combat.

## The long arc

```mermaid
flowchart TD
    A[Modern Humanity] --> B[Space Exploration]
    A --> C[Artificial Intelligence]
    A --> D[Genetic Engineering]
    A --> E[Advanced Physics]
    B --> F[Fusion Propulsion]
    F --> G[Warp Drives]
    F --> H[Hyperspace]
    E --> I[Wormholes]
    I --> J[Dimensional Travel]
    C --> K[Synthetic Civilization]
    D --> L[Biological Ascension]
    C --> M[Cybernetic Humanity]
    D --> M
    G --> N[Galactic Expansion]
    H --> N
    I --> N
    K --> O[Post-Human Civilization]
    L --> O
    M --> O
    N --> P[Galactic Domination]
    O --> Q[Technological Ascension]
    J --> R[Artificial Universes]
```

Every box above exists in the game: as technologies in `src/data/technologies.ts`, as evolution paths, or as victory conditions.

## Strategic identities

| Strategy | What you become |
| --- | --- |
| Military | A galactic empire conquering other civilizations |
| Scientific | An advanced civilization manipulating spacetime |
| Economic | A trading empire controlling galactic resources |
| Biological | An immortal species able to live on almost any planet |
| Artificial intelligence | A galaxy-spanning machine civilization |
| Engineering | A civilization constructing stars and artificial worlds |
| Diplomatic | The leader of a unified galactic federation |
| Exploration | A civilization discovering ancient technology and hidden dimensions |

Each identity maps to research tracks, a victory condition and an evolution path. None should be strictly best.

## Civilization scale

| Level | Capability |
| --- | --- |
| Type 0 | Modern humanity |
| Type I | Harness planetary-scale energy |
| Type II | Harness stellar-scale energy |
| Type III | Harness galactic-scale energy |
| Type IV | Manipulate universe-scale energy (speculative, endgame) |
| Type V | Transcend individual universes (speculative, endgame) |

The game shows a live rating computed from energy output. Humanity starts at 0.73, and each tenfold increase in energy adds 0.1 (`kardashev` in `src/engine/economy/economy.ts`). The rating is the campaign's single most readable progress number, and alien civilizations will be introduced by theirs.

## Pacing targets

| Turns | Goal |
| --- | --- |
| 1 | Manage Earth, choose research |
| 2 to 5 | Launch exploration missions, improve space infrastructure |
| 5 to 10 | Explore the Moon and Mars |
| 10 to 15 | First colony off Earth |
| 15 to 35 | Interplanetary economy |
| 35 to 60 | First interstellar travel |
| 60 to 100 | Meet competing interstellar civilizations |

These are targets the player can beat or miss. A standard campaign runs 350 to 500 turns across ten eras (`src/data/calendar.ts`).

## Systems in this build

| System | State |
| --- | --- |
| Hex terrain, settlements, districts, adjacency, borders that grow | Working |
| Research web, 82 technologies, 7 tiers | Working |
| Spaceports, ships, launches, surveys, colonies on any solid world | Working, thin |
| Outposts, supply, terraforming, governors | Working, thin |
| Galaxy, sensors, five kinds of interstellar travel, discoveries | Working, thin |
| Rival civilizations, diplomacy, governments, Galactic Council | Working, thin; rivals are abstract |
| Ship design, battles, sieges, conquest | Working, thin; battles are automatic |
| Evolution paths, megastructures, events, the crisis, victories | Working, thin |
| Sound, goal guide, settings | Partial |

The ten civilizations in the brief are present as rivals (the Terran Commonwealth is you; an extra young federation fills the tenth slot). The travel systems, governor modes and victory conditions are implemented in simplified form. Each document in this folder lists what is missing.

## Victory

Domination, Scientific, Economic, Diplomatic, Cultural, Technological Ascension, Megastructure, Dimensional and Survival. Play continues after any victory.
