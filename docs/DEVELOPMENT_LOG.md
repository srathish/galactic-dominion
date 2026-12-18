# Development log

## Session 1: Phase 0 and first cut of Phase 1 (superseded in places by Session 2 below)

### Implemented

- Eight design documents (this folder).
- Deterministic engine: seeded world generation, economy with adjacency, construction queues, research, nonlinear calendar, command log with replay, versioned saves, a utility governor, Kardashev rating.
- 3D scene: continuous hex terrain, animated water and rivers, forests, peaks, countryside, cities with lit windows, nine district models, roads with traffic, smoke, turbines, clouds with shadows, borders, selection, three map layers.
- Interface: resource bar with per-turn changes, year and era, icon menu, selection panel with construction queue and district placement, minimap, map layers, notifications, pending actions, End turn, technology web with search and filter, empire overview with the Kardashev scale, economy table, save and load, controls help.
- Camera: pan, zoom, rotate, tilt, keyboard movement, double-click fly-to, minimap jump.

### What was actually tested

**Engine tests** (`npm test`): 13 of 13 pass. They cover determinism across seeds, eleven seeds generating valid worlds with no starting shortages, hex maths, the calendar reaching 1,002,026 CE at turn 451, command replay producing an identical state, rejection of invalid commands, researching Reusable rockets and then building a Spaceport, mineral refunds, a 120-turn governed game staying finite, technology web consistency, and a save round trip.

**Headless simulation** (`npm run sim -- --turns 100`), governor playing, standard speed:

| Seed | Rockets researched (turn) | First spaceport (turn) | Techs | Districts | Regional population, millions | Turns short of energy / food | Credits | Kardashev | ms per turn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 4 | 84 | 23 | 129 | 79 to 482 | 0 / 0 | 22,275 | 0.818 | 4.5 |
| 2 | 4 | 13 | 23 | 118 | 79 to 386 | 1 / 0 | 12,030 | 0.813 | 2.7 |
| 3 | 3 | 10 | 23 | 136 | 79 to 512 | 4 / 0 | 18,228 | 0.815 | 2.3 |
| 4 | 4 | 9 | 23 | 97 | 79 to 401 | 0 / 0 | 19,796 | 0.796 | 2.1 |
| 5 | 3 | never | 23 | 94 | 79 to 333 | 0 / 0 | 20,665 | 0.803 | 2.5 |
| 6 | 3 | 12 | 23 | 116 | 79 to 396 | 0 / 0 | 9,699 | 0.814 | 2.1 |
| 7 | 3 | 8 | 23 | 64 | 79 to 305 | 3 / 0 | 13,094 | 0.788 | 2.5 |
| 8 | 3 | 46 | 23 | 144 | 79 to 502 | 3 / 0 | 23,835 | 0.822 | 2.6 |

**Browser run** in headless Chrome with a software renderer (`scripts/screenshot.mjs`, `scripts/verify.mjs`): the game loaded with no page errors; zoom, city selection, district placement mode, "Place on best tile", the technology web, choosing research, six End turns, the resource layer, and save then new game then load all worked. Load restored turn 7 exactly.

### Screenshots

In `docs/screenshots/`: initial view, city close-up, zoomed-out terrain, selected settlement, construction mode, research web, after six turns, resource layer.

### Not tested

- Any real graphics card. The only frame rate measured was about 3 frames per second on a software renderer with no GPU, which says nothing about real hardware. The 60 FPS target is unverified.
- Placing a district by clicking a tile with the mouse (only the "Place on best tile" button was exercised in the browser).
- Seeing the "district completed" notification in the browser run. The engine test confirms districts complete.
- Keyboard camera movement, touch input, and any browser other than Chrome.

### Known issues

