// Animated replay of one battle from its shot log: ships in two lines, every shot drawn in its weapon's style,
// shields flaring, hull bars falling round by round, and explosions when a unit dies.
import { useEffect, useRef } from "react";
import type { BattleLog, Shot } from "../../src/engine/combat/combat";

const WEAPON_LOOK: Record<string, { color: string; kind: "tracer" | "missile" | "beam" | "bolt" | "pulse"; speed: number }> = {
  kinetic: { color: "#ffe08a", kind: "tracer", speed: 1.8 }, missiles: { color: "#ff9a4a", kind: "missile", speed: 0.8 },
  laser: { color: "#7fe7ff", kind: "beam", speed: 4 }, plasma: { color: "#8cff9a", kind: "bolt", speed: 1.1 }, antimatter: { color: "#ff7aff", kind: "pulse", speed: 1.3 }
};
const ROUND_MS = 1700;
export interface ReplayProps { log: BattleLog; speed: number; playKey: number; onRound?: (r: number) => void; foeColor: string; }

interface Pos { x: number; y: number; r: number; }
function layout(n: number, side: "a" | "b", w: number, h: number, stations: boolean[]): Pos[] {
  const out: Pos[] = []; const ships = stations.map((s, i) => [s, i] as const);
  const cols = Math.max(1, Math.ceil(n / 7)), rows = Math.ceil(n / cols), gapY = Math.min(70, (h - 60) / Math.max(1, rows)), x0 = side === "a" ? w * 0.18 : w * 0.82;
  ships.forEach(([st, i]) => {
    const col = Math.floor(i / rows), row = i % rows, dir = side === "a" ? -1 : 1;
    out[i] = { x: x0 + dir * col * 64 + (st ? dir * 40 : 0), y: h / 2 + (row - (rows - 1) / 2) * gapY, r: st ? 20 : 14 };
  });
  return out;
}

