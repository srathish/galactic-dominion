// Orders typed as text. interpret() reads one line and turns it into the same commands the mouse gives, plus a reply.
// It is a fixed grammar with forgiving name matching, not a language model: it runs offline and never guesses at an order
// that would start a war. Nothing here changes the game; the caller applies the commands.
import { HULLS, MEGAS } from "../../data/space";
import { TECH_LIST } from "../../data/technologies";
import { MAX_QUEUE, applyCommand, rushCost } from "../commands/commands";
import { SPEED_COST } from "../../data/calendar";
import { computeEconomy, ecoOf, empireMods, shipCost } from "../economy/economy";
import { TASK_FORCE, awaitingDeparture, campaignTargets, canColonize, designOf, findRoute, galaxyName, knows, megaPrice, previewOrder, shipStats } from "../space/space";
import { techAvailable, techCost } from "../turns/turn";
import { galaxyOf, type Body, type Civ, type Command, type GameState, type Ship, type StarSystem } from "../types";

export interface ChatPlan {
  reply: string; commands: Command[];
  /** A place to show on the map after the orders are given. */
  look?: { sys?: number; galaxy?: number };
}
export interface ChatContext { /** the star system on screen, used when an order names no place */ system?: number; /** the ships of the last order, for “them” and “those” */ last?: number[]; }

export const CHAT_EXAMPLES = [
  "send 5 ships to attack Xanve", "send 50 titans and 20 battleships to Zepharn", "move all destroyers from Sol to Zepharn", "conquer the Aetherian Concord with all battleships",
  "declare war on everyone in Andromeda", "attack all of Andromeda", "colonize Mars", "explore",
  "call off the campaign", "declare war on the Sylari Union", "build 10 battleships", "build a Dyson sphere at Sol",
  "build 20 colony ships and automate them", "build 5 cruisers and finish now", "finish now", "put all constructors on auto", "research warp drive", "end turn", "status", "cancel that"
];

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
/** Words that belong to the grammar. They are never mistaken for a misspelt name. */
const VOCAB = new Set(("send move fly order dispatch bring take deploy station attack besiege siege invade capture hit strike defend guard reinforce return recall retreat conquer destroy eliminate crush wipe "
  + "stop halt hold cancel call off campaign stand down auto automate automatic manual build make construct queue produce research study learn develop declare peace war gift ally alliance trade pact treaty borders "
  + "ships ship fleet fleets warships warship military army navy armada forces everything everyone every all half idle from with against into onto toward towards and then the of my our your their them there here home "
  + "turn turns end next skip pass wait status report help show view look open zoom galaxy system star world planet some few couple strongest weakest best probes scouts colony constructors builders").split(" "));

interface Named<T> { names: string[]; value: T; }
interface Hit<T> { value: T; start: number; end: number; exact: boolean; }
/** Finds the best-named item in a line of text: the longest whole-phrase match, else one word within a typo or two of a one-word name. */
function find<T>(text: string, items: Named<T>[]): Hit<T> | null {
  const padded = " " + text + " "; let best: Hit<T> | null = null;
  for (const it of items) for (const raw of it.names) {
    const n = norm(raw); if (!n) continue;
    for (const form of [n, n + "s", n + "es"]) { const at = padded.indexOf(" " + form + " "); if (at >= 0 && (!best || n.length > best.end - best.start)) best = { value: it.value, start: at, end: at + n.length, exact: true }; }
  }
  if (best) return best;
  let score = 9; const words = text.split(" ");
  for (const it of items) for (const raw of it.names) {
    const n = norm(raw); if (n.includes(" ") || n.length < 4) continue;
    let at = 0;
    for (const w of words) {
      const here = at; at += w.length + 1;
      if (w.length < 4 || VOCAB.has(w)) continue;
      const d = Math.min(lev(w, n), w.endsWith("s") ? lev(w.slice(0, -1), n) : 9), allowed = n.length <= 5 ? 1 : 2;
      if (d <= allowed && d < score) { score = d; best = { value: it.value, start: here, end: here + w.length, exact: false }; }
    }
  }
  return best;
}
const cut = (text: string, h: { start: number; end: number }) => (text.slice(0, h.start) + " " + text.slice(h.end)).replace(/\s+/g, " ").trim();
const wordBefore = (text: string, h: { start: number }) => text.slice(0, h.start).trim().split(" ").pop() ?? "";

const GENERIC = new Set("the of free worlds union concord assembly continuum dominion consortium network remnants swarm league states compact hegemony imperium warhost covenant accord synod mercantile combine exchange chorus garden sovereignty recursion courts archive wardens vigil brood tide bloom fold last iron quiet".split(" "));
function civNames(c: Civ): string[] {
  const full = c.name.replace(/^The /, ""), words = norm(full).split(" ").filter(w => w.length >= 4 && !GENERIC.has(w));
  return [c.name, full, ...words, ...words.map(w => (w.endsWith("i") || w.endsWith("n") ? w + "s" : w))];
}
const civItems = (g: GameState): Named<Civ>[] => g.civs.filter(c => !c.human && c.contact).map(c => ({ names: civNames(c), value: c }));
const systemItems = (g: GameState): Named<StarSystem>[] => g.systems.filter(s => s.seen).map(s => ({ names: s.id === 0 ? [s.name, "home", "the sun"] : [s.name], value: s }));
const bodyItems = (g: GameState): Named<Body>[] => g.bodies.filter(b => b.surveyed || b.owner === 0).map(b => ({ names: [b.name], value: b }));

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, a: 1, an: 1, couple: 2, few: 3, dozen: 12 };
/** How many: a number, a number word, "all", "half", or null when the line does not say. */
function readCount(text: string): number | "all" | "half" | null {
  const digits = text.match(/\b(\d{1,4})\b/); if (digits) return Number(digits[1]);
  if (/\b(all|every|everything|everyone|entire|whole)\b/.test(text)) return "all";
  if (/\bhalf\b/.test(text)) return "half";
  for (const w of text.split(" ")) if (w in NUMBER_WORDS && w !== "a" && w !== "an") return NUMBER_WORDS[w];
  if (/\b(a|an)\b/.test(text)) return 1;
  return null;
}
const HULL_WORDS: [RegExp, (hull: string, role: string) => boolean][] = [
  [/\bbattle ?ships?\b/, h => h === "battleship"], [/\bdreadnou?ghts?\b/, h => h === "dreadnought"], [/\btitans?\b/, h => h === "titan"], [/\bcarriers?\b/, h => h === "carrier"],
  [/\bcruisers?\b/, h => h === "cruiser"], [/\bdestroyers?\b/, h => h === "destroyer"], [/\bfrigates?\b/, h => h === "frigate"], [/\bcorvettes?\b/, h => h === "corvette"],
  [/\bprobes?\b/, h => h === "probe"], [/\bscouts?\b/, h => h === "scout"], [/\b(explorers?|exploration ships?)\b/, h => h === "probe" || h === "scout"],
  [/\b(colony ?ships?|colon(y|ies)|colonists?|coloni[sz]ers?|settlers?)\b/, h => h === "colony"], [/\b(constructors?|builders?|construction ships?)\b/, h => h === "builder"],
  [/\b(war ?ships?|military|army|navy|armada|forces|troops|fighters|combat ships?|fleets?)\b/, (_h, role) => role === "war"]
];
const COUNT_WORD = "\\d{1,4}|all|every|half|" + Object.keys(NUMBER_WORDS).filter(w => w !== "a" && w !== "an").join("|");
interface PickOpts {
  armedOnly?: boolean; toward?: number; fromSys?: number | null;
  /** take ships that are between stars too: they carry the order out when they arrive */
  inFlight?: boolean;
  /** "ships" with no kind named means warships, as in "send 50 ships to attack" */
  warDefault?: boolean;
  /** the ships of the previous order, for "them" and "those" */
  last?: number[];
}
interface Pick { ships: Ship[]; asked: number | "all" | "half" | null; what: string; named: boolean; /** matching ships left out because they are between stars */ flying: number; /** how many matched before the count was applied */ pool: number; civiliansLeft: number; /** said when fewer ships exist than were asked for */ short: string; }
/** The player's ships a line is talking about, best candidates first. Understands "50 titans and 20 battleships", "all destroyers",
 *  "half the fleet", "everything", "them" (the ships of the last order) and plain "ships". */
