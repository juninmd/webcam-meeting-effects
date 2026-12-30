// Roda dentro da página do Meet: pede câmera e microfone como o Meet faz, manda por WebRTC a um
// segundo ponto (o papel de outro participante) e mede o que chega lá. Usada também por selftest.rs.
export async function meetProbe(seconds) {
  const media = navigator.mediaDevices;
  const devices = (await media.enumerateDevices()).map((d) => `${d.kind}: ${d.label}`);
  const stream = await media.getUserMedia({ audio: { deviceId: { exact: "meeting-effects-mic" } }, video: { width: { ideal: 1280 } } });
  const a = new RTCPeerConnection(), b = new RTCPeerConnection();
  a.onicecandidate = (e) => b.addIceCandidate(e.candidate); b.onicecandidate = (e) => a.addIceCandidate(e.candidate);
  const direct = document.createElement("video");      // o que o Meet recebe do app, antes de mandar adiante
  direct.muted = true; direct.srcObject = new MediaStream(stream.getVideoTracks()); void direct.play();
  const got = new MediaStream();
  b.ontrack = (e) => got.addTrack(e.track);
  for (const t of stream.getTracks()) a.addTrack(t.clone(), stream);
  await a.setLocalDescription(); await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription(); await a.setRemoteDescription(b.localDescription);
  const v = document.createElement("video");
  v.muted = true; v.srcObject = got;
  await Promise.race([v.play(), new Promise((_, no) => setTimeout(() => no(new Error("o vídeo não chegou")), 20000))]);
  const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0;
  ac.createMediaStreamSource(got).connect(an);
  void ac.resume();
  const c = document.createElement("canvas"); c.width = 128; c.height = 72;
  const x = c.getContext("2d", { willReadFrequently: true }), bins = new Float32Array(an.frequencyBinCount), wave = new Float32Array(8192), hz = ac.sampleRate / 8192;
  const band = (from, to) => { let m = -200; for (let i = Math.ceil(from / hz); i * hz < to; i++) m = Math.max(m, bins[i]); return Math.round(m); };
  const samples = [], t0 = performance.now();
  while (performance.now() - t0 < seconds * 1000) {
    await new Promise((r) => setTimeout(r, 150));
    x.drawImage(v, 0, 0, 128, 72);
    const px = (i, j) => [...x.getImageData(i, j, 1, 1).data].slice(0, 3);
    const shirt = px(64, 62);
    an.getFloatFrequencyData(bins); an.getFloatTimeDomainData(wave);
    let level = 0;
    (await b.getStats()).forEach((s) => { if (s.type === "inbound-rtp" && s.kind === "audio") level = s.audioLevel ?? 0; });
    samples.push({ person: shirt[0] > 120 && shirt[0] > shirt[2] * 1.9, lamp: px(115, 13)[1] > 128, left: px(24, 20)[2], right: px(104, 20)[2], voice: band(250, 350), effect: band(1500, 7000), peak: wave.reduce((m, y) => Math.max(m, Math.abs(y)), 0), level });
  }
  const [t] = stream.getVideoTracks();
  return { url: location.href, title: document.title, text: document.body.innerText.slice(0, 600), devices, track: t.label, settings: t.getSettings(),
    size: `${direct.videoWidth}x${direct.videoHeight}`, forwarded: `${v.videoWidth}x${v.videoHeight}`, audio: ac.state, samples };
}
