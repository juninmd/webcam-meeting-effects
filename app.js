"use strict";
/*
 * webcam-meeting-effects
 * ----------------------
 * Um gesto diante da webcam faz você sumir da cena; o mesmo gesto traz você de volta.
 *
 *  gestures.js  decide qual gesto foi feito
 *  effects.js   desenha cada efeito
 *  sounds.js    sintetiza os sons
 *  app.js       (aqui) câmera, modelos, máscara da pessoa, estados e controles
 *
 * Os modelos (MediaPipe) rodam no navegador: nenhum quadro sai da sua máquina.
 */

const W = 1280, H = 720;          // palco
const MW = 320, MH = 180;         // máscara
const DETECT_EVERY_MS = 55;       // ritmo da leitura de gestos

const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0";
const MODELS = "https://storage.googleapis.com/mediapipe-models";
const MODEL_URLS = {
  hand: MODELS + "/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  face: MODELS + "/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
  person: MODELS + "/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite",
};

const CATALOG = [
  { id: "salto",   icon: "✨", name: "Salto de luz",      key: "1", alt: "t", gesture: "Dois dedos juntos na testa" },
  { id: "revoada", icon: "🐦‍⬛", name: "Revoada",           key: "2", alt: "c", gesture: "Mãos juntas na frente do peito" },
  { id: "fumaca",  icon: "💨", name: "Cortina de fumaça", key: "3", gesture: "Duas palmas abertas para a câmera" },
  { id: "portal",  icon: "🌀", name: "Anel boreal",       key: "4", gesture: "Desenhe um círculo com o indicador" },
  { id: "poeira",  icon: "🍂", name: "Poeira ao vento",   key: "5", gesture: "Abra a mão e feche o punho" },
  { id: "sinal",   icon: "📺", name: "Sinal perdido",     key: "6", gesture: "Uma palma aberta e parada por 1 segundo" },
  { id: "vidro",   icon: "🫥", name: "Modo vidro",        key: "7", gesture: "Passe a mão aberta na frente do rosto" },
  { id: "gelo",    icon: "🧊", name: "Gelo quebrado",     key: "8", gesture: "Cruze os punhos em X, mãos para cima" },
];
const byId = Object.fromEntries(CATALOG.map((e) => [e.id, e]));

const $ = (id) => document.getElementById(id);
const stage = $("stage"), ctx = stage.getContext("2d"), video = $("cam");

function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
const frameCanvas = mkCanvas(W, H);       // quadro atual (espelhado)
const bgCanvas = mkCanvas(W, H);          // sala vazia
const personCanvas = mkCanvas(W, H);      // só a pessoa
const maskCanvas = mkCanvas(MW, MH);
const smallCanvas = mkCanvas(MW, MH);
const smallBgCanvas = mkCanvas(MW, MH);
let segCanvas = null;                     // máscara no tamanho do modelo

function setStatus(t) { $("status").textContent = t; }

let mode = "idle";            // idle | camera | demo
let hasBackground = false;
let state = "visible";        // visible | vanishing | hidden | appearing
let effect = null;            // id do efeito em curso, ou do que escondeu você
let animStart = 0;
let seed = null;
let demoT = 0;
let countdown = null;

/* ---------------- preferências ---------------- */

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("wme." + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("wme." + k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
};
const disabledGestures = new Set(store.get("disabledGestures", []));

/* ---------------- modelos ---------------- */

const recognizer = Gestures.createRecognizer();
let vision = null;            // { hand, face, person }
let lastDetect = 0, detectCount = 0, lastFace = null;

async function loadModels() {
  if (vision) return;
  const lib = await import(MP + "/vision_bundle.mjs");
  const files = await lib.FilesetResolver.forVisionTasks(MP + "/wasm");
  const make = async (Task, model, options) => {
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL_URLS[model], delegate }, runningMode: "VIDEO", ...options });
    try { return await Task.createFromOptions(files, opts("GPU")); }
    catch { return Task.createFromOptions(files, opts("CPU")); }
  };
  const hand = await make(lib.HandLandmarker, "hand", { numHands: 2 });
  const face = await make(lib.FaceDetector, "face", {});
  const person = await make(lib.ImageSegmenter, "person", { outputConfidenceMasks: true, outputCategoryMask: false });
  vision = { hand, face, person };
}

