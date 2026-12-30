// The room itself: walls, floor, the arched window, the doorway, the hall you arrive in, and the door.
import { place, starLines } from './kit.js';
import { ROOM, DOOR, HALL, WINDOW } from './plan.js';

const { x: X, back: B, front: F, h: H, wall: W } = ROOM;
const WALL = [0.8, 0.69, 0.55];
const TRIM = [0.86, 0.77, 0.64];

/** The outline of the window (or of anything arched like it), from the foot of its right side up and over. `o`: this much wider. */
export function archLine(o = 0, foot = WINDOW.sill, n = 24) {
  const { w, spring } = WINDOW;
  const out = [[w + o, foot], [w + o, (foot + spring) / 2]];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    out.push([Math.cos(a) * (w + o), spring + Math.sin(a) * (w + o)]);
  }
  out.push([-w - o, (foot + spring) / 2], [-w - o, foot]);
  return out;
}

export function house(K) {
  K.part('room');
  walls(K);
  windowIn(K);
  floor(K);
  doorway(K);
  hall(K);
  door(K);
}

const flat = (K, a, b, c, step = 0.07, o = {}) => {
  // a corner, and the two next to it
  const u = b.map((v, i) => v - a[i]);
  const v = c.map((q, i) => q - a[i]);
  const lu = Math.hypot(...u);
  const lv = Math.hypot(...v);
  K.sheet((s, t) => a.map((q, i) => q + u[i] * s + v[i] * t), Math.max(1, Math.ceil(lu / step)), Math.max(1, Math.ceil(lv / step)), { size: [lu, lv], ...o });
};

function walls(K) {
  K.mat('wall', WALL);
  const { w, sill, spring } = WINDOW;
  const top = spring + w;
  // the back wall, round the window
  flat(K, [-X, 0, B], [-w, 0, B], [-X, H, B]);
  flat(K, [w, 0, B], [X, 0, B], [w, H, B]);
  flat(K, [-w, 0, B], [w, 0, B], [-w, sill, B]);
  K.sheet((u, v) => {
    const x = -w + 2 * w * u;
    const y0 = spring + Math.sqrt(Math.max(0, w * w - x * x));
    return [x, y0 + (H - y0) * v, B];
  }, 40, 18, { size: [2 * w, H - top] });
  flat(K, [-X, 0, F], [-X, 0, B], [-X, H, F]);
  flat(K, [X, 0, B], [X, 0, F], [X, H, B]);
  // the wall you come through
  flat(K, [DOOR.x0, 0, F], [-X, 0, F], [DOOR.x0, H, F], 0.1);
  flat(K, [X, 0, F], [DOOR.x1, 0, F], [X, H, F], 0.1);
  flat(K, [DOOR.x1, DOOR.h, F], [DOOR.x0, DOOR.h, F], [DOOR.x1, H, F], 0.1);
  K.mat('wall', [0.84, 0.77, 0.66]);
  flat(K, [-X, H, B], [X, H, B], [-X, H, F], 0.14);

  K.mat('trim', TRIM);
  // skirting, picture rail, cornice
  const skirt = [[0, 0], [0.022, 0], [0.022, 0.1], [0.016, 0.108], [0.016, 0.125], [0.008, 0.14], [0, 0.145]];
  const cornice = [[0, -0.16], [0.012, -0.16], [0.016, -0.13], [0.05, -0.09], [0.075, -0.05], [0.105, -0.04], [0.11, 0], [0, 0]];
  const run = (pts, prof, y) => K.mould(pts.map(([x, z]) => [x, y, z]), prof, [0, 1, 0]);
  const fine = (pts) => pts.flatMap(([x, z], i) => {
    if (i === pts.length - 1) return [[x, z]];
    const [a, b] = pts[i + 1];
    const n = Math.ceil(Math.hypot(a - x, b - z) / 0.1);
    return Array.from({ length: n }, (_, k) => [x + ((a - x) * k) / n, z + ((b - z) * k) / n]);
  });
  run(fine([[DOOR.x0 - 0.1, F], [-X, F], [-X, B], [X, B], [X, F], [DOOR.x1 + 0.1, F]].reverse()), skirt, 0);
  run(fine([[DOOR.x0 - 0.1, F], [-X, F], [-X, B], [X, B], [X, F], [DOOR.x1 + 0.1, F]].reverse()), cornice, H);
  // the panels on the right-hand wall, over the desk and beside it
  const frame = [[0, 0], [0.004, 0.01], [0.012, 0.014], [0.02, 0.008], [0.026, 0.008], [0.03, 0]];
  for (const [z0, z1] of [[-0.56, 0.36], [0.52, 1.5]]) {
    const ring = [[z0, 0.32], [z1, 0.32], [z1, 2.92], [z0, 2.92]];
    const pts = ring.flatMap(([z, y], i) => {
      const [a, b] = ring[(i + 1) % 4];
      return Array.from({ length: 16 }, (_, k) => [X, y + ((b - y) * k) / 16, z + ((a - z) * k) / 16]);
    });
    K.mould(pts, frame, [-1, 0, 0], { closed: true });
  }
}

