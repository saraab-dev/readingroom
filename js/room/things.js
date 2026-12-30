// The smaller things: lamps and lanterns, flowers and greenery, the picture, the speaker, and what lies on the desk to study with.
import { CatmullRomCurve3, Matrix4, Vector3 } from 'three';
import { place } from './kit.js';
import { CASES, SHELF, SPEAKER, TABLE, DESK, DESK_TOP, ROOM, HALL, DOOR } from './plan.js';
import { lattice } from './house.js';
import { book } from './furniture.js';

/** Where light comes from but the window: middle, colour, strength (W/sr or so), and what shades it. The baker reads these too. */
export const LAMPS = [
  { name: 'table', at: [TABLE[0] - 0.13, 1.03, TABLE[2] - 0.02], c: [1, 0.62, 0.3], w: 1.15, shade: 'cone' },
  { name: 'wall', at: [2.31, 1.98, -0.98], c: [1, 0.55, 0.23], w: 2.0 },
  { name: 'desk', at: [2.27, 0.94, -1.03], c: [1, 0.55, 0.23], w: 0.75 },
  { name: 'hallL', at: [DOOR.x0 - 0.47, 1.78, 2.76], c: [1, 0.56, 0.25], w: 2.6 },
  { name: 'hallR', at: [DOOR.x1 + 0.47, 1.78, 2.76], c: [1, 0.56, 0.25], w: 2.6 },
];

export function things(K) {
  K.part('room');
  tableLamp(K);
  lantern(K, place(2.27, DESK_TOP + 0.002, -1.03, 0.3), 1);
  wallLantern(K, place(ROOM.x, 2.02, -0.98, -Math.PI / 2));
  K.part('hall');
  wallLantern(K, place(DOOR.x0 - 0.47, 1.82, ROOM.front + ROOM.wall));
  wallLantern(K, place(DOOR.x1 + 0.47, 1.82, ROOM.front + ROOM.wall));
  basketPlant(K, DOOR.x0 - 0.62, 3.12, 2);
  K.part('room');
  picture(K);
  ivy(K);
  bouquet(K, 2.2, DESK_TOP + 0.001, 0.02);
  basketPlant(K, 2.02, 0.72, 1);
  garden(K);
  speaker(K);
  studyThings(K);
}

/** A turned outline drawn through its points without corners. */
const smooth = (pts, n = 30) => new CatmullRomCurve3(pts.map(([r, h]) => new Vector3(r, h, 0))).getPoints(n).map((p) => [p.x, p.y]);

function tableLamp(K) {
  const [x, , z] = TABLE;
  const at = place(x - 0.13, 0.659, z - 0.02);
  K.mat('brass', [0.92, 0.88, 0.8]);
  K.turn([[0, 0], [0.066, 0], [0.068, 0.008], [0.06, 0.016], [0.03, 0.024], [0.017, 0.036], [0.022, 0.05]], { at, seg: 32 });
  K.mat('ceramic', [0.6, 0.5, 0.36]);
  K.turn(smooth([[0.022, 0.05], [0.045, 0.068], [0.06, 0.1], [0.062, 0.135], [0.05, 0.17], [0.03, 0.195], [0.018, 0.21]]), { at, seg: 48 });
  K.mat('brass');
  K.turn([[0.02, 0.21], [0.021, 0.218], [0.01, 0.224], [0.007, 0.25], [0.012, 0.262], [0.012, 0.3]], { at, seg: 20 });
  K.turn([[0, 0.5], [0.006, 0.503], [0.007, 0.51], [0.003, 0.516], [0.007, 0.523], [0, 0.532]], { at, seg: 14 });
  // the shade, pleated
  K.mat('shade');
  const r0 = 0.15;
  const r1 = 0.082;
  K.sheet((u, v) => {
    const a = u * Math.PI * 2;
    const r = (r0 + (r1 - r0) * Math.pow(v, 0.85)) * (1 + 0.012 * Math.cos(a * 44));
    return [Math.sin(a) * r, 0.285 + 0.205 * v, Math.cos(a) * r];
  }, 176, 6, { at, uv: (u, v) => [u, v] });
  K.mat('brass', [0.8, 0.7, 0.5]);
  const ring = (r, y) => K.rod(Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * 2 * Math.PI) * r, y, Math.sin((i / 40) * 2 * Math.PI) * r]), 0.0022, { seg: 5, closed: true, at });
  ring(r0 * 1.008, 0.285);
  ring(r1 * 1.008, 0.49);
}