/* O MediaPipe exige tempos sempre crescentes, e o relógio do quadro pode ficar atrás do clique. */
let lastStamp = 0;
function stamp() { return (lastStamp = Math.max(lastStamp + 1, performance.now())); }

function detectGestures(now) {
  if (!vision || mode !== "camera" || !$("chk-gestures").checked || video.readyState < 2) return;
  if (now - lastDetect < DETECT_EVERY_MS) return;
  lastDetect = now;
  if (detectCount++ % 4 === 0) {          // o rosto se move pouco
    const box = vision.face.detectForVideo(video, stamp()).detections[0]?.boundingBox;
    lastFace = box ? { x: box.originX / video.videoWidth, y: box.originY / video.videoHeight,
      w: box.width / video.videoWidth, h: box.height / video.videoHeight } : null;
  }
  // Durante a animação ou a contagem do fundo, nenhum gesto vale.
  if (state === "vanishing" || state === "appearing" || countdown) return;
  const r = vision.hand.detectForVideo(video, stamp());
  const out = recognizer.update({
    t: now, aspect: video.videoWidth / video.videoHeight, face: lastFace,
    hands: r.landmarks.map((landmarks, i) => ({ landmarks, label: r.handedness[i][0].categoryName })),
  });
  showGesture(out);
  if (out.fired && !disabledGestures.has(out.fired)) trigger(out.fired);
}

/* Sem WebGL, por exemplo, o modelo carrega mas falha ao rodar: segue só com as teclas. */
function dropModels(err) {
  console.error(err);
  vision = null;
  setStatus("O reconhecimento de gestos falhou neste navegador. As teclas 1 a 8 continuam funcionando.");
}

function showGesture({ pose, progress }) {
  for (const card of document.querySelectorAll(".card")) {
    const on = card.dataset.id === pose && !disabledGestures.has(pose);
    card.classList.toggle("active", on);
    card.style.setProperty("--progress", on ? progress : 0);
  }
}

/* ---------------- câmera / demonstração ---------------- */

$("btn-camera").addEventListener("click", async () => {
  unlockAudio();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false,
    });
    video.srcObject = stream;
    await video.play();
  } catch (err) {
    setStatus("Não consegui acessar a webcam (" + err.name + "). Verifique a permissão do navegador ou use o modo demonstração.");
    return;
  }
  mode = "camera"; state = "visible"; hasBackground = false;
  enableControls();
  setStatus("Webcam ligada. Carregando os modelos de gesto (uns 20 MB na primeira vez)…");
  try {
    await loadModels();
    setStatus("Gestos prontos. Agora clique em “Capturar fundo vazio” (B) e saia do quadro.");
  } catch (err) {
    console.error(err);
    setStatus("Os modelos de gesto não carregaram (sem internet ou bloqueio de rede). As teclas 1 a 8 continuam funcionando. Capture o fundo (B).");
  }
});

$("btn-demo").addEventListener("click", () => {
  unlockAudio();
  mode = "demo"; state = "visible";
  drawDemoScene(bgCanvas.getContext("2d"), false);
  commitBackground();
  enableControls();
  setStatus("Modo demonstração: uma figura desenhada faz o seu papel. Use os botões ou as teclas 1 a 8.");
});

function enableControls() {
  $("btn-background").disabled = mode !== "camera";
  for (const b of document.querySelectorAll(".card button")) b.disabled = false;
}

/* ---------------- fundo vazio ---------------- */

function commitBackground() {
  smallBgCanvas.getContext("2d", { willReadFrequently: true }).drawImage(bgCanvas, 0, 0, MW, MH);
  hasBackground = true;
}