function windowIn(K) {
  const { w, sill, spring } = WINDOW;
  K.mat('trim', TRIM);
  const line = archLine(0);
  const at = (o, i) => {
    const [x, y] = line[i];
    const a = y > spring ? [x / w, (y - spring) / w] : [Math.sign(x), 0];
    return [x + a[0] * o, y + a[1] * o];
  };
  // the reveal
  const n = line.length - 1;
  K.sheet((u, v) => {
    const f = u * n;
    const i = Math.min(n - 1, Math.floor(f));
    const [x, y] = [0, 1].map((k) => line[i][k] + (line[i + 1][k] - line[i][k]) * (f - i));
    return [x, y, B - 0.24 * v];
  }, 56, 5, { flip: true, size: [4.4, 0.24] });
  // its architrave: two rounds and a broad band, as on the drawing
  K.mould(line.map(([x, y]) => [x, y, B]).reverse(), [[0, 0], [0, 0.02], [0.012, 0.03], [0.026, 0.03], [0.034, 0.02], [0.12, 0.02], [0.128, 0.034], [0.145, 0.04], [0.162, 0.034], [0.168, 0]].map(([a, b]) => [a - 0.004, b]), [0, 0, 1], { });
  // the sill
  K.box(2 * w + 0.46, 0.04, 0.4, { y: sill - 0.02, z: B - 0.06, r: 0.012, step: 0.08 });
  K.box(2 * w + 0.36, 0.075, 0.035, { y: sill - 0.075, z: B + 0.018, r: 0.008, step: 0.08 });
  // sash and bars
  K.mat('trim', [0.6, 0.47, 0.35]);
  const z = B - 0.13;
  K.mould(line.map((_, i) => [...at(-0.045, i), z]).reverse(), [[0, -0.02], [0, 0.02], [0.05, 0.026], [0.05, -0.02]], [0, 0, 1], {});
  K.box(2 * w, 0.055, 0.045, { y: sill + 0.027, z });
  const bar = (x0, y0, x1, y1) => {
    const l = Math.hypot(x1 - x0, y1 - y0);
    K.box(Math.abs(x1 - x0) > 0.01 ? l : 0.026, Math.abs(x1 - x0) > 0.01 ? 0.026 : l, 0.04, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z, r: 0.007, step: 0.1 });
  };
  for (const x of [-w / 3, w / 3]) bar(x, sill, x, spring + Math.sqrt(w * w - x * x) - 0.03);
  for (const y of [sill + 0.53, sill + 1.06]) bar(-w + 0.02, y, w - 0.02, y);
  bar(-w + 0.02, sill + 1.06 + 0.4, w - 0.02, sill + 1.06 + 0.4);
  K.mat('glass');
  flat(K, [-w, sill, z], [w, sill, z], [-w, spring + w, z], 0.6);
  // the garden: a picture, far enough off to move behind the bars
  K.mat('garden');
  K.sheet((u, v) => [-5 + 10 * u, -1.4 + 7 * v, B - 3.2], 1, 1, { uv: (u, v) => [u, v] });
}

