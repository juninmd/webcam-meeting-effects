"use strict";
/*
 * Efeitos Webcam Reunião
 * ----------------------
 * Reproduz, no navegador, os dois efeitos dos reels de referência:
 *  1) "Karasu Bunshin no Meeting" — a pessoa junta as mãos e se dissolve
 *     numa nuvem de corvos/penas pretas que voam para fora do quadro,
 *     deixando a cadeira vazia; o efeito reverso traz a pessoa de volta.
 *  2) "Meetingport" — a pessoa toca a testa (pose de teleporte) e some
 *     instantaneamente do quadro, deixando a sala vazia; repetir o gesto
 *     (aqui: a tecla) traz a pessoa de volta.
 *
 * Como funciona sem IA pesada:
 *  - Você captura uma foto do fundo vazio ("plate").
 *  - Cada quadro da webcam é comparado com o fundo (subtração de fundo):
 *    o que mudou é "você". Isso gera uma máscara da pessoa.
 *  - Ao sair, desenhamos o fundo vazio + partículas (corvos) ou um flash
 *    de teleporte, enquanto a sua imagem se dissolve.
 *  - Ao voltar, o processo inverte.
 * Câmera fixa e luz estável = máscara limpa. Veja o README.
 */

const W = 1280, H = 720;          // palco
const MW = 320, MH = 180;         // resolução da máscara (performance)
const stage = document.getElementById("stage");
const ctx = stage.getContext("2d");
const video = document.getElementById("cam");
const statusEl = document.getElementById("status");
const captionEl = document.getElementById("caption");

const frameCanvas = mkCanvas(W, H);       // quadro atual (espelhado)
const bgCanvas = mkCanvas(W, H);          // fundo vazio capturado
const personCanvas = mkCanvas(W, H);      // só a pessoa (recortada)
const maskCanvas = mkCanvas(MW, MH);      // máscara em baixa resolução
const smallCanvas = mkCanvas(MW, MH);     // quadro reduzido p/ comparar
const smallBgCanvas = mkCanvas(MW, MH);   // fundo reduzido

function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function setStatus(t) { statusEl.textContent = t; }
function setCaption(t) { captionEl.textContent = t || ""; }

let mode = "idle";            // idle | camera | demo
let hasBackground = false;
let state = "visible";        // visible | vanishing | hidden | appearing
let effect = null;            // "crows" | "teleport"
let animStart = 0;
let particles = [];
let demoT = 0;

const DUR = { crows: 1900, teleport: 650 };

/* ---------------- câmera / demonstração ---------------- */

document.getElementById("btn-camera").addEventListener("click", async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    mode = "camera";
    enableEffectButtons();
    setStatus("Webcam ligada. Saia do quadro e clique em “Capturar fundo vazio” (B). Depois volte e aperte C ou T.");
  } catch (err) {
    setStatus("Não consegui acessar a webcam (" + err.name + "). Verifique a permissão do navegador — ou use o modo demonstração.");
  }
});

document.getElementById("btn-demo").addEventListener("click", () => {
  mode = "demo";
  captureBackground(); // no demo, o fundo é a sala desenhada sem a pessoa
  enableEffectButtons();
  setStatus("Modo demonstração: uma silhueta faz o papel da pessoa. Aperte C (corvos) ou T (teleporte).");
});

function enableEffectButtons() {
  for (const id of ["btn-background", "btn-crows", "btn-teleport"]) {
    document.getElementById(id).disabled = false;
  }
}

/* ---------------- fundo vazio ---------------- */

function captureBackground() {
  drawCurrentFrame(bgCanvas.getContext("2d"), /*person=*/false);
  const s = smallBgCanvas.getContext("2d");
  s.drawImage(bgCanvas, 0, 0, MW, MH);
  hasBackground = true;
  setStatus("Fundo vazio capturado ✔ Agora sente-se no quadro e aperte C (corvos) ou T (teleporte) para sair; aperte de novo para voltar.");
}
document.getElementById("btn-background").addEventListener("click", captureBackground);

