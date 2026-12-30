/*
 * Meeting Effects: um gesto diante da webcam faz você sumir da cena; o mesmo gesto traz você de volta.
 *
 *  gestures.ts  decide qual gesto foi feito
 *  effects.ts   desenha cada efeito
 *  sounds.ts    sintetiza os sons
 *  meeting.ts   leva imagem e som para a reunião (lado nativo)
 *  main.ts      (aqui) câmera, modelos, recorte da pessoa, estados e tela
 */
import { FaceDetector, FilesetResolver, HandLandmarker, ImageSegmenter } from "@mediapipe/tasks-vision";
import { openUrl } from "@tauri-apps/plugin-opener";
import { canvas, context, EFFECTS, type Env } from "./effects.ts";
import { createRecognizer, type Box, type GestureId, type GestureOutput } from "./gestures.ts";
import { meetLink } from "./meet-page.ts";
import { CAMERA_NAME, desktop, meetingOpen, openMeeting, playInMeeting, refreshAudio, refreshCamera, sendFrame, serveMeet, startVoice, voiceLive, type CameraStatus } from "./meeting.ts";
import { playSound } from "./sounds.ts";

const W = 1280, H = 720;          // palco
const MW = 320, MH = 180;         // máscara
const FRAME_MS = 33, DETECT_MS = 55;

const CATALOG: { id: GestureId; icon: string; name: string; gesture: string }[] = [
  { id: "salto", icon: "✨", name: "Salto de luz", gesture: "Dois dedos juntos na testa" },
  { id: "revoada", icon: "🐦‍⬛", name: "Revoada", gesture: "Aproxime e junte as mãos no peito" },
  { id: "fumaca", icon: "💨", name: "Cortina de fumaça", gesture: "Duas palmas abertas para a câmera" },
  { id: "portal", icon: "🌀", name: "Anel boreal", gesture: "Desenhe um círculo com o indicador" },
  { id: "poeira", icon: "🍂", name: "Poeira ao vento", gesture: "Abra a mão e feche o punho" },
  { id: "sinal", icon: "📺", name: "Sinal perdido", gesture: "Uma palma aberta e parada por 1 segundo" },
  { id: "vidro", icon: "🫥", name: "Modo vidro", gesture: "Passe a mão aberta na frente do rosto" },
  { id: "gelo", icon: "🧊", name: "Gelo quebrado", gesture: "Cruze os punhos em X, mãos para cima" },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const checked = (id: string) => $<HTMLInputElement>(id).checked;
const stage = $<HTMLCanvasElement>("stage"), ctx = context(stage), video = $<HTMLVideoElement>("cam");
const READ = { willReadFrequently: true };

const frameCanvas = canvas(W, H);         // quadro atual (espelhado)
const bgCanvas = canvas(W, H);            // sala vazia
const personCanvas = canvas(W, H);        // só a pessoa
const maskCanvas = canvas(MW, MH), smallCanvas = canvas(MW, MH), smallBgCanvas = canvas(MW, MH);
let segCanvas = canvas(1, 1);             // máscara no tamanho do modelo

type State = "visible" | "vanishing" | "hidden" | "appearing";
let mode: "idle" | "camera" | "demo" = "idle";
let state: State = "visible";
let effect: GestureId = "salto";          // o efeito em curso, ou o que escondeu você
let hasBackground = false;
let animStart = 0, seed: unknown = null, box: Box = { x: 0, y: 0, w: W, h: H };
let photoAt = 0;                          // quando tirar a foto pedida pelo botão (0 = nenhuma)

const store = {
  get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem("me." + k) ?? "") as T; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem("me." + k, JSON.stringify(v)); } catch { /* cheio ou bloqueado */ } },
};
const disabledGestures = new Set(store.get<GestureId[]>("disabledGestures", []));