function pickShips(g: GameState, text: string, opts: PickOpts): Pick {
  const hullOf = (s: Ship) => designOf(g, s.design).hull, roleOf = (s: Ship) => HULLS[hullOf(s)]?.role ?? "", armed = (s: Ship) => shipStats(g, s).atk > 0;
  const mine = g.ships.filter(s => s.civ === 0 && (opts.fromSys == null || s.sys === opts.fromSys)), free = (s: Ship) => !s.transit || awaitingDeparture(s);
  // nearest to where they are going first, then ships with nothing to do, then the strongest
  const turnsFrom = new Map<number, number>(), dist = (s: Ship) => {
    if (opts.toward === undefined) return 0; let t = turnsFrom.get(s.sys);
    if (t === undefined) { const r = s.sys === opts.toward ? [] : findRoute(g, 0, s.sys, opts.toward); t = r ? r.reduce((a, h) => a + h.turns, 0) : 999; turnsFrom.set(s.sys, t); }
    return t + (free(s) ? 0 : 0.5);
  };
  const busy = (s: Ship) => (s.campaign != null ? 2 : s.route.length || s.destBody !== null ? 1 : 0), power = (s: Ship) => shipStats(g, s).strength, weakest = /\bweakest\b/.test(text);
  const order = (a: Ship, b: Ship) => dist(a) - dist(b) || busy(a) - busy(b) || (weakest ? power(a) - power(b) : power(b) - power(a)) || a.id - b.id;
  const usable = (list: Ship[]) => list.filter(s => (opts.inFlight || free(s)) && (!opts.armedOnly || armed(s)) && (!/\bidle\b/.test(text) || (!s.auto && s.campaign == null && !s.route.length && s.destBody === null)));
  const take = (list: Ship[], c: number | "all" | "half" | null) => { const sorted = list.slice().sort(order); return sorted.slice(0, c === null || c === "all" ? sorted.length : c === "half" ? Math.ceil(sorted.length / 2) : Math.min(c, sorted.length)); };
  const toCount = (w: string | undefined): number | "all" | "half" | null => (!w ? null : /^\d+$/.test(w) ? Number(w) : w === "all" || w === "every" ? "all" : w === "half" ? "half" : NUMBER_WORDS[w] ?? null);
  const overall = readCount(text), shorts: string[] = []; let grouped = false;
  let chosen: Ship[] = [], matched: Ship[] = [], named = false, civiliansLeft = 0, kind = opts.armedOnly ? "warships" : "ships", askedTotal: number | "all" | "half" | null = overall;

  // "them", "those": the ships the last order was about
  const lastShips = opts.last?.length && /\b(them|those|they|these|the same (ships|fleet|ones))\b/.test(text) ? mine.filter(s => opts.last!.includes(s.id)) : [];
  // kinds named in the line, each with its own number: "50 titans and 20 battleships"
  const groups: { count: number | "all" | "half" | null; test: (s: Ship) => boolean }[] = [];
  for (const [re, t] of HULL_WORDS) { const m = text.match(new RegExp(`(?:\\b(${COUNT_WORD})\\s+(?:of\\s+)?(?:(?:my|the|our|more|extra|idle)\\s+)*)?(?:${re.source})`)); if (m) groups.push({ count: toCount(m[1]), test: s => t(hullOf(s), roleOf(s)) }); }
  const byHull = HULL_WORDS.filter(([re]) => re.test(text));
  for (const d of g.designs) { if (d.name.length < 4 || HULLS[d.hull]?.name === d.name || byHull.some(([, t]) => t(d.hull, HULLS[d.hull]?.role ?? ""))) continue; const m = (" " + text + " ").match(new RegExp(`(?:\\b(${COUNT_WORD})\\s+)?\\b${norm(d.name).replace(/ /g, "\\s+")}s?\\b`)); if (m) groups.push({ count: toCount(m[1]), test: s => s.design === d.id }); }
  if (lastShips.length) { named = true; matched = lastShips; chosen = take(usable(lastShips), typeof overall === "number" ? overall : overall === "half" ? "half" : "all"); }
  else if (groups.length) {
    named = true; const seen = new Set<number>(); let total = 0, exact = true; grouped = true;
    for (const gr of groups) {
      const all = mine.filter(s => gr.test(s) && !seen.has(s.id)), c = gr.count ?? (groups.length === 1 ? overall : null), got = take(usable(all), c);
      for (const s of got) seen.add(s.id); matched.push(...all); chosen.push(...got); if (typeof c === "number") total += c; else exact = false;
      if (typeof c === "number" && got.length < c) shorts.push(got.length ? `You have only ${describe(g, got)} of the ${c} you asked for.` : "You have none of one kind you named.");
    }
    askedTotal = exact ? total : groups.length === 1 ? groups[0].count ?? overall : "all";
  } else {
    // no kind named. "everything" is every ship; plain "ships" is the warships, unless you have none
    const everything = /\b(everything|everyone|everybody|all (of )?(my |the |our )?ships|every ship|every single ship|entire fleet|whole fleet|all (my |the |our )?fleets?)\b/.test(text) && !opts.armedOnly;
    named = everything || /\b(ships?|fleets?|forces|reinforcements|vessels|units)\b/.test(text);
    const war = mine.filter(armed), base = everything || !opts.warDefault || !war.length ? mine : war;
    if (base === war) civiliansLeft = usable(mine).length - usable(war).length;
    kind = base === war || opts.armedOnly ? "warships" : "ships";
    matched = base; chosen = take(usable(base), overall);
  }
  chosen.sort(order);
  const pool = usable(matched).length, flying = opts.inFlight ? 0 : matched.filter(s => !free(s) && (!opts.armedOnly || armed(s))).length;
  if (!grouped && typeof askedTotal === "number" && askedTotal > chosen.length) shorts.push(`You asked for ${askedTotal} but have only ${pool} ${lastShips.length ? "in that group" : kind}.` + (civiliansLeft ? ` “Ships” means warships here; say “everything” to send your ${plural(civiliansLeft, "other ship")} too.` : ""));
  return { ships: chosen, asked: askedTotal, what: describe(g, chosen), named, flying, pool, civiliansLeft, short: shorts.join(" ") };
}
/** "3 Battleships and 2 Cruisers" */
function describe(g: GameState, ships: Ship[]): string {
  const by = new Map<string, number>(); for (const s of ships) { const n = designOf(g, s.design).name; by.set(n, (by.get(n) ?? 0) + 1); }
  const parts = [...by].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${c} ${n}${c === 1 ? "" : "s"}`);
  return parts.length <= 1 ? parts[0] ?? "no ships" : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
}
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : w.endsWith("y") ? w.slice(0, -1) + "ies" : w + "s"}`;
const HELP = "Type an order in plain words. For example: " + CHAT_EXAMPLES.map(e => `“${e}”`).join(", ") + ". Name ships by type (battleships, constructors, warships, probes) and give a number, “all” or “half”. If you give no number, every matching ship is used. “cancel that” takes back your last order.";

const VERB = "send|move|fly|dispatch|attack|besiege|invade|conquer|destroy|build|make|construct|queue|create|train|declare|research|study|end|skip|put|set|automate|call off|cancel|stop|halt|show|recall|bring|defend|reinforce|coloni[sz]e|settle|explore|finish|rush";
/** Reads a line. Two orders joined by "and" or "then" are read one after the other, the second as if the first had been carried out. */
export function interpret(g: GameState, raw: string, ctx: ChatContext = {}): ChatPlan {
  // building ships and automating them is one order, not two
  const whole = norm(raw), joined = /\b(build|make|construct|queue|produce|buy|create|train)\b[^]*\bauto/.test(whole);
  const parts = joined ? [raw] : raw.split(new RegExp(`\\s*(?:[;.]|,?\\s+and then|,?\\s+then|,?\\s+and|,)\\s+(?=(?:please\\s+)?(?:${VERB})\\b)`, "i")).map(p => p.trim()).filter(Boolean);
  if (parts.length < 2) return interpretOne(g, raw, ctx);
  let sim: GameState | null = null; const out: ChatPlan = { reply: "", commands: [] }, replies: string[] = [];
  for (const part of parts.slice(0, 4)) {
    const p = interpretOne(sim ?? g, part, ctx); replies.push(p.reply); out.commands.push(...p.commands); if (p.look) out.look = p.look;
    if (p.commands.length) { sim ??= structuredClone(g); for (const c of p.commands) if (applyCommand(sim, c)) break; }
  }
  out.reply = replies.join(" Then: "); return out;
}
function interpretOne(g: GameState, raw: string, ctx: ChatContext = {}): ChatPlan {
  let text = norm(raw).replace(/\bcolony(ships?)\b/g, "colony $1").replace(/\bbattle (ships?)\b/g, "battle$1");
  for (let again = true; again;) { again = false; for (const lead of ["hey", "hi", "hello", "ok", "okay", "yo", "please", "pls", "can you", "could you", "would you", "will you", "i want you to", "i want to", "i need you to", "i need to", "i would like to", "lets", "now", "then", "just", "go ahead and", "also", "and", "i think we should", "we should", "i should", "you should", "time to", "its time to", "quickly", "command", "computer"]) if (text === lead || text.startsWith(lead + " ")) { text = text.slice(lead.length).trim(); again = true; } }
  // other ways of saying "build": "create 5 cruisers", "i need 10 battleships", "give me a constructor"
  text = text.replace(/^(create|train|recruit|spawn|crank out|pump out|churn out|manufacture|assemble)\b/, "build");
  if (!/\b(to|into|toward|towards|attack|against|at war)\b/.test(text)) text = text.replace(/^(get me|get|give me|i need|i want|we need|need|want|add)\b(?=.*\b(ships?|\d+|an?|some|more)\b)/, "build");
  // "now", "immediately", "instantly" on a build order mean: pay to finish it at once
  const RUSH = /\b(finish|rush|hurry|complete|buy out|speed up)\b|\b(instantly|immediately|right now|right away|at once|asap|straight away)\b/;
  const wantsRush = RUSH.test(text) || (/^(build|make|construct|queue|produce|buy|order)\b/.test(text) && /\bnow\b/.test(text));
  text = text.replace(/\b(please|pls|thanks|thank you|right now|right away|straight away|at once|immediately|instantly|asap)\b/g, " ").replace(/\s+/g, " ").trim();
  const say = (reply: string, commands: Command[] = [], look?: ChatPlan["look"]): ChatPlan => ({ reply, commands, look });
  if (!text) return say(HELP);
  if (/^(help|commands|examples|what can (i|you) (say|do|type))\b/.test(text) || text === "?") return say(HELP);

  // ---- turns
  const turnMatch = text.match(/^(end|next|skip|pass|wait|advance|play|fast forward|forward)\b.*\b(turns?|years?|months?)\b/) || text.match(/^(end|next|skip|pass|wait|continue|go|done|end turn|next turn)$/) || text.match(/^(skip|wait|pass|advance|play|fast forward|forward|next)\s+(ahead\s+)?\d+$/);
  if (turnMatch) {
    const c = readCount(text.replace(/\b(a|an)\b/g, " ")), n = typeof c === "number" ? Math.max(1, Math.min(25, c)) : 1;
    if (g.event) return say("A decision is waiting on screen. Answer it first, then I can end the turn.");
    return say(n === 1 ? "Ending the turn." : `Ending ${n} turns. I stop early if a decision comes up.`, Array.from({ length: n }, () => ({ type: "endTurn" } as Command)));
  }

  // ---- reports
  if (/^(status|report|sitrep|summary|overview|fleet status|fleet report|where (are|is) (my|our|all|the)|how many|what do i have|what ships|list (my )?(ships|fleets?)|show (me )?(my )?(ships|fleets?|status|wars?)|who (am i|are we) (at war|fighting)|am i at war|what(s| is) (going on|happening)|how (am i|are we) doing)\b/.test(text)) return say(statusReport(g));

  const civHit = find(text, civItems(g));
  // a galaxy named in the line: "attack all of Andromeda"; "this galaxy" is the one on screen
  const galNamed = find(text, (g.galaxies ?? []).map(x => ({ names: [x.name + " galaxy", x.name], value: x }))), galExact = galNamed?.exact ? galNamed : null;
  const gal = galExact?.value ?? (/\b(this|the whole|the entire|whole|entire) galaxy\b/.test(text) ? (g.galaxies ?? []).find(x => x.id === galaxyOf(g.systems[ctx.system ?? 0])) ?? null : null);
  const inGalaxy = (c: Civ, id: number) => g.systems.some(s => s.owner === c.id && galaxyOf(s) === id);
  const pick = (t: string, o: PickOpts) => pickShips(g, t, { last: ctx.last, ...o });
  // ---- diplomacy
  if (/\b(declare war|go to war|war (on|with|against))\b/.test(text)) {
    if (gal && (!civHit || /\b(everyone|everybody|all|every|whole|entire)\b/.test(text))) {
      const there = g.civs.filter(c => !c.human && c.alive && c.contact && !c.dormant && inGalaxy(c, gal.id)), peace = there.filter(c => c.status !== "war");
      if (!there.length) return say(`You have met no one in ${gal.name} yet.`);
      if (!peace.length) return say(`You are already at war with everyone you have met in ${gal.name}.`);
      return say(`Declaring war on everyone you have met in ${gal.name}: ${peace.map(c => c.name).join(", ")}.`, peace.map(c => ({ type: "diplomacy", civ: c.id, action: "war" } as Command)));
    }
    if (!civHit) return say("Declare war on whom? I only know the civilizations you have met: " + (g.civs.filter(c => !c.human && c.contact && c.alive).map(c => c.name).join(", ") || "none yet") + ".");
    const c = civHit.value; if (c.status === "war") return say(`You are already at war with ${c.name}.`);
    return say(`Declaring war on ${c.name}.`, [{ type: "diplomacy", civ: c.id, action: "war" }]);
  }
  const treaty: [RegExp, string, string][] = [[/\b(make peace|sue for peace|buy peace|peace (with|treaty)|end the war)\b/, "reparations", "Buying peace with"], [/\b(gift|send (a )?gift|give (a )?gift)\b/, "gift", "Sending a gift to"], [/\b(ally|alliance)\b/, "alliance", "Proposing an alliance to"],
    [/\b(non ?aggression|nap)\b/, "nap", "Proposing a non-aggression pact to"], [/\bopen borders\b/, "borders", "Proposing open borders to"], [/\btrade (agreement|treaty|pact|deal)\b/, "trade", "Proposing a trade agreement to"], [/\bresearch (agreement|treaty|pact|deal)\b/, "research", "Proposing a research agreement to"]];
  for (const [re, action, words] of treaty) if (re.test(text)) {
    if (!civHit) return say("With which civilization? Name one you have met.");
    return say(`${words} ${civHit.value.name}.`, [{ type: "diplomacy", civ: civHit.value.id, action }]);
  }

  // ---- calling a campaign off
  if (/\b(call off|cancel|end|stop|abort|halt)\b.*\b(campaign|invasion|offensive|attack|war effort)\b/.test(text) || /\bstand down\b/.test(text)) {
    const ships = g.ships.filter(s => s.civ === 0 && s.campaign != null && (!civHit || s.campaign === civHit.value.id) && (!gal || civHit || s.campaign === -gal.id - 1));
    if (!ships.length) return say("No fleet is on a campaign right now.");
    return say(`Campaign called off. ${plural(ships.length, "ship")} will finish the jump they are on and then wait for orders.`, [{ type: "campaign", ships: ships.map(s => s.id), civ: null }]);
  }

  // places named in the line: up to two, so "from Sol to Xanve" works
  const places: { sys: StarSystem; body: Body | null; start: number; end: number; from: boolean }[] = [];
  let rest = civHit?.exact ? cut(text, civHit) : text;
  if (galExact) { const again = find(rest, [{ names: [galExact.value.name + " galaxy", galExact.value.name], value: 0 }]); if (again) rest = cut(rest, again); }
  for (let i = 0; i < 2; i++) {
    const b = find(rest, bodyItems(g)), s = find(rest, systemItems(g));
    const useBody = b && (!s || (b.exact && (!s.exact || b.end - b.start >= s.end - s.start)));
    const hit = useBody ? b! : s; if (!hit) break;
    const from = ["from", "at", "in", "near", "around"].includes(wordBefore(rest, hit)) && (i > 0 || /\b(to|toward|towards|into|onto|against|attack|besiege|invade|defend|guard|reinforce)\b/.test(rest.slice(hit.end)));
    places.push(useBody ? { sys: g.systems[b!.value.system], body: b!.value, start: hit.start, end: hit.end, from } : { sys: s!.value, body: null, start: hit.start, end: hit.end, from });
    rest = cut(rest, hit);
  }
  const origin = places.find(p => p.from) ?? null, dest = places.find(p => !p.from) ?? null;

  // ---- stop
  if (/^(stop|halt|hold|freeze)\b/.test(text) && !/\bauto/.test(text)) {
    const moving = pick(rest, { fromSys: (origin ?? dest)?.sys.id ?? null, inFlight: true }).ships.filter(s => s.route.length || s.destBody !== null || s.campaign != null || s.next);
    if (!moving.length) return say("None of those ships are under orders.");
    return say(`Stopping ${describe(g, moving)}. Ships already between stars finish that jump.`, [{ type: "campaign", ships: moving.map(s => s.id), civ: null }, { type: "stopShips", ships: moving.map(s => s.id) }]);
  }

  // ---- "build 20 colony ships and automate them": the ships go on Auto as they leave the yard
  const BUILD = /^(build|make|construct|queue|produce|buy|order)\b/;
  // (other verbs such as “create” and “i need” were turned into “build” above)
  const wantsAuto = /\bauto\w*\b/.test(text) && !/\b(off|manual|disable)\b/.test(text);
  if (BUILD.test(text) && (wantsAuto || wantsRush)) {
    const first = rest.split(/\b(?:and then|and|then)\b(?=[^]*\b(?:auto|finish|rush|hurry|complete))/)[0].replace(/\b(auto\w*|on|now|finish|rush|hurry|complete|them|it)\b/g, " ").replace(/\s+/g, " ").trim();
    const built = buildOrder(g, first, first, dest, ctx, wantsAuto);
    if (built && wantsRush && built.commands.some(c => c.type === "queueShip")) {
      // work out the rush on a copy of the game with the ships already queued
      const sim = structuredClone(g); let queued = 0; for (const c of built.commands) { if (applyCommand(sim, c)) break; queued++; }
      const design = (built.commands[0] as { design: string }).design, r = rushPlan(sim, { designs: [design], everything: false, limit: queued });
      // the turn estimate no longer applies to ships bought at once
      const bought = r.commands.length > 0, reply = built.reply.replace(/ Say “finish now”[^.]*\./, "").replace(bought && !/could not afford/.test(r.reply) ? / (The first will be ready|All of them will be ready|It will be ready)[^.]*\./ : /$^/, "");
      return say(reply + " " + r.reply, [...built.commands.slice(0, queued), ...r.commands]);
    }
    if (built) return built;
  }
  // ---- "finish now": pay credits to complete what is being built
  if (wantsRush && /^(finish|rush|hurry|complete|buy out|speed up)\b/.test(text)) {
    const designs = g.designs.filter(d => (" " + rest + " ").includes(" " + norm(d.name) + " ") || (" " + rest + " ").includes(" " + norm(d.name) + "s ") || HULL_WORDS.some(([re, t]) => re.test(rest) && t(d.hull, HULLS[d.hull]?.role ?? "") && !/\b(war ?ships?|fleets?)\b/.test(rest))).map(d => d.id);
    const c = readCount(rest.replace(/\b(a|an|all|every|everything)\b/g, " ")), r = rushPlan(g, { designs: designs.length ? designs : null, everything: /\b(everything|all (the )?(queues|projects|construction|buildings?)|every (queue|project))\b/.test(text), limit: typeof c === "number" ? c : Infinity });
    return say(r.reply, r.commands);
  }
  // ---- automation
  if (/\b(auto|automate|automatic|automation|autopilot)\b/.test(text)) {
    const on = !/\b(off|manual|disable|no|stop|not|remove|cancel)\b/.test(text), p = pick(rest.replace(/\b(auto\w*|on|off)\b/g, " "), { fromSys: (origin ?? dest)?.sys.id ?? null, inFlight: true });
    if (!p.named) return say("Which ships? Name a kind, for example “put all colony ships on auto” or “automate the constructors”.");
    if (!p.ships.length) return say("You have no ships of that kind" + ((origin ?? dest) ? ` at ${(origin ?? dest)!.sys.name}` : "") + ". Ships still being built can be ordered on Auto in the same breath: “build 20 colony ships and automate them”.");
    return say(`${on ? "Auto on" : "Auto off"} for ${p.what}.`, [{ type: "autoShip", ships: p.ships.map(s => s.id), on }]);
  }

  // ---- building: megastructures, gates, ships
  if (/^(build|make|construct|queue|produce|buy|start|begin|order)\b/.test(text) && !/\b(to attack|attack|move|send)\b/.test(text)) {
    const built = buildOrder(g, text, rest, dest, ctx); if (built) return built;
  }

  // ---- research
  const res = text.match(/^(research|study|learn|develop|invent|discover)\s+(.+)$/);
  if (res) {
    const t = find(res[2], TECH_LIST.map(x => ({ names: [x.name], value: x })));
    if (!t) return say(`I don't know a technology called “${res[2]}”. Open Research (R) to see the names.`);
    const tech = t.value; if (knows(g, tech.id)) return say(`${tech.name} is already researched.`);
    const science = Math.max(0.1, computeEconomy(g).net.science), turns = Math.max(1, Math.ceil((techCost(g, tech.id) - (g.research.current === tech.id ? g.research.progress : 0)) / science));
    return techAvailable(g, tech.id) ? say(`Researching ${tech.name}. At your current science it takes about ${plural(turns, "turn")}.`, [{ type: "setResearch", tech: tech.id }]) : say(`${tech.name} needs earlier research first. Setting it as the goal; research will work toward it.`, [{ type: "setResearchGoal", tech: tech.id }]);
  }

  // ---- looking at a place
  if (/^(show|view|go to|goto|look at|open|zoom to|zoom in on|take me to|jump to|find)\b/.test(text)) {
    const gal = find(text, (g.galaxies ?? []).map(x => ({ names: [x.name, x.name + " galaxy"], value: x })));
    if (gal) return say(`Showing ${gal.value.name}.`, [], { galaxy: gal.value.id });
    if (dest) return say(`Showing ${dest.body?.name ?? dest.sys.name}.`, [], { sys: dest.sys.id });
    if (civHit) return g.systems[civHit.value.home].seen ? say(`Showing ${civHit.value.name}'s home, ${g.systems[civHit.value.home].name}.`, [], { sys: civHit.value.home }) : say(`You have not found ${civHit.value.name}'s home system yet.`);
    return say("Show what? Name a star, a world, a civilization or a galaxy you have found.");
  }

  // ---- settling: "colonize Mars", or with no world named, every colony ship on Auto
  if (/^(coloni[sz]e|settle|found (a |an )?(colony|outpost|settlement))\b/.test(text)) {
    const col = pick("colony ships", { toward: dest?.sys.id, inFlight: !dest?.body }).ships;
    if (!col.length) return say("You have no colony ships free. Say “build 5 colony ships and automate them” and they will settle on their own.");
    if (dest?.body) {
      const why = canColonize(g, dest.body); if (why) return say(why);
      const c = readCount(rest), ships = col.slice(0, typeof c === "number" ? c : 1);
      return say(`Sending ${describe(g, ships)} to settle ${dest.body.name}.`, [{ type: "sendColonists", ships: ships.map(s => s.id), body: dest.body.id }], { sys: dest.sys.id });
    }
    return say(`Auto on for ${describe(g, col)}. ${autoPromise("colony", col.length)}`, [{ type: "autoShip", ships: col.map(s => s.id), on: true }]);
  }
  // ---- exploring: "explore" puts probes and scouts on Auto; "explore Xansa" sends one there
  if (/^(explore|survey|chart|map|scout)\b/.test(text)) {
    const scouts = pick("explorers", { toward: dest?.sys.id, inFlight: true }).ships;
    if (!scouts.length) return say("You have no probes or scouts. Say “build 3 probes and automate them”.");
    if (!dest) return say(`Auto on for ${describe(g, scouts)}. They will chart unexplored systems on their own.`, [{ type: "autoShip", ships: scouts.map(s => s.id), on: true }]);
    const c = readCount(rest), ships = scouts.slice(0, typeof c === "number" ? c : c === "all" ? scouts.length : 1);
    return say(`Sending ${describe(g, ships)} to explore ${dest.sys.name}.`, [{ type: "moveShips", ships: ships.map(s => s.id), sys: dest.sys.id, body: null }], { sys: dest.sys.id });
  }

  // ---- fleets: campaigns against a civilization or a whole galaxy, and orders to a place
  const attackWord = /\b(attack|besiege|siege|invade|capture|conquer|destroy|eliminate|crush|wipe out|take over|take|hit|strike|raid|assault|kill|annihilate|subjugate|clear out|sweep)\b/.test(text);
  const moveWord = /\b(send|move|fly|order|dispatch|bring|deploy|station|go|defend|guard|reinforce|protect|return|recall|retreat|pull back|withdraw|head|travel|jump|warp|gather|rally|regroup|mass|park|relocate|redeploy)\b/.test(text);
  if (!attackWord && !moveWord) return say("I didn't understand that. " + HELP);
  const flyingIn = (ships: Ship[]) => ships.filter(s => s.transit && !awaitingDeparture(s)).length;
  /** What to add when some ships are still between stars, or fewer went than were asked for. */
  const caveats = (p: Pick, sent: Ship[]) => {
    const flying = flyingIn(sent), out: string[] = [];
    if (flying) out.push(`${flying === sent.length ? (flying === 1 ? "It is" : "They are all") : `${flying} of them ${flying === 1 ? "is" : "are"}`} between stars and will turn for it the moment they arrive.`);
    if (p.short) out.push(p.short);
    return out.length ? " " + out.join(" ") : "";
  };

  /** How a campaign fleet will go about it: in one body or several task forces, and how long the trip to the first system is. */
  const campaignHow = (ships: Ship[], targets: StarSystem[]) => {
    const forces = Math.max(1, Math.min(targets.length, Math.floor(ships.length / TASK_FORCE))), at = new Map<number, number>();
    for (const s of ships) at.set(s.sys, (at.get(s.sys) ?? 0) + 1);
    const lead = { sys: [...at].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] };   // where most of the fleet is
    const trips = targets.map(t => (t.id === lead.sys ? 0 : findRoute(g, 0, lead.sys, t.id)?.reduce((a, h) => a + h.turns, 0) ?? null)).filter((t): t is number => t !== null), trip = trips.length ? Math.min(...trips) : null;
    return `${forces > 1 ? `They split into ${forces} task forces and take ${forces} systems at a time` : targets.length > 1 ? "They take the systems one after another" : "They go for it"} without further orders, holding each for 3 turns after its defences fall.${trip ? ` The nearest is ${plural(trip, "turn")} from where most of the fleet is.` : ""}`;
  };
  if (!dest && civHit && attackWord) {
    const c = civHit.value; if (!c.alive) return say(`${c.name} has already been destroyed.`);
    if (c.status !== "war") return say(`You are at peace with ${c.name}. Say “declare war on ${c.name}” first; I won't start a war on my own.`);
    const nearest = g.systems.filter(s => s.owner === c.id)[0], p = pick(rest, { armedOnly: true, toward: nearest?.id, fromSys: origin?.sys.id ?? null, inFlight: true });
    if (!p.ships.length) return say("You have no warships for a campaign" + (origin ? ` at ${origin.sys.name}` : "") + ".");
    const theirs = g.systems.filter(s => s.owner === c.id);
    return say(`Campaign against ${c.name} and its ${plural(theirs.length, "system")}: ${p.what}. ${campaignHow(p.ships, theirs)} Say “call off the campaign” to stop.${caveats(p, p.ships)}`, [{ type: "campaign", ships: p.ships.map(s => s.id), civ: c.id }], nearest ? { sys: nearest.id } : undefined);
  }
  if (!dest && gal && attackWord) {
    const there = g.civs.filter(c => !c.human && c.alive && inGalaxy(c, gal.id)), peace = there.filter(c => c.status !== "war" && c.contact), targets = campaignTargets(g, -gal.id - 1);
    const foes = there.filter(c => c.status === "war" && targets.some(s => s.owner === c.id));
    if (!targets.length) return say(peace.length ? `You are at peace with everyone you have met in ${gal.name}: ${peace.map(c => c.name).join(", ")}. Say “declare war on everyone in ${gal.name}” first; I won't start a war on my own.` : `There is no one to fight in ${gal.name}.`);
    const p = pick(rest, { armedOnly: true, toward: targets[0].id, fromSys: origin?.sys.id ?? null, inFlight: true });
    if (!p.ships.length) return say("You have no warships for a campaign" + (origin ? ` at ${origin.sys.name}` : "") + ".");
    const spared = peace.length ? ` ${peace.map(c => c.name).join(", ")} ${peace.length === 1 ? "is" : "are"} at peace with you and will be left alone; declare war on them and the same fleet takes their systems too.` : "";
    return say(`Campaign in ${gal.name} against ${foes.map(c => c.name).join(", ")}: ${p.what}. ${plural(targets.length, "enemy system")} to take. ${campaignHow(p.ships, targets)} Say “call off the campaign” to stop.${spared}${caveats(p, p.ships)}`,
      [{ type: "campaign", ships: p.ships.map(s => s.id), civ: null, galaxy: gal.id }], { sys: targets[0].id });
  }
  if (!dest) return say(origin ? `Where should the ships at ${origin.sys.name} go? Name a star or world.` : "Where to? I couldn't find a star, world, civilization or galaxy you know in that. Names must be ones you have seen on the map.");

  const owner = dest.body?.owner ?? dest.sys.owner, foe = owner !== null && owner !== 0 ? g.civs[owner] : null;
  if (attackWord && !foe && dest.sys.owner === 0 && !g.ships.some(s => s.sys === dest.sys.id && s.civ !== 0)) return say(`${dest.sys.name} is yours and nobody is attacking it. Say “send … to ${dest.sys.name}” if you just want ships there.`);
  if (attackWord && foe && foe.status !== "war") return say(`${dest.sys.name} belongs to ${foe.name} and you are at peace with them. Say “declare war on ${foe.name}” first; I won't start a war on my own. To go there peacefully say “move” instead of “attack”.`);
  const p = pick(rest, { armedOnly: attackWord, warDefault: true, toward: dest.sys.id, fromSys: origin?.sys.id ?? null, inFlight: true });
  const flies = (s: Ship) => !!s.transit && !awaitingDeparture(s);
  const going = p.ships.filter(s => flies(s) || s.sys !== dest.sys.id || (dest.body !== null && s.body !== dest.body.id) || s.route.length > 0);
  if (!p.ships.length) return say(`You have no ${attackWord ? "warships" : "ships"} matching that${origin ? ` at ${origin.sys.name}` : ""}.`);
  if (!going.length) return say(`${p.what} ${p.ships.length === 1 ? "is" : "are"} already at ${dest.body?.name ?? dest.sys.name}.`);
  const ready = going.filter(s => !flies(s)), pre = ready.length ? previewOrder(g, ready, dest.sys.id, dest.body?.id ?? null) : null;
  if (pre?.error && ready.length === going.length) return say(`Those ships can't reach ${dest.sys.name}: ${pre.error.toLowerCase()}.`);
  const where = (dest.body?.name ?? dest.sys.name) + (galaxyOf(dest.sys) !== 0 ? ` in ${galaxyName(g, galaxyOf(dest.sys))}` : "");
  const eta = !pre || pre.error ? "" : pre.turns === 0 ? " They are already there." : ` The ${ready.length < going.length ? "ones free to move arrive" : going.length === 1 ? "ship arrives" : "last of them arrives"} in ${plural(pre.turns, "turn")}.`;
  return say(`${attackWord ? "Attacking" : "Sending to"} ${where}: ${describe(g, going)}.${eta}${attackWord && foe ? ` Hold the system for 3 turns after its defences fall and it is yours.` : ""}${caveats(p, going)}`,
    [{ type: "moveShips", ships: going.map(s => s.id), sys: dest.sys.id, body: dest.body?.id ?? null }], { sys: dest.sys.id });
}