/* Conta 5 segundos para você sair e só fotografa quando não houver rosto no quadro. */
function startBackgroundCapture() {
  if (mode !== "camera" || countdown || state !== "visible") return;
  const t0 = performance.now();
  countdown = setInterval(() => {
    const left = Math.ceil(5 - (performance.now() - t0) / 1000);
    if (left > 0) { setStatus(`Saia do quadro… foto da sala vazia em ${left}`); return; }
    if (vision && $("chk-gestures").checked && lastFace && left > -20) { setStatus("Ainda estou vendo você. Saia do quadro que eu fotografo sozinho."); return; }
    clearInterval(countdown); countdown = null;
    drawVideo(bgCanvas.getContext("2d"));
    commitBackground();
    beep();
    setStatus("Fundo capturado ✔ Pode voltar. Faça um dos gestos para sumir e repita para reaparecer.");
  }, 200);
}
$("btn-background").addEventListener("click", startBackgroundCapture);

function drawVideo(c) {
  c.save(); c.translate(W, 0); c.scale(-1, 1);   // espelho
  c.drawImage(video, 0, 0, W, H);
  c.restore();
}

/* Sala e pessoa desenhadas, para testar sem câmera. */
function drawDemoScene(c, withPerson) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#42506f"); g.addColorStop(1, "#232c42");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = "#5b6b91"; c.fillRect(90, 90, 300, 210);
  c.fillStyle = "#ffb020"; c.font = "bold 44px system-ui"; c.fillText("REUNIÃO", 130, 210);
  c.fillStyle = "#2e3a55"; c.fillRect(0, 600, W, 120);
  c.fillStyle = "#171d2b"; c.beginPath(); c.roundRect(530, 380, 220, 340, 30); c.fill();
  if (!withPerson) return;
  const bob = Math.sin(demoT / 600) * 5;
  c.save(); c.translate(0, bob);
  c.fillStyle = "#e0704f"; c.beginPath(); c.roundRect(470, 450, 340, 330, 110); c.fill();   // camiseta
  c.fillStyle = "#c98f6b"; c.fillRect(608, 390, 64, 90);                                      // pescoço
  c.beginPath(); c.ellipse(640, 310, 82, 104, 0, 0, 7); c.fill();                             // rosto
  c.fillStyle = "#3b2a22"; c.beginPath(); c.ellipse(640, 238, 92, 52, 0, 0, 7); c.fill();     // cabelo
  c.fillStyle = "#22222c"; c.beginPath(); c.arc(610, 312, 7, 0, 7); c.arc(670, 312, 7, 0, 7); c.fill();
  c.strokeStyle = "#22222c"; c.lineWidth = 5; c.beginPath(); c.arc(640, 340, 28, 0.3, 2.8); c.stroke();
  c.restore();
}

/* ---------------- máscara da pessoa ---------------- */

function drawFrame() {
  const c = frameCanvas.getContext("2d");
  if (mode === "camera") drawVideo(c); else drawDemoScene(c, true);
}

function computePerson() {
  let done = false;
  if (mode === "camera" && vision) {
    try { maskFromModel(); done = true; } catch (err) { dropModels(err); }
  }
  if (!done) maskFromBackground();
  const pc = personCanvas.getContext("2d");
  pc.globalCompositeOperation = "copy";
  pc.drawImage(frameCanvas, 0, 0);
  pc.globalCompositeOperation = "destination-in";
  pc.drawImage(maskCanvas, 0, 0, W, H);
  pc.globalCompositeOperation = "source-over";
}

function maskFromModel() {
  const result = vision.person.segmentForVideo(frameCanvas, stamp());
  const m = result.confidenceMasks[0], data = m.getAsFloat32Array();
  if (!segCanvas || segCanvas.width !== m.width || segCanvas.height !== m.height) segCanvas = mkCanvas(m.width, m.height);
  const c = segCanvas.getContext("2d"), img = c.createImageData(m.width, m.height);
  for (let i = 0; i < data.length; i++) img.data[i * 4 + 3] = 255 * Math.max(0, Math.min(1, (data[i] - 0.25) * 2.5));
  c.putImageData(img, 0, 0);
  result.close();
  const mc = maskCanvas.getContext("2d", { willReadFrequently: true });
  mc.globalCompositeOperation = "copy";
  mc.drawImage(segCanvas, 0, 0, MW, MH);
}

