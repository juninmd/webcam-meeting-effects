/*
 * Reconhecimento de gestos a partir dos pontos da mão (MediaPipe) e da caixa do rosto.
 * Lógica pura, sem DOM.
 *
 * Unidades: tudo é convertido para "alturas de quadro" (x * proporção, y), e as
 * distâncias são comparadas com o tamanho da mão ou do rosto. Assim funciona
 * perto ou longe da câmera.
 */
export interface Point { x: number; y: number }
export interface Box extends Point { w: number; h: number }
export interface RawHand { landmarks: Point[]; label: string }
export interface GestureInput { t: number; aspect: number; hands: RawHand[]; face: Box | null }
export type GestureId = "salto" | "revoada" | "fumaca" | "portal" | "poeira" | "sinal" | "vidro" | "gelo";
export interface GestureOutput { fired: GestureId | null; pose: GestureId | null; progress: number }
type Hand = ReturnType<typeof analyzeHand>;
type Timed = Point & { t: number };

const HOLD_MS: Partial<Record<GestureId, number>> = { salto: 450, revoada: 500, fumaca: 650, poeira: 300, sinal: 900, gelo: 550 };
const FLICKER_MS = 200;     // falhas curtas da detecção não zeram a contagem
const RELEASE_MS = 350;     // tempo sem gesto para aceitar o próximo
const FACE_MEMORY_MS = 1500; // a mão pode tapar o rosto por um instante

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function analyzeHand(hand: RawHand, aspect: number) {
  const p = hand.landmarks.map((l) => ({ x: l.x * aspect, y: l.y }));
  const wrist = p[0];
  const size = dist(wrist, p[9]) || 1e-6;
  // [dobra, ponta] do indicador, médio, anelar e mínimo
  const ratio = [[6, 8], [10, 12], [14, 16], [18, 20]]
    .map(([pip, tip]) => dist(p[tip], wrist) / (dist(p[pip], wrist) || 1e-6));
  const ext = ratio.map((r) => r > 1.12);
  const fold = ratio.map((r) => r < 1.05);
  const center = [0, 5, 9, 13, 17].reduce(
    (s, i) => ({ x: s.x + p[i].x / 5, y: s.y + p[i].y / 5 }), { x: 0, y: 0 });
  return {
    p, wrist, size, ext, fold, center, label: hand.label,
    up: wrist.y - p[9].y > size * 0.5,
    open: ext.every(Boolean),
    fist: fold.every(Boolean),
    facing: dist(p[5], p[17]) > size * 0.5,
    pointing: ext[0] && fold.slice(1).filter(Boolean).length >= 2,
  };
}

/* Voltas completas desenhadas pela ponta do indicador. */
function drewCircle(path: Timed[], size: number) {
  for (let s = 0; s < path.length - 8; s++) {
    const pts = path.slice(s);
    if (pts[pts.length - 1].t - pts[0].t < 450) break;
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const radii = pts.map((q) => dist(q, c));
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    if (mean < size * 0.55) continue;
    const dev = Math.sqrt(radii.reduce((a, r) => a + (r - mean) ** 2, 0) / radii.length);
    if (dev / mean > 0.35) continue;
    let turn = 0;
    for (let i = 1; i < pts.length; i++) {
      let d = Math.atan2(pts[i].y - c.y, pts[i].x - c.x) - Math.atan2(pts[i - 1].y - c.y, pts[i - 1].x - c.x);
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      turn += d;
    }
    if (Math.abs(turn) >= 2 * Math.PI * 0.9) return true;
  }
  return false;
}

