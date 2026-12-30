/*
 * Sons originais, sintetizados na hora (nenhum arquivo de áudio).
 * Cada efeito tem um som de saída e um de volta.
 */
import type { GestureId } from "./gestures.ts";

interface Tone { type?: OscillatorType; from: number; to?: number; dur: number; peak?: number; attack?: number }
interface Hiss { type?: BiquadFilterType; from: number; to?: number; q?: number; dur: number; peak?: number; attack?: number }
type Recipe = (ac: BaseAudioContext, out: AudioNode, t: number, leaving: boolean) => void;

function noise(ac: BaseAudioContext, seconds: number) {
  const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * seconds), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  return src;
}
function envelope(ac: BaseAudioContext, out: AudioNode, t: number, peak: number, attack: number, dur: number) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}
function tone(ac: BaseAudioContext, out: AudioNode, t: number, { type = "sine", from, to = from, dur, peak = 0.2, attack = 0.01 }: Tone) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(ac, out, t, peak, attack, dur));
  o.start(t); o.stop(t + dur + 0.02);
}
function hiss(ac: BaseAudioContext, out: AudioNode, t: number, { type = "bandpass", from, to = from, q = 1, dur, peak = 0.3, attack = 0.02 }: Hiss) {
  const n = noise(ac, dur + 0.05), f = ac.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  n.connect(f); f.connect(envelope(ac, out, t, peak, attack, dur));
  n.start(t);
}

