// Procedural Web Audio cues. No audio files; nothing plays before a user gesture.
import { brand } from "@pkg/shared/src/brand";
let ctx: AudioContext | null = null, master: GainNode | null = null;
const KEY = "brand.sound.muted";
export const isMuted = () => localStorage.getItem(KEY) === null ? brand.audio.defaultMuted : localStorage.getItem(KEY) === "1";
export const setMuted = (m: boolean) => localStorage.setItem(KEY, m ? "1" : "0");
export function unlockAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  try {
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = brand.audio.masterGain;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 8000;
    master.connect(lp).connect(ctx.destination);
  } catch { ctx = null; }
}
const db = (d: number) => Math.pow(10, d / 20);
function tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, at = 0, attack = 0.004, detune = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.detune.value = detune;
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur: number, gain: number, filter: BiquadFilterType, freq: number, at = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + at;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t);
}
const cues = {
  thud: () => { tone("sine", 110, 55, 0.18, 0.9); noise(0.03, 0.3, "lowpass", 600); },
  tick: () => tone("triangle", 1800, 1800, 0.012, db(-24), 0, 0.001),
  chime: () => { tone("sine", 523.25, 523.25, 0.42, 0.35, 0, 0.02, 3); tone("sine", 783.99, 783.99, 0.42, 0.25, 0, 0.02, 3); },
  click: () => noise(0.008, db(-28), "highpass", 3000),
  step: () => tone("sine", 880, 880, 0.09, db(-18)),
  proved: () => { tone("sine", 659.25, 659.25, 0.12, 0.3); tone("sine", 987.77, 987.77, 0.12, 0.3, 0.12); },
  lock: () => { tone("sine", 140, 140, 0.16, 0.7); noise(0.04, 0.2, "bandpass", 2200); },
  requested: () => { tone("sine", 1200, 1200, 0.03, 0.2); tone("sine", 1200, 1200, 0.03, 0.2, 0.04); },
  alarm: () => { for (let i = 0; i < 3; i++) { if (!ctx || !master) return; const t = i * 0.3; tone("square", 220, 220, 0.18, db(-14), t, 0.01); } },
  sweep: () => { for (const f of [392, 493.88, 587.33]) tone("sine", f, f, 0.6, 0.2, 0, 0.03); },
  error: () => tone("triangle", 330, 247, 0.18, 0.3),
};
export type Cue = keyof typeof cues;
export function play(c: Cue) { if (isMuted() || !ctx) return; try { cues[c](); } catch { /* audio unavailable */ } }
export const haptic = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };
