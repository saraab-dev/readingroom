// Woodwork: the bookcases and what stands in them, the desk, its chair, the small table, the book stand.
import { place } from './kit.js';
import { CASES, SHELF, MINE, DESK, DESK_TOP, STAND, TABLE, shelfY } from './plan.js';
import { lattice } from './house.js';

const WALNUT = [0.56, 0.385, 0.275];
const DARK = [0.42, 0.28, 0.2];

export function furniture(K) {
  K.part('room');
  CASES.forEach((c, i) => K.at(c.m, () => bookcase(K, c.w, i)));
  desk(K);
  deskChair(K);
  smallTable(K);
}

function bookcase(K, w, bay) {
  const { depth: D, h: H, board: T } = SHELF;
  K.mat('wood', WALNUT);
  const side = 0.03;
  // back, sides, boards
  K.box(w - 0.02, H - 0.1, 0.012, { y: H / 2, z: -D + 0.006, step: 0.09, grain: 'y', skip: '-z', tint: DARK });
  for (const s of [-1, 1]) K.box(side, H, D, { x: (s * (w - side)) / 2, y: H / 2, z: -D / 2 - 0.002, step: 0.09 });
  for (let i = 0; i <= SHELF.count; i++) {
    const y = shelfY(i);
    K.box(w - 2 * side, T, D - 0.03, { y, z: -D / 2 - 0.012, step: 0.05, r: 0.003 });
    K.box(w - 2 * side, T + 0.008, 0.016, { y: y - 0.002, z: -0.017, r: 0.005, step: 0.06 }); // its lip
  }
  // plinth
  K.box(w + 0.012, 0.11, 0.03, { y: 0.055, z: 0.004, r: 0.004, step: 0.08 });
  K.mould([[-w / 2 - 0.006, 0.105, 0.018], [0, 0.105, 0.018], [w / 2 + 0.006, 0.105, 0.018]], [[0, 0.02], [0.004, 0.014], [0.012, 0.01], [0.012, 0]].map(([a, b]) => [a, b]), [0, 1, 0]);
  // pilasters, fluted, over the joints
  const pw = 0.052;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - pw / 2 + 0.008);
    K.box(pw, H - 0.24, 0.024, { x, y: H / 2 + 0.01, z: 0.004, step: 0.07, r: 0.003 });
    for (const f of [-1, 0, 1]) K.rod(Array.from({ length: 14 }, (_, i) => [x + f * 0.0125, 0.2 + ((H - 0.44) * i) / 13, 0.0145]), 0.0042, { seg: 6 });
    K.box(pw + 0.012, 0.05, 0.034, { x, y: H - 0.1, z: 0.006, r: 0.005 });
    K.box(pw + 0.008, 0.06, 0.03, { x, y: 0.14, z: 0.005, r: 0.004 });
  }
  // frieze and cornice
  K.box(w + 0.01, 0.15, 0.026, { y: H - 0.045, z: 0.001, step: 0.08 }); // (down over the topmost board's edge)
  const cor = [[0, 0], [0.012, 0.0], [0.016, 0.012], [0.03, 0.022], [0.05, 0.05], [0.066, 0.058], [0.07, 0.062], [0.07, 0.082], [0.0, 0.086]];
  K.mould([[-w / 2 - 0.02, H + 0.02, 0.012], [-w / 4, H + 0.02, 0.012], [0, H + 0.02, 0.012], [w / 4, H + 0.02, 0.012], [w / 2 + 0.02, H + 0.02, 0.012]], cor, [0, 1, 0]);
  K.box(w, 0.02, D, { y: H + 0.095, z: -D / 2 + 0.03, step: 0.12 });
  // what stands on the shelves
  for (let row = 0; row < SHELF.count; row++) {
    if (bay === MINE.bay && MINE.rows.includes(row)) continue;
    fill(K, w - 2 * side - 0.03, shelfY(row) + T / 2, bay * 10 + row);
  }
}

