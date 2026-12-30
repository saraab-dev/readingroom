// Everything soft: the armchair, the knitted blanket (over its arm, and over your knees while you sit in it), the cushion,
// the rug. The blanket is knitted, not printed: every stitch is two lengths of thick yarn, laid along the cloth.
import { Vector3, CatmullRomCurve3 } from 'three';
import { place } from './kit.js';
import { CHAIR, LAP_TILT } from './plan.js';
import { smoothstep } from '../anim.js';

const LINEN = [0.77, 0.67, 0.53];
const YARN = [0.83, 0.73, 0.58];

export function soft(K) {
  K.part('room');
  K.at(CHAIR, () => {
    armchair(K);
    throwOver(K);
    cushion(K, place(0.02, 0.655, -0.12, 0.1, -0.36, 0.09));
  });
  rug(K);
  K.part('lap', CHAIR);
  lap(K);
  K.part('room');
}

function armchair(K) {
  K.mat('linen', LINEN);
  const s = 0.045;
  // base, back, arms, cushion
  K.box(0.86, 0.2, 0.74, { y: 0.2, z: 0.0, r: 0.035, step: s, puff: 0.006 });
  for (const q of [-1, 1]) {
    // arms: broad, rounded over the top
    K.box(0.155, 0.5, 0.8, { x: q * 0.37, y: 0.36, z: 0.015, r: 0.072, step: s, puff: 0.012 });
  }
  K.box(0.6, 0.16, 0.66, { y: 0.4, z: 0.06, r: 0.055, step: s, puff: 0.028 });
  // the back leans, and swells where shoulders have not yet been
  K.box(0.83, 0.64, 0.2, { y: 0.62, z: -0.325, rx: -0.16, r: 0.085, step: s, puff: 0.03 });
  K.box(0.585, 0.46, 0.15, { y: 0.67, z: -0.205, rx: -0.19, r: 0.065, step: s, puff: 0.035 });
  // piped seams
  const pipe = (pts, m) => K.rod(pts, 0.0042, { seg: 6, closed: true, at: m, k: 0.9 });
  const loop = (w, d, r, y) => {
    const out = [];
    for (let c = 0; c < 4; c++) {
      const cx = (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r);
      const cz = (c < 2 ? 1 : -1) * (d / 2 - r);
      for (let i = 0; i <= 5; i++) {
        const a = (c * Math.PI) / 2 + (i / 5) * (Math.PI / 2);
        out.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
      }
    }
    return out;
  };
  pipe(loop(0.604, 0.664, 0.055, 0.458), place(0, 0, 0.06));
  pipe(loop(0.604, 0.664, 0.055, 0.35), place(0, 0, 0.06));
  pipe(loop(0.589, 0.464, 0.065, 0.045), place(0, 0.67, -0.205, 0, Math.PI / 2 - 0.19));
  K.mat('wood', [0.36, 0.24, 0.17]);
  for (const [x, z] of [[-0.36, 0.32], [0.36, 0.32], [-0.36, -0.32], [0.36, -0.32]]) K.turn([[0.016, 0], [0.019, 0.004], [0.03, 0.1], [0.03, 0.11]], { x, z, seg: 16 });
}

/** Knit a cloth: S(u, v) → [x, y, z] (metres along its width and its length), `cols` × `rows` stitches of cw × rh. */
function knit(K, S, cols, rows, cw, rh) {
  K.mat('knit', YARN);
  const e = 0.004;
  const a = new Vector3();
  const b = new Vector3();
  const du = new Vector3();
  const dv = new Vector3();
  const n = new Vector3();
  const R = K.rand;
  // a leg: a short length of thick yarn, its ends tucked under its neighbours (they close to a point there)
  const LEN = 9;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const u0 = (c + 0.5 - cols / 2) * cw + (R() - 0.5) * cw * 0.05;
      const v0 = r * rh + (R() - 0.5) * rh * 0.08;
      const fat = 0.95 + R() * 0.12;
      const tone = 0.95 + R() * 0.09;
      for (const s of [-1, 1]) {
        const pts = [];
        const ts = [];
        for (let i = 0; i < LEN; i++) {
          const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / (LEN - 1));
          ts.push(t);
          const u = u0 + s * cw * (0.1 + 0.27 * t);
          const v = v0 + rh * (-0.45 + 1.9 * t);
          const h = cw * (-0.06 + 0.2 * Math.sin(Math.PI * Math.pow(t, 0.85)) - 0.1 * t);
          a.set(...S(u - e, v));
          b.set(...S(u + e, v));
          du.subVectors(b, a);
          a.set(...S(u, v - e));
          b.set(...S(u, v + e));
          dv.subVectors(b, a);
          n.crossVectors(dv, du).normalize();
          const p = S(u, v);
          pts.push([p[0] + n.x * h, p[1] + n.y * h, p[2] + n.z * h]);
        }
        K.rod(pts, (q) => cw * 0.285 * fat * Math.pow(Math.max(0, Math.sin(Math.PI * ts[Math.round(q * (LEN - 1))])), 0.62), { seg: 9, k: tone, uvR: s * cw * 0.27, bow: true });
      }
    }
}

