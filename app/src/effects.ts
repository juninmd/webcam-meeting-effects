/*
 * Os oito efeitos. Cada um é desenhado em função de `p`, a ausência da pessoa:
 * p = 0 é a pessoa inteira na cena, p = 1 é a cadeira vazia. Na volta, p corre
 * de 1 para 0, então a animação de retorno é a própria saída ao contrário.
 *
 * env: { ctx, W, H, p, now, leaving, frame, bg, person, mask, box, seed }
 *   frame  quadro atual    bg    sala vazia    person  pessoa recortada
 *   mask   máscara (canvas pequeno, alfa = pessoa)   box  caixa da pessoa
 */
import type { Box, GestureId, Point } from "./gestures.ts";

type Ctx = CanvasRenderingContext2D;
export interface Env {
  ctx: Ctx; W: number; H: number; p: number; now: number; leaving: boolean;
  frame: HTMLCanvasElement; bg: HTMLCanvasElement; person: HTMLCanvasElement; mask: HTMLCanvasElement;
  box: Box; seed: any;
}
/* start sorteia as partículas (voltam em env.seed); live: segue desenhando enquanto a pessoa está sumida. */
export interface Effect { dur: number; live?: boolean; start(env: Env): unknown; draw(env: Env): void }

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (v: number) => { const x = clamp(v); return x * x * (3 - 2 * x); };
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const bell = (v: number) => Math.sin(clamp(v) * Math.PI);
export const context = (c: HTMLCanvasElement, o?: CanvasRenderingContext2DSettings) => c.getContext("2d", o) as Ctx;
export function canvas(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

const scratch = canvas(1280, 720);
const GW = 64, GH = 36;
const grid = canvas(GW, GH);

/* Apaga a pessoa célula por célula: some onde order[i] < p. */
function drawEroded(env: Env, order: Float32Array) {
  const g = context(grid), img = g.createImageData(GW, GH);
  for (let i = 0; i < order.length; i++) img.data[i * 4 + 3] = 255 * clamp((order[i] - env.p) * 12 + 0.5);
  g.putImageData(img, 0, 0);
  const s = context(scratch);
  s.globalCompositeOperation = "copy";
  s.drawImage(env.person, 0, 0);
  s.globalCompositeOperation = "destination-in";
  s.drawImage(grid, 0, 0, env.W, env.H);
  s.globalCompositeOperation = "source-over";
  env.ctx.drawImage(scratch, 0, 0);
}
/* Ordem de sumiço dentro da caixa da pessoa; f recebe (u, v) de 0 a 1. */
function makeOrder(env: Env, f: (u: number, v: number) => number) {
  const { box, W, H } = env, order = new Float32Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const u = clamp(((x + 0.5) * W / GW - box.x) / box.w), v = clamp(((y + 0.5) * H / GH - box.y) / box.h);
    order[y * GW + x] = clamp(f(u, v), 0.05, 0.93);
  }
  return order;
}
const orderAt = (order: Float32Array, x: number, y: number, W: number, H: number) =>
  order[clamp((y / H * GH) | 0, 0, GH - 1) * GW + clamp((x / W * GW) | 0, 0, GW - 1)];

function samplePoints(env: Env, n: number) {
  const mw = env.mask.width, mh = env.mask.height;
  const data = context(env.mask, { willReadFrequently: true }).getImageData(0, 0, mw, mh).data;
  const pts: Point[] = [];
  for (let i = 0; i < n * 60 && pts.length < n; i++) {
    const x = (Math.random() * mw) | 0, y = (Math.random() * mh) | 0;
    if (data[(y * mw + x) * 4 + 3] > 128) pts.push({ x: x * env.W / mw, y: y * env.H / mh });
  }
  while (pts.length < n) pts.push({ x: env.box.x + Math.random() * env.box.w, y: env.box.y + Math.random() * env.box.h });
  return pts;
}