/* Desenha o quadro atual espelhado (como num espelho, igual aos reels). */
function drawCurrentFrame(c, withPerson = true) {
  if (mode === "camera" && video.readyState >= 2) {
    c.save(); c.translate(W, 0); c.scale(-1, 1); // espelho, como nos reels
    c.drawImage(video, 0, 0, W, H);
    c.restore();
  } else {
    drawDemoScene(c, withPerson);
  }
}

/* Sala + silhueta desenhadas, só para demonstrar sem câmera. */
function drawDemoScene(c, withPerson) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#2b3550"); g.addColorStop(1, "#141a29");
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = "#3d4a6b"; c.fillRect(90, 90, 300, 210);          // pôster
  c.fillStyle = "#ffb020"; c.font = "bold 44px system-ui"; c.fillText("REUNIÃO", 130, 210);
  c.fillStyle = "#222a3d"; c.fillRect(0, 560, W, 160);            // chão/mesa
  c.fillStyle = "#10141f"; c.fillRect(540, 430, 200, 290);        // cadeira
  if (!withPerson) return;
  const bob = Math.sin(demoT / 600) * 6;
  c.fillStyle = "#5b3df0";
  c.beginPath(); c.arc(640, 300 + bob, 78, 0, Math.PI * 2); c.fill();        // cabeça
  c.beginPath(); c.ellipse(640, 540 + bob, 150, 150, 0, Math.PI, 0); c.fill(); // ombros
  c.fillStyle = "#e8c39e";
  c.beginPath(); c.arc(640, 310 + bob, 58, 0, Math.PI * 2); c.fill();        // rosto
  c.fillStyle = "#0d0d12"; c.fillRect(582, 238 + bob, 116, 34);              // cabelo
  // mãos juntas no peito (pose do reel dos corvos)
  c.fillStyle = "#e8c39e";
  c.beginPath(); c.ellipse(640, 500 + bob, 26, 52, 0, 0, Math.PI * 2); c.fill();
}

/* ---------------- máscara da pessoa (subtração de fundo) ---------------- */

function computePerson() {
  drawCurrentFrame(frameCanvas.getContext("2d"));
  if (!hasBackground) {
    // Sem fundo capturado: a "pessoa" é o quadro inteiro e o fundo é ele mesmo.
    personCanvas.getContext("2d").drawImage(frameCanvas, 0, 0);
    bgCanvas.getContext("2d").drawImage(frameCanvas, 0, 0);
    return;
  }
  const sc = smallCanvas.getContext("2d", { willReadFrequently: true });
  sc.drawImage(frameCanvas, 0, 0, MW, MH);
  const cur = sc.getImageData(0, 0, MW, MH);
  const bg = smallBgCanvas.getContext("2d", { willReadFrequently: true })
    .getImageData(0, 0, MW, MH);
  const threshold = Number(document.getElementById("rng-threshold").value);
  const mask = new ImageData(MW, MH);
  for (let i = 0; i < cur.data.length; i += 4) {
    const d = Math.abs(cur.data[i] - bg.data[i])
            + Math.abs(cur.data[i + 1] - bg.data[i + 1])
            + Math.abs(cur.data[i + 2] - bg.data[i + 2]);
    const a = d > threshold * 3 ? 255 : 0;
    mask.data[i] = mask.data[i + 1] = mask.data[i + 2] = 255;
    mask.data[i + 3] = a;
  }
  maskCanvas.getContext("2d").putImageData(mask, 0, 0);
  const pc = personCanvas.getContext("2d");
  pc.clearRect(0, 0, W, H);
  pc.drawImage(frameCanvas, 0, 0);
  pc.globalCompositeOperation = "destination-in";
  pc.imageSmoothingEnabled = true;
  pc.drawImage(maskCanvas, 0, 0, W, H);   // upscale suave = borda macia
  pc.globalCompositeOperation = "source-over";
}

