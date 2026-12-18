# Technology web

Research is a web of twelve tracks and 82 technologies across seven tiers. Source of truth: `src/data/technologies.ts`. This file is generated from it.

Costs at standard speed by tier: 80, 270, 800, 2600, 10000, 38000, 150000 science.

The in-game web has search, a track filter, prerequisite highlighting, an "Available now" list, and for any locked technology a line saying what is still needed with a button that starts the nearest prerequisite.

## Propulsion

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Reusable rockets | 1 |  | Unlocks the Spaceport, probes and in-system flight. |
| Ion propulsion | 2 | Reusable rockets | Flights inside a star system take 1 turn instead of 2. |
| Orbital launch systems | 2 | Reusable rockets | +15% influence. Ships cost 10% less. |
| Fusion propulsion | 3 | Ion propulsion, Nuclear fusion | Needed for every interstellar drive. Ships cost 10% less to run. |
| Generation ships | 4 | Fusion propulsion, Advanced medicine | Slow sub-light travel to nearby stars. Cheap, reliable, needs no infrastructure. |
| Hyperspace navigation | 4 | Fusion propulsion, Deep-space probes | Fast travel along hyperspace lanes, one turn per lane. |
| Warp drive | 4 | Fusion propulsion, Quantum communication | Free-form jumps to any star in range. Ships cost more energy to run. |
| Antimatter propulsion | 5 | Warp drive | Warp range and speed +60%. |
| Quantum transportation | 6 | Antimatter propulsion, Artificial wormholes | Supply reaches every colony at no cost. +20% credits. |

## Energy

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Advanced solar power | 1 |  | +15% energy. |
| Nuclear fusion | 3 | Advanced solar power, Advanced alloys | +30% energy. |
| Orbital solar arrays | 4 | Nuclear fusion, Orbital stations | +25% energy. The road to Type I. |
| Dyson swarm | 5 | Orbital solar arrays | Unlocks the Dyson swarm megastructure. |
| Dyson sphere | 6 | Dyson swarm, Programmable matter | Unlocks the Dyson sphere. The road to Type II. |
| Black hole energy | 6 | Dyson swarm, Wormhole stabilization | Unlocks the Black hole reactor and the Artificial star. |

## AI & Computing

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Machine learning | 1 |  | +10% science. |
| Autonomous robotics | 2 | Machine learning | +10% production. Unlocks the Robotics works. |
| Automated manufacturing | 3 | Autonomous robotics | Districts cost 15% less. |
| Quantum computing | 3 | Machine learning, Quantum communication | Unlocks the Quantum laboratory. |
| Artificial general intelligence | 4 | Automated manufacturing, Quantum computing | +15% science. Opens AI government and the machine paths. |
| Synthetic civilization | 5 | Artificial general intelligence | Opens the Synthetic ascension path. |
| Matrioshka brains | 6 | Synthetic civilization, Dyson swarm | Unlocks the Matrioshka brain megastructure. |

## Biology

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Advanced medicine | 1 |  | Settlements grow 25% faster. |
| Genetic engineering | 2 | Advanced medicine | +10% food. |
| Environmental adaptation | 3 | Genetic engineering | Hostile worlds hold 40% more people. |
| Cybernetic humanity | 4 | Genetic engineering, Artificial general intelligence | Opens the Cybernetic ascension path. |
| Biological ascension | 5 | Environmental adaptation, Cybernetic humanity | Opens the Biological ascension path. |

## Military

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Orbital defense | 2 | Reusable rockets | +4 stability. Unlocks the Defense base and the Corvette. |
| Railguns | 3 | Orbital defense, Advanced alloys | Kinetic weapons, strong against shields. Unlocks the Frigate. |
| Guided missiles | 3 | Orbital defense, Machine learning | Missiles hit hard but are stopped by point defense. Unlocks point defense. |
| Laser weapons | 4 | Railguns, Nuclear fusion | Lasers, strong against armor. Unlocks the Destroyer. |
| Energy shields | 4 | Railguns, Quantum communication | Regenerating shields. Unlocks the Cruiser. |
| Capital ships | 5 | Laser weapons, Energy shields | Unlocks the Battleship and the Carrier. |
| Plasma weapons | 5 | Laser weapons | Heavy weapons with no weakness. Unlocks stealth hulls. |
| Antimatter weapons | 6 | Capital ships, Plasma weapons | The strongest weapons. Unlocks the Dreadnought and the Titan. |
| Planetary shields | 5 | Energy shields | Your systems take twice as long to besiege. +5 stability. |

## Planetary Engineering

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Automated mining | 1 |  | +25% minerals. |
| Advanced agriculture | 1 |  | +15% food. |
| Environmental control | 2 | Advanced agriculture | +10% housing and +3 stability. |
| Pressurized habitats | 2 | Reusable rockets | Colonize barren and frozen worlds such as the Moon. |
| Enclosed agriculture | 2 | Advanced agriculture | Colonize desert worlds such as Mars. |
| Extreme environments | 3 | Pressurized habitats, Advanced alloys | Colonize volcanic and toxic worlds. |
| Floating habitats | 3 | Pressurized habitats, Environmental control | Colonize ocean worlds. |
| Terraforming | 4 | Extreme environments, Nuclear fusion | Unlocks the Terraforming plant. |

