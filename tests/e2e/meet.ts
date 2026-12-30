/*
 * Testa a janela do Meet do app instalado no Windows, aberto com --remote-debugging-port=9222.
 *   node tests/e2e/meet.ts voz <arquivo.wav>     gera a voz simulada (bipes de 300 Hz)
 *   node tests/e2e/meet.ts testar <segundos>
 *   node tests/e2e/meet.ts conferir <arquivo>    confere a saída do app compilado com --features selftest (macOS)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { meetProbe } from "./meet-probe.js";

const [, , command, arg] = process.argv;
if (command === "voz") {
  const rate = 48000, n = rate * 10, wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = (i / rate) % 1, env = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) : 0;
    wav.writeInt16LE(Math.round(12000 * env * Math.sin((2 * Math.PI * 300 * i) / rate)), 44 + i * 2);
  }
  writeFileSync(arg, wav);
  process.exit();
}

type Result = Awaited<ReturnType<typeof meetProbe>>;
type Sample = Result["samples"][number];
const max = (all: Sample[], k: "voice" | "effect" | "level" | "peak") => Math.max(...all.map((s) => s[k]));
function report({ samples, ...rest }: Result, extra: (line: string) => [string, boolean][]) {
  console.log(rest);
  const line = samples.map((s) => (s.person ? "P" : ".")).join("");
  console.log(line);
  console.log(`voz ${max(samples, "voice")} dB | efeito ${max(samples, "effect")} dB | pico ${max(samples, "peak").toFixed(3)} | nível ${max(samples, "level").toFixed(3)}`);
  const checks: [string, boolean][] = [
    ["a página é o Meet de verdade", rest.url.startsWith("https://meet.google.com/")],
    ["só aparecem a câmera e o microfone do app", rest.devices.filter((d) => /input/.test(d)).join() === "videoinput: Meeting Effects Camera,audioinput: Meeting Effects Mic"],
    ["o Meet recebe a imagem em 1280x720", rest.size === "1280x720"],
    ["a pessoa some e volta", /P\.{10,}P/.test(line)],
    ...extra(line),
  ];
  for (const [name, ok] of checks) console.log(ok ? "ok  " : "FALHOU", name);
  if (!checks.every(([, ok]) => ok)) process.exitCode = 1;
}

if (command === "conferir") {
  const found = /^SELFTEST (.*)$/m.exec(readFileSync(arg, "utf8"));
  const result = JSON.parse(found?.[1] ?? '{"error":"o app não respondeu"}');
  if (result.error) { console.log("FALHOU", result); process.exit(1); }
  report(result, () => [
    ["a imagem não está espelhada", result.samples.filter((s: Sample) => s.right > s.left + 20).length > 20],
    ["o som dos efeitos chega", max(result.samples, "peak") > 0.03 || max(result.samples, "level") > 0.03],
  ]);
  process.exit();
}

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const pages = () => browser.contexts().flatMap((c) => c.pages());
const main = pages().find((p) => /tauri/.test(p.url()));
if (!main) throw new Error("janela principal não encontrada: " + pages().map((p) => p.url()).join(", "));
main.on("console", (m) => console.log("[app]", m.text()));
await main.evaluate(() => {        // sem clique: a janela está minimizada
  document.querySelector<HTMLInputElement>("#meet-link")!.value = "abc-defg-hij";
  document.querySelector<HTMLFormElement>("#meet")!.requestSubmit();
});
let meet: ReturnType<typeof pages>[number] | undefined;
for (let i = 0; i < 60 && !meet; i++) { await new Promise((r) => setTimeout(r, 1000)); meet = pages().find((p) => p.url().startsWith("https://meet.google.com/")); }
if (!meet) throw new Error("janela do Meet não abriu: " + pages().map((p) => p.url()).join(", "));
meet.on("console", (m) => { if (/Meeting Effects|IPC/.test(m.text())) console.log("[meet]", m.text()); });
await new Promise((r) => setTimeout(r, 6000));     // o código não existe: o Meet sai da página em 60 s
const r = await meet.evaluate(meetProbe, Number(arg));
const steps = await main.locator("#steps").innerText();
const blocked = await meet.evaluate(() => (window as unknown as { __TAURI_INTERNALS__: { invoke(c: string): Promise<unknown> } }).__TAURI_INTERNALS__.invoke("camera_status").then(() => false, () => true));

console.log(steps);
// Sumiu: ninguém em cena e a lâmpada parada na foto da sala, por mais de 3 s, entre duas aparições.
const frozen = /P[ab]*(a{20,}|b{20,})[ab]*P/.test(r.samples.map((x) => (x.person ? "P" : x.lamp ? "a" : "b")).join(""));
report(r, () => [
  ["ela some pelo gesto, não por sair do quadro", frozen],
  ["a imagem é ao vivo e não está espelhada", r.samples.filter((x, i) => i && x.lamp !== r.samples[i - 1].lamp).length > 10],
  ["a voz chega", max(r.samples, "voice") > -60],
  ["o som dos efeitos chega", max(r.samples, "effect") > -70],
  ["a página do Meet não alcança os outros comandos do app", blocked],
]);
await browser.close();