function setStatus(t: string) { $("status").textContent = t; }
type Tone = "ok" | "wait" | "bad";
function setStep(id: "webcam" | "room" | "output" | "sound", tone: Tone, text: string, link?: { label: string; url: string }) {
  const el = $("step-" + id);
  if (el.dataset.text === tone + text) return;      // evita repetir o aviso para leitores de tela
  el.dataset.text = tone + text;
  el.className = "step " + tone;
  el.querySelector("span")!.textContent = text;
  const a = el.querySelector("button");
  if (a) { a.hidden = !link; if (link) { a.textContent = link.label; a.onclick = () => (desktop ? openUrl(link.url) : window.open(link.url)); } }
}

/* ---------------- modelos ---------------- */

interface Vision { hand: HandLandmarker; face: FaceDetector; person: ImageSegmenter }
const recognizer = createRecognizer();
let vision: Vision | null = null;
let lastStamp = 0;                        // o MediaPipe exige tempos sempre crescentes
function stamp() { return (lastStamp = Math.max(lastStamp + 1, performance.now())); }
let lastDetect = 0, detectCount = 0, lastFace: Box | null = null;

type Delegate = "GPU" | "CPU";
async function createVision(delegate: Delegate): Promise<Vision> {
  const base = new URL("mediapipe/", document.baseURI).href;
  const files = await FilesetResolver.forVisionTasks(base + "wasm");
  // Canvas comum: o WebKit (Linux e macOS) nem sempre oferece WebGL no OffscreenCanvas.
  const options = (file: string) => ({ baseOptions: { modelAssetPath: base + file, delegate }, runningMode: "VIDEO" as const, canvas: document.createElement("canvas") });
  return {
    hand: await HandLandmarker.createFromOptions(files, { ...options("hand_landmarker.task"), numHands: 2 }),
    face: await FaceDetector.createFromOptions(files, options("blaze_face_short_range.tflite")),
    person: await ImageSegmenter.createFromOptions(files, { ...options("selfie_segmenter.tflite"), outputConfidenceMasks: true, outputCategoryMask: false }),
  };
}
/* Tempo de uma leitura completa, em ms, já descontado o aquecimento. */
function measureVision(v: Vision) {
  const probe = canvas(W, H);
  context(probe).fillRect(0, 0, W, H);
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    v.hand.detectForVideo(probe, stamp());
    v.face.detectForVideo(probe, stamp());
    const r = v.person.segmentForVideo(probe, stamp());
    r.confidenceMasks![0].getAsFloat32Array();
    r.close();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}
/* A placa de vídeo costuma ganhar, mas sem ela o WebGL emulado é bem mais lento que a CPU: mede e escolhe. */
async function loadModels() {
  if (vision) return;
  let chosen: Vision | null = null, time = Infinity;
  for (const delegate of ["GPU", "CPU"] as const) {
    try {
      const v = await createVision(delegate), ms = measureVision(v);
      console.info(`modelos em ${delegate}: ${ms.toFixed(0)} ms`);
      const loser: Vision | null = ms < time ? chosen : v;
      if (ms < time) { chosen = v; time = ms; }
      loser?.hand.close(); loser?.face.close(); loser?.person.close();
    } catch (err) { console.warn(delegate, err); }
    if (time < 60) break;
  }
  if (!chosen) throw new Error("nenhum modo de execução funcionou");
  vision = chosen;
}

/* Sem WebGL, por exemplo, o modelo carrega mas falha ao rodar: segue só com as teclas. */
function dropModels(err: unknown) {
  console.error(err);
  vision = null;
  setStatus("O reconhecimento de gestos falhou neste computador. As teclas 1 a 8 continuam funcionando.");
}