/* Pontos da pessoa para nascerem os corvos. */
function samplePersonPoints(n) {
  const pts = [];
  if (!hasBackground) {
    for (let i = 0; i < n; i++) pts.push({ x: 340 + Math.random() * 600, y: 120 + Math.random() * 520 });
    return pts;
  }
  const data = maskCanvas.getContext("2d", { willReadFrequently: true })
    .getImageData(0, 0, MW, MH).data;
  let guard = 0;
  while (pts.length < n && guard++ < n * 60) {
    const x = (Math.random() * MW) | 0, y = (Math.random() * MH) | 0;
    if (data[(y * MW + x) * 4 + 3] > 0) pts.push({ x: x * W / MW, y: y * H / MH });
  }
  if (!pts.length) pts.push({ x: W / 2, y: H / 2 });
  return pts;
}

/* ---------------- efeitos ---------------- */

function trigger(kind) {
  if (mode === "idle" || state === "vanishing" || state === "appearing") return;
  effect = kind;
  computePerson();
  if (kind === "crows") spawnCrows(state === "visible");
  state = state === "visible" ? "vanishing" : "appearing";
  animStart = performance.now();
  setCaption(kind === "crows"
    ? (state === "vanishing" ? "🐦‍⬛ Karasu Bunshin no Meeting" : "🐦‍⬛ …voltei")
    : (state === "vanishing" ? "⚡ Meetingport!" : "⚡ …voltei"));
  playSound(kind, state === "vanishing");
  setTimeout(() => setCaption(""), DUR[kind] + 400);
}

function spawnCrows(leaving) {
  particles = samplePersonPoints(90).map((p) => ({
    x: p.x, y: p.y,
    vx: (Math.random() - 0.5) * 5 + (Math.random() < 0.5 ? -2.4 : 2.4),
    vy: -1.5 - Math.random() * 3.2,
    size: 22 + Math.random() * 38,
    phase: Math.random() * Math.PI * 2,
    delay: Math.random() * 0.45,
    leaving,
  }));
}

function drawCrow(c, x, y, size, flap) {
  // Corvo estilizado: corpo + duas asas batendo. Sem imagens externas.
  c.save(); c.translate(x, y);
  c.fillStyle = "#0a0a0f";
  const w = Math.sin(flap) * size * 0.55;
  c.beginPath(); // asa esquerda
  c.moveTo(0, 0); c.quadraticCurveTo(-size, -size * 0.4 - w, -size * 1.5, -w);
  c.quadraticCurveTo(-size * 0.6, size * 0.25, 0, size * 0.2); c.fill();
  c.beginPath(); // asa direita
  c.moveTo(0, 0); c.quadraticCurveTo(size, -size * 0.4 - w, size * 1.5, -w);
  c.quadraticCurveTo(size * 0.6, size * 0.25, 0, size * 0.2); c.fill();
  c.beginPath(); c.ellipse(0, size * 0.12, size * 0.34, size * 0.52, 0, 0, Math.PI * 2); c.fill(); // corpo
  c.beginPath(); c.arc(0, -size * 0.42, size * 0.24, 0, Math.PI * 2); c.fill();                    // cabeça
  c.beginPath(); // bico
  c.moveTo(size * 0.18, -size * 0.46); c.lineTo(size * 0.52, -size * 0.36); c.lineTo(size * 0.18, -size * 0.3); c.fill();
  c.restore();
}

