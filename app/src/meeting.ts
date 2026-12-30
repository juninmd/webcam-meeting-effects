/*
 * Leva imagem e som para a reunião. Dois caminhos, nenhum depende de outro programa:
 *  - janela do Meet dentro do app (Windows e macOS): imagem, voz e sons, ver meet-page.ts;
 *  - câmera virtual (Windows e Linux) e microfone virtual (Linux), para usar em qualquer navegador.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { canvas, context } from "./effects.ts";
import type { GestureId } from "./gestures.ts";
import { meetPage } from "./meet-page.ts";
import { playSound, renderSound } from "./sounds.ts";

export const desktop = isTauri();
export const CAMERA_NAME = "Meeting Effects Camera";

export interface CameraStatus { os: "windows" | "linux" | "macos"; ready: boolean; connected: boolean; name: string; error: string }
export interface AudioStatus { ready: boolean; mic: string; error: string }

let camera: CameraStatus | null = null;
let sending = false;

export async function refreshCamera(): Promise<CameraStatus> {
  return (camera = await invoke<CameraStatus>("camera_status"));
}

export function sendFrame(stage: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  if (peer) {      // a tela do app é espelhada; os outros veem a orientação real
    const c = context(outgoing);
    c.setTransform(-1, 0, 0, 1, outgoing.width, 0);
    c.drawImage(stage, 0, 0);
  }
  // No Windows só vale a pena copiar o quadro quando alguém está vendo; no Linux, a câmera precisa de sinal constante.
  if (!camera?.ready || !camera.connected || sending) return;
  sending = true;
  const { data } = ctx.getImageData(0, 0, stage.width, stage.height);
  invoke("push_frame", new Uint8Array(data.buffer)).catch(console.error).finally(() => { sending = false; });
}

/* ---------- janela do Meet ---------- */

const outgoing = canvas(1280, 720);
let peer: RTCPeerConnection | null = null;
let audio: { ac: AudioContext; out: MediaStreamAudioDestinationNode } | null = null;
let voice: { stream: MediaStream; node: MediaStreamAudioSourceNode } | null = null;
let voiceTurn = 0;
let onMeet: (state: "connecting" | "connected" | "closed", voice: string) => void = () => {};

export function openMeeting(url: string) {
  audioGraph();    // criado no clique, para o navegador liberar o som
  return invoke("open_meeting", { url, script: `(${meetPage.toString()})()` });
}

function audioGraph() {
  if (!audio) { const ac = new AudioContext({ sampleRate: 48000 }); audio = { ac, out: ac.createMediaStreamDestination() }; }
  if (audio.ac.state !== "running") void audio.ac.resume();
  return audio;
}

function stopVoice() {
  voiceTurn++;
  voice?.node.disconnect();
  voice?.stream.getTracks().forEach((t) => t.stop());
  voice = null;
}

/* Liga o microfone real. Devolve o nome dele, ou vazio se não houver nenhum: os sons continuam. */
export async function startVoice(deviceId: string): Promise<string> {
  stopVoice();
  const turn = voiceTurn;
  const wanted = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  const open = (more: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: { ...wanted, ...more } });
  try {
    const stream = await (deviceId ? open({ deviceId: { exact: deviceId } }).catch(() => open({})) : open({}));
    if (turn !== voiceTurn) { stream.getTracks().forEach((t) => t.stop()); return ""; }   // outro pedido passou na frente
    const { ac, out } = audioGraph(), node = ac.createMediaStreamSource(stream);
    node.connect(out);
    voice = { stream, node };
    return stream.getAudioTracks()[0].label || "Microfone";
  } catch (err) { console.warn("microfone", err); return ""; }
}
export const voiceLive = () => voice?.stream.getAudioTracks()[0].readyState === "live";
export const meetingOpen = () => peer !== null;

function closePeer(pc = peer) {
  pc?.close();
  if (!pc || pc !== peer) return;
  peer = null;
  stopVoice();
  onMeet("closed", "");
}

async function answerMeet(offer: string, micId: string): Promise<string> {
  peer?.close();
  const pc = peer = new RTCPeerConnection();
  onMeet("connecting", "");
  const mic = await startVoice(micId);
  const { out } = audioGraph();
  await pc.setRemoteDescription({ type: "offer", sdp: offer });
  const image = outgoing.captureStream(30).getVideoTracks()[0];
  image.contentHint = "motion";
  const video = pc.addTrack(image);
  pc.addTrack(out.stream.getAudioTracks()[0]);
  pc.addEventListener("connectionstatechange", () => {
    if (pc !== peer) return;
    if (pc.connectionState === "connected") onMeet("connected", mic);
    if (pc.connectionState === "failed" || pc.connectionState === "closed") closePeer(pc);
  });
  await pc.setLocalDescription();
  // A conexão é local: dá para usar uma taxa alta e não perder nitidez.
  const p = video.getParameters();
  p.degradationPreference = "maintain-resolution";
  for (const e of p.encodings) e.maxBitrate = 8_000_000;
  await video.setParameters(p).catch(console.warn);
  if (pc.iceGatheringState !== "complete") await new Promise<void>((ok) => {
    pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") ok(); });
    setTimeout(ok, 3000);
  });
  return pc.localDescription!.sdp;
}

export async function serveMeet(micId: () => string, changed: typeof onMeet) {
  onMeet = changed;
  await listen<{ id: number; offer: string }>("meet-offer", async ({ payload: { id, offer } }) => {
    let answer = "";
    try { answer = await answerMeet(offer, micId()); } catch (err) { console.error(err); closePeer(); }
    await invoke("meet_answer", { id, answer });
  });
  await listen("meet-closed", () => closePeer());
}

/* ---------- som ---------- */

let native = false;
const samples = new Map<string, Promise<Float32Array>>();

/* Microfone virtual do Linux. */
export async function refreshAudio(): Promise<AudioStatus> {
  const status = await invoke<AudioStatus>("audio_start");
  native = status.ready;
  return status;
}

export async function playInMeeting(id: GestureId, leaving: boolean) {
  if (peer && audio) playSound(audio.ac, audio.out, id, leaving);
  if (!native) return;
  const key = id + leaving;
  if (!samples.has(key)) samples.set(key, renderSound(id, leaving));
  const pcm = await samples.get(key)!;
  await invoke("audio_play", new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}
