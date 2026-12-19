// What a thing is and what it does, shown when the pointer rests on it.
import type { ThreeEvent } from "@react-three/fiber";
import { useGame, type Tip } from "../state/store";
import { BODY, DEFENSES, HULLS, MEGAS, STAR, WEAPONS } from "../data/space";
import { galaxyName, megaPrice, shipStats } from "../engine/space/space";
import { galaxyOf } from "../engine/types";
import { RANK_NAMES } from "../data/combat";
import { DISTRICTS } from "../data/districts";
import { TERRAIN } from "../data/terrain";
import type { Body, GameState, Ship, StarSystem, World } from "../engine/types";

/** Pointer handlers for a 3D object: show its tooltip while hovered. */
export function hoverTip(make: () => Tip | null) {
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); useGame.getState().setTip(make()); },
    onPointerOut: () => useGame.getState().setTip(null),
  };
}

const people = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} billion` : `${Math.round(m)} million`) + " people";
const owner = (g: GameState, civ: number | null) => civ === null ? "Unclaimed" : civ === 0 ? "Yours" : g.civs[civ]?.name ?? "Another civilization";
const yieldText = (y: Record<string, number | undefined>) => Object.entries(y).filter(([, v]) => v).map(([k, v]) => `${v! > 0 ? "+" : ""}${v} ${k}`).join(", ");

export function megaTip(g: GameState, sys: StarSystem, id: string): Tip {
  const def = MEGAS[id], m = sys.megas.find(x => x.id === id);
  if (!def) return { title: id, lines: [] };
  const stage = m ? m.stage : 0, done = stage >= def.stages;
  return { title: def.name, kind: "Megastructure", lines: [def.note, done ? "Complete." : `Stage ${stage} of ${def.stages}${m && !done ? ", under construction" : ""}.`, def.site === "planet" ? "Built around a planet." : def.site === "star" ? "Built around the star." : "Built in open space.", ...(() => { const p = megaPrice(g, id); return p.discount ? [`Your next one is ${p.discount}% cheaper and ${p.faster}% faster: ${p.finished} built before${p.related ? `, ${p.related} related` : ""}.`] : []; })()] };
}

export function gateTip(g: GameState, sys: StarSystem): Tip {
  if (sys.megas.some(x => x.id === "genesisGate")) return megaTip(g, sys, "genesisGate");
  if (sys.megas.some(x => x.id === "nexus")) return megaTip(g, sys, "nexus");
  return { title: "Jump gate", kind: "Gate", lines: ["Ships jump between any two gates in one turn, once you know Artificial wormholes.", sys.owner === 0 ? "This gate is in your space." : `Held by: ${owner(g, sys.owner)}.`] };
}

export function bodyTip(g: GameState, b: Body): Tip {
  const def = BODY[b.type], w: World | null = b.world !== null ? g.worlds[b.world] : null;
  const lines = [def.note, `Owner: ${owner(g, b.owner)}.`];
  if (w && w.settlements.length) lines.push(`${w.settlements.length} ${w.settlements.length === 1 ? "city" : "cities"}, ${people(w.settlements.reduce((n, s) => n + s.population, 0))}.`);
  if (b.outpost) lines.push(b.owner === 0 ? "Has an outpost: adds this world's resources to your empire." : "Has an outpost.");
  if (!b.surveyed) lines.push("Not surveyed yet. Send a probe.");
  if (w && w.owner === 0) lines.push("Double-click, or scroll in on it, to open its surface.");
  else if (def.colonize !== null && b.owner === null) lines.push("Can be settled with a colony ship" + (def.colonize ? " once you have the research." : "."));
  return { title: b.name, kind: def.name, lines };
}

export function naturalRingTip(b: Body): Tip {
  return { title: `${b.name}'s rings`, kind: "Natural feature", lines: ["Bands of ice and rock circling the planet.", "Scenery: it has no effect on play."] };
}

export function starTip(g: GameState, sys: StarSystem): Tip {
  const lines = [`Owner: ${owner(g, sys.owner)}.`, sys.explored ? `${sys.bodies.length} worlds charted.` : "Not charted yet. Send a probe."];
  if (sys.megas.length) lines.push("Megastructures: " + sys.megas.map(m => MEGAS[m.id]?.name ?? m.id).join(", ") + ".");
  if (sys.gate) lines.push("Has a jump gate.");
  if (sys.wormhole !== null && sys.wormholeKnown) lines.push(`A wormhole links it to ${g.systems[sys.wormhole].name}.`);
  if (sys.rift != null && (sys.explored || g.systems[sys.rift].explored)) lines.push(`A rift here leads to ${g.systems[sys.rift].name} in ${galaxyName(g, galaxyOf(g.systems[sys.rift]))}.`);
  return { title: sys.name, kind: STAR[sys.star].name, lines };
}

export function defenseTip(g: GameState, sys: StarSystem): Tip {
  return { title: "Defence platforms", kind: "Defences", lines: ["Armed stations that fire on enemy fleets in this system and slow sieges.", `Held by: ${owner(g, sys.owner)}.`] };
}

export function anomalyTip(sys: StarSystem): Tip {
  return { title: "Anomaly", kind: sys.name, lines: ["Something unusual was found here. Open the system to see what it is."] };
}

