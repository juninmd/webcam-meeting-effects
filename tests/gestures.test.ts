// Rode com: npm test
import test from "node:test";
import assert from "node:assert";
import { createRecognizer, type Box, type RawHand } from "../app/src/gestures.ts";

const ASPECT = 16 / 9, STEP = 60;
const FACE = { x: 0.44, y: 0.2, w: 0.12, h: 0.22 };   // caixa do rosto (normalizada)

/* Mão sintética. x, y: centro do punho em alturas de quadro. fingers: estendidos (i, m, a, mín). */
interface HandSpec { x: number; y: number; fingers: number[]; label?: string; angle?: number; size?: number; spread?: number }
function hand({ x, y, fingers, label = "Right", angle = 0, size = 0.13, spread = 1 }: HandSpec): RawHand {
  const pts: number[][] = Array.from({ length: 21 }, () => [0, 0]);
  [[0.25, 0.2], [0.42, 0.45], [0.5, 0.65], [0.55, 0.8]].forEach((q, i) => { pts[1 + i] = q; });
  [0.27, 0.05, -0.15, -0.33].forEach((bx, f) => {
    const base = 5 + f * 4, fan = bx * 0.9 * spread, len = [0.95, 1, 0.94, 0.86][f];
    pts[base] = [bx, len];
    if (fingers[f]) [0.4, 0.65, 0.9].forEach((d, k) => { pts[base + 1 + k] = [bx + fan * d, len + d]; });
    else [[0.36, 0.02], [0.18, 0.05], [-0.05, 0.04]].forEach(([d], k) => { pts[base + 1 + k] = [bx, len + d]; });
  });
  const c = Math.cos(angle), s = Math.sin(angle);
  return { label, landmarks: pts.map(([px, py]) => ({
    x: (x + (px * c - py * s) * size) / ASPECT, y: y - (px * s + py * c) * size })) };
}
const OPEN = [1, 1, 1, 1], FIST = [0, 0, 0, 0], POINT = [1, 0, 0, 0], TWO = [1, 1, 0, 0];

/* script: função (ms) => lista de mãos. Devolve os gestos disparados. */
type Script = (t: number) => RawHand[];
function run(script: Script, ms: number, { rec = createRecognizer(), from = 0, face = FACE as Box } = {}) {
  const fired: string[] = [];
  for (let t = 0; t <= ms; t += STEP) {
    const r = rec.update({ t: from + t, aspect: ASPECT, hands: script(t), face });
    if (r.fired) fired.push(r.fired);
  }
  return fired;
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.max(0, Math.min(1, k));

const GESTURES: Record<string, Script> = {
  salto: () => [hand({ x: 0.93, y: 0.47, fingers: TWO, spread: 0.1 })],
  revoada: () => [hand({ x: 0.86, y: 0.8, fingers: OPEN, label: "Right", spread: 0.1 }), hand({ x: 0.92, y: 0.8, fingers: OPEN, label: "Left", spread: 0.1 })],
  fumaca: () => [hand({ x: 0.5, y: 0.75, fingers: OPEN, label: "Right" }), hand({ x: 1.3, y: 0.75, fingers: OPEN, label: "Left" })],
  portal: (t) => [hand({ x: 0.45 + 0.13 * Math.cos(t / 250), y: 0.75 + 0.13 * Math.sin(t / 250), fingers: POINT })],
  poeira: (t) => [hand({ x: 0.5, y: 0.75, fingers: t < 420 ? OPEN : FIST })],
  sinal: () => [hand({ x: 0.5, y: 0.75, fingers: OPEN })],
  vidro: (t) => [hand({ x: lerp(0.55, 1.25, t / 700), y: 0.45, fingers: OPEN })],
  gelo: () => [hand({ x: 0.84, y: 0.8, fingers: FIST, label: "Left", angle: 0.5 }), hand({ x: 0.95, y: 0.8, fingers: FIST, label: "Right", angle: -0.5 })],
};

for (const [id, script] of Object.entries(GESTURES)) {
  test(`${id}: dispara uma única vez, só ele`, () => {
    assert.deepStrictEqual(run(script, 2600), [id]);
  });
  test(`${id}: solta, repete e dispara de novo`, () => {
    const rec = createRecognizer();
    assert.deepStrictEqual(run(script, 2600, { rec }), [id]);
    assert.deepStrictEqual(run(() => [], 600, { rec, from: 3000 }), []);
    assert.deepStrictEqual(run(script, 2600, { rec, from: 4000 }), [id]);
  });
}

test("mãos que se tocam e viram uma só para o modelo ainda são a revoada", () => {
  const two = GESTURES.revoada(0);
  assert.deepStrictEqual(run((t) => (t < 130 ? two : [two[0]]), 1500), ["revoada"]);
});

test("situações comuns de reunião não disparam nada", () => {
  const quiet: Record<string, Script> = {
    "sem mãos": () => [],
    "V de vitória ao lado do rosto": () => [hand({ x: 0.93, y: 0.47, fingers: TWO, spread: 1.4 })],
    "dois dedos longe do rosto": () => [hand({ x: 0.4, y: 0.85, fingers: TWO, spread: 0.1 })],
    "punho apoiado no queixo": () => [hand({ x: 0.85, y: 0.55, fingers: FIST })],
    "tchau": (t) => [hand({ x: 0.45 + 0.09 * Math.sin(t / 110), y: 0.75, fingers: OPEN })],
    "apontar parado": () => [hand({ x: 0.5, y: 0.75, fingers: POINT })],
    "mão passando abaixo do rosto": (t) => (t > 1000 ? [] : [hand({ x: lerp(0.5, 1.3, t / 700), y: 0.95, fingers: OPEN })]),
    "palma rápida": (t) => (t < 500 ? [hand({ x: 0.5, y: 0.75, fingers: OPEN })] : []),
    "duas mãos gesticulando": (t) => [hand({ x: 0.5 + 0.1 * Math.sin(t / 120), y: 0.75, fingers: OPEN }), hand({ x: 1.3 - 0.1 * Math.sin(t / 120), y: 0.75, fingers: OPEN, label: "Left" })],
  };
  for (const [name, script] of Object.entries(quiet)) assert.deepStrictEqual(run(script, 3000), [], name);
});

test("falha curta na detecção não zera a contagem", () => {
  assert.deepStrictEqual(run((t) => (t === 240 ? [] : GESTURES.salto(t)), 700), ["salto"]);
});