// morocco, calf and cloth: deep greens, reds, browns, a little blue
const LEATHERS = [[0.035, 0.075, 0.05], [0.05, 0.1, 0.075], [0.16, 0.032, 0.022], [0.2, 0.06, 0.03], [0.2, 0.1, 0.045], [0.27, 0.15, 0.07], [0.1, 0.045, 0.025], [0.03, 0.05, 0.085], [0.3, 0.22, 0.13], [0.06, 0.055, 0.045], [0.13, 0.12, 0.06]];

/** A row of books from the left, with a gap or a thing among them here and there. */
export function fill(K, w, y, key) {
  const R = K.rand;
  let x = -w / 2;
  let set = null;
  let left = 0;
  const thing = { 2: 'globe', 11: 'pile', 23: 'vase', 32: 'pile', 44: 'pile', 54: 'vase', 43: 'globe', 15: 'pile', 52: 'pile', 21: 'pile' }[key];
  const thingAt = thing ? (0.35 + R() * 0.3) * w - w / 2 : 9;
  let done = false;
  while (x < w / 2 - 0.02) {
    if (!done && x > thingAt) {
      done = true;
      x += place_(K, thing, x, y);
      continue;
    }
    if (left <= 0) {
      // volumes of one work stand together
      left = R() < 0.42 ? 3 + Math.floor(R() * 5) : 1;
      const c = LEATHERS[Math.floor(R() * LEATHERS.length)];
      set = { c, t: 0.02 + R() * 0.026, h: 0.205 + R() * 0.09, d: 0.15 + R() * 0.05, bands: 2 + Math.floor(R() * 4), gilt: R(), label: R() < 0.4 };
      if (R() < 0.1) x += 0.012 + R() * 0.03;
    }
    left--;
    const t = set.t * (0.92 + R() * 0.16);
    if (x + t > w / 2) break;
    const lean = left === 0 && R() < 0.12 ? (R() - 0.3) * 0.16 : (R() - 0.5) * 0.008;
    const h = set.h * (0.995 + R() * 0.01);
    if (lean > 0.02) x += Math.sin(lean) * h * 0.55;
    book(K, place(x + t / 2, y, -0.045 - R() * 0.012, (R() - 0.5) * 0.02, 0, -lean), t, h, set.d, { ...set, k: 0.8 + R() * 0.4 });
    x += t + 0.0012 + (lean > 0.02 ? Math.sin(lean) * h * 0.55 : 0);
  }
}