function buildOrder(g: GameState, text: string, rest: string, dest: { sys: StarSystem; body: Body | null } | null, ctx: ChatContext, auto = false): ChatPlan | null {
  const say = (reply: string, commands: Command[] = [], look?: ChatPlan["look"]): ChatPlan => ({ reply, commands, look });
  const builders = () => g.ships.filter(s => s.civ === 0 && !s.transit && designOf(g, s.design).hull === "builder");
  const sendBuilder = (sys: StarSystem, what: string): ChatPlan => {
    const free = builders().filter(s => !s.route.length).map(s => ({ s, r: findRoute(g, 0, s.sys, sys.id) })).filter(x => x.r).sort((a, b) => a.r!.reduce((t, h) => t + h.turns, 0) - b.r!.reduce((t, h) => t + h.turns, 0))[0];
    if (!free) return say(`${what} needs a Constructor at ${sys.name}, and you have none free. Say “build a constructor” first.`);
    const turns = free.r!.reduce((t, h) => t + h.turns, 0);
    return say(`${what} needs a Constructor at ${sys.name}. I've sent one; it arrives in ${plural(turns, "turn")}. Give the order again once it is there.`, [{ type: "moveShips", ships: [free.s.id], sys: sys.id, body: null }], { sys: sys.id });
  };
  const sys = dest?.sys ?? (ctx.system !== undefined ? g.systems[ctx.system] : g.systems[0]);
  if (/\b(jump gate|wormhole gate|gate)\b/.test(text) && !/\bgenesis\b/.test(text)) {
    const here = builders().find(s => s.sys === sys.id); if (!here) return sendBuilder(sys, "A gate");
    return say(`Building a wormhole gate at ${sys.name}. It is ready at once and costs 600 credits and 300 minerals.`, [{ type: "shipAction", ship: here.id, action: "gate" }], { sys: sys.id });
  }
  const mega = find(text, Object.values(MEGAS).map(m => ({ names: [m.name], value: m })));
  if (mega) {
    const m = mega.value; if (!builders().some(s => s.sys === sys.id)) return sendBuilder(sys, `A ${m.name}`);
    const body = m.site === "planet" ? (dest?.body ?? sys.bodies.map(b => g.bodies[b]).find(b => b.owner === 0 && b.world !== null) ?? null) : null;
    const price = megaPrice(g, m.id), total = price.turns * m.stages;
    return say(`Starting a ${m.name} at ${body?.name ?? sys.name}. It is built in ${m.stages} stages of ${plural(price.turns, "turn")}: about ${total} turns in all, as long as you can pay ${price.credits} credits and ${price.minerals} minerals at the start of each stage.`, [{ type: "startMega", sys: sys.id, body: body?.id ?? null, mega: m.id }], { sys: sys.id });
  }
  // ships
  const design = find(rest, g.designs.map(d => ({ names: [d.name, HULLS[d.hull]?.name ?? d.name, d.hull === "builder" ? "builder" : d.hull === "colony" ? "colonizer" : d.hull, d.hull === "battleship" ? "battle ship" : d.hull], value: d })));
  if (!design) {
    // a kind of ship that exists but that you cannot build yet
    const hull = Object.values(HULLS).find(h => new RegExp(`\\b${norm(h.name)}s?\\b`).test(rest));
    if (!hull) return null;
    const tech = TECH_LIST.find(t => t.id === hull.requires)?.name ?? hull.requires;
    return say(knows(g, hull.requires) ? `You have no ${hull.name} design yet. Open the ship designer and save one, then order it here.` : `You cannot build a ${hull.name} yet: it needs ${tech}. Say “research ${tech.toLowerCase()}” to work toward it.`);
  }
  const d = design.value, c = readCount(cut(rest, design)), n = typeof c === "number" ? Math.max(1, Math.min(60, c)) : 1;
  const city = find(rest, g.worlds.flatMap(w => (w.owner === 0 ? w.settlements.map(s => ({ names: [s.name], value: { w, s } })) : [])));
  const yards = g.worlds.flatMap(w => (w.owner === 0 ? w.settlements.filter(s => w.tiles.some(t => t.owner === s.id && t.district === "aerospace")).map(s => ({ w, s, queued: s.queue.length })) : []))
    .filter(y => (city ? y.s === city.value.s && y.w === city.value.w : !dest || g.bodies[y.w.body].system === dest.sys.id));
  if (!yards.length) return say(city ? `${city.value.s.name} has no Spaceport, so it cannot build ships.` : "No city with a Spaceport" + (dest ? ` in ${dest.sys.name}` : "") + " to build ships in.");
  // when each one will be finished: the work already queued ahead of it in its city, plus its own cost, at that city's production
  const eco = computeEconomy(g), base = shipCost(g, d.id, empireMods(g)), ahead = new Map<string, number>(), done: number[] = [];
  const commands: Command[] = [], used = new Set<string>(); let minerals = 0;
  for (let i = 0; i < n; i++) {
    yards.sort((a, b) => a.queued - b.queued || a.w.id - b.w.id || a.s.id - b.s.id); const y = yards[0]; if (y.queued >= MAX_QUEUE) break; y.queued++; used.add(y.s.name); commands.push({ type: "queueShip", world: y.w.id, settlement: y.s.id, design: d.id, ...(auto ? { auto: true } : {}) });
    const elevator = g.systems[g.bodies[y.w.body].system].megas.some(m => m.id === "spaceElevator" && m.stage > 0) ? 0.75 : 1, k = y.w.id + ":" + y.s.id;
    const work = (ahead.get(k) ?? y.s.queue.reduce((a, q) => a + Math.max(0, q.cost - q.progress), 0)) + Math.round(base.production * elevator * SPEED_COST[g.speed]);
    ahead.set(k, work); minerals += Math.round(base.minerals * elevator); done.push(Math.max(1, Math.ceil(work / Math.max(0.1, ecoOf(eco, y.w.id, y.s.id)?.production ?? 0.1))));
  }
  if (!commands.length) return say("Every shipyard's queue is full. Wait for some ships to finish, or rush them.");
  const first = Math.min(...done), last = Math.max(...done), sorted = done.slice().sort((a, b) => a - b), half = sorted[Math.ceil(sorted.length / 2) - 1];
  const when = commands.length === 1 ? `It will be ready in ${plural(first, "turn")}.` : first === last ? `All of them will be ready in ${plural(first, "turn")}.` : `The first will be ready in ${plural(first, "turn")}, half of them within ${half}, and the last in ${plural(last, "turn")}.`;
  const short = g.stock.minerals < minerals ? ` You have ${Math.floor(g.stock.minerals)} minerals and all of them need ${minerals}, so some will not be queued.` : "";
  const rushAll = rushCost([...ahead.values()].reduce((a, b) => a + b, 0));
  return say(`Queued ${plural(commands.length, d.name)} across ${plural(used.size, "city")}${commands.length < n ? ` (the queues had room for only ${commands.length} of ${n})` : ""}. ${when} Cost: ${minerals} minerals.${short} Say “finish now” to have ${commands.length === 1 ? "it" : "them"} at once for about ${rushAll.toLocaleString("en-US")} credits.${auto ? " " + autoPromise(d.hull, commands.length) : ""}`, commands);
}