export function createRecognizer() {
  let face: Box | null = null, faceAt = -Infinity;
  let pose: GestureId | null = null, poseSince = 0, poseSeen = 0;
  let locked = false, clearSince: number | null = null;
  let latch: (Timed & { size: number }) | null = null;           // mãos juntas viram "uma mão só" para o modelo
  let circle: Timed[] = [], swipe: { t: number; rx: number }[] = [], palms: Timed[] = [];
  let centers: { t: number; pts: Point[] }[] = [];
  let pairs: number[] = [];             // instantes em que duas mãos foram vistas

  function reset() {
    pose = null; latch = null;
    circle = []; swipe = []; palms = []; centers = [];
  }

  function isStill(t: number, hands: Hand[]) {
    const past = centers.filter((c) => t - c.t <= 450 && c.pts.length === hands.length);
    return past.every((c) => hands.every((h) => Math.min(...c.pts.map((q) => dist(q, h.center))) < h.size * 0.45));
  }

  function staticPose(t: number, hands: Hand[]): GestureId | null {
    if (hands.length === 2) {
      const [a, b] = hands;
      const size = (a.size + b.size) / 2;
      const bothUp = a.up && b.up;
      const tips = dist(a.p[12], b.p[12]), wrists = dist(a.wrist, b.wrist);
      // Uma mão em movimento pode virar duas por um quadro; exige ver o par algumas vezes.
      if (bothUp && pairs.length >= 3 && dist(a.center, b.center) < size * 1.4 && tips < size * 1.6 && wrists < size * 1.7) {
        latch = { t, x: (a.center.x + b.center.x) / 2, y: (a.center.y + b.center.y) / 2, size };
        return "revoada";
      }
      const left = hands.find((h) => h.label === "Left"), right = hands.find((h) => h.label === "Right");
      // A imagem da câmera não é espelhada: sem cruzar, a mão esquerda fica à direita.
      if (bothUp && left && right && right.center.x - left.center.x > size * 0.3 && wrists < size * 2.6 &&
          dist(a.p[9], b.p[9]) > wrists * 1.15) return "gelo";
      if (bothUp && a.open && b.open && a.facing && b.facing && isStill(t, hands)) return "fumaca";
      return null;
    }
    if (hands.length !== 1) return null;
    const h = hands[0];
    if (latch && t - latch.t < 600 && h.up && dist(h.center, latch) < latch.size * 0.9) {
      latch.t = t;
      return "revoada";
    }
    if (face && h.ext[0] && h.ext[1] && h.fold[2] && h.fold[3] && dist(h.p[8], h.p[12]) < h.size * 0.42) {
      const tip = { x: (h.p[8].x + h.p[12].x) / 2, y: (h.p[8].y + h.p[12].y) / 2 };
      if (tip.x > face.x - face.w * 0.35 && tip.x < face.x + face.w * 1.35 &&
          tip.y > face.y - face.h * 0.55 && tip.y < face.y + face.h * 0.42) return "salto";
    }
    if (h.fist) {
      // Só conta o punho que acabou de fechar: palma aberta por um instante, depois punho.
      const recent = palms.filter((q) => dist(q, h.center) < h.size * 1.6);
      if (pose === "poeira" || (recent.length && recent[recent.length - 1].t - recent[0].t >= 150)) return "poeira";
    }
    if (h.open && h.facing && h.up && isStill(t, hands)) return "sinal";
    return null;
  }

  function motionGesture(t: number, hands: Hand[]): GestureId | null {
    circle = circle.filter((q) => t - q.t < 3000);
    swipe = swipe.filter((q) => t - q.t < 1300);
    if (circle.length && t - circle[circle.length - 1].t > 400) circle = [];
    if (hands.length !== 1) return null;
    const h = hands[0];
    if (h.pointing) {
      circle.push({ t, x: h.p[8].x, y: h.p[8].y });
      if (drewCircle(circle, h.size)) return "portal";
    }
    if (face && h.ext.filter(Boolean).length >= 3 &&
        h.center.y > face.y - face.h * 0.4 && h.center.y < face.y + face.h * 1.5) {
      const rx = (h.center.x - (face.x + face.w / 2)) / face.w;
      swipe.push({ t, rx });
      const side = Math.sign(rx);
      const from = swipe.findIndex((q) => q.rx * side < -0.7);
      if (Math.abs(rx) > 0.7 && from >= 0 && swipe.slice(from).some((q) => Math.abs(q.rx) < 0.5)) return "vidro";
    }
    return null;
  }

  /* Pontos e rosto normalizados (0 a 1), da imagem sem espelhar. */
  function update({ t, aspect, hands: raw, face: rawFace }: GestureInput): GestureOutput {
    if (rawFace) {
      face = { x: rawFace.x * aspect, w: rawFace.w * aspect, y: rawFace.y, h: rawFace.h };
      faceAt = t;
    } else if (t - faceAt > FACE_MEMORY_MS) face = null;

    let hands = raw.map((h) => analyzeHand(h, aspect));
    // Às vezes o modelo enxerga a mesma mão duas vezes.
    if (hands.length === 2 && hands[0].label === hands[1].label &&
        dist(hands[0].center, hands[1].center) < hands[0].size * 0.4) hands = [hands[0]];

    if (locked) {
      // Depois de disparar, é preciso desfazer o gesto antes do próximo.
      const busy = hands.some((h) => h.up || h.fist || h.pointing);
      if (busy) clearSince = null;
      else if (clearSince === null) clearSince = t;
      if (clearSince === null || t - clearSince < RELEASE_MS) return { fired: null, pose: null, progress: 0 };
      locked = false;
      reset();
    }

    pairs = pairs.filter((q) => t - q < 900);
    if (hands.length === 2) pairs.push(t);
    const now = staticPose(t, hands);
    const moved = motionGesture(t, hands);
    palms = palms.filter((q) => t - q.t < 1200);
    if (hands.length === 1 && hands[0].open && hands[0].facing) palms.push({ t, ...hands[0].center });
    centers = centers.filter((c) => t - c.t < 600);
    centers.push({ t, pts: hands.map((h) => h.center) });

    if (moved) return fire(moved);
    if (now) {
      if (now !== pose) { pose = now; poseSince = t; }
      poseSeen = t;
    } else if (pose && t - poseSeen > FLICKER_MS) pose = null;
    if (!pose) return { fired: null, pose: null, progress: 0 };
    const progress = Math.min(1, (t - poseSince) / (HOLD_MS[pose] ?? 0));
    return now && progress >= 1 ? fire(pose) : { fired: null, pose, progress };
  }

  function fire(id: GestureId): GestureOutput {
    locked = true; clearSince = null;
    reset();
    return { fired: id, pose: id, progress: 1 };
  }

  return { update };
}