/** Six-sided, of brass, stars pierced in its foot and head, a flame behind glass. Its foot at 0. */
function lantern(K, at, s) {
  K.at(at.clone().multiply(new Matrix4()), () => {
    K.mat('brass', [0.8, 0.72, 0.6]);
    const r = 0.056 * s;
    const h0 = 0.045 * s;
    const h1 = 0.215 * s;
    K.turn([[0, 0], [r * 1.16, 0], [r * 1.18, 0.006], [r * 1.02, 0.014], [r * 1.0, 0.036], [r * 1.12, 0.041], [r * 1.12, h0], [r * 0.9, h0 + 0.002], [0, h0 + 0.002]], { sides: 6 });
    K.turn([[0, h1 - 0.002], [r * 0.95, h1 - 0.002], [r * 1.14, h1], [r * 1.17, h1 + 0.008], [r * 0.98, h1 + 0.014], [r * 0.8, h1 + 0.03], [r * 0.62, h1 + 0.052], [r * 0.34, h1 + 0.07], [r * 0.3, h1 + 0.088], [r * 0.4, h1 + 0.093], [r * 0.18, h1 + 0.11], [0, h1 + 0.118]], { sides: 6 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      K.rod([[Math.cos(a) * r * 1.03, h0, Math.sin(a) * r * 1.03], [Math.cos(a) * r * 1.03, h1, Math.sin(a) * r * 1.03]], 0.0034, { seg: 6 });
      const m = (i + 0.5) / 6;
      const b = m * Math.PI * 2;
      const face = place(Math.cos(b) * r * 0.9, 0, Math.sin(b) * r * 0.9, Math.PI / 2 - b);
      lattice(K, 2, 1, r * 0.48, face.clone().multiply(place(0, h1 - r * 0.27, 0)), 0.0016, 0.002, [0.8, 0.72, 0.6]);
      K.mat('brass', [0.8, 0.72, 0.6]);
      K.box(r * 1.0, 0.003, 0.003, { at: undefined, x: Math.cos(b) * r * 0.9, y: h1 - r * 0.55, z: Math.sin(b) * r * 0.9, ry: Math.PI / 2 - b, r: 0.001, step: 1 });
    }
    // the ring it is carried by
    K.rod(Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * 2 * Math.PI) * 0.017, h1 + 0.133 + Math.sin((i / 20) * 2 * Math.PI) * 0.017, 0]), 0.002, { seg: 6, closed: true });
    K.mat('glow');
    K.turn([[r * 0.93, h0], [r * 0.93, h1]], { sides: 6 });
    K.mat('ceramic', [0.86, 0.78, 0.62]);
    K.turn([[0, h0], [0.017, h0], [0.0175, h0 + 0.05], [0.014, h0 + 0.055], [0, h0 + 0.053]], { seg: 16 });
    K.mat('flame');
    K.turn([[0, h0 + 0.057], [0.0045, h0 + 0.066], [0.006, h0 + 0.076], [0.004, h0 + 0.092], [0.001, h0 + 0.108], [0, h0 + 0.112]], { seg: 10 });
  });
}

function wallLantern(K, at) {
  K.at(at, () => {
    K.mat('brass', [0.62, 0.52, 0.4]);
    K.box(0.07, 0.3, 0.014, { z: 0.007, y: 0.02, r: 0.005, step: 0.05 });
    K.turn([[0.02, 0], [0.02, 0.012], [0.01, 0.02]], { at: place(0, 0.1, 0.012, 0, Math.PI / 2), seg: 14 });
    // a scroll out from the wall, the lantern hung from its end
    const s = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const a = Math.PI * (1.0 - 1.02 * t);
      s.push([0, 0.1 + Math.sin(a) * 0.115, 0.1 + Math.cos(a) * 0.09]);
    }
    K.rod(s, (t) => 0.0075 - 0.002 * t, { seg: 8 });
    const c = [];
    for (let i = 0; i <= 22; i++) {
      const a = (i / 22) * Math.PI * 2.7;
      const r = 0.034 * (1 - i / 26);
      c.push([0, 0.075 - Math.cos(a) * r, 0.05 + Math.sin(a) * r]);
    }
    K.rod(c, 0.0036, { seg: 6 });
    lantern(K, place(0, -0.232, 0.19), 1.0);
    K.mat('brass', [0.62, 0.52, 0.4]);
  });
}

