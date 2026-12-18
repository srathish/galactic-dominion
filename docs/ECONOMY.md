# Economy

Source of truth: `src/engine/economy/economy.ts`, `src/data/districts.ts`, `src/data/terrain.ts`.

## What exists now

**Stockpiles** (carry over between turns): credits, minerals, culture, influence.

**Flows** (shown as a per-turn balance): energy, food, production, science.

**Empire values**: global population, stability, Kardashev rating.

### Where yields come from

1. **Tiles** a settlement owns and has the workforce for. Workforce is population divided by 1.6 million per tile, capped at 100%.
2. **Rivers** add food and credits. **Deposits** add their own yields once visible.
3. **Districts** replace the tile's yield with their own, plus adjacency.
4. **The existing modern economy**: each million people supplies some credits, science, production, energy, food and culture, because the civilization does not start from nothing.
5. **Technology multipliers** apply last.

### Costs

- People eat 0.42 food per million each turn.
- People use 0.34 energy per million; districts add their own energy upkeep.
- Some districts cost credits each turn.
- Districts cost production over time and minerals up front. Cancelling refunds the minerals.

### Consequences

- An energy shortage cuts production and science by up to 40%.
- A food shortage shrinks settlements and lowers stability.
- Crowding (population close to housing) lowers stability and stops growth.
- Stability moves toward its target by at most 3 points a turn.

### Districts

| District | Yield | Adjacency |
| --- | --- | --- |
| Residential | +2 credits, housing for 6 million | Commercial, Cultural |
| Commercial | +6 credits | Residential, sea, roads |
| Industrial | +5 production | Hills, mountains, ore, rare earths |
| Agricultural | +6 food | Rivers, grassland, fertile soil |
| Research campus | +5 science | Mountains, forest, rare earths, rare biology |
| Energy | +10 energy | Desert, coast, uranium, hydrocarbons |
| Cultural | +4 culture, +2 stability | Rivers, Residential |
| Spaceport | +3 science, +2 influence | Research campus, Industrial. Needs Reusable rockets |
| Planetary government | +3 influence, +3 stability | Capital only, pre-built |

Each adjacency rule counts at most three neighbours.

### Growth and land

- Settlements grow up to 4% a turn when fed and housed.
- A new urban tile appears for roughly every 14 million people.
- A settlement claims one more neighbouring tile whenever population exceeds 2.1 million per owned tile.

## Beyond Earth

- **Colonies** use the same rules on their own surface. Hostile worlds hold fewer people and grow food poorly until terraformed.
- **Supply**: Earth's food surplus feeds colonies automatically. Capacity is 12 per Spaceport plus technology bonuses, and each unit shipped costs 0.6 credits. If capacity or surplus runs out, colonies shrink.
- **Outposts** on gas giants (+14 energy), asteroid belts (+10 minerals) and bare rocks (+5 minerals, +4 science).
- **Megastructures** add yields per finished stage. Each stage is paid for in credits and minerals when it starts.
- **Ships** cost credits to maintain. **Treaties** and **vassals** pay credits.
- **Market**: buy minerals at 2.5 credits each. **Rush**: finish the item being built for 2.5 credits per remaining production point. **Settlers**: any city with 2 million people can build Settlers (120 production, 40 minerals) to found another city on the same world, up to the world's capacity. No Spaceport needed. **Buy a tile**: select an unclaimed tile next to a city and pay 40 credits plus 12 per tile that city already owns. These are the credit sinks.
- **Governments** and **evolution paths** multiply yields and change food and energy needs.
- **Borders** grow when culture accumulates (faster with Cultural districts) or when population outgrows the land.
- **Advice**: every shortage message says what to build or research (`src/data/advice.ts`).

## Planned layers

- **Industrial goods**: steel, alloys, electronics, robotics, fuel, manufactured goods, construction materials.
- **Strategic resources**: helium-3, uranium, antimatter, exotic matter, dark matter, quantum crystals, neutronium, rare biological compounds.
- **Logistics**: local planetary inventories, supply routes with capacity, blockades, shortages, market prices and trade agreements. A planet cut off from food imports must suffer for it.

## Known balance problems

See `DEVELOPMENT_LOG.md`. Late-game income still outruns the sinks, and research finishes too early.