1. The map is an invented region, not real Earth geography.
2. Credits pile up with nothing to spend them on.
3. The governor exhausts all 23 researchable technologies by about turn 60.
4. The governor sometimes delays or never builds a spaceport (seeds 1, 5 and 8 above).
5. Ambient occlusion and atmosphere are approximations; there is no post-processing.
6. No units, space travel, rival civilizations, diplomacy, combat, events or victory conditions yet.
7. The whole state is cloned for every command.
8. The interface is laid out for desktop; the phone layout is minimal.
9. The JavaScript bundle is 1.24 MB (345 kB compressed).
10. Rivers sit on top of the terrain instead of cutting into it, and roads cross them without bridges.

### Recommended next milestone

Finish the Phase 1 open items that affect feel on real hardware (post-processing, a credits sink, later technology tiers), then start Phase 2 with spaceport launches and the orbital view.

## Session 2: every phase, first working version

### Implemented

A compact version of Phases 2 to 8 on top of Phase 1, plus three things the player asked for: city borders that visibly grow, shortage messages that say what to do, and a clearer research screen. `ROADMAP.md` lists what each phase now contains.

### What was actually tested

**Engine tests** (`npm test`): 21 of 21 pass. New ones cover: every planet type and size can be settled; the galaxy is connected, contains Sol and Mars, and keeps rivals more than 25 light-years away; every tier 2 technology unlocks once tier 1 is known; every technology is reachable; borders grow over 40 turns; a mineral shortage returns advice; the full chain from rockets to a Spaceport to a probe to a surveyed Moon to a colony named Tranquility; rush and market; routes need a drive; a battle resolves identically twice; version 1 saves are refused; an event blocks the turn until answered.

**Headless campaigns** (`npm run sim -- --turns 300`), built-in governor playing, standard speed. Turn numbers for each milestone:

| Seed | Galaxy | Launch | Survey | Colony | Interstellar | Contact | Colonies | Megastructures | Type | First victory | All victories | Crisis | ms per turn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | tiny | 10 | 12 | 20 | 65 | 30 | 16 | 9 | 2.57 | 197 | ascension, scientific, megastructure | active | 8.0 |
| 2 | tiny | 13 | 16 | 25 | 54 | 30 | 16 | 10 | 2.58 | 171 | ascension, megastructure, scientific, diplomatic | active | 4.9 |
| 3 | tiny | 11 | 13 | 26 | 53 | 30 | 17 | 11 | 2.58 | 184 | ascension, scientific, megastructure | active | 4.4 |
| 4 | tiny | 9 | 11 | 21 | 70 | 30 | 15 | 6 | 1.71 | 198 | ascension, scientific | active | 4.8 |
| 5 | tiny | 9 | 11 | 24 | 62 | 30 | 16 | 10 | 2.59 | 130 | diplomatic, ascension, scientific, survival, megastructure, cultural | beaten | 5.7 |
| 6 | tiny | 11 | 13 | 27 | 54 | 30 | 16 | 10 | 2.58 | 147 | diplomatic, ascension, scientific, megastructure | active | 4.0 |
| 7 | small | 9 | 11 | 22 | 69 | 30 | 17 | 9 | 2.38 | 196 | ascension, diplomatic, scientific | active | 7.4 |
| 8 | small | 13 | 16 | 26 | 63 | 30 | 13 | 9 | 2.58 | 128 | diplomatic, ascension, scientific, megastructure | active | 4.7 |

No campaign was lost and no number went non-finite. All 82 technologies were researched in every run.

**Browser** (headless Chrome, software renderer):

- `scripts/verify.mjs`: no page errors. Queued a district with "Place on best tile", rushed it and saw it built; the "Available now" list showed and set research; saved, started a new game, loaded and got turn 7 back; an event appeared, disabled End turn, and cleared when answered; switched to the system view and the galaxy view; ticked a ship and gave it an order to Mars.
- `scripts/screenshot.mjs`: no page errors across a 120-turn governed game. Captured Earth, the technology web, the Sol system, the Moon colony, the galaxy, diplomacy and the empire screen (`docs/screenshots/`).