function picture(K) {
  K.at(place(ROOM.x - 0.002, 1.83, 0.02, -Math.PI / 2), () => {
    const w = 0.44;
    const h = 0.62;
    K.mat('print');
    K.sheet((u, v) => [(u - 0.5) * w, (v - 0.5) * h, 0.012], 8, 10, { uv: (u, v) => [u, v] });
    K.mat('gilt', [0.8, 0.72, 0.6]);
    const ring = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
    K.mould(ring.flatMap(([a, b], i) => {
      const [c, d] = ring[(i + 1) % 4];
      return Array.from({ length: 6 }, (_, k) => [a + ((c - a) * k) / 6, b + ((d - b) * k) / 6, 0]);
    }), [[-0.006, 0.014], [-0.004, 0.022], [0.004, 0.026], [0.012, 0.03], [0.02, 0.028], [0.026, 0.016], [0.026, 0]], [0, 0, 1], { closed: true });
  });
}

// ------------------------------------------------------------------ what grows
const GREEN = [[0.075, 0.13, 0.035], [0.1, 0.165, 0.04], [0.055, 0.1, 0.03], [0.14, 0.19, 0.05]];

/** A leaf: an outline [[across, along], …] of its right half, folded a little along the middle, its tip bent down. */
function leaf(K, at, size, outline, { fold = 0.25, droop = 0.25, tint, k } = {}) {
  const P = [];
  const N = [];
  const UV = [];
  const I = [];
  const n = outline.length;
  const pt = (x, y) => [x * size, y * size, Math.abs(x) * fold * size - droop * y * y * size];
  for (const [x, y] of outline) {
    P.push(...pt(0, y), ...pt(x, y), ...pt(-x, y));
    const l = Math.hypot(fold, 1);
    const t = 2 * droop * y;
    const m = Math.hypot(1, t);
    N.push(0, t / m, 1 / m, -fold / l, t / m, 1 / l, fold / l, t / m, 1 / l);
    UV.push(0.5, y, 0.5 + x, y, 0.5 - x, y);
  }
  for (let i = 0; i < n - 1; i++) {
    const o = i * 3;
    I.push(o, o + 1, o + 4, o, o + 4, o + 3, o, o + 3, o + 5, o, o + 5, o + 2);
  }
  K.add(P, N, UV, I, { at, tint, k });
}
const IVY = [[0.05, 0], [0.34, -0.06], [0.5, 0.2], [0.3, 0.36], [0.33, 0.58], [0.13, 0.76], [0, 1.05]];
const OVAL = [[0.02, 0], [0.16, 0.12], [0.27, 0.32], [0.29, 0.5], [0.22, 0.72], [0.1, 0.9], [0, 1.02]];

function vine(K, p, len, dir, R, sway = 0.5) {
  let [x, y, z] = p;
  let [dx, dy, dz] = dir;
  const pts = [[x, y, z]];
  const step = 0.035;
  const n = Math.floor(len / step);
  const M = new Matrix4();
  void M;
  for (let i = 0; i < n; i++) {
    dy -= 0.34;
    dx += (R() - 0.5) * sway;
    dz += (R() - 0.5) * sway * 0.5;
    const l = Math.hypot(dx, dy, dz);
    dx /= l;
    dy /= l;
    dz /= l;
    x += dx * step;
    y += dy * step;
    z += dz * step;
    pts.push([x, y, z]);
    const c = GREEN[Math.floor(R() * GREEN.length)];
    const s = (0.05 + R() * 0.028) * (1 - (0.45 * i) / n);
    K.mat('leaf', c);
    for (let q = 0; q < (R() < 0.72 ? 2 : 1); q++)
      leaf(K, place(x + (R() - 0.5) * 0.045, y + (R() - 0.5) * 0.03, z + 0.008 + R() * 0.03, (R() - 0.5) * 1.5, -0.1 - R() * 0.6, Math.PI + (R() - 0.5) * 1.9), s, IVY, { fold: 0.12 + R() * 0.2, droop: 0.1 + R() * 0.35, k: 0.75 + R() * 0.6 });
  }
  K.mat('leaf', [0.12, 0.1, 0.045]);
  if (pts.length > 2) K.rod(pts, 0.0016, { seg: 4 });
}