## Megastructures

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Orbital stations | 3 | Orbital launch systems | Unlocks constructor ships and outposts on gas giants, belts and bare rocks. |
| Space elevator | 4 | Orbital stations, Graphene | Unlocks the Space elevator. |
| Orbital rings | 5 | Space elevator | Unlocks the Orbital ring. |
| Galactic shipyards | 5 | Space elevator, Automated manufacturing | Unlocks the Galactic shipyard. |
| Ringworlds | 6 | Orbital rings, Programmable matter | Unlocks the Ringworld, a new world to settle. |
| Stellar engines | 6 | Orbital rings, Dyson swarm | Unlocks the Stellar engine. |

## Spacetime

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Advanced physics | 1 |  | +5% science. The root of spacetime research. |
| Quantum communication | 2 | Advanced physics, Machine learning | +10% credits and influence. |
| Exotic matter | 3 | Quantum communication | +10% science. Needed for all wormhole work. |
| Wormhole detection | 4 | Exotic matter, Deep-space probes | Find natural wormholes in systems you explore. Unstable ones damage ships. |
| Wormhole stabilization | 5 | Wormhole detection | Natural wormholes become safe, one-turn routes. |
| Artificial wormholes | 5 | Wormhole stabilization | Constructors can build gates. Any two of your gates are one turn apart. |
| Wormhole nexus | 6 | Artificial wormholes | Unlocks the Wormhole nexus megastructure. |
| Dimensional travel | 6 | Artificial wormholes, Exotic matter | Opens the Dimensional ascension path. |
| Artificial universes | 7 | Dimensional travel, Black hole energy | Unlocks the Genesis gate, which creates a new universe. |

## Economics

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Global trade | 1 |  | +15% credits. |
| Orbital commerce | 3 | Global trade, Orbital launch systems | +15% credits. Supply capacity +20. |
| Interplanetary banking | 4 | Orbital commerce | +20% credits. Supply capacity +40. |
| Galactic markets | 5 | Interplanetary banking, Universal translation | +25% credits. Trade agreements pay double. |
| Post-scarcity economics | 6 | Galactic markets, Automated manufacturing | +8 stability. Districts cost 20% less. |

## Culture & Diplomacy

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Advanced communication | 1 |  | +20% culture and influence. |
| Universal translation | 3 | Advanced communication, Machine learning | Needed to sign treaties with other civilizations. |
| Interstellar diplomacy | 4 | Universal translation | Trust grows faster. +20% influence. |
| Galactic law | 5 | Interstellar diplomacy | Propose sanctions in the Galactic Council. Your votes count 50% more. |
| Collective consciousness | 5 | Interstellar diplomacy, Artificial general intelligence | Opens the Collective path and Hive mind government. |
| Galactic unification | 6 | Galactic law | +30% culture. Your Council votes count double. |

## Materials

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Advanced alloys | 1 |  | Districts cost 10% less. |
| Graphene | 2 | Advanced alloys | +8% production. |
| Nanotechnology | 3 | Graphene, Autonomous robotics | Ships have 15% more hull. |
| Programmable matter | 5 | Nanotechnology, Exotic matter | Megastructure stages cost 20% less. |
| Neutronium | 6 | Programmable matter | Ships have 30% more hull. |

## Exploration

| Technology | Tier | Needs | Effect |
| --- | --- | --- | --- |
| Advanced telescopes | 1 |  | +5% science. See stars within 30 light-years. |
| Planetary scanners | 2 | Advanced telescopes | Reveals hidden uranium and rare earth deposits. |
| Deep-space probes | 3 | Planetary scanners, Ion propulsion | See stars within 55 light-years. |
| Alien signal detection | 3 | Advanced telescopes, Advanced communication | Make contact with any civilization whose stars you can see. |
| Gravitational sensors | 4 | Deep-space probes, Advanced physics | See stars within 95 light-years. |
| Galactic surveillance | 6 | Gravitational sensors, Quantum computing | See the whole galaxy. |
| Unified theory of everything | 7 | Galactic surveillance, Neutronium, Quantum transportation | The civilization-defining discovery. Completing it is a Scientific victory. |

## The long arc

The flowchart in `GAME_DESIGN.md` maps onto these nodes: Reusable rockets to Fusion propulsion to Warp drive or Hyperspace navigation; Advanced physics to Wormhole detection to Dimensional travel to Artificial universes; Machine learning to Artificial general intelligence to Synthetic civilization; Genetic engineering to Cybernetic humanity and Biological ascension.

## Not implemented from the master brief

Alternative prerequisites, resource and infrastructure requirements, mutually exclusive specializations, breakthroughs and reverse engineering as tech rules (discoveries can grant a technology outright). Tracks are thinner than the brief lists: roughly six to nine technologies each instead of ten to twelve.