function floor(K) {
  K.mat('gap', [0.05, 0.03, 0.02]);
  flat(K, [-X, -0.004, F + W], [X, -0.004, F + W], [-X, -0.004, B], 0.5);
  // herringbone, laid towards the window: every block its own piece of wood
  K.mat('floor');
  const l = 0.42;
  const w = 0.07;
  const s = Math.SQRT1_2;
  const block = (x, z, a) => {
    const cx = (x + z) * s;
    const cz = (x - z) * s;
    if (Math.abs(cx) > X + 0.25 || cz < B - 0.25 || cz > F + W + 0.1) return;
    const k = 0.78 + K.rand() * 0.44;
    const u0 = K.rand() * 5;
    const v0 = K.rand() * 5;
    const red = 0.94 + K.rand() * 0.12;
    const [ux, uz] = a ? [s, -s] : [s, s];
    const [vx, vz] = a ? [s, s] : [-s, s];
    const hl = l / 2 - 0.0011;
    const hw = w / 2 - 0.0011;
    K.sheet((u, v) => {
      const p = (u - 0.5) * 2 * hl;
      const q = (v - 0.5) * 2 * hw;
      return [Math.max(-X, Math.min(X, cx + ux * p + vx * q)), 0, Math.max(B, Math.min(F + W, cz + uz * p + vz * q))];
    }, 6, 1, { flip: true, uv: (u, v) => [u0 + u * l, v0 + v * w], tint: [k * red, k, k / red] });
  };
  const n = 60;
  for (let i = -n; i < n; i++)
    for (let j = -14; j < 14; j++) {
      // in the pattern's own frame (turned by 45° below)
      const px = i * w + j * l;
      const pz = i * w - j * l;
      block(px + l / 2, pz + w / 2, false);
      block(px + w / 2, pz + w + l / 2 - 0, true);
    }
}

function doorway(K) {
  K.mat('wood', DOORWOOD);
  const { x0, x1, h } = DOOR;
  const t = W + 0.02;
  const z = F + W / 2;
  // lining
  K.box(0.03, h, t, { x: x0 - 0.015, y: h / 2, z });
  K.box(0.03, h, t, { x: x1 + 0.015, y: h / 2, z });
  K.box(x1 - x0 + 0.06, 0.03, t, { y: h + 0.015, x: (x0 + x1) / 2, z });
  // stops the door shuts against
  for (const [x, a, b] of [[x0 + 0.008, 0.016, h], [x1 - 0.008, 0.016, h]]) K.box(a, b, 0.05, { x, y: h / 2, z: F + 0.09 });
  K.box(x1 - x0, 0.016, 0.05, { x: (x0 + x1) / 2, y: h - 0.008, z: F + 0.09 });
  K.box(x1 - x0, 0.018, t + 0.04, { x: (x0 + x1) / 2, y: 0.009, z, r: 0.008 });
  // architraves, inside and out
  const prof = [[0, 0], [0, 0.016], [0.01, 0.022], [0.02, 0.016], [0.07, 0.018], [0.082, 0.032], [0.1, 0.034], [0.11, 0.026], [0.11, 0]];
  const up = (z1, dir) => {
    const line = [[x0 - 0.01, 0], [x0 - 0.01, h * 0.33], [x0 - 0.01, h * 0.66], [x0 - 0.01, h + 0.01], [(x0 + x1) / 2, h + 0.01], [x1 + 0.01, h + 0.01], [x1 + 0.01, h * 0.66], [x1 + 0.01, h * 0.33], [x1 + 0.01, 0]].map(([x, y]) => [x, y, z1]);
    K.mould(dir > 0 ? line : line.reverse(), prof.map(([a, b]) => [dir > 0 ? -a : -a, b]).reverse(), [0, 0, dir]);
  };
  up(F + W + 0.002, 1);
  up(F - 0.002, -1);
  // over the door outside: a frieze of stars, and a cornice to carry it
  const cx = (x0 + x1) / 2;
  const w = x1 - x0 + 0.26;
  const zz = F + W;
  K.box(w, 0.2, 0.03, { x: cx, y: h + 0.23, z: zz + 0.012 });
  K.box(w + 0.05, 0.03, 0.06, { x: cx, y: h + 0.135, z: zz + 0.02, r: 0.01 });
  K.box(w + 0.08, 0.035, 0.085, { x: cx, y: h + 0.345, z: zz + 0.03, r: 0.012 });
  K.box(w + 0.16, 0.03, 0.12, { x: cx, y: h + 0.378, z: zz + 0.045, r: 0.012 });
  lattice(K, 8, 1, 0.15, place(cx, h + 0.23, zz + 0.029), 0.007, 0.009, DOORWOOD.map((v) => v * 1.25));
}