function detectGestures(now: number) {
  if (!vision || mode !== "camera" || video.readyState < 2 || now - lastDetect < DETECT_MS) return;
  lastDetect = now;
  if (detectCount++ % 4 === 0) {          // o rosto se move pouco
    const b = vision.face.detectForVideo(video, stamp()).detections[0]?.boundingBox;
    const vw = video.videoWidth, vh = video.videoHeight;
    lastFace = b ? { x: b.originX / vw, y: b.originY / vh, w: b.width / vw, h: b.height / vh } : null;
  }
  if (!checked("chk-gestures") || state === "vanishing" || state === "appearing" || photoAt) return;
  const r = vision.hand.detectForVideo(video, stamp());
  const out = recognizer.update({
    t: now, aspect: video.videoWidth / video.videoHeight, face: lastFace,
    hands: r.landmarks.map((landmarks, i) => ({ landmarks, label: r.handedness[i][0].categoryName })),
  });
  showGesture(out);
  if (out.fired && !disabledGestures.has(out.fired)) trigger(out.fired);
}

function showGesture({ pose, progress }: GestureOutput) {
  for (const card of document.querySelectorAll<HTMLElement>(".card")) {
    const on = card.dataset.id === pose && !disabledGestures.has(pose as GestureId);
    card.classList.toggle("active", on);
    card.style.setProperty("--progress", String(on ? progress : 0));
  }
}

/* ---------------- webcam ---------------- */

const isVirtual = (label: string) => label.includes(CAMERA_NAME) || /OBS Virtual|v4l2 ?loopback|Dummy video/i.test(label);
const cameraSelect = $<HTMLSelectElement>("sel-camera");

async function openCamera(deviceId?: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ audio: false,
    video: { width: { ideal: W }, height: { ideal: H }, frameRate: { ideal: 30 }, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
}
async function listCameras() {
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && !isVirtual(d.label));
}

async function startCamera(wanted = store.get<string>("camera", "")) {
  setStep("webcam", "wait", "Ligando a webcam…");
  try {
    let stream = await openCamera(wanted || undefined).catch(() => openCamera());
    let cams = await listCameras();
    const used = stream.getVideoTracks()[0];
    // A primeira câmera da lista pode ser justamente a virtual: troca por uma de verdade.
    if (isVirtual(used.label) && cams[0]) { used.stop(); stream = await openCamera(cams[0].deviceId); cams = await listCameras(); }
    (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
    video.srcObject = stream;
    await video.play();
    const track = stream.getVideoTracks()[0], id = track.getSettings().deviceId ?? "";
    track.addEventListener("ended", () => { if (video.srcObject === stream) retryCamera(); });
    cameraSelect.replaceChildren(...cams.map((d) => new Option(d.label || "Webcam", d.deviceId, false, d.deviceId === id)));
    $("camera-choice").hidden = cams.length < 2;
    mode = "camera"; state = "visible";
    setStep("webcam", "ok", track.label || "Webcam ligada");
    await restoreBackground();
    enableControls();
  } catch (err) {
    const name = (err as DOMException).name;
    retryCamera(name === "NotAllowedError" ? "Webcam bloqueada nas permissões do sistema" : name === "NotReadableError" ? "Webcam em uso por outro programa" : "Webcam não encontrada");
    return;
  }
  if (vision) return;
  setStatus("Preparando os gestos…");
  try { await loadModels(); setStatus("Tudo pronto. Faça um gesto para sumir e repita para voltar."); }
  catch (err) { dropModels(err); }
}
let retryTimer = 0;
function retryCamera(text = "A webcam foi desconectada") {
  setStep("webcam", "bad", text + ". Tentando de novo…");
  clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => startCamera(), 4000);
}
cameraSelect.addEventListener("change", () => { store.set("camera", cameraSelect.value); void startCamera(cameraSelect.value); });

$("btn-demo").addEventListener("click", () => {
  clearTimeout(retryTimer);
  mode = "demo"; state = "visible"; photoAt = 0;
  drawDemoScene(context(bgCanvas), false);
  commitBackground(false);
  enableControls();
  setStatus("Demonstração: uma figura desenhada faz o seu papel. Clique em um efeito.");
});