/** One book standing on its tail, its round back at z 0. */
export function book(K, at, t, h, d, { c, bands = 3, gilt = 0.5, label = false, k = 1, cover = 'leather' }) {
  K.at(at, () => {
    const P = [];
    const N = [];
    const UV = [];
    const I = [];
    const n = 6;
    const bulge = Math.min(0.009, t * 0.28);
    const line = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n - 0.5) * 2;
      line.push([a * (t / 2), -bulge * a * a, a * 0.75]);
    }
    const u0 = K.rand() * 3;
    const ys = [0, h * 0.5, h];
    const quad = (a, b, e, f, nn, uv) => {
      const o = P.length / 3;
      P.push(...a, ...b, ...e, ...f);
      for (let i = 0; i < 4; i++) N.push(...nn);
      UV.push(...uv);
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    ys.forEach((y, j) =>
      line.forEach(([x, z, a]) => {
        P.push(x, y, z);
        N.push(Math.sin(a), 0, Math.cos(a));
        UV.push(u0 + y, u0 + x);
        void j;
      }),
    );
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < n; i++) {
        const o = j * (n + 1) + i;
        I.push(o, o + 1, o + n + 2, o, o + n + 2, o + n + 1);
      }
    const x = t / 2;
    const z0 = -bulge;
    const z1 = -d;
    quad([x, 0, z0], [x, 0, z1], [x, h, z1], [x, h, z0], [1, 0, 0], [0, 0, d, 0, d, h, 0, h]);
    quad([-x, 0, z1], [-x, 0, z0], [-x, h, z0], [-x, h, z1], [-1, 0, 0], [0, 0, d, 0, d, h, 0, h]);
    // the boards' upper edges, and between them the leaves, a little lower
    const b = 0.0022;
    for (const s of [-1, 1]) {
      const a = s * x;
      const e = s * (x - b);
      quad([Math.min(a, e), h, z0], [Math.max(a, e), h, z0], [Math.max(a, e), h, z1], [Math.min(a, e), h, z1], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
      quad([e, h, s > 0 ? z1 : z0], [e, h, s > 0 ? z0 : z1], [e, h - 0.004, s > 0 ? z0 : z1], [e, h - 0.004, s > 0 ? z1 : z0], [-s, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
    }
    K.mat(cover, c).add(P, N, UV, I, { k });
    K.mat('edges', [0.72, 0.6, 0.42]).add([-x + b, h - 0.004, 0, x - b, h - 0.004, 0, x - b, h - 0.004, z1, -x + b, h - 0.004, z1], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, t, 0, t, d, 0, d], [0, 1, 2, 0, 2, 3]);
    // raised bands and gold rules across the back
    const strip = (y, w, lift) => {
      const q = [];
      const qn = [];
      const quv = [];
      const qi = [];
      line.forEach(([lx, lz, a], i) => {
        q.push(lx + Math.sin(a) * lift, y - w / 2, lz + Math.cos(a) * lift, lx + Math.sin(a) * lift, y + w / 2, lz + Math.cos(a) * lift);
        qn.push(Math.sin(a), 0, Math.cos(a), Math.sin(a), 0, Math.cos(a));
        quv.push(i / n, 0, i / n, 1);
        if (i < n) qi.push(2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1);
      });
      K.add(q, qn, quv, qi);
    };
    if (label) {
      K.mat(cover, [0.13, 0.03, 0.02]);
      strip(h * 0.74, h * 0.13, 0.0004);
    }
    if (gilt > 0.22) {
      K.mat('gilt', gilt > 0.6 ? [1, 1, 1] : [0.72, 0.68, 0.6]);
      for (let i = 0; i <= bands; i++) {
        const y = h * (0.06 + (0.88 * i) / Math.max(1, bands));
        strip(y, 0.0014, 0.0007);
        if (gilt > 0.45) strip(y + 0.0042, 0.0007, 0.0007);
      }
      if (label) {
        strip(h * 0.8, 0.001, 0.0009);
        strip(h * 0.68, 0.001, 0.0009);
      }
      if (gilt > 0.75)
        // a small lozenge between the bands
        for (let i = 0; i < bands; i++) {
          const y = h * (0.06 + (0.88 * (i + 0.5)) / bands);
          const s = Math.min(0.005, t * 0.2);
          K.add([0, y - s * 1.4, 0.0009, s, y, 0.0006, 0, y + s * 1.4, 0.0009, -s, y, 0.0006], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3]);
        }
    }
  });
}

/** Something else on a shelf. → the room it takes */
function place_(K, thing, x, y) {
  const R = K.rand;
  if (thing === 'pile') {
    let h = 0;
    const w = 0.2;
    for (let i = 0; i < 3 + Math.floor(R() * 2); i++) {
      const t = 0.022 + R() * 0.018;
      const l = w - i * 0.01 - R() * 0.012;
      // (lying down, its back to the room)
      book(K, place(x + 0.012 + l, y + h + t / 2, -0.05 - R() * 0.01, 0, 0, Math.PI / 2), t, l, 0.16, { c: LEATHERS[Math.floor(R() * LEATHERS.length)], bands: 3, gilt: R(), k: 1 });
      h += t + 0.0006;
    }
    return w + 0.028;
  }
  if (thing === 'vase') {
    K.mat('ceramic', [0.76, 0.7, 0.6]);
    K.turn([[0, 0], [0.034, 0], [0.036, 0.006], [0.03, 0.012], [0.05, 0.04], [0.062, 0.08], [0.06, 0.115], [0.042, 0.15], [0.027, 0.17], [0.025, 0.185], [0.034, 0.2], [0.031, 0.201], [0.021, 0.186]], { x: x + 0.075, y, z: -0.12, seg: 28 });
    return 0.15;
  }
  // an armillary sphere, for finding the hours and the direction of prayer by the stars
  const cx = x + 0.085;
  const cz = -0.12;
  K.mat('brass');
  K.turn([[0, 0], [0.04, 0], [0.042, 0.006], [0.034, 0.012], [0.012, 0.02], [0.007, 0.034], [0.011, 0.044], [0.006, 0.054], [0.006, 0.07]], { x: cx, y, z: cz, seg: 24 });
  const c = [cx, y + 0.135, cz];
  const ring = (r, rx, rz, w) => {
    const m = place(...c, 0.5, rx, rz);
    K.rod(Array.from({ length: 36 }, (_, i) => [Math.cos((i / 36) * 2 * Math.PI) * r, 0, Math.sin((i / 36) * 2 * Math.PI) * r]), w, { seg: 6, closed: true, at: m });
  };
  ring(0.066, 0, 0, 0.0024);
  ring(0.064, Math.PI / 2, 0, 0.0024);
  ring(0.062, 0.41, 0.2, 0.002);
  ring(0.06, Math.PI / 2, 1.2, 0.0018);
  K.turn([[0, -0.016], [0.011, -0.011], [0.016, 0], [0.011, 0.011], [0, 0.016]], { x: c[0], y: c[1], z: c[2], seg: 16 });
  K.rod([[c[0] - 0.03, c[1] - 0.064, cz], [c[0] + 0.03, c[1] + 0.064, cz]], 0.0014, { seg: 6 });
  return 0.17;
}

