/*
 * Roda dentro da página do Google Meet, na janela aberta pelo app (Windows e macOS).
 * Quando o Meet pede câmera e microfone, recebe a imagem com efeitos e a voz com os sons,
 * por uma conexão WebRTC que não sai do computador. Assim não é preciso instalar driver nenhum.
 *
 * O texto desta função é enviado para a outra janela: ela não pode usar nada de fora do próprio corpo.
 */
export function meetPage() {
  const w = window as unknown as { __meetingEffects?: boolean; __TAURI_INTERNALS__: { invoke<T>(cmd: string, args: unknown): Promise<T> } };
  if (location.hostname !== "meet.google.com" || w.__meetingEffects || !navigator.mediaDevices) return;
  w.__meetingEffects = true;

  type Kind = "video" | "audio";
  const DEVICES = {
    video: { kind: "videoinput", deviceId: "meeting-effects-camera", groupId: "meeting-effects", label: "Meeting Effects Camera" },
    audio: { kind: "audioinput", deviceId: "meeting-effects-mic", groupId: "meeting-effects", label: "Meeting Effects Mic" },
  } as const;
  const media = navigator.mediaDevices;
  const define = (o: object, props: Record<string, unknown>) => {
    for (const [k, value] of Object.entries(props)) Object.defineProperty(o, k, { value, configurable: true, writable: true });
    return o;
  };

  interface Session { pc: RTCPeerConnection; tracks: Record<Kind, MediaStreamTrack>; keep: HTMLMediaElement }
  let live: Session | null = null;
  let opening: Promise<Session> | null = null;
  const given = new Set<MediaStreamTrack>();

  function drop(pc: RTCPeerConnection) {
    pc.close();
    if (live?.pc !== pc) return;
    live = null;
    // Avisa o Meet, que então pede a câmera de novo.
    for (const t of given) if (t.readyState === "live") { t.stop(); t.dispatchEvent(new Event("ended")); }
    given.clear();
  }

  async function connect(): Promise<Session> {
    const pc = new RTCPeerConnection();
    try {
      const tracks = {} as Record<Kind, MediaStreamTrack>;
      pc.ontrack = (e) => { tracks[e.track.kind as Kind] = e.track; };
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.addTransceiver("audio", { direction: "recvonly" });
      await pc.setLocalDescription();
      await new Promise<void>((ok) => {
        if (pc.iceGatheringState === "complete") return ok();
        pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") ok(); });
        setTimeout(ok, 3000);
      });
      const answer = await w.__TAURI_INTERNALS__.invoke<string>("meet_connect", { offer: pc.localDescription!.sdp });
      const connected = new Promise<void>((ok, fail) => {
        const timer = setTimeout(() => fail(new Error("tempo esgotado")), 15000);
        pc.addEventListener("connectionstatechange", () => {
          if (pc.connectionState === "connected") { clearTimeout(timer); ok(); }
          if (pc.connectionState === "failed") { clearTimeout(timer); fail(new Error("sem conexão com o app")); drop(pc); }
        });
      });
      await pc.setRemoteDescription({ type: "answer", sdp: answer });
      await connected;
      // O Chromium só entrega o som recebido enquanto algum elemento o toca, mesmo mudo.
      const keep = new Audio();
      keep.muted = true;
      keep.srcObject = new MediaStream([tracks.audio]);
      keep.play().catch(() => { /* o Meet recebe a faixa mesmo assim */ });
      return (live = { pc, tracks, keep });
    } catch (err) { pc.close(); throw err; }
  }

  /* Cada pedido do Meet recebe uma cópia, que se apresenta como uma câmera ou um microfone comum. */
  function dress(track: MediaStreamTrack, kind: Kind): MediaStreamTrack {
    const { deviceId, groupId, label } = DEVICES[kind];
    const settings = kind === "video" ? { width: 1280, height: 720, frameRate: 30, aspectRatio: 16 / 9 }
      : { sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    let constraints: MediaTrackConstraints = {};
    const clone = track.clone.bind(track);
    given.add(track);
    return define(track, {
      label,
      getSettings: () => ({ ...settings, deviceId, groupId }),
      getCapabilities: () => ({ deviceId, groupId }),
      getConstraints: () => constraints,
      applyConstraints: async (c: MediaTrackConstraints = {}) => { constraints = c; },
      clone: () => dress(clone(), kind),
    }) as MediaStreamTrack;
  }

  const getUserMedia = async (constraints: MediaStreamConstraints = {}) => {
    if (!constraints.video && !constraints.audio) throw new TypeError("peça vídeo ou áudio");
    if (!live) opening ??= connect().finally(() => { opening = null; });
    const session = await (opening ?? Promise.resolve(live!)).catch((err) => {
      console.error("Meeting Effects:", err);
      throw new DOMException("O Meeting Effects não respondeu", "NotReadableError");
    });
    const kinds = (["audio", "video"] as const).filter((k) => constraints[k]);
    return new MediaStream(kinds.map((k) => dress(session.tracks[k].clone(), k)));
  };

  const enumerate = media.enumerateDevices.bind(media);
  define(media, {
    getUserMedia,
    enumerateDevices: async () => {
      const speakers = (await enumerate()).filter((d) => d.kind === "audiooutput");
      const ours = Object.values(DEVICES).map((d) => define(Object.create(MediaDeviceInfo.prototype), { ...d, toJSON: () => ({ ...d }) }));
      return [...ours, ...speakers];
    },
  });
  if (navigator.permissions) {
    const query = navigator.permissions.query.bind(navigator.permissions);
    define(navigator.permissions, {
      query: (d: { name: string }) => d.name === "camera" || d.name === "microphone"
        ? Promise.resolve(define(new EventTarget(), { name: d.name, state: "granted", onchange: null }))
        : query(d as PermissionDescriptor),
    });
  }
}

/* Aceita o link inteiro, só o código (abc-defg-hij) ou nada, que abre a página inicial do Meet. */
export function meetLink(text: string): string | null {
  const t = text.trim();
  if (!t) return "https://meet.google.com/";
  if (/^[a-z]{3}-?[a-z]{4}-?[a-z]{3}$/i.test(t)) return "https://meet.google.com/" + t.toLowerCase();
  try {
    const url = new URL(/^https?:/i.test(t) ? t : "https://" + t);
    url.protocol = "https:";
    return url.hostname === "meet.google.com" && !url.port ? url.href : null;
  } catch { return null; }
}