function enableControls() {
  $<HTMLButtonElement>("btn-photo").disabled = mode !== "camera";
  for (const b of document.querySelectorAll<HTMLButtonElement>(".card button")) b.disabled = false;
}

/* ---------------- foto da sala vazia ---------------- */

function commitBackground(save: boolean) {
  context(smallBgCanvas, READ).drawImage(bgCanvas, 0, 0, MW, MH);
  hasBackground = true;
  if (save) store.set("room", { camera: cameraSelect.value, image: bgCanvas.toDataURL("image/jpeg", 0.92) });
}
async function restoreBackground() {
  hasBackground = false;
  const saved = store.get<{ camera: string; image: string } | null>("room", null);
  if (saved && saved.camera === cameraSelect.value) {
    const img = new Image();
    img.src = saved.image;
    try { await img.decode(); context(bgCanvas).drawImage(img, 0, 0, W, H); commitBackground(false); } catch { /* foto inválida */ }
  }
  if (hasBackground) setStep("room", "ok", "Usando a última foto da sala. Ela se renova quando você sai do quadro");
  else setStep("room", "wait", "Saia do quadro por uns 3 segundos: eu fotografo a sala vazia sozinho");
}
function takePhoto() {
  drawVideo(context(bgCanvas));
  commitBackground(true);
  emptySince = 0; seenSincePhoto = false;
  beep();
  setStep("room", "ok", "Foto da sala vazia pronta");
}

/* Quando você sai do quadro, a sala vazia é fotografada sem precisar pedir. */
let emptySince = 0, seenSincePhoto = true, lastRoomCheck = 0;
function watchRoom(now: number) {
  if (photoAt) {
    const left = Math.ceil((photoAt - now) / 1000);
    if (left > 0) setStep("room", "wait", `Saia do quadro… foto em ${left}`);
    else { photoAt = 0; takePhoto(); }
    return;
  }
  if (!vision || state !== "visible" || now - lastRoomCheck < 400) return;
  lastRoomCheck = now;
  computePerson();
  const { coverage, light } = measure();
  if (lastFace || coverage > 0.03) { emptySince = 0; seenSincePhoto = true; return; }
  if (light < 14 || !seenSincePhoto) { emptySince = 0; return; }   // lente tapada, ou já fotografada
  emptySince ||= now;
  if (now - emptySince > 2200) takePhoto();
}
function measure() {
  const m = context(maskCanvas, READ).getImageData(0, 0, MW, MH).data;
  const s = context(smallCanvas, READ); s.drawImage(frameCanvas, 0, 0, MW, MH);
  const f = s.getImageData(0, 0, MW, MH).data;
  let on = 0, light = 0;
  for (let i = 0; i < m.length; i += 4) { if (m[i + 3] > 128) on++; light += f[i + 1]; }
  return { coverage: on / (MW * MH), light: light / (MW * MH) };
}
$("btn-photo").addEventListener("click", () => { if (mode === "camera" && state === "visible") photoAt = performance.now() + 5000; });

/* ---------------- quadro e recorte da pessoa ---------------- */

function drawVideo(c: CanvasRenderingContext2D) {
  c.save(); c.translate(W, 0); c.scale(-1, 1);   // espelho, para você se ver como espera
  c.drawImage(video, 0, 0, W, H);
  c.restore();
}