/* ---------- 1. Salto de luz ---------- */
const salto: Effect = {
  dur: 800,
  start() { return Array.from({ length: 34 }, () => ({ x: rand(-1, 1), y: Math.random(), v: rand(0.5, 1.5), w: rand(2, 5) })); },
  draw(env) {
    const { ctx, W, H, p, box, person, seed } = env, cx = box.x + box.w / 2;
    const bands = 48, bh = H / bands;
    for (let i = 0; i < bands; i++) {
      const v = clamp((i * bh - box.y) / box.h);
      const q = smooth((p * 1.5 - (1 - v) * 0.5));       // dos pés para a cabeça
      if (q >= 1) continue;
      const sx = 1 - q * 0.97;
      ctx.globalAlpha = 1 - q * q;
      ctx.drawImage(person, 0, i * bh, W, bh, cx - cx * sx, i * bh - q * 40, W * sx, bh + 1);
    }
    ctx.globalAlpha = 1;
    const f = bell(p), bw = 26 + 90 * f;
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createLinearGradient(cx - bw, 0, cx + bw, 0);
    g.addColorStop(0, "rgba(255,110,90,0)"); g.addColorStop(0.3, `rgba(255,110,90,${0.55 * f})`);
    g.addColorStop(0.5, `rgba(225,255,240,${f})`); g.addColorStop(0.7, `rgba(40,220,180,${0.55 * f})`);
    g.addColorStop(1, "rgba(40,220,180,0)");
    ctx.fillStyle = g; ctx.fillRect(cx - bw, 0, bw * 2, H);
    for (const s of seed) {
      const y = H - ((s.y + p * s.v) % 1) * H;
      ctx.fillStyle = `rgba(150,255,220,${0.8 * f})`;
      ctx.fillRect(cx + s.x * (40 + box.w * 0.5 * (1 - p)), y, s.w, 40 * s.v);
    }
    ctx.globalCompositeOperation = "source-over";
  },
};

