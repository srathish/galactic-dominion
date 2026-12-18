# World generation

Source of truth: `src/engine/generation/world.ts`. Everything is derived from one integer seed.

## The Earth region (this build)

A 56 by 36 hex map, 2,016 tiles. It is a stylized, procedurally generated region, not real Earth geography. Real coastlines are a later task.

1. **Elevation**: two layers of fractal noise minus an edge falloff, so land sits in the middle and ocean surrounds it. Sea level is set so about 48% of tiles are land.
2. **Climate**: temperature rises from the top of the map to the bottom and falls with altitude. Moisture is separate noise.
3. **Terrain**: deep ocean, ocean, coast, plains, grassland, forest, rainforest, desert, hills, mountains, tundra, ice.
4. **Rivers**: up to nine, each starting on wet high ground and stepping to the lowest neighbour until it reaches water or another river.
5. **Deposits**: ore, uranium, rare earths, hydrocarbons, fertile soil, fisheries and rare biology, by terrain. Most uranium and rare earths stay hidden until Planetary scanners.
6. **Settlements**: three sites on the largest landmass, scored on surrounding yields and access to water, kept well apart. Starting populations are 38, 24 and 17 million.
7. **Territory and sprawl**: each settlement owns the tiles within two steps and starts with one urban tile per 14 million people.
8. **Roads**: the cheapest land route between each pair of settlements. Mountains and hills cost more; existing road is cheap to reuse.
9. **Starting districts**: placed on their best tiles by adjacency score, because the civilization already exists.

Tests check eleven seeds for three settlements, a sensible land share, at least one river, and no starting shortages.

## Tile properties

Terrain, elevation, temperature, moisture, habitability, river, road, deposit, owner, district, urban cover and landmass. Yields and movement cost come from the terrain table.

## Other worlds

`makeSurface(seed, kind, size)` builds any solid world with the same pipeline. Size 1 to 4 gives maps from 26 by 16 to 56 by 36 hexes. Airless, desert, frozen, volcanic and toxic worlds have no seas; their lowlands become regolith, dust, tundra, lava or toxic flats, with their own deposits (helium-3, water ice, exotic matter). Terraforming converts those tiles to tundra, plains and grassland one at a time.

## The galaxy

`generateGalaxy(seed, size, shape)` in `src/engine/generation/galaxy.ts`.

| Size | Stars | Rivals |
| --- | --- | --- |
| Tiny | 50 | 5 |
| Small | 100 | 7 |
| Medium | 250 | 9 |

Shapes: spiral, ring, elliptical. Stars get a class (red, orange and yellow dwarfs through blue giants, neutron stars, black holes), two or three hyperspace lanes to their nearest neighbours (the network is always connected), and two to six worlds typed by orbit. About one star in fourteen is one end of a natural wormhole. About 30% of unclaimed systems hide a discovery. Sol holds Mercury, Venus, Earth, the Moon, Mars, the asteroid belt and the four giants. Rival homes are placed as far from Sol and from each other as possible; the more advanced ones start with extra systems.

Large (500) and Huge (1000+) sizes, barred, irregular and clustered shapes, binary stars, pulsars, nebulae, rogue planets and hazards are not implemented.