/** Surface tile: what is built there, or what the land is. */
export function tileTip(w: World, id: number): Tip | null {
  const t = w.tiles[id]; if (!t) return null;
  const terr = TERRAIN[t.terrain], city = w.settlements.find(s => s.tile === id), owned = t.owner !== null && t.owner >= 0 ? w.settlements[t.owner] : null;
  if (city) return { title: city.name, kind: city.capital ? "Capital city" : "City", lines: [`${people(city.population)}.`, "Click to manage what it builds."] };
  if (t.district) { const d = DISTRICTS[t.district]; return { title: d.name, kind: owned ? `Part of ${owned.name}` : "District", lines: [d.blurb, ...(yieldText(d.yields as Record<string, number>) ? ["Produces " + yieldText(d.yields as Record<string, number>) + " each turn."] : [])] }; }
  const lines = [yieldText(terr.yields as Record<string, number>) ? "Land yields " + yieldText(terr.yields as Record<string, number>) + "." : "Yields nothing on its own."];
  if (t.urban) lines.unshift("Suburbs: housing that has spread out from the city.");
  if (t.resource && !t.resourceHidden) lines.push(`Resource: ${t.resource}.`);
  if (t.river) lines.push("River: fresh water.");
  if (owned) lines.push(`Inside ${owned.name}'s borders.`);
  return { title: terr.name, kind: "Terrain", lines };
}

const ROLE_DOES: Record<string, string> = {
  probe: "Charts star systems and surveys worlds so they can be settled. Fast and cheap, but easily destroyed.",
  scout: "Explores and surveys like a probe, and survives far longer if it meets trouble.",
  colony: "Flies to a surveyed world and founds a new city there. It is used up when it settles.",
  constructor: "Builds outposts on worlds you cannot settle, jump gates, and megastructures. It stays in service.",
  war: "Fights enemy fleets, guards your systems and besieges enemy ones. Stronger ships win battles faster.",
};
/** A ship you can build: what it is for, its fighting numbers and its cost. */
export function shipTip(g: GameState, designId: string, cost: { production: number; minerals: number }, turns: number | null): Tip {
  const st = shipStats(g, { civ: 0, design: designId }), hull = HULLS[st.hull], lines = [ROLE_DOES[hull.role] ?? hull.note];
  if (hull.role === "war") lines.push(`${hull.note} Strength ${Math.round(st.atk)} firing, ${Math.round(st.strength)} defending${st.weapon ? `; ${WEAPONS[st.weapon].name.toLowerCase()}` : ""}${st.defense ? `, ${DEFENSES[st.defense].name.toLowerCase()} (${DEFENSES[st.defense].note})` : ""}. 100 HP.`);
  else lines.push(`Strength ${Math.round(st.strength)} when defending; it cannot attack.`);
  lines.push(`Costs ${Math.round(cost.production)} production and ${cost.minerals} minerals${turns !== null ? `, about ${turns} ${turns === 1 ? "turn" : "turns"} here` : ""}.`);
  return { title: st.name, kind: hull.role === "war" ? "Warship" : hull.role === "constructor" ? "Construction ship" : hull.role === "colony" ? "Colony ship" : "Explorer", lines, ui: true };
}
/** A district you can build. */
export function districtTip(id: string, cost: { production: number; minerals: number }, lockedBy: string | null): Tip {
  const d = DISTRICTS[id as keyof typeof DISTRICTS], y = yieldText(d.yields as Record<string, number>), lines = [d.blurb];
  if (y) lines.push(`Produces ${y} each turn.`);
  lines.push(lockedBy ? `Research ${lockedBy} to unlock it.` : `Costs ${Math.round(cost.production)} production and ${cost.minerals} minerals. Then pick a highlighted tile.`);
  return { title: d.name, kind: "District", lines, ui: true };
}
/** Pointer and keyboard handlers for a menu button's tooltip. */
export function buttonTip(make: () => Tip) {
  const show = () => useGame.getState().setTip(make()), hide = () => useGame.getState().setTip(null);
  return { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide };
}

/** What a ship on the map is: whose it is, what it does, where it is headed. */
export function fleetShipTip(g: GameState, ship: Ship): Tip {
  const st = shipStats(g, ship), hull = HULLS[st.hull], design = g.designs.find(d => d.id === ship.design), mine = ship.civ === 0;
  const lines = [ROLE_DOES[hull.role] ?? hull.note];
  lines.push(`${Math.round(ship.hp)}/${st.maxHp} HP${hull.role === "war" ? `, strength ${Math.round(st.atk)}` : ""}${st.rank ? ` · ${RANK_NAMES[st.rank]} (${ship.xp ?? 0} XP)` : ""}.`);
  if (ship.destBody !== null) lines.push(`Heading to ${g.bodies[ship.destBody].name}.`); else if (ship.body !== null) lines.push(`At ${g.bodies[ship.body].name}${mine && !ship.auto ? ", waiting for orders" : ""}.`);
  if (mine) lines.push(ship.auto ? "On Auto. Click to select it." : "Click to select it and give orders.");
  return { title: `${design?.name ?? hull.name}${mine ? "" : ` (${g.civs[ship.civ]?.name ?? "unknown"})`}`, kind: mine ? "Your ship" : "Foreign ship", lines };
}