### Against the pacing targets

| Target | Measured (governor) |
| --- | --- |
| Launch missions, turns 2 to 5 | 9 to 13 |
| Explore Moon and Mars, turns 5 to 10 | 11 to 16 |
| First colony, turns 10 to 15 | 20 to 27 |
| Interstellar travel, turns 35 to 60 | 53 to 70 |
| Meet rivals, turns 60 to 100 | 30 in every run, because the governor always answers the alien signal event |
| Campaign length, 350 to 500 turns | First victory between turns 128 and 198; everything researched by about 235 |

A person who rushes the Spaceport can beat the governor's early numbers, but the early game is slower than the brief asks and the late game is much faster.

### Not tested

- Any real graphics card. Frame rate is unmeasured; the software renderer managed about 3 frames per second.
- Clicking tiles, planets and stars in the 3D view with a mouse. The browser checks drove the game through panel buttons and the game store.
- Sound. It is synthesized in code and has not been listened to.
- Touch input and browsers other than Chrome.
- The Medium galaxy (250 stars), and game speeds other than Standard.
- Late-game screens in the browser: ship designer, megastructure buttons, government changes, the victory and defeat screens. Their engine commands are exercised by the campaigns; the screens themselves were not clicked.

### Known issues

1. **Depth.** Every phase is a thin slice. Missing from the brief, among much else: a separate orbital view; planet-surface gameplay for rivals; industrial and strategic resource chains; trade routes; fuel; factions, civil wars and working secession; sector governors; fleet formations, boarding, retreat and supply lines; embassies and federations; Council laws beyond sanctions; cargo ships, mobile starbases and worldships; Large and Huge galaxies; simulation replay tooling.
2. **Rivals are abstract.** They have an economy number, a technology level, systems and ships. They do not play by the player's rules and they see the whole map.
3. **Pacing** is off at both ends, as the table above shows.
4. **The crisis** was still active at turn 300 in seven of eight runs. The governor does not hunt it down, and it did not overrun anyone either.
5. **Wars are rare**: zero or one per campaign, except seed 8 with 40 battles.
6. **Conquest is shallow.** A captured rival system changes colour and can be vassalized or annexed, but gives no cities.
7. **Transitions** between scales are a fade. Battles are a report. There is no cinematic anything.
8. **The governor** issued up to 63 rejected commands in a campaign (harmless, but it shows it plans loosely).
9. **Old saves** from the first build no longer load.
10. **Balance** has only been tuned against the governor, never against a person.
11. The interface is built for a desktop screen. The phone layout is minimal.
12. The map of Earth is still an invented region.
13. `window.__dominion` is a debug hook left in on purpose for the automated checks.

### Recommended next step

Play it on a real machine for an hour and write down what is confusing or dull. Then follow the order in `ROADMAP.md`.

## Session 3: longer campaign

Research costs were raised (tier costs are now 80, 270, 800, 2600, 10000, 38000 and 150000 science), megastructure stages take twice as long, the ascension transformation and the cultural goal are slower, the Galactic Council cannot elect you before turn 200, and the invasion arrives around turn 280. Buying tiles with credits was added.

Four governed campaigns of 500 turns on a tiny galaxy (`npm run sim -- --seeds 1,2,3,4 --turns 500`):

| Seed | Launch | Colony | Interstellar | First victory | Research finished | Victories by turn 500 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 10 | 21 | 77 | 306 | 371 | megastructure, ascension, scientific, dimensional |
| 2 | 13 | 25 | 68 | 282 | 341 | megastructure, ascension, scientific, diplomatic, dimensional |
| 3 | 11 | 26 | 67 | 298 | 378 | megastructure, ascension, scientific, dimensional |
| 4 | 13 | 28 | 87 | 322 | 359 | megastructure, ascension, scientific, survival, dimensional |