function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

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

  computePerson();

  if (state === "visible") { ctx.drawImage(frameCanvas, 0, 0); return; }
  if (state === "hidden") { ctx.drawImage(bgCanvas, 0, 0); return; }

  const t = Math.min(1, (now - animStart) / DUR[effect]);
  const e = easeInOut(t);
  const leaving = state === "vanishing";
  const personAlpha = leaving ? 1 - e : e;

  ctx.drawImage(bgCanvas, 0, 0); // sala vazia por baixo

  if (effect === "teleport") {
    // Flash + anéis + linhas de velocidade; a pessoa some de uma vez,
    // como no reel (pose na testa -> quadro vazio).
    ctx.save();
    ctx.globalAlpha = personAlpha;
    const scale = leaving ? 1 - e * 0.12 : 0.88 + e * 0.12;
    ctx.translate(W / 2, H / 2); ctx.scale(scale, scale); ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(personCanvas, 0, 0);
    ctx.restore();
    const flash = Math.sin(t * Math.PI);
    ctx.fillStyle = `rgba(190,220,255,${0.55 * flash})`;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = `rgba(140,200,255,${0.9 * flash})`;
    for (let i = 0; i < 3; i++) {
      ctx.lineWidth = 5 - i;
      ctx.beginPath();
      ctx.ellipse(W / 2, H / 2, 120 + e * 520 + i * 46, 90 + e * 330 + i * 34, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(255,255,255,${0.7 * flash})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const r1 = 150 + e * 260, r2 = r1 + 90 + flash * 160;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1 * 0.72);
      ctx.lineTo(W / 2 + Math.cos(a) * r2, H / 2 + Math.sin(a) * r2 * 0.72);
      ctx.stroke();
    }
  } else { // crows
    ctx.save();
    ctx.globalAlpha = Math.max(0, personAlpha * 1.15 - 0.15);
    ctx.drawImage(personCanvas, 0, 0);
    ctx.restore();
    for (const p of particles) {
      const lt = Math.max(0, Math.min(1, (t - p.delay) / (1 - p.delay || 1)));
      if (lt <= 0) continue;
      const dir = p.leaving ? lt : 1 - lt;
      const x = p.x + p.vx * dir * 130 + Math.sin(now / 160 + p.phase) * 16;
      const y = p.y + p.vy * dir * 130 - dir * dir * 190;
      ctx.save();
      ctx.globalAlpha = p.leaving ? Math.min(1, lt * 3) * (1 - Math.max(0, lt - 0.72) / 0.28)
                                  : Math.min(1, lt * 3);
      drawCrow(ctx, x, y, p.size * (0.6 + dir * 0.7), now / 55 + p.phase);
      ctx.restore();
    }
    // penas caindo
    ctx.fillStyle = "rgba(10,10,15,0.85)";
    for (let i = 0; i < 22; i++) {
      const fx = (i * 173 + now / 14) % W;
      const fy = (i * 97 + now / 9) % H;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(now / 500 + i);
      ctx.beginPath(); ctx.ellipse(0, 0, 4, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }

  if (t >= 1) {
    state = leaving ? "hidden" : "visible";
    setStatus(leaving
      ? "Você saiu. A cadeira está vazia — aperte C ou T para voltar com estilo."
      : "Você voltou. Aperte C ou T para sair de novo.");
  }
}
requestAnimationFrame(render);

/* ---------------- som (sintetizado, sem arquivos) ---------------- */

let audioCtx = null;
function playSound(kind, leaving) {
  if (!document.getElementById("chk-sound").checked) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    if (kind === "teleport") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(leaving ? 1400 : 300, t0);
      osc.frequency.exponentialRampToValueAtTime(leaving ? 240 : 1600, t0 + 0.45);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(leaving ? 620 : 380, t0);
      osc.frequency.exponentialRampToValueAtTime(leaving ? 180 : 720, t0 + 1.1);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === "teleport" ? 0.5 : 1.25));
    osc.start(t0); osc.stop(t0 + 1.3);
  } catch (_) { /* som é opcional */ }
}

/* ---------------- controles ---------------- */

document.getElementById("btn-crows").addEventListener("click", () => trigger("crows"));
document.getElementById("btn-teleport").addEventListener("click", () => trigger("teleport"));
document.getElementById("btn-fullscreen").addEventListener("click", toggleFullscreen);
document.getElementById("btn-hide").addEventListener("click", () => document.body.classList.toggle("ui-hidden"));

function toggleFullscreen() {
  const el = document.getElementById("stage-wrap");
  if (document.fullscreenElement) document.exitFullscreen();
  else el.requestFullscreen?.();
}

window.addEventListener("keydown", (ev) => {
  if (ev.target.matches("input, textarea")) return;
  const k = ev.key.toLowerCase();
  if (k === "c") trigger("crows");
  else if (k === "t") trigger("teleport");
  else if (k === "b" && mode !== "idle") captureBackground();
  else if (k === "f") toggleFullscreen();
  else if (k === "h") document.body.classList.toggle("ui-hidden");
  else if (k === "escape") document.body.classList.remove("ui-hidden");
});