/* Reserva, sem modelos: o que mudou em relação ao fundo é você. */
function maskFromBackground() {
  const sc = smallCanvas.getContext("2d", { willReadFrequently: true });
  sc.drawImage(frameCanvas, 0, 0, MW, MH);
  const cur = sc.getImageData(0, 0, MW, MH).data;
  const bg = smallBgCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, MW, MH).data;
  const threshold = Number($("rng-threshold").value) * 3;
  const mask = new ImageData(MW, MH);
  for (let i = 0; i < cur.length; i += 4) {
    const d = Math.abs(cur[i] - bg[i]) + Math.abs(cur[i + 1] - bg[i + 1]) + Math.abs(cur[i + 2] - bg[i + 2]);
    mask.data[i + 3] = d > threshold ? 255 : 0;
  }
  maskCanvas.getContext("2d", { willReadFrequently: true }).putImageData(mask, 0, 0);
}

function personBox() {
  const d = maskCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, MW, MH).data;
  let x0 = MW, y0 = MH, x1 = 0, y1 = 0;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (d[(y * MW + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 <= x0 || y1 <= y0) return { x: W * 0.3, y: H * 0.15, w: W * 0.4, h: H * 0.85 };
  const k = W / MW;
  return { x: x0 * k, y: y0 * k, w: (x1 - x0) * k, h: (y1 - y0) * k };
}

/* ---------------- estados ---------------- */

let box = null;
const envFor = (p, now, leaving) => ({ ctx, W, H, p, now, leaving, frame: frameCanvas, bg: bgCanvas, person: personCanvas, mask: maskCanvas, box, seed });

function trigger(id) {
  if (mode === "idle" || countdown || state === "vanishing" || state === "appearing") return;
  if (!hasBackground) { setStatus("Falta a foto da sala vazia: clique em “Capturar fundo vazio” (B) e saia do quadro."); return; }
  const leaving = state === "visible", now = performance.now();
  drawFrame(); computePerson();
  box = personBox();
  effect = id;
  seed = Effects[id].start(envFor(leaving ? 0 : 1, now, leaving));
  state = leaving ? "vanishing" : "appearing";
  animStart = now;
  $("caption").textContent = $("chk-caption").checked && leaving ? byId[id].name : "";
  playSound(id, leaving);
}

function render(now) {
  requestAnimationFrame(render);
  demoT = now;
  if (mode === "idle") {
    ctx.fillStyle = "#0b0e14"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#9aa7ba"; ctx.font = "600 34px system-ui"; ctx.textAlign = "center";
    ctx.fillText("Ligue a webcam ou use o modo demonstração", W / 2, H / 2);
    ctx.textAlign = "left";
    return;
  }
  try { detectGestures(now); } catch (err) { dropModels(err); }
  if (state === "visible") { drawFrame(); ctx.drawImage(frameCanvas, 0, 0); return; }

  ctx.drawImage(bgCanvas, 0, 0);
  if (state === "hidden") {
    if (Effects[effect].live) { drawFrame(); computePerson(); Effects[effect].draw(envFor(1, now, true)); }
    return;
  }
  const leaving = state === "vanishing";
  const t = Math.max(0, Math.min(1, (now - animStart) / Effects[effect].dur));
  drawFrame(); computePerson();
  Effects[effect].draw(envFor(leaving ? t : 1 - t, now, leaving));
  if (t >= 1) {
    state = leaving ? "hidden" : "visible";
    $("caption").textContent = "";
    setStatus(leaving ? "Você sumiu. Repita o gesto (ou faça outro) para voltar." : "Você voltou.");
  }
}
requestAnimationFrame(render);

/* ---------------- som ---------------- */

let localAudio = null;                    // o que você ouve
let meeting = null;                       // { ac, stream }: microfone + efeitos para o cabo virtual

function unlockAudio() {
  localAudio = localAudio || new AudioContext();
  if (localAudio.state === "suspended") localAudio.resume();
}
function playSound(id, leaving) {
  if (!$("chk-sound").checked) return;
  unlockAudio();
  Sounds.play(localAudio, localAudio.destination, id, leaving);
  if (meeting) Sounds.play(meeting.ac, meeting.ac.destination, id, leaving);
}
function beep() {
  if (!$("chk-sound").checked) return;
  unlockAudio();
  const o = localAudio.createOscillator(), g = localAudio.createGain();
  g.gain.value = 0.12; o.frequency.value = 880; o.connect(g); g.connect(localAudio.destination);
  o.start(); o.stop(localAudio.currentTime + 0.18);
}

/*
 * A câmera virtual do OBS só leva imagem. Para os outros ouvirem os efeitos, o app
 * mistura o seu microfone com os sons e toca tudo em um cabo de áudio virtual;
 * no Meet, esse cabo é escolhido como microfone.
 */
$("btn-meeting-audio").addEventListener("click", async () => {
  const select = $("sel-output"), note = $("audio-status");
  if (!("setSinkId" in AudioContext.prototype)) {
    note.textContent = "Este navegador não deixa escolher a saída de som. Use Chrome ou Edge no computador."; return;
  }
  try {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true });   // libera os nomes dos aparelhos
    probe.getTracks().forEach((t) => t.stop());
    const devices = await navigator.mediaDevices.enumerateDevices();
    const fill = (el, kind, first) => el.replaceChildren(new Option(first, ""),
      ...devices.filter((d) => d.kind === kind && d.deviceId !== "default" && d.deviceId !== "communications").map((d) => new Option(d.label || d.deviceId, d.deviceId)));
    fill(select, "audiooutput", "Desligado");
    fill($("sel-mic"), "audioinput", "Microfone padrão");
    $("audio-route").hidden = false;
    note.textContent = "Escolha o seu microfone e o cabo virtual (por exemplo, CABLE Input ou BlackHole).";
  } catch (err) {
    note.textContent = "Não consegui acessar o microfone (" + err.name + ").";
  }
});