/** A line through points, by its own length: → at(metres), len */
function along(points) {
  const curve = new CatmullRomCurve3(points.map(([x, y]) => new Vector3(x, y, 0)), false, 'centripetal');
  const N = 240;
  const pts = curve.getPoints(N);
  const L = [0];
  for (let i = 1; i <= N; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const len = L[N];
  return {
    len,
    at(s) {
      if (s <= 0) return [pts[0].x + ((pts[1].x - pts[0].x) * s) / L[1], pts[0].y + ((pts[1].y - pts[0].y) * s) / L[1]];
      if (s >= len) {
        const k = (s - len) / (L[N] - L[N - 1]);
        return [pts[N].x + (pts[N].x - pts[N - 1].x) * k, pts[N].y + (pts[N].y - pts[N - 1].y) * k];
      }
      let lo = 0;
      let hi = N;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (L[m] <= s) lo = m;
        else hi = m;
      }
      const k = (s - L[lo]) / (L[hi] - L[lo]);
      return [pts[lo].x + (pts[hi].x - pts[lo].x) * k, pts[lo].y + (pts[hi].y - pts[lo].y) * k];
    },
  };
}

/** Thrown over the arm: from the seat, over it, down to the floor, where it comes to lie. */
function throwOver(K) {
  const path = along([[0.04, 0.515], [-0.12, 0.52], [-0.24, 0.52], [-0.292, 0.575], [-0.325, 0.632], [-0.385, 0.65], [-0.455, 0.615], [-0.482, 0.5], [-0.492, 0.3], [-0.505, 0.11], [-0.545, 0.035], [-0.62, 0.028], [-0.7, 0.026]]);
  const cw = 0.052;
  const rh = 0.041;
  const cols = 13;
  const rows = Math.floor(path.len / rh);
  const S = (u, v) => {
    const t = v / path.len;
    const hang = smoothstep(0.42, 0.85, t);
    let [x, y] = path.at(v);
    const w = u / (cols * cw * 0.5); // −1 … 1 across
    // folds, deeper the lower they hang
    const f = Math.sin(u * 21 + 0.7 + Math.sin(v * 3.1) * 0.5) * 0.6 + Math.sin(u * 34 + 2.1) * 0.25;
    const deep = 0.004 + 0.034 * hang;
    const lying = smoothstep(0.87, 0.95, t);
    x -= (f + 0.5) * deep * (1 - lying * 0.4);
    y += lying * (f + 0.6) * 0.016 + 0.004 * Math.sin(u * 17 + v * 9);
    // it was thrown, not laid: askew, wider towards the floor, its corners lower
    const z = 0.115 + u * (0.92 + 0.3 * hang) + 0.06 * (t - 0.3) + 0.02 * Math.sin(v * 5);
    const front = Math.max(0, z - 0.4);
    y -= (1 - hang) * front * front * 7;
    y += (1 - smoothstep(0.1, 0.2, t)) * 0.004 * w;
    return [x, Math.max(0.018, y), z];
  };
  knit(K, (u, v) => S(-u, v), cols, rows, cw, rh);
}

