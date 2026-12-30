// Paints the library's surfaces (assets/room/*.webp): rug, cloth, yarn, leather, garden, picture. Needs ffmpeg.
//   node tools/textures.mjs            all of them, side by side
//   node tools/textures.mjs rug        one
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { rng, clamp, lerp, smoothstep } from '../js/anim.js';

const OUT = fileURLToPath(new URL('../assets/room/', import.meta.url));

// ------------------------------------------------------------------ noise that repeats after `per` cells
function noise(seed) {
  const R = rng(seed);
  const t = Float32Array.from({ length: 4096 }, () => R());
  const at = (x, y, px, py) => t[((((x % px) + px) % px) * 157 + (((y % py) + py) % py) * 311 + 17) & 4095];
  const n = (x, y, px, py = px) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const u = x - x0, v = y - y0;
    const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return lerp(lerp(at(x0, y0, px, py), at(x0 + 1, y0, px, py), a), lerp(at(x0, y0 + 1, px, py), at(x0 + 1, y0 + 1, px, py), a), b);
  };
  n.fbm = (u, v, f, o = 5) => {
    let s = 0, k = 0.5, q = 0;
    for (let i = 0; i < o; i++, f *= 2, k *= 0.5) { s += k * n(u * f, v * f, f); q += k; }
    return s / q;
  };
  return n;
}
const srgb = (v) => clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1) * 255;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

function write(name, w, h, fn, { q = 84, linear = true, gray = false } = {}) {
  const buf = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = fn((x + 0.5) / w, (y + 0.5) / h, x, y);
      const o = (y * w + x) * 3;
      for (let k = 0; k < 3; k++) { const v = gray ? c : c[k]; buf[o + k] = linear && !gray ? srgb(v) : clamp(v, 0, 1) * 255; }
    }
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-c:v', 'libwebp', '-quality', String(q), OUT + name + '.webp'], { input: buf });
  if (r.status) throw new Error(name + ': ' + r.stderr);
}

/** Distance to the outline of an eight-pointed star (two squares, one turned) of radius R; below 0 inside. */
const star = (x, y, R) => {
  const q = R * Math.SQRT1_2;
  const a = Math.max(Math.abs(x), Math.abs(y)) - q;
  const b = (Math.abs(x) + Math.abs(y)) * Math.SQRT1_2 - q;
  return Math.min(a, b);
};
/** A flower of n petals: 1 inside … 0 */
const flower = (x, y, R, n, turn = 0) => {
  const r = Math.hypot(x, y) / R;
  const a = Math.atan2(y, x) * n / 2 + turn;
  const edge = 0.52 + 0.48 * Math.sqrt(Math.abs(Math.cos(a)));
  const vein = 0.1 * smoothstep(0.96, 1, Math.abs(Math.cos(a)));
  return smoothstep(0.04, -0.04, r - edge) * (1 - smoothstep(0.24, 0.2, r) * smoothstep(0.1, 0.14, r)) - vein * (r < edge);
};