async function routeMeetingAudio() {
  const sink = $("sel-output").value, mic = $("sel-mic").value, note = $("audio-status");
  if (meeting) {
    meeting.stream.getTracks().forEach((t) => t.stop());
    await meeting.ac.close();
    meeting = null;
  }
  if (!sink) { note.textContent = "Envio de som para a reunião desligado."; return; }
  let ac = null, stream = null;
  try {
    ac = new AudioContext();
    await ac.setSinkId(sink);
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { ...(mic ? { deviceId: { exact: mic } } : {}), echoCancellation: true, noiseSuppression: true } });
    ac.createMediaStreamSource(stream).connect(ac.destination);
    await ac.resume();
    meeting = { ac, stream };
    note.textContent = "Enviando sua voz e os efeitos para esse cabo. No Meet, escolha a saída do cabo como microfone. Use fones para não dar eco.";
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop());
    ac?.close();
    note.textContent = "Não consegui usar essa saída (" + err.name + ").";
  }
}
$("sel-output").addEventListener("change", routeMeetingAudio);
$("sel-mic").addEventListener("change", routeMeetingAudio);

/* ---------------- controles ---------------- */

for (const e of CATALOG) {
  const card = document.createElement("article");
  card.className = "card"; card.dataset.id = e.id;
  const button = document.createElement("button");
  button.disabled = true;
  button.textContent = `${e.icon} ${e.name}`;
  button.addEventListener("click", () => trigger(e.id));
  const key = document.createElement("kbd"); key.textContent = e.key;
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
}

$("btn-fullscreen").addEventListener("click", toggleFullscreen);
$("btn-hide").addEventListener("click", () => document.body.classList.toggle("ui-hidden"));

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else $("stage-wrap").requestFullscreen?.();
}

window.addEventListener("keydown", (ev) => {
  if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.matches("select, input[type=range]")) return;
  const k = ev.key.toLowerCase();
  const e = CATALOG.find((x) => x.key === k || x.alt === k);
  if (e) trigger(e.id);
  else if (k === "b") startBackgroundCapture();
  else if (k === "f") toggleFullscreen();
  else if (k === "h") document.body.classList.toggle("ui-hidden");
  else if (k === "escape") document.body.classList.remove("ui-hidden");
});
