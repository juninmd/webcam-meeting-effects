/*
 * Ponte com o lado nativo: manda a imagem para a câmera virtual e os sons para o
 * microfone virtual. No navegador comum (sem Tauri), nada disso existe.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { GestureId } from "./gestures.ts";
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

/* No Windows só vale a pena copiar o quadro quando alguém está vendo; nos outros, a câmera precisa de sinal constante. */
export function sendFrame(ctx: CanvasRenderingContext2D, w: number, h: number) {
  if (!camera?.ready || !camera.connected || sending) return;
  sending = true;
  const { data } = ctx.getImageData(0, 0, w, h);
  invoke("push_frame", new Uint8Array(data.buffer)).catch(console.error).finally(() => { sending = false; });
}

/* ---------- som ---------- */

const CABLE = /CABLE Input|VB-Audio/i, VIRTUAL_MIC = /CABLE Output|VB-Audio/i;
let web: { ac: AudioContext; stream: MediaStream; sink: string } | null = null;
let native = false;
const samples = new Map<string, Promise<Float32Array>>();

/* Windows: o próprio WebView2 toca no cabo virtual, com cancelamento de eco no microfone. */
async function startWebAudio(): Promise<AudioStatus> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cable = devices.find((d) => d.kind === "audiooutput" && CABLE.test(d.label));
  if (!cable) { stopWebAudio(); return { ready: false, mic: "", error: "no-cable" }; }
  if (web?.sink === cable.deviceId && web.stream.active) return { ready: true, mic: "CABLE Output", error: "" };
  stopWebAudio();
  const mic = devices.find((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications" && !VIRTUAL_MIC.test(d.label));
  const preferred = devices.find((d) => d.kind === "audioinput" && d.deviceId === "default" && !VIRTUAL_MIC.test(d.label)) ?? mic;
  if (!preferred) return { ready: false, mic: "", error: "no-mic" };
  const ac = new AudioContext();
  let stream: MediaStream | null = null;
  try {
    await (ac as AudioContext & { setSinkId(id: string): Promise<void> }).setSinkId(cable.deviceId);
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: { exact: preferred.deviceId }, echoCancellation: true, noiseSuppression: true } });
    ac.createMediaStreamSource(stream).connect(ac.destination);
    await ac.resume();
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop());
    void ac.close();
    throw err;
  }
  web = { ac, stream, sink: cable.deviceId };
  return { ready: true, mic: "CABLE Output", error: "" };
}
function stopWebAudio() {
  web?.stream.getTracks().forEach((t) => t.stop());
  void web?.ac.close();
  web = null;
}

export async function refreshAudio(): Promise<AudioStatus> {
  if (camera?.os === "windows") return startWebAudio();
  const status = await invoke<AudioStatus>("audio_start");
  native = status.ready;
  return status;
}

export async function playInMeeting(id: GestureId, leaving: boolean) {
  if (web) playSound(web.ac, web.ac.destination, id, leaving);
  if (!native) return;
  const key = id + leaving;
  if (!samples.has(key)) samples.set(key, renderSound(id, leaving));
  const pcm = await samples.get(key)!;
  await invoke("audio_play", new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}
