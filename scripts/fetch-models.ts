// Copia o motor do MediaPipe e baixa os modelos para dentro do app, que assim funciona sem internet.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const OUT = "app/public/mediapipe";
const BASE = "https://storage.googleapis.com/mediapipe-models";
const MODELS = [
  ["hand_landmarker.task", "hand_landmarker/hand_landmarker/float16/1/", "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"],
  ["blaze_face_short_range.tflite", "face_detector/blaze_face_short_range/float16/1/", "b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f"],
  ["selfie_segmenter.tflite", "image_segmenter/selfie_segmenter/float16/1/", "191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b"],
] as const;
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

mkdirSync(OUT + "/wasm", { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  cpSync("node_modules/@mediapipe/tasks-vision/wasm/" + f, `${OUT}/wasm/${f}`);
}
for (const [name, path, hash] of MODELS) {
  const file = `${OUT}/${name}`;
  if (existsSync(file) && sha(readFileSync(file)) === hash) continue;
  const r = await fetch(`${BASE}/${path}${name}`);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const body = new Uint8Array(await r.arrayBuffer());
  if (sha(body) !== hash) throw new Error(`${name}: conteúdo diferente do esperado`);
  writeFileSync(file, body);
}