function ivy(K) {
  const R = K.rand;
  CASES.forEach((c, i) => {
    K.at(c.m, () => {
      const top = SHELF.h + 0.11;
      const w = c.w;
      // a cover of leaves along the top, and trails from it: thick at the ends of the row, one or two between
      for (let k = 0; k < 46; k++) {
        K.mat('leaf', GREEN[Math.floor(R() * GREEN.length)]);
        const x = (R() - 0.5) * w;
        leaf(K, place(x, top + R() * 0.085, 0.02 + R() * 0.09 - 0.05, (R() - 0.5) * 2, -0.5 - R() * 0.7, Math.PI * (0.6 + R() * 0.8)), 0.055 + R() * 0.035, IVY, { fold: 0.2, droop: 0.25, k: 0.75 + R() * 0.6 });
      }
      const ends = { 0: [[0.46, 1.25], [0.43, 1.0], [0.38, 0.62], [0.485, 1.5]], 4: [[-0.46, 1.05], [-0.42, 0.75], [-0.36, 0.45], [-0.485, 1.3]], 5: [[0.4, 0.85], [0.44, 1.1], [0.3, 0.5]], 3: [[0.2, 0.8], [0.35, 0.5]] };
      for (const [u, l] of ends[i] || []) for (let q = 0; q < 2; q++) vine(K, [u * w + (R() - 0.5) * 0.05, top + 0.03, 0.055 + R() * 0.03], l * (0.8 + R() * 0.35), [(R() - 0.5) * 0.4, 0.35, 0.7], R, 0.55);
      for (let q = 0; q < 5; q++) vine(K, [(R() - 0.5) * w * 0.9, top + 0.03, 0.06], 0.16 + R() * 0.3, [(R() - 0.5) * 1.6, 0.3, 0.6], R, 0.7);
    });
  });
  // on the small table, over its edge
  const [x, , z] = TABLE;
  K.mat('ceramic', [0.45, 0.32, 0.22]);
  K.turn([[0, 0], [0.034, 0], [0.044, 0.07], [0.047, 0.072], [0.043, 0.064], [0, 0.06]], { x: x + 0.265, y: 0.659, z: z + 0.03, seg: 20 });
  for (let q = 0; q < 9; q++) {
    const a = -0.6 + q * 0.35;
    vine(K, [x + 0.265, 0.725, z + 0.03], 0.16 + R() * 0.42, [Math.sin(a + 0.7) * 0.9, 0.9, Math.cos(a) * 0.6], R, 0.5);
  }
}

/** White stocks in a vase. */
function bouquet(K, x, y, z) {
  const R = K.rand;
  K.mat('ceramic', [0.82, 0.77, 0.68]);
  const belly = smooth([[0.05, 0.012], [0.075, 0.05], [0.092, 0.1], [0.094, 0.14], [0.078, 0.185], [0.052, 0.212], [0.045, 0.226], [0.05, 0.24], [0.062, 0.252]], 34);
  K.turn([[0, 0], [0.05, 0], [0.053, 0.006], ...belly, [0.059, 0.254], [0.043, 0.24], [0.038, 0.226]], { x, y, z, seg: 56 });
  const heads = [];
  for (let i = 0; i < 17; i++) {
    const a = i * 2.399;
    const q = Math.sqrt((i + 0.5) / 17);
    heads.push([x + Math.cos(a) * q * 0.155, y + 0.445 - q * q * 0.115 + R() * 0.02, z + Math.sin(a) * q * 0.155]);
  }
  for (const [hx, hy, hz] of heads) {
    K.mat('leaf', GREEN[2]);
    K.rod([[x + (hx - x) * 0.12, y + 0.2, z + (hz - z) * 0.12], [x + (hx - x) * 0.6, (y + 0.2 + hy) / 2 + 0.02, z + (hz - z) * 0.6], [hx, hy - 0.02, hz]], 0.0024, { seg: 5 });
    // a round head of small ruffled blossoms
    const n = 34;
    for (let k = 0; k < n; k++) {
      const v = 1 - (1.75 * (k + 0.5)) / n;
      const r = Math.sqrt(Math.max(0, 1 - v * v));
      const a = k * 2.39996 + R();
      const d = [Math.cos(a) * r, v, Math.sin(a) * r];
      const s = 0.05 * (0.9 + R() * 0.2);
      const c = [hx + d[0] * s, hy + d[1] * s, hz + d[2] * s];
      const yaw = Math.atan2(d[0], d[2]);
      const pitch = -Math.asin(d[1]);
      K.mat('petal', [0.9, 0.86, 0.77]);
      const ps = 0.0135 + R() * 0.005;
      for (let q = 0; q < 5; q++) {
        const at = place(...c, yaw, pitch, (q / 5) * Math.PI * 2 + R() * 0.4).multiply(place(0, 0.001, 0, 0, 0.35 + R() * 0.5));
        leaf(K, at, ps, [[0.1, 0], [0.42, 0.45], [0.4, 0.85], [0.1, 1]], { fold: 0.3 * (R() - 0.3), droop: -0.35, k: 0.86 + R() * 0.2 });
      }
    }
  }
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2;
    const q = 0.07 + R() * 0.1;
    K.mat('leaf', GREEN[Math.floor(R() * 3)]);
    leaf(K, place(x + Math.cos(a) * q * 0.6, y + 0.255 + R() * 0.07, z + Math.sin(a) * q * 0.6, Math.PI / 2 - a, 0.9 + R() * 0.5, (R() - 0.5) * 0.6).multiply(place()), 0.09 + R() * 0.035, OVAL, { fold: 0.3, droop: 0.4, k: 0.8 + R() * 0.4 });
  }
}

