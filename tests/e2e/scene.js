// Webcam simulada: uma sala com uma lâmpada que pisca, uma pessoa que entra e mostra a palma da mão.
// Roda dentro do navegador. Ciclo de 30 s, toda desenhada aqui.
const CYCLE = 30;
const PERSON = [8, 30], PALM = [[13, 17], [22, 26]];

function drawPalm(x, cx, cy, s) {
  const skin = x.createLinearGradient(cx - s, cy, cx + s, cy);
  skin.addColorStop(0, "#d9a07c"); skin.addColorStop(0.5, "#ecbd9b"); skin.addColorStop(1, "#c98d69");
  x.lineCap = "round"; x.lineJoin = "round";
  const limb = (pts, w, color) => { x.strokeStyle = color; x.lineWidth = w * s; x.beginPath(); pts.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](cx + a * s, cy + b * s)); x.stroke(); };
  const shapes = [
    [[[0, 0.9], [0.02, 1.9]], 0.62],
    [[[-0.36, -0.35], [-0.47, -0.85], [-0.52, -1.22]], 0.23],
    [[[-0.13, -0.45], [-0.17, -1.05], [-0.18, -1.5]], 0.25],
    [[[0.12, -0.45], [0.14, -1.1], [0.15, -1.6]], 0.26],
    [[[0.36, -0.38], [0.44, -0.95], [0.48, -1.4]], 0.25],
    [[[0.3, 0.45], [0.68, 0.1], [0.9, -0.28]], 0.28],
  ];
  for (const [pts, w] of shapes) limb(pts, w + 0.035, "#8d5a3e");
  x.fillStyle = "#8d5a3e"; x.beginPath(); x.roundRect(cx - 0.52 * s, cy - 0.57 * s, 1.04 * s, 1.5 * s, 0.36 * s); x.fill();
  for (const [pts, w] of shapes) limb(pts, w, skin);
  x.fillStyle = skin; x.beginPath(); x.roundRect(cx - 0.5 * s, cy - 0.55 * s, s, 1.45 * s, 0.34 * s); x.fill();
  x.strokeStyle = "rgba(130,75,50,.55)"; x.lineWidth = 0.03 * s;                      // linhas da palma e das juntas
  x.beginPath(); x.moveTo(cx + 0.45 * s, cy - 0.12 * s); x.quadraticCurveTo(cx, cy - 0.05 * s, cx - 0.4 * s, cy - 0.28 * s); x.stroke();
  x.beginPath(); x.moveTo(cx + 0.45 * s, cy + 0.02 * s); x.quadraticCurveTo(cx, cy + 0.12 * s, cx - 0.38 * s, cy + 0.32 * s); x.stroke();
  x.beginPath(); x.moveTo(cx + 0.38 * s, cy + 0.05 * s); x.quadraticCurveTo(cx - 0.05 * s, cy + 0.25 * s, cx + 0.05 * s, cy + 0.8 * s); x.stroke();
  for (const [pts, w] of shapes.slice(1)) for (const k of [0.36, 0.7]) {
    const [a, b] = pts[0], [c, d] = pts[2], jx = cx + (a + (c - a) * k) * s, jy = cy + (b + (d - b) * k) * s;
    x.beginPath(); x.moveTo(jx - w * 0.33 * s, jy); x.lineTo(jx + w * 0.33 * s, jy); x.stroke();
  }
}

function drawPerson(x) {
  x.save(); x.translate(640, 0);
  let s = x.createLinearGradient(-200, 480, 200, 720); s.addColorStop(0, "#d2452f"); s.addColorStop(1, "#a83220");
  x.fillStyle = s; x.beginPath(); x.moveTo(-230, 720); x.bezierCurveTo(-230, 520, -120, 490, -60, 470); x.lineTo(60, 470); x.bezierCurveTo(120, 490, 230, 520, 230, 720); x.fill();
  x.fillStyle = "#b9805f"; x.fillRect(-42, 400, 84, 90);
  s = x.createRadialGradient(-20, 280, 20, 0, 300, 150); s.addColorStop(0, "#e3b28f"); s.addColorStop(1, "#b57c5a");
  x.fillStyle = s; x.beginPath(); x.ellipse(0, 310, 92, 122, 0, 0, 7); x.fill();
  x.fillStyle = "#2a1c15"; x.beginPath(); x.ellipse(0, 222, 100, 62, 0, Math.PI, 0); x.fill(); x.fillRect(-99, 220, 14, 70); x.fillRect(85, 220, 14, 70);
  for (const e of [-36, 36]) { x.fillStyle = "#fff"; x.beginPath(); x.ellipse(e, 295, 17, 9, 0, 0, 7); x.fill(); x.fillStyle = "#2a1a10"; x.beginPath(); x.arc(e, 295, 8, 0, 7); x.fill(); x.fillRect(e - 21, 270, 42, 7); }
  x.strokeStyle = "#94603f"; x.lineWidth = 6; x.beginPath(); x.moveTo(-4, 300); x.lineTo(-13, 345); x.lineTo(12, 347); x.stroke();
  x.fillStyle = "#9c4038"; x.beginPath(); x.ellipse(0, 380, 33, 10, 0, 0, 7); x.fill();
  x.restore();
}

function drawScene(x, t) {
  t %= CYCLE;
  const g = x.createLinearGradient(0, 0, 1280, 720); g.addColorStop(0, "#8fa3b5"); g.addColorStop(1, "#5f7284");
  x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
  x.fillStyle = Math.floor(t * 2) % 2 ? "#ffffff" : "#101010"; x.fillRect(1080, 60, 140, 140);   // lâmpada: só pisca se a imagem é ao vivo
  if (t >= PERSON[0] && t < PERSON[1]) drawPerson(x);
  if (PALM.some(([a, b]) => t >= a && t < b)) drawPalm(x, 310, 430, 92);
}