/* ---------- 2. Revoada ---------- */
function drawBird(c: Ctx, x: number, y: number, size: number, flap: number, angle: number) {
  const lift = Math.sin(flap) * size * 0.75;
  c.save(); c.translate(x, y); c.rotate(angle);
  c.fillStyle = "#14131f";
  for (const s of [-1, 1]) {                       // asas com pontas recortadas
    c.beginPath(); c.moveTo(0, -size * 0.1);
    c.quadraticCurveTo(s * size * 0.7, -size * 0.25 - lift, s * size * 1.55, -lift * 0.9);
    c.lineTo(s * size * 1.2, size * 0.1 - lift * 0.6); c.lineTo(s * size * 1.05, -lift * 0.4 + size * 0.02);
    c.lineTo(s * size * 0.75, size * 0.24 - lift * 0.3); c.lineTo(0, size * 0.22); c.fill();
  }
  c.beginPath(); c.ellipse(0, 0, size * 0.2, size * 0.5, 0, 0, 7); c.fill();
  c.beginPath(); c.arc(0, -size * 0.5, size * 0.17, 0, 7); c.fill();
  c.beginPath(); c.moveTo(-size * 0.08, -size * 0.6); c.lineTo(0, -size * 0.88); c.lineTo(size * 0.08, -size * 0.6); c.fill();
  c.beginPath(); c.moveTo(-size * 0.12, size * 0.35); c.lineTo(-size * 0.22, size * 0.8); c.lineTo(size * 0.22, size * 0.8); c.lineTo(size * 0.12, size * 0.35); c.fill();
  c.strokeStyle = "rgba(110,120,190,.45)"; c.lineWidth = Math.max(1, size * 0.05);   // brilho azulado
  c.beginPath(); c.moveTo(-size * 1.2, -lift * 0.8); c.quadraticCurveTo(-size * 0.5, -size * 0.2 - lift * 0.6, 0, -size * 0.1);
  c.quadraticCurveTo(size * 0.5, -size * 0.2 - lift * 0.6, size * 1.2, -lift * 0.8); c.stroke();
  c.restore();
}
const revoada: Effect = {
  dur: 2300,
  start(env) {
    const order = makeOrder(env, (_u, v) => 0.08 + v * 0.35 + Math.random() * 0.22);
    const birds = samplePoints(env, 110).map((q) => {
      const dir = Math.random() < 0.5 ? -1 : 1;
      return { ...q, born: orderAt(order, q.x, q.y, env.W, env.H) - 0.04, dir, reach: rand(700, 1300),
        rise: rand(180, 760), curl: rand(40, 150), size: rand(16, 46), phase: rand(0, 7), beat: rand(38, 60) };
    });
    const feathers = samplePoints(env, 26).map((q) => ({ ...q, born: rand(0.15, 0.5), phase: rand(0, 7), len: rand(9, 17) }));
    return { order, birds, feathers };
  },
  draw(env) {
    const { ctx, p, now, seed } = env;
    drawEroded(env, seed.order);
    for (const b of seed.birds) {
      const k = clamp((p - b.born) / (1 - b.born));
      if (k <= 0 || k >= 1) continue;
      const go = k * k * 0.75 + k * 0.25;
      const x = b.x + b.dir * b.reach * go + Math.sin(k * 7 + b.phase) * b.curl * k;
      const y = b.y - b.rise * go + Math.cos(k * 6 + b.phase) * b.curl * 0.5 * k;
      ctx.globalAlpha = Math.min(1, k * 9);
      drawBird(ctx, x, y, b.size * (0.55 + k * 0.9), now / b.beat + b.phase, b.dir * (0.5 + 0.5 * k));
    }
    ctx.fillStyle = "#1b1a29";
    for (const f of seed.feathers) {
      const k = clamp((p - f.born) / (1 - f.born));
      if (k <= 0 || k >= 1) continue;
      ctx.save(); ctx.globalAlpha = bell(k);
      ctx.translate(f.x + Math.sin(k * 9 + f.phase) * 46, f.y + k * 260); ctx.rotate(Math.sin(k * 9 + f.phase));
      ctx.beginPath(); ctx.ellipse(0, 0, 3.5, f.len, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
  },
};

/* ---------- 3. Cortina de fumaça ---------- */
const puff = canvas(128, 128);
{
  const c = context(puff), g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(214,208,232,.95)"); g.addColorStop(0.55, "rgba(176,170,205,.5)"); g.addColorStop(1, "rgba(150,145,185,0)");
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
}
const fumaca: Effect = {
  dur: 1700,
  start(env) {
    return samplePoints(env, 95).map((q) => ({ ...q, r: rand(90, 210), dx: rand(-190, 190), dy: rand(-230, 30), late: rand(0, 0.18), spin: rand(-2, 2) }));
  },
  draw(env) {
    const { ctx, p, person, seed } = env;
    ctx.globalAlpha = 1 - smooth((p - 0.28) / 0.17);    // some atrás da fumaça já fechada
    ctx.drawImage(person, 0, 0);
    for (const s of seed) {
      const k = clamp((p - s.late) / (1 - s.late));
      const a = smooth(k / 0.2) * (1 - smooth((k - 0.45) / 0.55));
      if (a <= 0) continue;
      const r = s.r * (0.35 + 1.1 * Math.sqrt(k));
      ctx.save(); ctx.globalAlpha = a * 0.85;
      ctx.translate(s.x + s.dx * k, s.y + s.dy * k); ctx.rotate(s.spin * k); ctx.scale(1, 0.85);
      ctx.drawImage(puff, -r, -r, r * 2, r * 2); ctx.restore();
    }
    ctx.globalAlpha = 1;
  },
};

/* ---------- 4. Anel boreal (portal) ---------- */
const portal: Effect = {
  dur: 1900,
  start() { return Array.from({ length: 70 }, () => ({ a: rand(0, 7), v: rand(1.5, 4), r: rand(0.92, 1.18), s: rand(2, 5) })); },
  draw(env) {
    const { ctx, H, p, now, box, person, seed } = env;
    const cx = box.x + box.w / 2, cy = clamp(box.y + box.h * 0.45, 200, H - 200);
    const open = smooth(p / 0.3) * (1 - smooth((p - 0.8) / 0.2));
    const R = 250 * open, pull = smooth((p - 0.25) / 0.55);
    if (R > 2) {                                         // interior do anel
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, "rgba(12,8,40,.95)"); g.addColorStop(0.75, "rgba(28,20,88,.85)"); g.addColorStop(1, "rgba(60,240,170,.25)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    }
    if (pull < 1) {
      const s = 1 - pull;
      ctx.save(); ctx.globalAlpha = Math.min(1, s * 3);
      ctx.translate(cx, cy); ctx.rotate(pull * pull * 4); ctx.scale(s, s); ctx.translate(-cx, -cy);
      ctx.drawImage(person, 0, 0); ctx.restore();
    }
    if (R > 2) {
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
      const colors = ["#38f0a8", "#3aa8ff", "#e052d8"];
      for (let ring = 0; ring < 3; ring++) {
        ctx.strokeStyle = colors[ring]; ctx.lineWidth = 11 - ring * 2; ctx.globalAlpha = 0.75;
        ctx.beginPath();
        for (let i = 0; i <= 90; i++) {                 // borda ondulada como aurora
          const a = i / 90 * Math.PI * 2;
          const r = R * (1 + 0.05 * Math.sin(a * (5 + ring) + now / (170 + ring * 60) * (ring % 2 ? -1 : 1)));
          ctx[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        ctx.stroke();
      }
      ctx.fillStyle = "#baffea";
      for (const s of seed) {
        const a = s.a + now / 1000 * s.v;
        ctx.globalAlpha = 0.8 * open;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * R * s.r, cy + Math.sin(a) * R * s.r, s.s, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
  },
};

/* ---------- 5. Poeira ao vento ---------- */
const poeira: Effect = {
  dur: 2600,
  start(env) {
    const order = makeOrder(env, (u, v) => 0.06 + u * 0.4 + (1 - v) * 0.08 + Math.random() * 0.12);
    const small = canvas(256, 144), c = context(small, { willReadFrequently: true });
    c.drawImage(env.person, 0, 0, 256, 144);
    const d = c.getImageData(0, 0, 256, 144).data;
    const all: (Point & { color: string })[] = [];
    for (let y = 0; y < 144; y++) for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      if (d[i + 3] > 140) all.push({ x: x * 5, y: y * 5, color: `rgb(${d[i]},${d[i + 1]},${d[i + 2]})` });
    }
    const keep = Math.min(1, 5500 / (all.length || 1));
    const grains = all.filter(() => Math.random() < keep).map((g) => ({ ...g,
      born: orderAt(order, g.x, g.y, env.W, env.H) - 0.03, vx: rand(320, 1150), vy: rand(-330, 60), wave: rand(10, 55), phase: rand(0, 7), s: rand(3, 7) }));
    return { order, grains };
  },
  draw(env) {
    const { ctx, p, seed } = env;
    drawEroded(env, seed.order);
    for (const g of seed.grains) {
      const k = (p - g.born) / 0.5;
      if (k <= 0 || k >= 1) continue;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = g.color;
      const s = g.s * (1 - k * 0.6);
      ctx.fillRect(g.x + g.vx * k * k + Math.sin(k * 8 + g.phase) * g.wave * k, g.y + g.vy * k + Math.cos(k * 7 + g.phase) * g.wave * k, s, s);
    }
    ctx.globalAlpha = 1;
  },
};

/* ---------- 6. Sinal perdido ---------- */
const tiny = canvas(160, 90);
const sinal: Effect = {
  dur: 1300,
  start(env) { return { order: makeOrder(env, () => 0.3 + Math.random() * 0.62) }; },
  draw(env) {
    const { ctx, W, H, p, now, person, seed } = env;
    const cell = Math.round(4 + 40 * smooth(p * 1.3));   // blocos cada vez maiores
    const w = Math.max(16, Math.round(W / cell)), h = Math.max(9, Math.round(H / cell));
    tiny.width = w; tiny.height = h;
    context(tiny).drawImage(person, 0, 0, w, h);
    const s = context(scratch);
    s.globalCompositeOperation = "copy"; s.imageSmoothingEnabled = false;
    s.drawImage(p < 0.06 ? person : tiny, 0, 0, W, H);
    s.imageSmoothingEnabled = true; s.globalCompositeOperation = "destination-out"; s.fillStyle = "#000";
    const cw = W / GW, ch = H / GH;
    for (let i = 0; i < seed.order.length; i++) {
      if (seed.order[i] < p) s.fillRect((i % GW) * cw, Math.floor(i / GW) * ch, cw + 1, ch + 1);
    }
    s.globalCompositeOperation = "source-over";
    const tick = Math.floor(now / 70), jump = 90 * bell(p);
    for (let i = 0; i < 24; i++) {                       // faixas deslocadas
      const n = Math.sin((i + 1) * 91.7 + tick * 47.3) * 43758.5, r = n - Math.floor(n);
      const dx = r > 0.55 ? (r - 0.77) * 4 * jump : 0, y = i * H / 24;
      ctx.drawImage(scratch, 0, y, W, H / 24, dx, y, W, H / 24);
      if (r > 0.8) {
        ctx.fillStyle = r > 0.9 ? "rgba(255,190,40,.35)" : "rgba(60,120,255,.35)";
        ctx.fillRect(env.box.x + dx, y + r * 20, env.box.w * r * bell(p), 5);
      }
    }
  },
};

/* ---------- 7. Modo vidro ---------- */
const edge = canvas(1280, 720);
const vidro: Effect = {
  dur: 1100,
  live: true,              // o contorno acompanha a pessoa enquanto ela está invisível
  start() { return null; },
  draw(env) {
    const { ctx, W, H, p, now, bg, person, mask } = env;
    ctx.globalAlpha = 1 - smooth(p); ctx.drawImage(person, 0, 0); ctx.globalAlpha = 1;
    const s = context(scratch);                  // miolo: a sala um pouco deslocada
    s.globalCompositeOperation = "copy"; s.drawImage(mask, 0, 0, W, H);
    s.globalCompositeOperation = "source-in"; s.drawImage(bg, -14, -8, W + 28, H + 16);
    s.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.8 * smooth(p); ctx.drawImage(scratch, 0, 0);
    const e = context(edge);                     // borda: máscara dilatada menos a máscara
    e.globalCompositeOperation = "source-over"; e.clearRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      e.drawImage(mask, Math.cos(a) * 5, Math.sin(a) * 5, W, H);
    }
    e.globalCompositeOperation = "destination-out"; e.drawImage(mask, 0, 0, W, H);
    e.globalCompositeOperation = "source-in";
    const g = e.createLinearGradient(0, 0, W, H), k = (now / 2600) % 1;
    g.addColorStop(0, "#bfe9ff"); g.addColorStop(clamp(k, 0.01, 0.99), "#ffffff"); g.addColorStop(1, "#c9c2ff");
    e.fillStyle = g; e.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.25 * smooth(p) + 0.65 * bell(p); ctx.drawImage(edge, 0, 0);
    ctx.globalAlpha = 1;
  },
};

/* ---------- 8. Gelo quebrado ---------- */
const ice = canvas(1280, 720), frozen = canvas(1280, 720);
function paintIce() {
  const c = context(ice), W = 1280, H = 720;
  c.clearRect(0, 0, W, H);
  c.fillStyle = "rgba(196,228,240,.5)"; c.fillRect(0, 0, W, H);
  for (let i = 0; i < 150; i++) {                        // placas
    const x = rand(0, W), y = rand(0, H), r = rand(40, 170);
    c.fillStyle = `rgba(${rand(200, 255) | 0},${rand(235, 255) | 0},255,.10)`;
    c.beginPath();
    for (let k = 0; k < 6; k++) c.lineTo(x + Math.cos(k + i) * r * rand(0.5, 1), y + Math.sin(k + i) * r * rand(0.5, 1));
    c.fill();
  }
  c.lineCap = "round";
  const branch = (x: number, y: number, a: number, len: number, depth: number) => {              // cristais
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    c.lineWidth = depth; c.strokeStyle = "rgba(255,255,255,.55)";
    c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
    if (depth > 1) for (const d of [-0.7, 0, 0.7]) branch(x2, y2, a + d + rand(-0.15, 0.15), len * 0.66, depth - 1);
  };
  for (let i = 0; i < 26; i++) {
    const side = i % 4, x = side === 0 ? 0 : side === 1 ? W : rand(0, W), y = side === 2 ? 0 : side === 3 ? H : rand(0, H);
    branch(x, y, Math.atan2(H / 2 - y, W / 2 - x) + rand(-0.4, 0.4), rand(60, 120), 4);
  }
}
const gelo: Effect = {
  dur: 2600,
  start(env) {
    paintIce();
    const f = context(frozen);
    f.drawImage(env.frame, 0, 0); f.drawImage(ice, 0, 0);
    const cols = 11, rows = 7, pt: Point[] = [], shards: object[] = [];
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) {
      pt.push({ x: x / cols * env.W + (x % cols ? rand(-42, 42) : 0), y: y / rows * env.H + (y % rows ? rand(-36, 36) : 0) });
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const a = pt[y * (cols + 1) + x], b = pt[y * (cols + 1) + x + 1], c = pt[(y + 1) * (cols + 1) + x], d = pt[(y + 1) * (cols + 1) + x + 1];
      for (const tri of [[a, b, c], [b, d, c]]) {
        const m = { x: (tri[0].x + tri[1].x + tri[2].x) / 3, y: (tri[0].y + tri[1].y + tri[2].y) / 3 };
        shards.push({ tri, m, vx: (m.x - env.W / 2) * rand(0.3, 0.9), vy: rand(-260, -30), spin: rand(-3, 3), late: Math.hypot(m.x - env.W / 2, m.y - env.H / 2) / 734 * 0.25 });
      }
    }
    return { shards };
  },
  draw(env) {
    const { ctx, W, H, p, frame, seed } = env, BREAK = 0.48;
    if (p < BREAK) {
      ctx.drawImage(frame, 0, 0);
      const k = smooth(p / (BREAK * 0.85)), s = context(scratch);
      s.globalCompositeOperation = "copy"; s.drawImage(ice, 0, 0);
      const inner = 760 * (1 - k);                       // fecha das bordas para o centro
      const g = s.createRadialGradient(W / 2, H / 2, Math.max(0, inner - 150), W / 2, H / 2, inner + 60);
      g.addColorStop(0, `rgba(0,0,0,${smooth((k - 0.8) / 0.2)})`); g.addColorStop(1, "#000");
      s.globalCompositeOperation = "destination-in"; s.fillStyle = g; s.fillRect(0, 0, W, H);
      s.globalCompositeOperation = "source-over";
      ctx.drawImage(scratch, 0, 0);
      return;
    }
    const q = (p - BREAK) / (1 - BREAK);
    for (const s of seed.shards) {
      const k = clamp((q - 0.08 - s.late) / (0.92 - s.late));
      const x = s.vx * k, y = s.vy * k + 1500 * k * k;
      if (s.m.y + y > H + 160) continue;
      ctx.save(); ctx.translate(s.m.x + x, s.m.y + y); ctx.rotate(s.spin * k); ctx.translate(-s.m.x, -s.m.y);
      ctx.beginPath(); s.tri.forEach((v: Point, i: number) => ctx[i ? "lineTo" : "moveTo"](v.x, v.y)); ctx.closePath();
      ctx.save(); ctx.clip(); ctx.drawImage(frozen, 0, 0); ctx.restore();
      ctx.strokeStyle = "rgba(240,252,255,.8)"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
  },
};

export const EFFECTS: Record<GestureId, Effect> = { salto, revoada, fumaca, portal, poeira, sinal, vidro, gelo };
