/*
 * Teste de ponta a ponta com o app instalado. Precisa do Chrome.
 *   node tests/e2e/run.ts video <arquivo.mjpeg>        gera a webcam simulada
 *   node tests/e2e/run.ts watch <segundos> [som]       abre a câmera virtual no Chrome, como o Meet faria,
 *                                                      e confere que a pessoa some por gesto e volta
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright-core";

const [, , command, arg, sound] = process.argv;
const CAMERA = "Meeting Effects Camera", MIC = "Meeting Effects Mic";

const server = createServer((_q, r) => { r.setHeader("content-type", "text/html"); r.end("<title>e2e</title>"); }).listen(0);
const browser = await chromium.launch({ channel: "chrome", args: ["--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.goto(`http://localhost:${(server.address() as { port: number }).port}/`);

if (command === "video") {
  await page.addScriptTag({ content: readFileSync(new URL("scene.js", import.meta.url), "utf8") });
  writeFileSync(arg, "");
  for (let second = 0; second < 30; second++) {
    const frames = await page.evaluate((from) => {
      const c = document.createElement("canvas"); c.width = 1280; c.height = 720;
      const x = c.getContext("2d")!, out: string[] = [];
      for (let i = 0; i < 10; i++) {
        (globalThis as unknown as { drawScene(x: unknown, t: number): void }).drawScene(x, from + i / 10);
        out.push(c.toDataURL("image/jpeg", 0.85).split(",")[1]);
      }
      return out;
    }, second);
    for (const f of frames) for (let i = 0; i < 3; i++) appendFileSync(arg, Buffer.from(f, "base64"));   // 30 quadros/s
  }
  console.log("vídeo pronto:", arg);
} else {
  type Sample = { t: number; person: boolean; lamp: boolean };
  const result = await page.evaluate(async ({ camera, mic, seconds }) => {
    (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach((t) => t.stop());
    let devices = await navigator.mediaDevices.enumerateDevices();
    const cam = devices.find((d) => d.kind === "videoinput" && d.label.startsWith(camera));
    const labels = () => devices.map((d) => `${d.kind}: ${d.label}`);
    if (!cam) return { labels: labels(), samples: [], peak: 0, size: "" };
    const v = document.createElement("video");
    v.muted = true;
    v.srcObject = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: cam.deviceId } } });
    await v.play();
    let analyser: AnalyserNode | null = null;
    if (mic) {
      (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
      devices = await navigator.mediaDevices.enumerateDevices();
      const m = devices.find((d) => d.kind === "audioinput" && d.label.includes(mic));
      if (m) {
        const ac = new AudioContext();
        analyser = ac.createAnalyser(); analyser.fftSize = 16384;
        ac.createMediaStreamSource(await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: { exact: m.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })).connect(analyser);
      }
    }
    const c = document.createElement("canvas"); c.width = 128; c.height = 72;
    const x = c.getContext("2d", { willReadFrequently: true })!, wave = new Float32Array(16384);
    const samples: { t: number; person: boolean; lamp: boolean }[] = [], t0 = performance.now();
    let peak = 0;
    while (performance.now() - t0 < seconds * 1000) {
      await new Promise((r) => setTimeout(r, 150));
      x.drawImage(v, 0, 0, 128, 72);
      const shirt = x.getImageData(64, 62, 1, 1).data, lamp = x.getImageData(115, 13, 1, 1).data;
      samples.push({ t: (performance.now() - t0) / 1000, person: shirt[0] > 120 && shirt[0] > shirt[2] * 2, lamp: lamp[1] > 128 });
      if (analyser) { analyser.getFloatTimeDomainData(wave); for (const w of wave) peak = Math.max(peak, Math.abs(w)); }
    }
    return { labels: labels(), samples, peak, size: `${v.videoWidth}x${v.videoHeight}` };
  }, { camera: CAMERA, mic: sound ? MIC : "", seconds: Number(arg) });

  console.log(result.labels.join("\n"));
  console.log("tamanho:", result.size, "| pico do microfone:", result.peak.toFixed(3));
  // Linha do tempo: P pessoa ao vivo, . sala vazia ao vivo (lâmpada piscando), X sumiu (lâmpada parada na foto)
  const gone = (i: number, s: Sample[]) => {
    if (s[i].person) return false;
    let a = i, b = i;
    while (a > 0 && !s[a - 1].person && s[a - 1].lamp === s[i].lamp) a--;
    while (b < s.length - 1 && !s[b + 1].person && s[b + 1].lamp === s[i].lamp) b++;
    return s[b].t - s[a].t > 2.5;
  };
  const line = result.samples.map((s, i, all) => (s.person ? "P" : gone(i, all) ? "X" : ".")).join("");
  console.log(line);
  const blinking = result.samples.filter((s, i, all) => i && s.lamp !== all[i - 1].lamp).length;
  const checks: [string, boolean][] = [
    ["o Chrome lista e abre a câmera virtual", result.samples.length > 0 && result.size === "1280x720"],
    ["a imagem é ao vivo", blinking > 10],
    ["a pessoa some por gesto", /PX/.test(line.replace(/P\.{1,8}X/g, "PX"))],
    ["a pessoa volta por gesto", /XP/.test(line.replace(/X\.{1,8}P/g, "XP"))],
    ...(sound ? [["o som do efeito chega ao microfone virtual", result.peak > 0.02] as [string, boolean]] : []),
  ];
  for (const [name, ok] of checks) console.log(ok ? "ok  " : "FALHOU", name);
  if (!checks.every(([, ok]) => ok)) process.exitCode = 1;
}
await browser.close();
server.close();