function drawDemoScene(c: CanvasRenderingContext2D, withPerson: boolean) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#42506f"); g.addColorStop(1, "#232c42");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = "#5b6b91"; c.fillRect(90, 90, 300, 210);
  c.fillStyle = "#2e3a55"; c.fillRect(0, 600, W, 120);
  c.fillStyle = "#171d2b"; c.beginPath(); c.roundRect(530, 380, 220, 340, 30); c.fill();
  if (!withPerson) return;
  c.save(); c.translate(0, Math.sin(performance.now() / 600) * 5);
  c.fillStyle = "#e0704f"; c.beginPath(); c.roundRect(470, 450, 340, 330, 110); c.fill();
  c.fillStyle = "#c98f6b"; c.fillRect(608, 390, 64, 90);
  c.beginPath(); c.ellipse(640, 310, 82, 104, 0, 0, 7); c.fill();
  c.fillStyle = "#3b2a22"; c.beginPath(); c.ellipse(640, 238, 92, 52, 0, 0, 7); c.fill();
  c.fillStyle = "#22222c"; c.beginPath(); c.arc(610, 312, 7, 0, 7); c.arc(670, 312, 7, 0, 7); c.fill();
  c.strokeStyle = "#22222c"; c.lineWidth = 5; c.beginPath(); c.arc(640, 340, 28, 0.3, 2.8); c.stroke();
  c.restore();
}

function drawFrame() {
  const c = context(frameCanvas);
  if (mode === "camera") drawVideo(c); else drawDemoScene(c, true);
}

function computePerson() {
  let done = false;
  if (mode === "camera" && vision) {
    try { maskFromModel(vision); done = true; } catch (err) { dropModels(err); }
  }
  if (!done) maskFromBackground();
  const pc = context(personCanvas);
  pc.globalCompositeOperation = "copy";
  pc.drawImage(frameCanvas, 0, 0);
  pc.globalCompositeOperation = "destination-in";
  pc.drawImage(maskCanvas, 0, 0, W, H);
  pc.globalCompositeOperation = "source-over";
}

function maskFromModel(v: Vision) {
  const result = v.person.segmentForVideo(frameCanvas, stamp());
  const m = result.confidenceMasks![0], data = m.getAsFloat32Array();
  if (segCanvas.width !== m.width || segCanvas.height !== m.height) segCanvas = canvas(m.width, m.height);
  const c = context(segCanvas), img = c.createImageData(m.width, m.height);
  for (let i = 0; i < data.length; i++) img.data[i * 4 + 3] = 255 * Math.max(0, Math.min(1, (data[i] - 0.25) * 2.5));
  c.putImageData(img, 0, 0);
  result.close();
  const mc = context(maskCanvas, READ);
  mc.globalCompositeOperation = "copy";
  mc.drawImage(segCanvas, 0, 0, MW, MH);
}

/* Reserva, sem modelos: o que mudou em relação à sala vazia é você. */
function maskFromBackground() {
  const sc = context(smallCanvas, READ);
  sc.drawImage(frameCanvas, 0, 0, MW, MH);
  const cur = sc.getImageData(0, 0, MW, MH).data;
  const bg = context(smallBgCanvas, READ).getImageData(0, 0, MW, MH).data;
  const mask = new ImageData(MW, MH);
  for (let i = 0; i < cur.length; i += 4) {
    const d = Math.abs(cur[i] - bg[i]) + Math.abs(cur[i + 1] - bg[i + 1]) + Math.abs(cur[i + 2] - bg[i + 2]);
    mask.data[i + 3] = d > 78 ? 255 : 0;
  }
  context(maskCanvas, READ).putImageData(mask, 0, 0);
}