const PAINT = {
  rug() {
    const W = 2.92, H = 3.44; // metres (soft.js: RUG)
    const N = noise(0.21);
    const GREEN = [0.036, 0.062, 0.034], DEEP = [0.022, 0.04, 0.024], CREAM = [0.46, 0.345, 0.2], RUST = [0.2, 0.1, 0.045], SAGE = [0.12, 0.15, 0.08];
    const w = 1536, h = Math.round((w * H) / W);
    /** the field: rosettes in a net of stars, and vines curling between them. → how much is cream, and rust */
    const field = (x, y) => {
      const P = 0.46;
      const row = Math.floor(y / (P / 2));
      const cx = (((x / P + (row & 1 ? 0.5 : 0)) % 1) + 1) % 1 - 0.5;
      const cy = (((y / (P / 2)) % 1) + 1) % 1 - 0.5;
      // nearest centre of the staggered net
      let best = 9, bx = 0, by = 0;
      for (const [dx, dy] of [[0, 0], [0.5, 1], [-0.5, 1], [0.5, -1], [-0.5, -1]]) {
        const ex = (cx - dx) * P, ey = ((cy - dy) * P) / 2;
        const d = Math.hypot(ex, ey);
        if (d < best) { best = d; bx = ex; by = ey; }
      }
      let c = 0, r = 0;
      c = Math.max(c, flower(bx, by, 0.054, 8));
      const s = star(bx, by, 0.085);
      c = Math.max(c, smoothstep(0.0042, 0.0022, Math.abs(s)));
      const s2 = star(bx, by, 0.099);
      c = Math.max(c, 0.7 * smoothstep(0.0024, 0.0012, Math.abs(s2)));
      if (s < -0.004 && best > 0.052) r = 0.8;
      // tendrils: leaves along two crossing waves
      for (const q of [1, -1]) {
        const t = (x * q + y) * Math.SQRT1_2, u = (x * q - y) * Math.SQRT1_2;
        const wave = 0.03 * Math.sin((t * Math.PI * 2 * 2) / (P * Math.SQRT1_2));
        const L = P * Math.SQRT1_2;
        const e = ((((u - wave) / L + 0.5) % 1) + 1) % 1 * L - L / 2;
        const off = Math.abs(e) - 0;
        if (s2 > 0.004) {
          c = Math.max(c, smoothstep(0.0036, 0.002, off));
          const k = 0.054;
          const g = ((t / k) % 1 + 1) % 1 - 0.5;
          const side = Math.floor(t / k) & 1 ? 1 : -1;
          const lx = g * k, ly = e * side - 0.017;
          const a = 0.7;
          const px = lx * Math.cos(a) - ly * Math.sin(a), py = lx * Math.sin(a) + ly * Math.cos(a);
          c = Math.max(c, smoothstep(1.05, 0.9, (px / 0.0065) ** 2 + (Math.abs(py) / 0.0185) ** 1.6));
        }
      }
      return [c, r];
    };
    write('rug', w, h, (u, v) => {
      const x = u * W, y = v * H;
      const e = Math.min(x, W - x, y, H - y);
      const alongY = Math.min(x, W - x) < Math.min(y, H - y);
      const t = alongY ? y - H / 2 : x - W / 2;
      let col, cream = 0, rust = 0;
      const line = (at, wd) => smoothstep(wd / 2 + 0.0012, wd / 2 - 0.0012, Math.abs(e - at));
      col = GREEN;
      if (e < 0.4) {
        col = e < 0.075 || (e > 0.325 && e < 0.4) ? DEEP : mix(GREEN, DEEP, 0.5);
        cream = Math.max(line(0.022, 0.006), line(0.075, 0.008), line(0.088, 0.003), line(0.325, 0.008), line(0.312, 0.003), line(0.395, 0.009));
        // small guards: a running row of lozenges; the great border: stars and flowers by turns
        const bead = (at, k, r) => { const g = ((t / k) % 1 + 1.5) % 1 - 0.5; return smoothstep(1.1, 0.85, (Math.abs(g * k) + Math.abs(e - at)) / r); };
        cream = Math.max(cream, bead(0.048, 0.036, 0.0125), bead(0.36, 0.044, 0.0155));
        if (e > 0.095 && e < 0.305) {
          const k = 0.2;
          const i = Math.floor(t / k + 0.5);
          const g = t - i * k, d = e - 0.2;
          if (i & 1) {
            cream = Math.max(cream, smoothstep(0.005, 0.0028, Math.abs(star(g, d, 0.08))), flower(g, d, 0.05, 8, 0.4));
            if (star(g, d, 0.08) < -0.004) rust = 0.9;
          } else {
            cream = Math.max(cream, flower(g, d, 0.036, 6));
            for (const q of [0, 1, 2, 3]) {
              const a = Math.PI / 4 + (q * Math.PI) / 2;
              const px = g * Math.cos(a) + d * Math.sin(a), py = -g * Math.sin(a) + d * Math.cos(a);
              cream = Math.max(cream, smoothstep(1.08, 0.9, ((px - 0.064) / 0.03) ** 2 + (py / 0.0095) ** 2));
            }
          }
        }
      } else [cream, rust] = field(x - W / 2, y - H / 2);
      // worn where people walk; wool takes dye unevenly, each row of knots its own
      const wear = N.fbm(u, v, 6, 6);
      const fine = N.fbm(u, v, 90, 3);
      const worn = smoothstep(0.42, 0.66, wear) * 0.5 + smoothstep(0.55, 0.72, fine) * 0.4;
      col = mix(col, RUST, rust * 0.55);
      col = mix(col, CREAM, clamp(cream * (0.93 - worn), 0, 1));
      col = mix(col, SAGE, smoothstep(0.5, 0.75, wear) * 0.28 * (1 - cream));
      const row = N(0.5, y * 260, 7, 4000), kn = N(x * 420, y * 260, 1300, 1000);
      const k = (0.86 + 0.2 * row) * (0.78 + 0.44 * kn) * (0.88 + 0.26 * wear);
      return col.map((c) => c * k);
    }, { q: 86 });
  },
  linen() {
    const N = noise(0.4);
    write('linen', 512, 512, (u, v) => {
      const n = 46;
      const x = u * n + 0.3 * (N.fbm(u, v, 8, 3) - 0.5), y = v * n + 0.3 * (N.fbm(v, u, 8, 3) - 0.5);
      const over = (Math.floor(x) + Math.floor(y)) & 1;
      const a = Math.sin(Math.PI * (x % 1 + 1)), b = Math.sin(Math.PI * (y % 1 + 1));
      const fx = Math.abs(a), fy = Math.abs(b);
      const slubX = 0.75 + 0.5 * N(Math.floor(x) * 3 + 0.5, v * 14, 138, 14), slubY = 0.75 + 0.5 * N(u * 14, Math.floor(y) * 3 + 0.5, 14, 138);
      return clamp((over ? fx * slubX * (0.6 + 0.4 * fy) : fy * slubY * (0.6 + 0.4 * fx)) * 0.85, 0, 1);
    }, { gray: true, q: 80 });
  },
  yarn() {
    // plied: strands run slantwise round it, hairs over them. u along the yarn
    const N = noise(0.77);
    write('yarn', 512, 256, (u, v) => {
      const s = (u * 3 + v * 4) + 0.22 * (N(u * 12, v * 6, 12, 6) - 0.5);
      const ply = Math.pow(Math.abs(Math.sin(Math.PI * s)), 0.6);
      const hair = N(u * 30 + v * 40, v * 90 - u * 68, 4000) * 0.6 + N(u * 120, v * 120, 120) * 0.4;
      return clamp(ply * 0.55 + hair * 0.36, 0, 1);
    }, { gray: true, q: 82 });
  },
  leather() {
    const N = noise(0.13);
    // pebbled grain: cells
    const R = rng(0.3);
    const n = 40;
    const p = Array.from({ length: n * n }, () => [R(), R()]);
    write('leather', 512, 512, (u, v) => {
      const x = u * n, y = v * n;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      let a = 9, b = 9;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const q = p[((x0 + i + n) % n) * n + ((y0 + j + n) % n)];
        const d = Math.hypot(x0 + i + q[0] - x, y0 + j + q[1] - y);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return clamp(0.35 + smoothstep(0, 0.32, b - a) * 0.45 + (N.fbm(u, v, 24, 4) - 0.5) * 0.5, 0, 1);
    }, { gray: true, q: 80 });
  },
  plaster() {
    const N = noise(0.93);
    write('plaster', 512, 512, (u, v) => clamp(0.5 + (N.fbm(u, v, 5, 6) - 0.5) * 1.1 + (N.fbm(u + 0.3, v, 60, 3) - 0.5) * 0.4, 0, 1), { gray: true, q: 72 });
  },
  cushion() {
    // green velvet, sprigs worked in gold thread
    const N = noise(0.55);
    const R = rng(0.61);
    const S = 768;
    const gold = new Float32Array(S * S);
    const dab = (x, y, r, k = 1) => {
      for (let j = Math.max(0, Math.floor(y - r - 1)); j <= Math.min(S - 1, y + r + 1); j++)
        for (let i = Math.max(0, Math.floor(x - r - 1)); i <= Math.min(S - 1, x + r + 1); i++) {
          const v = k * clamp(r + 0.5 - Math.hypot(i - x, j - y), 0, 1);
          if (v > gold[j * S + i]) gold[j * S + i] = v;
        }
    };
    const sprig = (x, y, a, len) => {
      const bend = (R() - 0.5) * 0.03;
      for (let i = 0; i < len; i++) {
        x += Math.cos(a) * 2; y += Math.sin(a) * 2; a += bend * 0.35;
        dab(x, y, 1.5);
        if (i % 9 === 4 && i > 8) for (const s of [-1, 1]) {
          const b = a + s * 0.75;
          const l = 15 * (1 - (0.55 * i) / len) + 7;
          for (let q = 0; q < l; q++) dab(x + Math.cos(b) * q * 1.6, y + Math.sin(b) * q * 1.6, Math.sin((Math.PI * q) / l) * 4.3 + 0.3, 0.75 + 0.25 * Math.sin(q * 1.7));
        }
      }
      for (let q = 0; q < 14; q++) dab(x + Math.cos(a) * q * 1.6, y + Math.sin(a) * q * 1.6, Math.sin((Math.PI * q) / 14) * 4 + 0.3);
    };
    for (const [x, y, a, l] of [[120, 700, -1.1, 118], [330, 740, -1.35, 100], [560, 730, -1.25, 122], [90, 380, -0.9, 84], [420, 440, -1.0, 92], [650, 420, -1.7, 100], [230, 230, -0.5, 60]]) sprig(x, y, a, l);
    write('cushion', S, S, (u, v, x, y) => {
      const nap = 0.72 + 0.5 * N.fbm(u, v, 7, 4) + 0.12 * (N(u * 300, v * 300, 300) - 0.5);
      const g = gold[y * S + x];
      return mix([0.024 * nap, 0.05 * nap, 0.024 * nap], mix([0.42, 0.3, 0.11], [0.62, 0.47, 0.2], N(u * 200 + v * 90, v * 200, 4000)), g);
    }, { q: 86 });
  },
  garden() {
    // out of focus: a hedge and trees with the low sun behind them
    const R = rng(0.42);
    const w = 640, h = 448;
    const px = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const d = Math.hypot((u - 0.56) * 1.4, v - 0.3);
      const sky = mix([2.1, 1.5, 0.82], [3.6, 3.0, 2.0], Math.exp(-d * d * 14));
      px.set(sky, (y * w + x) * 3);
    }
    const disc = (cx, cy, r, c, a) => {
      for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(h, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(w, cx + r); x++) {
        const k = a * smoothstep(1, 0.62, Math.hypot(x - cx, y - cy) / r);
        const o = (y * w + x) * 3;
        for (let q = 0; q < 3; q++) px[o + q] = lerp(px[o + q], c[q], k);
      }
    };
    for (let i = 0; i < 5200; i++) {
      const t = i / 5200;
      const x = R() * w;
      const tree = 0.36 + 0.1 * Math.sin(x * 0.021 + 1) + 0.06 * Math.sin(x * 0.057) - 0.2 * Math.exp(-(((x - w * 0.3) / 70) ** 2)) - 0.17 * Math.exp(-(((x - w * 0.78) / 80) ** 2));
      const v = tree + (1 - tree) * Math.pow(R(), 0.75);
      const near = Math.exp(-(((x / w - 0.56) / 0.2) ** 2) - (((v - 0.32) / 0.2) ** 2));
      const lit = Math.pow(R(), 2.2) * (1 - 0.65 * v) + near * 0.55;
      disc(x, v * h, 4 + R() * 13, mix([0.07, 0.085, 0.022], [1.5, 1.15, 0.32], clamp(lit, 0, 1)), 0.16 + 0.35 * t);
    }
    for (let i = 0; i < 150; i++) disc(R() * w, h * (0.25 + R() * 0.6), 5 + R() * 11, [2.4, 1.9, 0.85], 0.12 + 0.2 * R());
    write('garden', w, h, (u, v, x, y) => [0, 1, 2].map((k) => px[(y * w + x) * 3 + k] / 4), { q: 82 }); // (four times as bright in the room)
  },
  print() {
    // a rosette of sixteen, drawn as the pattern books have it: ink, gold, on laid paper
    const w = 560, h = 790;
    const N = noise(0.31);
    const ink = new Float32Array(w * h), gold = new Float32Array(w * h);
    const line = (buf, x0, y0, x1, y1, r) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
      for (let i = 0; i <= n; i++) {
        const x = lerp(x0, x1, i / n), y = lerp(y0, y1, i / n);
        for (let b = Math.floor(y - r - 1); b <= y + r + 1; b++) for (let a = Math.floor(x - r - 1); a <= x + r + 1; a++) {
          if (a < 0 || b < 0 || a >= w || b >= h) continue;
          const v = clamp(r + 0.5 - Math.hypot(a - x, b - y), 0, 1);
          if (v > buf[b * w + a]) buf[b * w + a] = v;
        }
      }
    };
    const cx = w / 2, cy = h / 2 - 10, R0 = 172;
    const pt = (r, a) => [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
    const n = 16;
    const ring = (buf, r, q) => { for (let i = 0; i < 180; i++) line(buf, ...pt(r, (i / 180) * Math.PI * 2), ...pt(r, ((i + 1) / 180) * Math.PI * 2), q); };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, s = Math.PI / n;
      for (const [buf, ps, q] of [
        [ink, [[0.3, 0], [0.19, 1], [0.3, 2]], 1.1], // the star in the middle
        [ink, [[0.3, 0], [0.4, 0.62], [0.66, 0.66], [0.78, 0], [0.66, -0.66], [0.4, -0.62], [0.3, 0]], 1.3], // petals
        [gold, [[0.37, 0], [0.43, 0.38], [0.63, 0.42], [0.71, 0], [0.63, -0.42], [0.43, -0.38], [0.37, 0]], 2.1],
        [ink, [[0.78, 0], [0.9, 0.55], [1.0, 0], [0.9, -0.55], [0.78, 0]], 1.1],
        [ink, [[0.66, 0.66], [0.8, 1], [0.66, 1.34]], 1.1],
        [ink, [[0.9, 0.55], [0.8, 1], [0.9, 1.45], [1.0, 1], [0.9, 0.55]], 1.1],
        [gold, [[0.83, 0], [0.9, 0.3], [0.96, 0], [0.9, -0.3], [0.83, 0]], 1.6],
      ]) for (let k = 0; k < ps.length - 1; k++) line(buf, ...pt(ps[k][0] * R0, a + ps[k][1] * s), ...pt(ps[k + 1][0] * R0, a + ps[k + 1][1] * s), q);
    }
    ring(ink, R0 * 1.03, 1.0);
    ring(gold, R0 * 1.075, 2.4);
    ring(ink, R0 * 1.12, 1.0);
    ring(gold, R0 * 0.085, 3);
    const m = 58;
    for (const [d, buf, q] of [[0, ink, 0.9], [7, gold, 2], [14, ink, 0.6]]) {
      const [a, b, c, e] = [m + d, m + d, w - m - d, h - m - d];
      line(buf, a, b, c, b, q); line(buf, c, b, c, e, q); line(buf, c, e, a, e, q); line(buf, a, e, a, b, q);
    }
    write('print', w, h, (u, v, x, y) => {
      const e = Math.min(u, 1 - u, v, 1 - v);
      const tone = 0.92 + 0.12 * N.fbm(u, v, 5, 5) - 0.1 * smoothstep(0.12, 0, e) + 0.015 * Math.sin(y * 1.2);
      let c = [0.66 * tone, 0.55 * tone, 0.39 * tone];
      c = mix(c, [0.42, 0.27, 0.08], gold[y * w + x] * 0.9);
      return mix(c, [0.05, 0.06, 0.045], ink[y * w + x] * 0.85);
    }, { q: 86 });
  },
};

const one = process.argv[2];
if (one) PAINT[one]();
else {
  const names = Object.keys(PAINT);
  const work = async () => {
    for (let n; (n = names.shift()); ) await new Promise((ok, no) => spawn(process.execPath, [fileURLToPath(import.meta.url), n], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error(n)) : ok())));
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 1)) }, work));
}