/** The boughs outside the window: the sun comes through them. */
function garden(K) {
  const R = K.rand;
  K.part('garden');
  for (let i = 0; i < 420; i++) {
    const a = R() * Math.PI * 2;
    const q = Math.pow(R(), 0.6);
    // (thicker to the sides and above, with openings)
    const x = 0.55 + Math.cos(a) * q * 1.9;
    const y = 3.35 + Math.sin(a) * q * 1.15;
    if (Math.sin(x * 4.1 + 1) + Math.sin(y * 5.3) > 0.75) continue;
    K.mat('leaf', GREEN[Math.floor(R() * 4)]);
    leaf(K, place(x, y, -4.5 + R() * 0.9, R() * 6, R() * 2 - 1, R() * 6), 0.11 + R() * 0.09, OVAL, { fold: 0.2, droop: 0.2, k: 1.1 + R() * 0.6 });
  }
  K.part('room');
}

function basketPlant(K, x, z, seed) {
  const R = K.rand;
  // woven: rods going round, in and out of the stakes
  K.mat('basket', [0.62, 0.45, 0.27]);
  const h = 0.32;
  const rad = (t) => 0.125 + 0.05 * Math.sin(Math.PI * (0.12 + 0.7 * t));
  const rows = 19;
  const st = 22;
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    K.rod(Array.from({ length: st * 4 }, (_, i) => {
      const a = (i / (st * 4)) * Math.PI * 2;
      const r = rad(t) + 0.0055 * Math.cos((i / 4) * Math.PI + j * Math.PI);
      return [x + Math.cos(a) * r, 0.009 + t * h, z + Math.sin(a) * r];
    }), 0.0088, { seg: 5, closed: true, k: 0.82 + R() * 0.36 });
  }
  K.rod(Array.from({ length: 40 }, (_, i) => [x + Math.cos((i / 40) * Math.PI * 2) * rad(1) * 1.02, h + 0.02, z + Math.sin((i / 40) * Math.PI * 2) * rad(1) * 1.02]), 0.013, { seg: 7, closed: true });
  K.mat('earth', [0.05, 0.03, 0.02]);
  K.turn([[0, h - 0.02], [rad(1) * 0.98, h - 0.02]], { x, z, seg: 20, at: place(x, 0, z) });
  // broad leaves on long stalks
  const n = seed === 1 ? 24 : 26;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R() * 0.4;
    const q = (i + 1) / n;
    const up = 0.42 + (1 - q) * 0.52 + R() * 0.08;
    const out = 0.05 + q * 0.2 + R() * 0.04;
    const e = [x + Math.cos(a) * out, h + up * 0.72, z + Math.sin(a) * out];
    K.mat('leaf', [0.07, 0.12, 0.035]);
    K.rod([[x + Math.cos(a) * 0.02, h - 0.02, z + Math.sin(a) * 0.02], [x + Math.cos(a) * out * 0.45, h + up * 0.42, z + Math.sin(a) * out * 0.45], e], 0.0036, { seg: 5 });
    const L = 0.2 + R() * 0.09;
    const lean = 0.35 + q * 0.75 + R() * 0.25;
    const at = place(...e, Math.PI / 2 - a).multiply(place(0, 0, 0, 0, lean));
    const wave = R() * 6;
    const c = GREEN[Math.floor(R() * 3)];
    K.mat('leaf', c);
    K.sheet((u, v) => {
      const s = (u - 0.5) * 2;
      const w = 0.3 * L * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, v * 0.97 + 0.015), 0.8)), 0.8);
      return [s * w, v * L, -Math.abs(s) * w * 0.35 * -1 - 0.45 * v * v * L * 0.6 + 0.004 * Math.sin(v * 16 + wave) * s * s];
    }, 6, 10, { at, uv: (u, v) => [u, v], tints: (u) => (Math.abs(u - 0.5) < 0.05 ? 1.35 : 0.9 + 0.1 * Math.sin(u * 9)) });
  }
}