function personBox(): Box {
  const d = context(maskCanvas, READ).getImageData(0, 0, MW, MH).data;
  let x0 = MW, y0 = MH, x1 = 0, y1 = 0;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (d[(y * MW + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 <= x0 || y1 <= y0) return { x: W * 0.3, y: H * 0.15, w: W * 0.4, h: H * 0.85 };
  const k = W / MW;
  return { x: x0 * k, y: y0 * k, w: (x1 - x0) * k, h: (y1 - y0) * k };
}

/* ---------------- sumir e voltar ---------------- */

const envFor = (p: number, now: number, leaving: boolean): Env =>
  ({ ctx, W, H, p, now, leaving, frame: frameCanvas, bg: bgCanvas, person: personCanvas, mask: maskCanvas, box, seed });

function trigger(id: GestureId) {
  if (mode === "idle" || photoAt || state === "vanishing" || state === "appearing") return;
  if (!hasBackground) { setStatus("Primeiro preciso ver a sala vazia: saia do quadro por uns 3 segundos."); return; }
  const leaving = state === "visible", now = performance.now();
  drawFrame(); computePerson();
  box = personBox();
  effect = id;
  seed = EFFECTS[id].start(envFor(leaving ? 0 : 1, now, leaving));
  state = leaving ? "vanishing" : "appearing";
  animStart = now;
  if (checked("chk-sound")) {
    const ac = localAudio();
    playSound(ac, ac.destination, id, leaving);
    playInMeeting(id, leaving).catch(console.error);
  }
}

function render(now: number) {
  if (mode === "idle") return;
  try { detectGestures(now); } catch (err) { dropModels(err); }
  if (state === "visible") {
    drawFrame();
    if (mode === "camera" && video.readyState >= 2) watchRoom(now);
    ctx.drawImage(frameCanvas, 0, 0);
    return;
  }
  ctx.drawImage(bgCanvas, 0, 0);
  const e = EFFECTS[effect];
  if (state === "hidden") {
    if (e.live) { drawFrame(); computePerson(); e.draw(envFor(1, now, true)); }
    return;
  }
  const leaving = state === "vanishing", t = Math.max(0, Math.min(1, (now - animStart) / e.dur));
  drawFrame(); computePerson();
  e.draw(envFor(leaving ? t : 1 - t, now, leaving));
  if (t >= 1) {
    state = leaving ? "hidden" : "visible";
    setStatus(leaving ? "Você sumiu. Repita o gesto (ou faça outro) para voltar." : "Você voltou.");
  }
}

/* O relógio mora em um Worker: não para quando a janela fica coberta ou minimizada. */
const clock = new Worker(URL.createObjectURL(new Blob(["onmessage=e=>setTimeout(()=>postMessage(0),e.data)"], { type: "text/javascript" })));
clock.onmessage = () => {
  const now = performance.now();
  try {
    render(now);
    if (desktop && mode !== "idle") sendFrame(stage, ctx);
  } catch (err) { console.error(err); }
  clock.postMessage(Math.max(1, FRAME_MS - (performance.now() - now)));
};
clock.postMessage(0);

/* ---------------- som ---------------- */

let speakers: AudioContext | null = null;
function localAudio() {
  speakers ??= new AudioContext();
  if (speakers.state === "suspended") void speakers.resume();
  return speakers;
}
function beep() {
  if (!checked("chk-sound")) return;
  const ac = localAudio(), o = ac.createOscillator(), g = ac.createGain();
  g.gain.value = 0.12; o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
  o.start(); o.stop(ac.currentTime + 0.18);
}

/* ---------------- reunião ---------------- */

const HELP = "https://github.com/juninmd/webcam-meeting-effects#";
const micSelect = $<HTMLSelectElement>("sel-mic");
let inMeet = false;

function showOutput(s: CameraStatus) {
  if (inMeet || s.os === "macos") return;
  if (!s.ready) setStep("output", "bad", s.os === "windows" ? "A câmera virtual não foi instalada. Rode o instalador de novo" : "Falta o módulo v4l2loopback",
    { label: "Como resolver", url: HELP + s.os });
  else if (s.os === "linux") setStep("output", "ok", `No Meet, escolha a câmera “${s.name}”`);
  else if (s.connected) setStep("output", "ok", "Outro programa está usando a sua imagem");
  else setStep("output", "wait", `Entre no Meet por aqui. Em outros programas, escolha a câmera “${s.name}”`);
}
async function pollCamera() {
  try { showOutput(await refreshCamera()); } catch (err) { console.error(err); }
  setTimeout(pollCamera, 2000);
}
async function pollAudio() {
  let ready = false;
  try {
    const s = await refreshAudio();
    ready = s.ready;
    if (ready) setStep("sound", "ok", `No Meet, escolha o microfone “${s.mic}”. Use fones`);
    else setStep("sound", "wait", "Só você ouve os sons: " + s.error);
  } catch (err) {
    console.error(err);
    setStep("sound", "wait", "Só você ouve os sons: não consegui usar o microfone");
  }
  setTimeout(pollAudio, ready ? 15000 : 5000);
}

/* Windows e macOS: o Meet abre em uma janela do app, já com a imagem, a voz e os sons. */
const SOUND_HINT = "Entre no Meet por aqui para os outros ouvirem os sons junto com a sua voz";
async function listMics() {
  const mics = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput" && d.deviceId !== "communications");
  const wanted = store.get<string>("mic", "");
  micSelect.replaceChildren(...mics.map((d) => new Option(d.label || "Microfone", d.deviceId, false, d.deviceId === wanted)));
  $("mic-choice").hidden = !inMeet || mics.length < 2;
}
function showVoice(mic: string) {
  if (mic) setStep("sound", "ok", `Sua voz e os sons vão juntos (${mic})`);
  else setStep("sound", "bad", "Os sons vão para a reunião, mas não achei um microfone para a sua voz");
}
async function changeMic(id: string) { showVoice(await startVoice(id)); void listMics(); }
micSelect.addEventListener("change", () => { store.set("mic", micSelect.value); void changeMic(micSelect.value); });
navigator.mediaDevices.addEventListener("devicechange", () => {
  if (!inMeet) return;
  if (voiceLive()) void listMics(); else void changeMic(store.get("mic", ""));   // o microfone em uso foi desconectado
});

async function setupMeet() {
  $("meet").hidden = false;
  setStep("sound", "wait", SOUND_HINT);
  setStep("output", "wait", "Cole o link da reunião e entre por aqui");
  $("meet").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const url = meetLink($<HTMLInputElement>("meet-link").value);
    if (!url) { setStatus("Esse link não parece ser do Google Meet."); return; }
    try { await openMeeting(url); } catch (err) { console.error(err); setStatus("Não consegui abrir a janela do Meet."); }
  });
  await serveMeet(() => store.get("mic", ""), (state, mic) => {
    inMeet = meetingOpen();
    if (state === "connected") { setStep("output", "ok", "O Meet está usando a sua imagem com os efeitos"); showVoice(mic); }
    else if (state === "closed") { setStep("output", "wait", "Cole o link da reunião e entre por aqui"); setStep("sound", "wait", SOUND_HINT); }
    void listMics();
  });
}