/** Strapwork of eight-pointed stars, laid on a panel. */
export function lattice(K, n, m, pitch, at, w = 0.006, t = 0.006, tint) {
  // (a material of its own, so that the baker can leave it out of the way of the light: it is only just raised)
  const was = K.m;
  K.mat(was + 'Lace', tint);
  K.at(at, () => {
    for (const [a, b, c, d] of starLines(n, m, pitch)) {
      const l = Math.hypot(c - a, d - b);
      K.bar(l + w * 0.7, w, t, { at: place((a + c) / 2, (b + d) / 2, 0, 0, 0, Math.atan2(d - b, c - a)), tint });
    }
  });
  K.mat(was, tint);
}

const DOORWOOD = [0.62, 0.44, 0.33];
const PLASTER = [0.7, 0.58, 0.45];

function hall(K) {
  K.part('hall');
  K.mat('wall', PLASTER);
  const { x, end, h } = HALL;
  const z = F + W;
  flat(K, [-x, 0, z], [DOOR.x0, 0, z], [-x, h, z], 0.06);
  flat(K, [DOOR.x1, 0, z], [x, 0, z], [DOOR.x1, h, z], 0.06);
  flat(K, [DOOR.x0, DOOR.h, z], [DOOR.x1, DOOR.h, z], [DOOR.x0, h, z], 0.06);
  flat(K, [-x, 0, end], [-x, 0, z], [-x, h, end], 0.16);
  flat(K, [x, 0, z], [x, 0, end], [x, h, z], 0.16);
  flat(K, [x, 0, end], [-x, 0, end], [x, h, end], 0.3);
  flat(K, [-x, h, z], [x, h, z], [-x, h, end], 0.2);
  K.mat('stone', [0.5, 0.37, 0.27]);
  flat(K, [-x, 0, end], [x, 0, end], [-x, 0, z], 0.08);
  K.mat('trim', [0.74, 0.62, 0.48]);
  const skirt = [[0, 0], [0.022, 0], [0.022, 0.12], [0.012, 0.14], [0, 0.145]];
  const seg = (a, b) => K.mould(Array.from({ length: 20 }, (_, i) => a.map((v, k) => v + ((b[k] - v) * i) / 19)), skirt, [0, 1, 0]);
  seg([DOOR.x0 - 0.12, 0, z], [-x, 0, z]);
  seg([x, 0, z], [DOOR.x1 + 0.12, 0, z]);
  seg([-x, 0, z], [-x, 0, end]);
  seg([x, 0, end], [x, 0, z]);
  K.part('room');
}