/** Paying to finish what is being built. A city's queue is finished in order, so anything ahead of a ship is paid for too.
 *  Buys as much as the treasury allows, cheapest cities first, and says what it could not afford. */
function rushPlan(g: GameState, opts: { designs: string[] | null; everything: boolean; limit: number }): { reply: string; commands: Command[] } {
  const wanted = (q: { kind: string; design?: string }) => opts.everything || (q.kind === "ship" && (!opts.designs || opts.designs.includes(q.design ?? "")));
  const yards = g.worlds.flatMap(w => (w.owner === 0 ? w.settlements.map(s => ({ w, s, last: s.queue.map(wanted).lastIndexOf(true) })) : [])).filter(y => y.last >= 0)
    .map(y => ({ ...y, steps: y.s.queue.slice(0, y.last + 1).map(q => ({ cost: rushCost(q.cost - q.progress), hit: wanted(q) })) }));
  const total = yards.reduce((a, y) => a + y.steps.filter(s => s.hit).length, 0);
  if (!total) return { reply: opts.everything ? "Nothing is being built anywhere." : "No ships" + (opts.designs ? " of that kind" : "") + " are being built. Queue some first, for example “build 20 battleships and finish now”.", commands: [] };
  yards.sort((a, b) => a.steps[0].cost - b.steps[0].cost || a.w.id - b.w.id || a.s.id - b.s.id);
  const commands: Command[] = []; let credits = g.stock.credits, spent = 0, got = 0, extra = 0, all = 0;
  const want = Math.min(total, opts.limit);
  // one item at a time from each city in turn, so a short treasury finishes the cheapest ones everywhere rather than emptying one queue
  for (let depth = 0, moved = true; moved && got < want; depth++) { moved = false;
    for (const y of yards) { const step = y.steps[depth]; if (!step || got >= want) continue; if ((y as { stuck?: boolean }).stuck) continue;
      if (step.cost > credits) { (y as { stuck?: boolean }).stuck = true; continue; }
      credits -= step.cost; spent += step.cost; commands.push({ type: "rush", world: y.w.id, settlement: y.s.id }); moved = true; if (step.hit) got++; else extra++; } }
  for (const y of yards) for (const s of y.steps) all += s.cost;
  if (!got) return { reply: `Finishing them now would cost ${all.toLocaleString("en-US")} credits and you have ${Math.floor(g.stock.credits).toLocaleString("en-US")}. Not even the first is affordable, so nothing was bought.`, commands: [] };
  const what = opts.everything ? plural(got, "project") : plural(got, "ship");
  return { reply: `Finished ${what} now for ${spent.toLocaleString("en-US")} credits, leaving ${Math.floor(credits).toLocaleString("en-US")}.${extra ? ` That includes ${plural(extra, "other project")} that were ahead of them in the queues.` : ""}${got < want ? ` You could not afford the other ${want - got}; they stay in the queues and build normally.` : ""}`, commands };
}
/** What ships of this kind do once they are on Auto. */
function autoPromise(hull: string, n: number): string {
  const they = n === 1 ? "It goes" : "They go", role = HULLS[hull]?.role ?? "";
  if (hull === "colony") return `${they} on Auto as built: each flies to the nearest world it can settle and founds a colony, spreading out over different worlds.`;
  if (hull === "builder") return `${they} on Auto as built and will build outposts wherever a site is free.`;
  if (role === "probe" || role === "scout") return `${they} on Auto as built and will chart unexplored stars and worlds.`;
  return `${they} on Auto as built: Auto warships guard your systems and answer attacks, they do not attack. For that, give them a campaign.`;
}
function statusReport(g: GameState): string {
  const mine = g.ships.filter(s => s.civ === 0), war = mine.filter(s => shipStats(g, s).atk > 0);
  const at = new Map<number, number>(); for (const s of war) if (!s.transit) at.set(s.sys, (at.get(s.sys) ?? 0) + 1);
  const spots = [...at].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([sys, n]) => `${n} at ${g.systems[sys].name}`).join(", ");
  const camps = new Map<number, number>(); for (const s of mine) if (s.campaign != null) camps.set(s.campaign, (camps.get(s.campaign) ?? 0) + 1);
  const wars = g.civs.filter(c => !c.human && c.alive && c.contact && c.status === "war");
  const lines = [`Turn ${g.turn}. You hold ${plural(g.systems.filter(s => s.owner === 0).length, "system")} and have ${plural(mine.length, "ship")}: ${describe(g, mine)}.`];
  if (war.length) lines.push(`Warships: ${spots || "all in transit"}${war.some(s => s.transit) ? `, ${war.filter(s => s.transit).length} between stars` : ""}.`);
  for (const [civ, n] of camps) lines.push(`Campaign ${civ < 0 ? "in " + galaxyName(g, -civ - 1) : "against " + g.civs[civ]?.name}: ${plural(n, "ship")}, ${plural(campaignTargets(g, civ).length, "system")} left to take.`);
  lines.push(wars.length ? `At war with ${wars.map(c => c.name).join(", ")}.` : "You are at peace with everyone you have met.");
  const other = (g.galaxies ?? []).filter(x => x.id !== 0 && g.systems.some(s => s.seen && galaxyOf(s) === x.id));
  if (other.length) lines.push(`Other galaxies found: ${other.map(x => x.name).join(", ")}.`);
  return lines.join(" ");
}