export function Replay({ log, speed, playKey, onRound, foeColor }: ReplayProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!, dpr = devicePixelRatio || 1;
    const fit = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * dpr; cv.height = r.height * dpr; };
    fit();
    const W = () => cv.width / dpr, H = () => cv.height / dpr;
    const posA = () => layout(log.a.length, "a", W(), H(), log.a.map(u => !u.ship)), posB = () => layout(log.b.length, "b", W(), H(), log.b.map(u => !u.ship));
    const rounds = log.hpAfterRound.length, start = performance.now();
    const stars = Array.from({ length: 140 }, (_, i) => ({ x: (Math.sin(i * 91.7) * 0.5 + 0.5), y: (Math.sin(i * 37.3 + 2) * 0.5 + 0.5), s: (i % 3) * 0.5 + 0.4 }));
    const booms: { x: number; y: number; t: number; big: boolean }[] = []; const dead = new Set<string>(); let lastRound = -1, raf = 0;
    const hpAt = (side: "a" | "b", i: number, r: number) => r < 0 ? (side === "a" ? log.a : log.b)[i].hp : log.hpAfterRound[Math.min(r, rounds - 1)][side][i];
    const byRound = (r: number) => log.shots.filter(s => s.round === r);

    const drawShip = (p: Pos, side: "a" | "b", station: boolean, alpha: number, stealthy: boolean) => {
      ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = alpha * (stealthy ? 0.45 : 1);
      const col = side === "a" ? "#e2b24a" : foeColor; ctx.fillStyle = "#c9d1dc"; ctx.strokeStyle = col; ctx.lineWidth = 2;
      if (station) { ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; ctx.lineTo(Math.cos(a) * p.r, Math.sin(a) * p.r); } ctx.closePath(); ctx.fillStyle = "#59616e"; ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); }
      else { const d = side === "a" ? 1 : -1; ctx.beginPath(); ctx.moveTo(d * p.r * 1.3, 0); ctx.lineTo(-d * p.r * 0.8, -p.r * 0.75); ctx.lineTo(-d * p.r * 0.5, 0); ctx.lineTo(-d * p.r * 0.8, p.r * 0.75); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = col; ctx.globalAlpha *= 0.85; ctx.beginPath(); ctx.arc(-d * p.r * 0.75, 0, 3.2, 0, 7); ctx.fill(); }
      ctx.restore();
    };
    const bar = (p: Pos, hp: number, max: number, side: "a" | "b") => {
      const w = 34, f = Math.max(0, Math.min(1, hp / max)); ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(p.x - w / 2, p.y + p.r + 6, w, 4);
      ctx.fillStyle = f > 0.5 ? (side === "a" ? "#7fd6a0" : "#ff9b8b") : f > 0.25 ? "#e2b24a" : "#ff6b6b"; ctx.fillRect(p.x - w / 2, p.y + p.r + 6, w * f, 4);
    };
    const drawShot = (s: Shot, t: number, from: Pos, to: Pos) => {
      const look = WEAPON_LOOK[s.weapon ?? "kinetic"] ?? WEAPON_LOOK.kinetic, k = Math.min(1, t * look.speed);
      if (k <= 0) return false;
      // a miss flies past its target
      if (!s.hit) { const ox = (s.from % 2 ? 1 : -1) * (to.r + 22), oy = ((s.from * 7) % 3 - 1) * (to.r + 18); to = { ...to, x: to.x + ox * (s.side === "a" ? 1 : -1) * 0.6, y: to.y + oy }; }
      const x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k;
      ctx.save(); ctx.strokeStyle = look.color; ctx.fillStyle = look.color; ctx.shadowColor = look.color; ctx.shadowBlur = 10;
      if (look.kind === "beam") { if (t < 0.35) { ctx.globalAlpha = 1 - t / 0.35; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke(); } }
      else if (look.kind === "missile") { const bend = Math.sin(k * Math.PI) * 40 * (s.from % 2 ? 1 : -1); ctx.lineWidth = 2; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 + bend, x, y + bend * (1 - k) * 0.5); ctx.stroke(); }
      else if (look.kind === "tracer") { const bx = from.x + (to.x - from.x) * Math.max(0, k - 0.12), by = from.y + (to.y - from.y) * Math.max(0, k - 0.12); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(x, y); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(x, y, look.kind === "pulse" ? 5 : 4, 0, 7); ctx.fill(); }
      ctx.restore();
      if (k >= 1 && t < 1.2 && !s.hit) { ctx.save(); ctx.globalAlpha = Math.max(0, 1 - (t - 1 / look.speed) * 3); ctx.fillStyle = "#93a1b8"; ctx.font = "600 11px Barlow Condensed, sans-serif"; ctx.fillText("MISS", to.x, to.y - 8); ctx.restore(); return true; }
      if (k >= 1 && t < 1.2 && s.crit) { ctx.save(); ctx.globalAlpha = Math.max(0, 1 - (t - 1 / look.speed) * 2); ctx.fillStyle = "#ffd36b"; ctx.font = "700 13px Barlow Condensed, sans-serif"; ctx.textAlign = "center"; ctx.fillText("CRITICAL", to.x, to.y - to.r - 14); ctx.strokeStyle = "#ffd36b"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(to.x, to.y, to.r + 10, 0, 7); ctx.stroke(); ctx.restore(); }
      if (k >= 1 && t < 1.2) { // impact
        const tgt = s.side === "a" ? log.b[s.to] : log.a[s.to];
        ctx.save(); if (tgt?.defense === "shields") { ctx.strokeStyle = "rgba(127,176,230,.85)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(to.x, to.y, to.r + 6, 0, 7); ctx.stroke(); }
        else { ctx.fillStyle = "rgba(255,220,150,.8)"; ctx.beginPath(); ctx.arc(to.x + (Math.random() - 0.5) * 6, to.y + (Math.random() - 0.5) * 6, 4 + Math.random() * 3, 0, 7); ctx.fill(); }
        ctx.restore();
      }
      return true;
    };

    const frame = (now: number) => {
      const w = W(), h = H(), el = (now - start) * speed, r = Math.floor(el / ROUND_MS), t = (el % ROUND_MS) / ROUND_MS;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = "#03060d"; ctx.fillRect(0, 0, w, h);
      for (const s of stars) { ctx.fillStyle = `rgba(220,230,255,${0.25 + s.s * 0.3})`; ctx.fillRect(s.x * w, s.y * h, s.s, s.s); }
      const A = posA(), B = posB(), shown = Math.min(r, rounds) - 1; // hull shown: after the last finished round
      if (r !== lastRound && r <= rounds) { lastRound = r; onRound?.(Math.min(r + 1, rounds)); }
      for (const [side, units, pos] of [["a", log.a, A], ["b", log.b, B]] as const) units.forEach((u, i) => {
        const hp = hpAt(side, i, shown), key = side + i;
        if (hp <= 0) { if (!dead.has(key)) { dead.add(key); booms.push({ x: pos[i].x, y: pos[i].y, t: now, big: !u.ship }); } return; }
        drawShip(pos[i], side, !u.ship, 1, u.defense === "stealth" && r === 0); bar(pos[i], hp, u.max, side);
      });
      if (r < rounds) for (const s of byRound(r)) {
        const from = (s.side === "a" ? A : B)[s.from], to = (s.side === "a" ? B : A)[s.to]; if (!from || !to) continue;
        const delay = (s.from % 7) * 0.05 + (s.side === "b" ? 0.08 : 0); drawShot(s, t * 1.6 - delay, from, to);
      }
      for (const b of booms) { const age = (now - b.t) / 900; if (age > 1) continue; const rad = (b.big ? 46 : 30) * (0.3 + age);
        const gr = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, rad); gr.addColorStop(0, `rgba(255,240,200,${1 - age})`); gr.addColorStop(0.4, `rgba(255,140,60,${0.8 * (1 - age)})`); gr.addColorStop(1, "rgba(255,60,30,0)");
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(b.x, b.y, rad, 0, 7); ctx.fill(); }
      ctx.fillStyle = "rgba(230,235,245,.85)"; ctx.font = "600 13px Barlow Condensed, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(r < rounds ? `ROUND ${r + 1} OF ${rounds}` : rounds ? "BATTLE OVER" : "NO BATTLE", w / 2, 22);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    addEventListener("resize", fit);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); };
  }, [log, speed, playKey, onRound, foeColor]);
  return <canvas ref={ref} className="replay" />;
}