const SOUNDS: Record<GestureId, Recipe> = {
  // acorde de vidro que sobe (ou desce) com um sopro curto
  salto(ac, out, t, leaving) {
    const notes = leaving ? [294, 440, 659, 988] : [988, 659, 440, 294];
    notes.forEach((f, i) => tone(ac, out, t + i * 0.07, { type: "triangle", from: f, dur: 0.38, peak: 0.16 }));
    hiss(ac, out, t + 0.12, { from: leaving ? 700 : 4200, to: leaving ? 4200 : 700, q: 0.8, dur: 0.45, peak: 0.3 });
  },
  // bater de asas ritmado e alguns grasnidos
  revoada(ac, out, t, leaving) {
    for (let i = 0; i < 26; i++) {
      const k = i / 26, at = t + (leaving ? k * k * 1.7 + 0.05 : Math.sqrt(k) * 1.7);
      hiss(ac, out, at, { type: "lowpass", from: 900 - 300 * k, to: 220, dur: 0.1, peak: 0.42 * (1 - 0.6 * k), attack: 0.02 });
    }
    for (const at of leaving ? [0.15, 0.62, 0.8] : [0.5, 1.2]) {
      tone(ac, out, t + at, { type: "sawtooth", from: 560, to: 370, dur: 0.17, peak: 0.07, attack: 0.03 });
      hiss(ac, out, t + at, { from: 1250, to: 900, q: 4, dur: 0.17, peak: 0.24, attack: 0.03 });
    }
  },
  // baque abafado e um sopro longo
  fumaca(ac, out, t, leaving) {
    tone(ac, out, t, { from: 150, to: 42, dur: 0.32, peak: 0.5 });
    hiss(ac, out, t, { type: "lowpass", from: leaving ? 2600 : 900, to: leaving ? 240 : 1800, dur: 1.25, peak: 0.42, attack: 0.05 });
  },
  // zumbido que gira e se fecha
  portal(ac, out, t, leaving) {
    const dur = 1.55;
    const g = envelope(ac, out, t, 0.24, 0.3, dur);
    const wobble = ac.createOscillator(), depth = ac.createGain(), trem = ac.createGain();
    wobble.frequency.setValueAtTime(leaving ? 4 : 13, t);
    wobble.frequency.linearRampToValueAtTime(leaving ? 13 : 4, t + dur);
    depth.gain.value = 0.45; trem.gain.value = 0.55;
    wobble.connect(depth); depth.connect(trem.gain); trem.connect(g);
    for (const f of [110, 165.5, 221]) {
      const o = ac.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(leaving ? f : f * 1.8, t);
      o.frequency.exponentialRampToValueAtTime(leaving ? f * 1.8 : f, t + dur);
      o.connect(trem); o.start(t); o.stop(t + dur);
    }
    wobble.start(t); wobble.stop(t + dur);
    tone(ac, out, t + (leaving ? 1.35 : 0), { from: 720, to: 180, dur: 0.22, peak: 0.24 });
  },
  // vento com grãos soltos
  poeira(ac, out, t, leaving) {
    hiss(ac, out, t, { from: leaving ? 420 : 1700, to: leaving ? 1700 : 420, q: 1.6, dur: 2.2, peak: 0.42, attack: leaving ? 0.5 : 0.9 });
    for (let i = 0; i < 40; i++) {
      hiss(ac, out, t + 0.15 + Math.random() * 1.8, { type: "highpass", from: 3500 + Math.random() * 3000, dur: 0.03, peak: 0.1, attack: 0.004 });
    }
  },
  // bipes quebrados
  sinal(ac, out, t, leaving) {
    for (let i = 0; i < 15; i++) {
      const k = leaving ? i / 15 : 1 - i / 15;
      const f = (880 - 640 * k) * (0.7 + Math.random() * 0.6);
      tone(ac, out, t + i * 0.068, { type: "square", from: f, dur: 0.05, peak: 0.1, attack: 0.004 });
      if (i % 3 === 0) hiss(ac, out, t + i * 0.068, { type: "highpass", from: 2400, dur: 0.055, peak: 0.16, attack: 0.004 });
    }
  },
  // dedo na borda de uma taça
  vidro(ac, out, t, leaving) {
    for (const [f, p] of [[523, 0.16], [787, 0.1], [1318, 0.06]] as const) {
      tone(ac, out, t, { from: leaving ? f : f * 1.06, to: leaving ? f * 1.06 : f, dur: 1.2, peak: p, attack: 0.35 });
      tone(ac, out, t, { from: f * 1.006, dur: 1.2, peak: p * 0.6, attack: 0.35 });
    }
  },
  // estalos do gelo crescendo e a quebra em cacos
  gelo(ac, out, t, leaving) {
    const crack = leaving ? 1.2 : 0.02, grow = leaving ? 0 : 1.2;
    for (let i = 0; i < 16; i++) {
      hiss(ac, out, t + grow + Math.random() * 1.05, { from: 2200 + Math.random() * 3000, q: 9, dur: 0.05, peak: 0.42, attack: 0.003 });
    }
    hiss(ac, out, t + crack, { type: "highpass", from: 1500, to: 4500, dur: 0.4, peak: 0.34, attack: 0.004 });
    for (let i = 0; i < 18; i++) {
      tone(ac, out, t + crack + Math.random() * 0.75, { from: 1700 + Math.random() * 3400, dur: 0.16, peak: 0.055, attack: 0.003 });
    }
  },
};

// iguala o volume percebido entre os efeitos
const LEVEL: Record<GestureId, number> = { salto: 1, revoada: 3, fumaca: 1.6, portal: 1.1, poeira: 3, sinal: 2, vidro: 1, gelo: 1.8 };

export function playSound(ac: BaseAudioContext, destination: AudioNode, id: GestureId, leaving: boolean) {
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -12; limiter.ratio.value = 12;
  const master = ac.createGain();
  master.gain.value = 0.7 * LEVEL[id];
  limiter.connect(master); master.connect(destination);
  SOUNDS[id](ac, limiter, ac.currentTime + 0.02, leaving);
}

/* O mesmo som como amostras (mono, 48 kHz), para o lado nativo tocar na reunião. */
export async function renderSound(id: GestureId, leaving: boolean): Promise<Float32Array> {
  const ac = new OfflineAudioContext(1, 48000 * 2.8, 48000);
  playSound(ac, ac.destination, id, leaving);
  return (await ac.startRendering()).getChannelData(0);
}