// ------------------------------------------------------------------ the speaker
function speaker(K) {
  K.part('speaker', SPEAKER);
  const w = 0.17;
  const h = 0.262;
  const d = 0.16;
  K.mat('wood', [0.5, 0.33, 0.23]);
  K.box(w, h, d, { y: h / 2 + 0.008, r: 0.014, step: 0.04, k: 1 });
  K.mat('black', [0.045, 0.036, 0.03]);
  K.box(w - 0.02, 0.01, d - 0.02, { y: 0.004, r: 0.002, step: 0.05 });
  // its front: a cloth, stretched, a brass line round it
  K.mat('grille', [0.16, 0.115, 0.075]);
  K.box(w - 0.024, h - 0.07, 0.006, { y: h / 2 + 0.03, z: d / 2 + 0.001, r: 0.0026, step: 0.02, puff: 0.0015 });
  K.mat('brass');
  const a = (w - 0.022) / 2;
  const b = (h - 0.068) / 2;
  const c = [0, h / 2 + 0.03];
  K.rod([[-a, c[1] - b], [a, c[1] - b], [a, c[1] + b], [-a, c[1] + b]].flatMap(([x, y], i, all) => {
    const [e, f] = all[(i + 1) % 4];
    return Array.from({ length: 6 }, (_, k) => [x + ((e - x) * k) / 6, y + ((f - y) * k) / 6, d / 2 + 0.003]);
  }), 0.0013, { seg: 6, closed: true });
  // the small one above, the great one below, seen through the cloth as rings
  const circle = (r, y, q) => K.rod(Array.from({ length: 48 }, (_, i) => [Math.cos((i / 48) * 2 * Math.PI) * r, y + Math.sin((i / 48) * 2 * Math.PI) * r, d / 2 + 0.0058]), q, { seg: 6, closed: true });
  circle(0.0205, 0.226, 0.0012);
  K.mat('ember');
  circle(0.053, 0.136, 0.0019);
  K.part('cone', SPEAKER.clone().multiply(place(0, 0.136, d / 2 + 0.0046)));
  K.mat('black', [0.06, 0.045, 0.035]);
  K.turn([[0, 0.0035], [0.012, 0.0028], [0.0165, 0.0004], [0.02, -0.001], [0.044, 0.0024], [0.049, 0.0016]], { at: place(0, 0, 0, 0, Math.PI / 2), seg: 40 });
  K.part('speaker');
  K.mat('black', [0.06, 0.045, 0.035]);
  K.turn([[0, 0.004], [0.01, 0.003], [0.017, 0.0005]], { at: place(0, 0.226, d / 2 + 0.0046, 0, Math.PI / 2), seg: 24 });
  // on the brass strip beneath: two small buttons, and the volume, its own part, to turn
  K.mat('brass', [0.85, 0.76, 0.62]);
  K.box(w - 0.03, 0.03, 0.003, { y: 0.033, z: d / 2, r: 0.0012, step: 0.04 });
  K.mat('brass');
  for (const x of [-0.05, -0.028]) K.turn([[0.0055, 0], [0.0055, 0.003], [0.004, 0.0044], [0, 0.0046]], { at: place(x, 0.033, d / 2 + 0.0014, 0, Math.PI / 2), seg: 16 });
  K.part('volume', SPEAKER.clone().multiply(place(0.045, 0.033, d / 2 + 0.0015)));
  K.mat('brass');
  K.turn([[0.0125, 0], [0.0125, 0.008], [0.0115, 0.01], [0, 0.0105]], { at: place(0, 0, 0, 0, Math.PI / 2), seg: 28 });
  K.mat('black', [0.05, 0.03, 0.02]);
  K.box(0.0014, 0.006, 0.0006, { y: 0.0075, z: 0.0106, r: 0.0002, step: 1 });
  K.part('room');
}