/* ---------------- tela ---------------- */

CATALOG.forEach((e, i) => {
  const card = document.createElement("article");
  card.className = "card"; card.dataset.id = e.id;
  const button = document.createElement("button");
  button.disabled = true;
  button.textContent = `${e.icon} ${e.name}`;
  button.addEventListener("click", () => trigger(e.id));
  const key = document.createElement("kbd"); key.textContent = String(i + 1);
  const gesture = document.createElement("p"); gesture.textContent = e.gesture;
  const label = document.createElement("label"), check = document.createElement("input");
  check.type = "checkbox"; check.checked = !disabledGestures.has(e.id);
  check.addEventListener("change", () => {
    disabledGestures[check.checked ? "delete" : "add"](e.id);
    store.set("disabledGestures", [...disabledGestures]);
  });
  label.append(check, " gesto ligado");
  card.append(button, key, gesture, label);
  $("cards").append(card);
});

window.addEventListener("keydown", (ev) => {
  if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || (ev.target as HTMLElement).matches("select, input:not([type=checkbox])")) return;
  const e = CATALOG[Number(ev.key) - 1];
  if (e) trigger(e.id);
});

void startCamera();
if (desktop) {
  void refreshCamera().then((s) => (s.os === "linux" ? pollAudio() : setupMeet())).catch(console.error).then(pollCamera);
} else {
  setStep("output", "wait", "A câmera virtual só existe no app instalado");
  setStep("sound", "wait", "Aqui no navegador, só você ouve os sons");
}
