# Art direction

## The look

A miniature world under warm daylight: stylized realism, readable from far away, rewarding up close. References are for mood only (strategic readability, miniature terrain, science-fiction atmosphere, living settlements). All assets are original and generated in code.

## Palette

- **World**: natural greens, sand, rock and snow; teal shallows fading to navy depths; warm white sun, cool sky fill.
- **Interface**: dark charcoal and deep navy glass, restrained metallic gold for emphasis, muted blue for information. Green and red are reserved for good and bad numbers.

## What is on screen now

- Continuous terrain with blended biome colours, darker hollows, beaches and snow lines, and a faint hex grid.
- Animated ocean with moving highlights, flowing rivers, drifting clouds that cast shadows.
- Conifer and broadleaf forests, snow-capped peaks, villages and striped farmland across the countryside.
- Cities of towers with lit windows that grow outward with population; roads with moving traffic.
- Distinct district models: houses, office towers, factories with smoking chimneys, fields with barns and silos, research domes and dishes, solar arrays with cooling towers and spinning turbines, stadiums, a launch pad with a rocket and gantry, and a domed capitol.
- Construction sites with scaffolding and a crane while a district is being built.
- Gold territory borders, a pulsing selection ring, and map layers for ownership, deposits and habitability.

## Added since the first cut

- Airless and hostile worlds: black or tinted skies, grey regolith, rust dust, lava and toxic flats, no trees or water.
- A rocket that lifts off from the Spaceport when a ship is launched.
- Four more district models (terraforming plant, defense base, robotics works, quantum laboratory).
- Skylines recolour to match the chosen evolution path.
- Star system view: a lit star, textured planets on their orbits (settled worlds show their real surface map), a rocky belt, ships, outposts, and megastructures drawn around the star as they are built.
- Galaxy map: stars by class, lanes, wormholes, borders in each civilization's colour, fleets, gates.

## What is approximated

| Requirement | Current state |
| --- | --- |
| Ambient occlusion | Faked by darkening low ground in vertex colours. No screen-space pass yet |
| Atmospheric scattering | Distance fog and a flat sky colour |
| Physically based materials | Standard roughness and metalness, no textures |
| Animated civilians | Vehicles only |
| Cinematic transitions | A fade and a camera ease between scales. No continuous zoom from city to galaxy |
| Combat | A report with bars per round. Nothing is animated in space |
| Orbital view | None. The system view stands in for it |
| Custom icons | A small original SVG set |

## Rules

- No placeholder cubes presented as finished buildings; every district has a silhouette you can recognize from the default zoom.
- The world fills the screen. Panels stay at the edges and stay small.
- Every control does something or is visibly disabled with the milestone it arrives in.
- Later eras restyle the same settlements: space elevators by 2500, orbital rings by 10,000, and evolution paths change architecture entirely.