// ------------------------------------------------------------------ to study with
/** Where each of them rests on the desk, in the desk's frame: [x, z, turned by]. */
export const REST = { notebook: [0.42, 0.13, -0.1], cup: [-0.44, -0.1, 0.2], notes: [0.258, -0.1, 0.14] };
export const NOTEBOOK = { w: 0.15, h: 0.21, t: 0.017 };
export const NOTE = 0.076;

function studyThings(K) {
  const on = (key, y = 0) => DESK.clone().multiply(place(REST[key][0], DESK_TOP + 0.0016 + y, REST[key][1], REST[key][2]));
  // some books lying by
  K.part('room');
  K.at(DESK, () => {
    let h = DESK_TOP + 0.001;
    for (const [t, c, a] of [[0.034, [0.06, 0.055, 0.045], 0.12], [0.026, [0.05, 0.1, 0.075], -0.1]]) {
      book(K, place(-0.63, h + t / 2, 0.1, a + Math.PI / 2 + 0.4, 0, Math.PI / 2).multiply(place()), t, 0.2, 0.145, { c, gilt: 0.7, bands: 3 });
      h += t + 0.001;
    }
  });

  // the notebook: the bottom board and leaves; the cover, hinged at its left; a ribbon
  const { w, h, t } = NOTEBOOK;
  // its frame: x across, y up the page, z off the desk; its origin the middle of its back
  const N = on('notebook').multiply(place(0, 0, 0, 0, -Math.PI / 2));
  K.part('notebook', N);
  const HIDE = [0.17, 0.075, 0.035];
  K.mat('leather', HIDE);
  K.box(w, h, 0.0022, { z: 0.0011, r: 0.001, step: 0.03 });
  K.box(0.0022, h, t, { x: -w / 2 - 0.0005, z: t / 2, r: 0.001, step: 0.03 });
  K.mat('edges', [0.86, 0.78, 0.64]);
  K.box(w - 0.006, h - 0.007, t - 0.0046, { x: -0.001, z: t / 2, r: 0.0006, step: 0.03 });
  K.mat('page');
  K.sheet((u, v) => [(u - 0.5) * (w - 0.0065) - 0.001, (v - 0.5) * (h - 0.0075), t - 0.0021], 10, 12, { uv: (u, v) => [u, v] });
  K.part('cover', N.clone().multiply(place(-w / 2, 0, t - 0.0011)));
  K.mat('leather', HIDE);
  K.box(w, h, 0.0022, { x: w / 2, r: 0.001, step: 0.03 });
  K.mat('gilt', [0.85, 0.75, 0.6]);
  for (const [bw, bh, x, y] of [[w - 0.022, 0.0009, w / 2, h / 2 - 0.011], [w - 0.022, 0.0009, w / 2, -h / 2 + 0.011], [0.0009, h - 0.022, 0.011, 0], [0.0009, h - 0.022, w - 0.011, 0]]) K.box(bw, bh, 0.0004, { x, y, z: 0.0012, r: 0.0001, step: 1 });
  lattice(K, 1, 1, 0.05, place(w / 2, 0, 0.0011), 0.0009, 0.0004, [0.85, 0.75, 0.6]);
  lattice(K, 1, 1, 0.034, place(w / 2, 0, 0.0011), 0.0007, 0.0004, [0.85, 0.75, 0.6]);

  // the cup: turned wood, its things in it, each its own
  const C = on('cup');
  K.part('cup', C);
  K.mat('wood', [0.5, 0.34, 0.23]);
  K.turn([[0, 0], [0.034, 0], [0.036, 0.003], [0.036, 0.09], [0.0375, 0.094], [0.036, 0.098], [0.033, 0.097], [0.032, 0.092], [0.032, 0.006], [0, 0.005]], { seg: 32 });
  K.mat('brass');
  K.turn([[0.0362, 0.012], [0.0372, 0.013], [0.0372, 0.017], [0.0362, 0.018]], { seg: 32 });
  K.turn([[0.0362, 0.078], [0.0372, 0.079], [0.0372, 0.083], [0.0362, 0.084]], { seg: 32 });
  // (a tool's frame: its point at 0, upwards along y; in the cup it stands on its other end)
  const stand = (name, x, z, lx, lz, len, fn) => {
    K.part(name, C.clone().multiply(place(x, 0.007, z)).multiply(place(0, 0, 0, 0, lx, lz)).multiply(place(0, len, 0, 0, Math.PI)));
    fn();
  };
  stand('pen', -0.012, 0.006, 0.05, 0.13, 0.142, () => {
    K.mat('brass', [1, 0.9, 0.7]);
    K.turn([[0.0002, 0], [0.0011, 0.006], [0.0031, 0.016], [0.0034, 0.022]], { seg: 12 });
    K.mat('black', [0.02, 0.03, 0.026]);
    K.turn([[0.0034, 0.02], [0.0043, 0.026], [0.005, 0.05]], { seg: 20 });
    K.turn([[0.0054, 0.0515], [0.0059, 0.08], [0.0055, 0.13], [0.0035, 0.14], [0, 0.142]], { seg: 20 });
    K.mat('brass');
    K.turn([[0.005, 0.0495], [0.0058, 0.05], [0.0058, 0.0522], [0.005, 0.053]], { seg: 20 });
  });
  const pencil = (c) => () => {
    K.mat('black', [0.03, 0.03, 0.03]);
    K.turn([[0.0001, 0], [0.001, 0.0045]], { seg: 8 });
    K.mat('edges', [0.75, 0.5, 0.29]);
    K.turn([[0.001, 0.0045], [0.0036, 0.019]], { seg: 12 });
    K.mat('paint', c);
    K.turn([[0.0037, 0.0185], [0.0037, 0.155]], { sides: 6 });
    K.mat('brass');
    K.turn([[0.0037, 0.155], [0.0039, 0.156], [0.0039, 0.164], [0.0036, 0.165]], { seg: 12 });
    K.mat('paint', [0.55, 0.2, 0.15]);
    K.turn([[0.0035, 0.165], [0.0035, 0.171], [0.0028, 0.1735], [0, 0.174]], { seg: 12 });
  };
  stand('pencil', 0.011, 0.01, 0.1, -0.12, 0.174, pencil([0.06, 0.13, 0.08]));
  stand('pencil2', 0.002, -0.014, -0.16, 0.02, 0.174, pencil([0.3, 0.05, 0.03]));
  const marker = (c) => () => {
    K.mat('paint', c.map((v) => v * 0.9));
    K.box(0.0045, 0.008, 0.0024, { y: 0.004, r: 0.0008, step: 1 });
    K.mat('black', [0.03, 0.028, 0.025]);
    K.turn([[0.003, 0.007], [0.0046, 0.013], [0.0062, 0.022], [0.0068, 0.03]], { seg: 16 });
    K.mat('paint', c);
    K.turn([[0.0068, 0.03], [0.0072, 0.034], [0.0072, 0.118], [0.0062, 0.124], [0, 0.125]], { seg: 20 });
  };
  stand('yellow', -0.012, -0.012, -0.07, 0.15, 0.125, marker([0.85, 0.6, 0.06]));
  stand('pink', 0.014, -0.006, -0.06, -0.17, 0.125, marker([0.75, 0.16, 0.24]));

  // sticky notes: a thick pad, its sheets not quite square on each other
  K.part('notes', on('notes').multiply(place(0, 0, 0, 0, -Math.PI / 2)));
  for (let i = 0; i < 12; i++) {
    K.mat('paint', [0.86, 0.69, 0.3].map((v) => v * (0.9 + K.rand() * 0.1)));
    K.box(NOTE, NOTE, 0.00125, { x: (K.rand() - 0.5) * 0.0006, y: (K.rand() - 0.5) * 0.0006, z: 0.0007 + i * 0.0013, rz: (K.rand() - 0.5) * 0.006, r: 0.0002, step: 0.04, k: 1 });
  }
  K.part('room');
  void HALL;
}