/** Over your knees: it rises to them under the book, and falls away beyond and to either side. */
function lap(K) {
  const slope = Math.tan((LAP_TILT * Math.PI) / 180);
  const y0 = 0.735 - 0.028;
  const on = (f) => y0 + slope * (f - 0.5);
  const path = along([[0.02, 0.56], [0.14, 0.555], [0.24, 0.56], [0.33, on(0.35) - 0.006], [0.42, on(0.42)], [0.5, on(0.5)], [0.58, on(0.58)], [0.655, on(0.65)], [0.725, on(0.69) + 0.004], [0.79, 0.79], [0.835, 0.66], [0.855, 0.45], [0.865, 0.2], [0.88, 0.05]]);
  const cw = 0.047;
  const rh = 0.037;
  const cols = 28;
  const rows = Math.floor(path.len / rh);
  const S = (u, v) => {
    let [f, y] = path.at(v);
    const a = Math.abs(u);
    const t = v / path.len;
    const beyond = smoothstep(0.62, 0.8, t);
    // level under the book, falling off your knees at the sides
    const fall = smoothstep(0.2, 0.62, a);
    const under = (1 - smoothstep(0.17, 0.27, a)) * smoothstep(0.24, 0.32, t) * (1 - smoothstep(0.54, 0.62, t));
    y -= fall * 0.3 * (1 - 0.5 * beyond) + fall * fall * 0.05;
    const fold = Math.sin(u * 15 + v * 5.5 + 0.8) * 0.5 + Math.sin(u * 26 - v * 7 + 2.4) * 0.28 + Math.sin(v * 17 + u * 6) * 0.22;
    y += (1 - under) * fold * (0.013 + 0.012 * fall);
    // the book's weight: a little deeper where it lies
    y -= under * 0.004;
    f -= beyond * fold * 0.02 - beyond * 0.05 * a;
    return [u * (1 - 0.13 * fall), y, f];
  };
  // (S's width runs the other way for you, sitting there: mirrored, so that the stitches lie face up)
  knit(K, (u, v) => S(-u, v), cols, rows, cw, rh);
}

function cushion(K, at) {
  K.mat('cushion');
  const w = 0.215;
  const f = (side) => (u, v) => {
    const a = (u - 0.5) * 2;
    const b = (v - 0.5) * 2;
    // corners drawn out to points, a dent where somebody patted it
    const x = a * w * (1 - 0.085 * (1 - b * b));
    const y = b * w * (1 - 0.085 * (1 - a * a));
    const full = Math.pow(Math.max(0, (1 - a ** 4) * (1 - b ** 4)), 0.62);
    const dent = 0.014 * Math.exp(-((a - 0.1) ** 2 * 5 + (b - 0.55) ** 2 * 7));
    const crease = 0.0032 * Math.sin(a * 9 + b * 5) * (1 - full) + 0.002 * Math.sin((a - b) * 13);
    return [x, y, side * (0.072 * full - dent * full) + crease];
  };
  K.sheet(f(1), 26, 26, { at, uv: (u, v) => [u, v] });
  K.sheet(f(-1), 26, 26, { at, flip: true, uv: (u, v) => [u, v] });
  K.mat('linen', [0.12, 0.17, 0.1]);
  const rim = [];
  for (let c = 0; c < 4; c++) for (let i = 0; i < 9; i++) {
    const t = i / 9;
    const [u, v] = [[t, 0], [1, t], [1 - t, 1], [0, 1 - t]][c];
    rim.push(f(1)(u, v));
  }
  K.rod(rim, 0.0036, { seg: 6, closed: true, at });
}

export const RUG = { x0: -1.42, x1: 1.5, z0: -1.42, z1: 2.02 };
function rug(K) {
  const { x0, x1, z0, z1 } = RUG;
  const lie = (x, z) => 0.0115 + 0.0012 * Math.sin(x * 5 + z * 3) + 0.0008 * Math.sin(z * 11 - x * 4);
  K.mat('rug');
  K.sheet((u, v) => {
    const x = x0 + (x1 - x0) * u;
    const z = z1 + (z0 - z1) * v;
    const e = Math.min(u * (x1 - x0), (1 - u) * (x1 - x0), v * (z1 - z0), (1 - v) * (z1 - z0));
    return [x, e < 0.006 ? 0.002 : lie(x, z), z];
  }, 76, 88, { uv: (u, v) => [u, v] });
  // its fringe
  K.mat('knit', [0.8, 0.7, 0.54]);
  const R = K.rand;
  for (const [x, d] of [[x0, -1], [x1, 1]])
    for (let z = z0 + 0.008; z < z1; z += 0.0135) {
      const l = 0.055 + R() * 0.02;
      const bend = (R() - 0.5) * 0.03;
      K.rod([[x - d * 0.004, 0.009, z], [x + d * l * 0.4, 0.0045, z + bend * 0.3], [x + d * l, 0.0035, z + bend]], (t) => 0.0022 + 0.0012 * t, { seg: 4, k: 0.85 + R() * 0.25 });
    }
}
