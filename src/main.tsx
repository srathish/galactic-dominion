import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Scene } from "./rendering/Scene";
import { HUD } from "./ui/HUD";
import { useGame } from "./state/store";
import { governorCommands } from "./engine/ai/governor";
import { applyCommand } from "./engine/commands/commands";
import "./ui/styles.css";
import * as saves from "./state/saves";

// Debug hook for the browser console and the automated checks: __dominion.autoplay(50) lets the governor play 50 turns.
(window as unknown as Record<string, unknown>).__dominion = {
  store: useGame, saves,
  autoplay(turns: number) { const g = structuredClone(useGame.getState().game); for (let t = 0; t < turns && !g.defeated; t++) { for (const c of governorCommands(g)) applyCommand(g, c); if (g.event) for (const c of governorCommands(g)) applyCommand(g, c); applyCommand(g, { type: "endTurn" }); } useGame.setState({ game: g, seenVictories: g.victories.length }); return g.turn; }
};
createRoot(document.getElementById("root")!).render(<StrictMode><div className="game"><Scene /><HUD /></div></StrictMode>);