/** The door: its own part, turning about its hinges. Its frame: x from the hinge to the lock, z towards the hall. */
function door(K) {
  const w = DOOR.x1 - DOOR.x0 - 0.008;
  const h = DOOR.h - 0.028;
  const t = DOOR.t;
  K.part('door', place(DOOR.x0 + 0.004, 0.02, F + 0.06 - t / 2));
  K.mat('wood', DOORWOOD);
  const st = 0.125; // stiles
  const rails = [[0, 0.24], [0.8, 0.15], [1.52, 0.12], [h - 0.13, 0.13]];
  const y = (r) => r[0] + r[1] / 2;
  K.box(st, h, t, { x: st / 2, y: h / 2, step: 0.08 });
  K.box(st, h, t, { x: w - st / 2, y: h / 2, step: 0.08 });
  for (const r of rails) K.box(w - 2 * st, r[1], t - 0.001, { x: w / 2, y: y(r), step: 0.08 });
  const inner = w - 2 * st;
  const mould = [[0, 0.0], [0.004, 0.006], [0.012, 0.007], [0.018, 0.0], [0.022, -0.004], [0.03, -0.012]];
  const panel = (x, y0, pw, ph, star) => {
    // a raised field, bevelled all round, on either side; a carved one towards the top
    K.box(pw - 0.004, ph - 0.004, 0.018, { x, y: y0, r: 0.002, step: 0.07 });
    if (!star) K.box(pw - 0.09, ph - 0.09, t - 0.014, { x, y: y0, r: 0.011, step: 0.07 });
    for (const s of [1, -1]) {
      const ring = [[-pw / 2, -ph / 2], [pw / 2, -ph / 2], [pw / 2, ph / 2], [-pw / 2, ph / 2]];
      const pts = ring.flatMap(([a, b], i) => {
        const [c, d] = ring[(i + 1) % 4];
        return Array.from({ length: 5 }, (_, k) => [x + (a + ((c - a) * k) / 5) , y0 + b + ((d - b) * k) / 5, (s * t) / 2 - s * 0.004]);
      });
      K.mould(s > 0 ? pts : pts.reverse(), mould.map(([o, u]) => [-o, u]).reverse(), [0, 0, s], { closed: true });
    }
  };
  const mid = 0.09;
  const half = (inner - mid) / 2;
  for (const [i, tall] of [[0, true], [1, false]]) {
    const a = rails[i][0] + rails[i][1];
    const b = rails[i + 1][0];
    if (tall) {
      K.box(mid, b - a, t - 0.001, { x: w / 2, y: (a + b) / 2, step: 0.08 });
      for (const s of [-1, 1]) panel(w / 2 + (s * (mid + half)) / 2, (a + b) / 2, half, b - a);
    } else {
      panel(w / 2, (a + b) / 2, inner, b - a, true);
      const m = place(w / 2, (a + b) / 2, 0.009);
      const P = 0.1428;
      const tint = DOORWOOD.map((v) => v * 1.18);
      lattice(K, 5, 4, P * 0.995, m, 0.009, 0.012, tint);
      lattice(K, 5, 4, P * 0.995, m.clone().multiply(place(0, 0, -0.018, Math.PI)), 0.009, 0.012, tint);
    }
  }
  {
    const a = rails[2][0] + rails[2][1];
    const b = rails[3][0];
    panel(w / 2, (a + b) / 2, inner, b - a);
  }
  // brass: hinges, a backplate either side
  K.mat('brass');
  for (const hy of [0.24, 1.08, 1.9]) {
    K.rod([[-0.004, hy - 0.05, -t / 2 - 0.004], [-0.004, hy + 0.05, -t / 2 - 0.004]], 0.007, { seg: 10 });
    K.turn([[0, -0.012], [0.005, -0.008], [0.008, 0]], { x: -0.004, y: hy - 0.05, z: -t / 2 - 0.004, seg: 10 });
    K.turn([[0.008, 0], [0.005, 0.008], [0, 0.012]], { x: -0.004, y: hy + 0.05, z: -t / 2 - 0.004, seg: 10 });
    K.box(0.034, 0.1, 0.003, { x: 0.018, y: hy, z: -t / 2 - 0.0005, r: 0.0012 });
  }
  const hx = w - 0.064;
  for (const s of [1, -1]) {
    K.box(0.056, 0.21, 0.005, { x: hx, y: 1.0, z: s * (t / 2 + 0.002), r: 0.0022, step: 0.03 });
    K.turn([[0, 0], [0.006, 0], [0.006, 0.004], [0, 0.004]], { at: place(hx, 0.925, s * (t / 2 + 0.004), 0, (s * Math.PI) / 2), seg: 10 });
  }
  // the handle: its own part, turning in the door
  for (const s of [1, -1]) {
    K.part(s > 0 ? 'knobOut' : 'knobIn', K.parts.get('door').matrix.clone().multiply(place(hx, 1.03, s * (t / 2 + 0.004), 0, (s * Math.PI) / 2)));
    K.mat('brass');
    K.turn([[0.027, 0], [0.027, 0.004], [0.022, 0.008], [0.013, 0.011], [0.0105, 0.018], [0.0105, 0.034], [0.015, 0.038], [0.024, 0.043], [0.0295, 0.052], [0.0305, 0.061], [0.027, 0.07], [0.019, 0.0765], [0.012, 0.0785], [0, 0.079]], { seg: 32 });
  }
  K.part('room');
}