function knob(K, x, y, z) {
  K.mat('brass');
  K.turn([[0.011, 0], [0.011, 0.002], [0.005, 0.004], [0.005, 0.01], [0.011, 0.015], [0.0125, 0.02], [0.009, 0.025], [0, 0.026]], { at: place(x, y, z, 0, Math.PI / 2), seg: 16 });
  K.mat('wood', WALNUT);
}

function desk(K) {
  const W = 1.52;
  const D = 0.64;
  const top = DESK_TOP;
  K.part('room');
  K.at(DESK, () => {
    K.mat('wood', WALNUT);
    K.box(W, 0.028, D, { y: top - 0.014, r: 0.007, step: 0.035, k: 1.1 });
    K.box(W - 0.03, 0.014, D - 0.03, { y: top - 0.035, r: 0.006, step: 0.1 });
    // a leather writing surface let into it, a gold line round
    K.mat('leather', [0.055, 0.085, 0.06]);
    K.box(W - 0.3, 0.0016, D - 0.17, { y: top + 0.0002, z: 0.03, r: 0.0006, step: 0.03, k: 1 });
    K.mat('gilt', [0.75, 0.7, 0.6]);
    const lw = W - 0.33;
    const ld = D - 0.2;
    for (const s of [-1, 1]) {
      K.box(lw, 0.0006, 0.0022, { y: top + 0.0011, z: 0.03 + (s * ld) / 2, r: 0.0002, step: 0.1 });
      K.box(0.0022, 0.0006, ld, { y: top + 0.0011, z: 0.03, x: (s * lw) / 2, r: 0.0002, step: 0.1 });
    }
    K.mat('wood', WALNUT);
    // the pedestals, and a shallow drawer across the middle
    const pw = 0.4;
    const ph = top - 0.042;
    for (const s of [-1, 1]) {
      const cx = s * (W / 2 - pw / 2 - 0.025);
      K.box(pw, ph - 0.09, D - 0.07, { x: cx, y: 0.09 + (ph - 0.09) / 2, step: 0.1, r: 0.004 });
      K.box(pw + 0.024, 0.055, D - 0.046, { x: cx, y: 0.075, r: 0.012, step: 0.1 });
      for (const [fx, fz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) K.turn([[0.018, 0], [0.026, 0.008], [0.03, 0.026], [0.024, 0.042], [0.03, 0.05]], { x: cx + fx * (pw / 2 - 0.035), z: fz * (D / 2 - 0.065), seg: 16 });
      let y = ph - 0.012;
      for (const hh of [0.13, 0.19, 0.24]) {
        drawer(K, cx, y - hh / 2, D / 2 - 0.035, pw - 0.05, hh - 0.014);
        y -= hh;
      }
    }
    const mid = W - 2 * pw - 0.05;
    K.box(mid + 0.02, 0.125, D - 0.1, { y: ph - 0.0625, step: 0.1 });
    drawer(K, 0, ph - 0.0635, D / 2 - 0.05, mid - 0.03, 0.1);
    K.box(mid + 0.02, 0.5, 0.02, { y: 0.4, z: -D / 2 + 0.06, step: 0.12 });
  });
  stand(K);
}

function drawer(K, x, y, z, w, h) {
  K.box(w, h, 0.016, { x, y, z: z + 0.006, r: 0.004, step: 0.09 });
  const b = 0.006;
  for (const s of [-1, 1]) {
    K.box(w - 0.03, b, 0.005, { x, y: y + s * (h / 2 - 0.016), z: z + 0.016, r: 0.002 });
    K.box(b, h - 0.03, 0.005, { x: x + s * (w / 2 - 0.016), y, z: z + 0.016, r: 0.002 });
  }
  if (w > 0.36) for (const s of [-1, 1]) knob(K, x + s * w * 0.27, y, z + 0.014);
  else knob(K, x, y, z + 0.014);
}

/** The stand: a sloping board with a ledge, its cheeks and back pierced with stars, like the folding stands books are read from. */
function stand(K) {
  K.part('stand', STAND);
  K.mat('wood', [0.66, 0.45, 0.31]);
  // (in the open book's frame: x across, y up the page, z towards the reader)
  K.box(0.36, 0.25, 0.01, { y: 0.0, z: -0.012, r: 0.003, step: 0.05 });
  K.box(0.36, 0.014, 0.03, { y: -0.132, z: 0.0, r: 0.005, step: 0.05 });
  for (const s of [-1, 1]) K.box(0.012, 0.016, 0.02, { x: s * 0.1, y: -0.129, z: 0.018, r: 0.004 });
  const tint = [0.72, 0.5, 0.34];
  lattice(K, 6, 1, 0.056, place(0, 0.15, -0.012), 0.004, 0.006, tint);
  K.box(0.35, 0.009, 0.01, { y: 0.182, z: -0.011, r: 0.003 });
  K.box(0.35, 0.007, 0.01, { y: 0.1205, z: -0.011, r: 0.003 });
  for (const s of [-1, 1]) K.box(0.009, 0.066, 0.01, { x: s * 0.174, y: 0.152, z: -0.011, r: 0.003 });
  K.part('room');
  K.mat('wood', [0.6, 0.41, 0.28]);
  K.at(DESK, () => {
    // what carries it: a foot, and a prop behind
    K.box(0.32, 0.014, 0.24, { x: -0.1, y: DESK_TOP + 0.008, z: -0.05, r: 0.005, step: 0.05 });
    for (const s of [-1, 1]) {
      K.box(0.014, 0.012, 0.225, { x: -0.1 + s * 0.13, y: DESK_TOP + 0.082, z: -0.045, rx: 0.663, r: 0.004, step: 0.05 });
      K.box(0.014, 0.17, 0.014, { x: -0.1 + s * 0.13, y: DESK_TOP + 0.09, z: -0.125, r: 0.004, step: 0.05 });
    }
  });
}

function deskChair(K) {
  const at = place(1.36, 0, -0.5, Math.PI / 2 - 0.16);
  K.part('deskChair', at); // (it is drawn back while you sit on it: you don't see what you sit on)
  K.mat('wood', WALNUT);
  const w = 0.48;
  const d = 0.46;
  const y = 0.42;
  // legs: turned in front, raked behind (it faces +z)
  for (const s of [-1, 1]) {
    K.turn([[0.011, 0], [0.014, 0.01], [0.014, 0.05], [0.02, 0.06], [0.016, 0.072], [0.024, 0.3], [0.02, 0.325], [0.027, 0.335], [0.027, 0.42]], { x: s * (w / 2 - 0.03), z: d / 2 - 0.03, seg: 16 });
    K.rod([[s * (w / 2 - 0.035), 0, -d / 2 - 0.06], [s * (w / 2 - 0.035), 0.22, -d / 2], [s * (w / 2 - 0.035), 0.45, -d / 2 + 0.018], [s * (w / 2 - 0.03), 0.7, -d / 2 - 0.012], [s * (w / 2 - 0.02), 0.98, -d / 2 - 0.085]], (t) => 0.014 + 0.007 * Math.sin(Math.PI * Math.min(1, t * 1.4)), { seg: 10 });
    K.box(0.018, 0.05, d - 0.08, { x: s * (w / 2 - 0.03), y: y - 0.03, r: 0.004 });
    K.box(0.014, 0.02, d - 0.04, { x: s * (w / 2 - 0.032), y: 0.17, z: -0.02, r: 0.005 });
  }
  for (const s of [-1, 1]) K.box(w - 0.08, 0.05, 0.018, { y: y - 0.03, z: s * (d / 2 - 0.03), r: 0.004 });
  K.box(w - 0.07, 0.018, 0.014, { y: 0.17, z: 0.02, r: 0.005 });
  K.mat('linen', [0.66, 0.53, 0.39]);
  K.box(w, 0.075, d, { y: y + 0.03, z: 0.005, r: 0.03, step: 0.05, puff: 0.018 });
  // the back: upholstered, bowed, in a wooden frame
  const back = (z0, puff) => (u, v) => {
    const a = (u - 0.5) * 2;
    const hw = 0.198 + 0.02 * v;
    const t = 0.5 + v * 0.49 + 0.028 * v * (1 - a * a);
    return [a * hw, t, -d / 2 + 0.012 - 0.1 * v * v + 0.02 * a * a + z0 + puff * (1 - a ** 4) * (1 - (2 * v - 1) ** 4)];
  };
  K.sheet(back(0.012, 0.022), 14, 16, { size: [0.4, 0.5] });
  K.sheet(back(-0.018, -0.008), 14, 16, { flip: true, size: [0.4, 0.5] });
  K.mat('wood', WALNUT);
  const rim = (v0, u0, v1, u1, n) => Array.from({ length: n + 1 }, (_, i) => back(-0.003, 0)(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n));
  K.rod([...rim(0, 0, 1, 0, 10), ...rim(1, 0, 1, 1, 12).slice(1), ...rim(1, 1, 0, 1, 10).slice(1), ...rim(0, 1, 0, 0, 8).slice(1, -1)], 0.0165, { seg: 10, closed: true });
  K.part('room');
}

function smallTable(K) {
  const [x, , z] = TABLE;
  K.mat('wood', WALNUT);
  // a drum table: a round top, a panelled body on a plinth
  K.turn([[0, 0], [0.3, 0], [0.305, 0.012], [0.305, 0.05], [0.29, 0.065], [0.283, 0.075]], { x, z, seg: 48 });
  K.turn([[0.283, 0.075], [0.28, 0.2], [0.28, 0.4], [0.283, 0.585], [0.3, 0.6], [0.312, 0.618], [0.312, 0.628], [0.322, 0.634], [0.324, 0.646], [0.319, 0.658]], { x, z, seg: 48 });
  K.sheet((r, a) => [x + Math.sin(a * 2 * Math.PI) * 0.319 * r, 0.6585, z + Math.cos(a * 2 * Math.PI) * 0.319 * r], 8, 40, { uv: (r, a) => [Math.sin(a * 2 * Math.PI) * 0.32 * r, Math.cos(a * 2 * Math.PI) * 0.32 * r] });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    K.at(place(x, 0, z, a), () => {
      K.box(0.028, 0.51, 0.02, { y: 0.33, z: 0.28, r: 0.005, step: 0.1 });
      K.at(place(0, 0, 0, Math.PI / 10), () => {
        for (const y of [0.1, 0.56]) K.box(0.15, 0.028, 0.012, { y, z: 0.272, r: 0.004, step: 0.1 });
        K.box(0.1, 0.36, 0.012, { y: 0.33, z: 0.269, r: 0.005, step: 0.09 });
      });
    });
  }
  K.at(place(x, 0, z, 0.2), () => knob(K, 0.03, 0.36, 0.29));
}