The campaign now sits in the 350 to 500 turn range the brief asks for. Interstellar travel moved later (turns 67 to 87, target 35 to 60), and the early-game numbers are unchanged. The earlier tables in this log were measured before this change. The browser checks were not re-run after it; only numbers in data files changed.

## Session 4

- Diplomacy: Buy peace, enemy peace offers, requests and trade proposals as events, Invite them to join you (allies or vassals with trust 75+ merge into the Commonwealth).
- Colony ships: `sendColonists` (fly and settle on arrival) and `autoColony` (each idle ship takes the nearest free surveyed world, no two to the same one, never Earth). Colony ships list in the Exploration screen with a destination picker per ship, an alert when colony ships are idle, and "Send a colony ship here" on any world you can settle.
- Interface fixes: name plates work as move targets; Found colony no longer needs the ship ticked; a conquered world you are looking at switches you back to the system view; hints for outposts and colony ships; integrated civilizations read "Part of your empire".
- Graphics pass: terrain mesh with 24 triangles per tile and relief, richer palette, sea shaded by depth with surf at the shore, dense low-rise cities with warm roofs, brighter borders, denser forests, fainter grid, fewer clouds, restyled name plates.
- Checks: 29 engine tests pass. `scripts/sweep.mjs` presses every button and clicks around the map at all three scales in five game states (new, turn 60, exploring, war, late): no page errors or blank screens. `scripts/colony-check.mjs`: 8 colony ships, one sent by the list, the rest automated, all 8 settled within 3 turns.
- Not checked: frame rate on a real graphics card, touch, sound, Medium galaxy, non-Standard speeds. The sweep catches crashes, not wrong numbers or confusing rules.

## Session 5

- New scenario "Almost fully advanced" (turn 381, all 82 technologies, 50-star galaxy).
- Bug: colony ships and constructors could settle inside a rival's star system, leaving worlds you owned in a system you did not. Now blocked; a consistency test covers it over two 320-turn campaigns.
- Balance: rivals claimed every free star by about turn 120. Expansion is slower, capped per rival, and stars within 38 light-years of Sol stay free until turn 240.
- Housing density: residential districts rebuild as apartment blocks, towers, megatowers and arcologies as research advances (x1.3, 1.7, 2.2, 2.8 housing) with matching models; city centres grow taller with population.
- Ships list (ship button or F): every ship grouped by location; click a group to jump there with those ships selected.
- Fixes: camera landed at galaxy coordinates when entering a planet after focusing on the galaxy map; pop-up messages moved to the bottom so they no longer cover screen titles; top bar stays on two rows at 1280 px.
- Known and not fixed: the diplomatic victory arrives at the first Council vote (about turn 200-250) in most automated campaigns, which is too easy. The autopilot rarely expands beyond two systems. All research finishes around turn 270-300 under autopilot.
- Era styling: from the third housing tier on, commercial, industrial, agricultural, research, energy, cultural and spaceport districts switch to clean glass-and-white models; at the fifth tier they take far-future forms (needle towers, fusion spheres, bio-domes, a space elevator in place of the rocket pad). Arcologies come in three shapes with varied heights and colours. `scripts/era-check.mjs` captures the capital in each scenario.

## Session 6

- Cities grow upward. The centre and organic urban tiles provide housing that scales with density. A paid densify project raises a city one tier, up to a technology ceiling (houses ×1, apartments ×1.75, towers ×3.1, megatowers ×5.6, arcologies ×10). A city may have at most six residential districts. Governors densify before they expand, and research campuses diminish to a cap of four so they are not stamped across the map.
- The Galactic Council elects a leader every 25 turns. The comment already said 25; the code had drifted to 40. `COUNCIL_INTERVAL` is the single interval, and the first vote is still 12 turns after the Council forms.
- Population on the top bar is the sum of people in your settlements. Rushing finishes the current build immediately. Annexing or integrating a rival transfers `world.owner` as well as the star system. Defense bases fight for whoever owns the system, and a battle's winner is whoever still has ships or bases.
