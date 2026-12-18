/** All sound is synthesized with Web Audio: short interface cues and a slow generative pad. Nothing is downloaded. */
let ctx: AudioContext | null = null, master: GainNode | null = null, musicGain: GainNode | null = null, musicTimer: number | null = null;
export const audioSettings = { sfx: true, music: false, volume: 0.6 };
function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try { if (!ctx) { const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return null; ctx = new AC(); master = ctx.createGain(); master.gain.value = audioSettings.volume; master.connect(ctx.destination); } if (ctx.state === "suspended") void ctx.resume(); return ctx; } catch { return null; }
}
function tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slide = 0) {
  const c = ensure(); if (!c || !master) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const CUES: Record<string, () => void> = {
  click: () => tone(660, 0.07, "triangle", 0.12), confirm: () => { tone(523, 0.12, "triangle", 0.14); tone(784, 0.18, "triangle", 0.12, 0.07); },
  error: () => tone(160, 0.2, "sawtooth", 0.1, 0, 0.7), turn: () => { tone(392, 0.35, "sine", 0.16); tone(587, 0.45, "sine", 0.12, 0.09); tone(784, 0.6, "sine", 0.08, 0.18); },
  alert: () => { tone(880, 0.16, "square", 0.07); tone(660, 0.3, "square", 0.07, 0.17); }, whoosh: () => tone(180, 0.5, "sine", 0.1, 0, 3.5),
  launch: () => { tone(70, 2.2, "sawtooth", 0.16, 0, 2.6); tone(55, 2.4, "triangle", 0.2, 0, 2.2); }, victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.9, "triangle", 0.13, i * 0.16))
};
export function sfx(name: string) { if (audioSettings.sfx) CUES[name]?.(); }
const CHORDS = [[110, 165, 220, 277], [98, 147, 196, 247], [123, 185, 247, 311], [82, 123, 165, 208]];
export function setMusic(on: boolean) {
  audioSettings.music = on; const c = ensure(); if (!c || !master) return;
  if (!on) { if (musicTimer !== null) { clearInterval(musicTimer); musicTimer = null; } musicGain?.gain.linearRampToValueAtTime(0, c.currentTime + 1); return; }
  if (!musicGain) { musicGain = c.createGain(); const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; musicGain.connect(lp); lp.connect(master); }
  musicGain.gain.cancelScheduledValues(c.currentTime); musicGain.gain.linearRampToValueAtTime(0.5, c.currentTime + 2); let step = 0;
  const play = () => { const cc = ensure(); if (!cc || !musicGain) return; for (const f of CHORDS[step++ % CHORDS.length]) for (const det of [-3, 3]) { const o = cc.createOscillator(), g = cc.createGain(), t = cc.currentTime; o.type = "sine"; o.frequency.value = f; o.detune.value = det; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 3); g.gain.linearRampToValueAtTime(0, t + 9.5); o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 10); } };
  play(); if (musicTimer === null) musicTimer = window.setInterval(play, 8000);
}
export function setVolume(v: number) { audioSettings.volume = v; if (master) master.gain.value = v; }
