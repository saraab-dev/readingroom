// What the library's furniture is made with: planks with softened edges, turned and bent things, cloth. Everything made of
// one material in one part (the room, the door, the notebook…) ends up as one mesh, so the whole room is a few dozen
// draws. Nothing here touches the page: tools/bake.mjs builds the same room in Node to work out its light.
//
// Metres. uv are metres too (wood: u along the grain); a material's texture says how large it is.
import { Matrix4, Vector3, Euler, Quaternion } from 'three';
import { rng } from '../anim.js';

const _p = new Vector3();
const _n = new Vector3();
const _q = new Quaternion();

export const place = (x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), new Vector3(1, 1, 1));

/** Lines across a face `len` long with rounded edges r, no more than `step` apart. */
function lines(len, r, step) {
  const h = len / 2;
  const n = Math.max(1, Math.round((len - 2 * r) / step));
  const out = [-h, -h + r * 0.42];
  for (let i = 0; i <= n; i++) out.push(-h + r + ((len - 2 * r) * i) / n);
  out.push(h - r * 0.42, h);
  return out;
}

export class Kit {
  constructor(seed = 0.37) {
    this.rand = rng(seed);
    this.parts = new Map(); // name → { matrix, meshes: Map(material → { p, n, uv, c, i }) }
    this.stack = [new Matrix4()];
    this.part('room');
    this.mat('wood');
  }

  /** From here on: this part. `matrix`: where its own origin is in the room (what it turns about). */
  part(name, matrix = new Matrix4()) {
    if (!this.parts.has(name)) this.parts.set(name, { matrix, meshes: new Map() });
    this.now = this.parts.get(name);
    return this;
  }
  mat(name, tint = [1, 1, 1]) {
    this.m = name;
    this.tint = tint;
    return this;
  }
  get top() {
    return this.stack[this.stack.length - 1];
  }
  /** What `fn` makes stands in the frame m. */
  at(m, fn) {
    this.stack.push(this.top.clone().multiply(m));
    fn(this);
    this.stack.pop();
    return this;
  }
  /** A little lighter or darker than the last piece: no two boards are alike. */
  vary(k = 0.12) {
    return 1 + (this.rand() - 0.5) * 2 * k;
  }

  get out() {
    let g = this.now.meshes.get(this.m);
    if (!g) this.now.meshes.set(this.m, (g = { p: [], n: [], uv: [], c: [], i: [] }));
    return g;
  }

  /** Points [x,y,z], normals, uv and triangles, as they are. */
  add(p, n, uv, idx, { at = null, tint = this.tint, k = 1, tints = null } = {}) {
    const g = this.out;
    const M = at ? this.top.clone().multiply(at) : this.top;
    _q.setFromRotationMatrix(M);
    const base = g.p.length / 3;
    const count = p.length / 3;
    for (let i = 0; i < count; i++) {
      _p.set(p[3 * i], p[3 * i + 1], p[3 * i + 2]).applyMatrix4(M);
      _n.set(n[3 * i], n[3 * i + 1], n[3 * i + 2]).applyQuaternion(_q);
      g.p.push(_p.x, _p.y, _p.z);
      g.n.push(_n.x, _n.y, _n.z);
      g.uv.push(uv[2 * i], uv[2 * i + 1]);
      const t = tints ? tints[i] : 1;
      g.c.push(tint[0] * k * t, tint[1] * k * t, tint[2] * k * t);
    }
    // (its front is where its normals point, whichever way round it was written down)
    let front = 0;
    for (let t = 0; t < idx.length; t += 3 * Math.max(1, Math.floor(idx.length / 90))) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      front += (uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]);
    }
    if (front >= 0) for (const j of idx) g.i.push(base + j);
    else for (let t = 0; t < idx.length; t += 3) g.i.push(base + idx[t], base + idx[t + 2], base + idx[t + 1]);
    return this;
  }

  /**
   * A piece w × h × d about its middle, edges rounded by r. grain: the axis the wood runs along (the longest). puff: how far
   * its faces swell (a cushion). skip: faces nobody sees, of '+x-x+y-y+z-z'.
   */
  box(w, h, d, { x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, r = 0.004, step = 0.16, grain = null, puff = 0, skip = '', tint, k = this.m.startsWith('wood') ? this.vary() : 1 } = {}) {
    r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
    const half = [w / 2, h / 2, d / 2];
    const g = grain ? 'xyz'.indexOf(grain) : [w, h, d].indexOf(Math.max(w, h, d));
    const L = [lines(w, r, step), lines(h, r, step), lines(d, r, step)];
    const u0 = this.rand() * 7;
    const v0 = this.rand() * 7;
    const P = [];
    const N = [];
    const UV = [];
    const I = [];
    for (let ax = 0; ax < 3; ax++)
      for (const s of [1, -1]) {
        if (skip.includes((s > 0 ? '+' : '-') + 'xyz'[ax])) continue;
        const a = (ax + 1) % 3;
        const b = (ax + 2) % 3;
        const base = P.length / 3;
        for (const A of L[a])
          for (const B of L[b]) {
            const q = [0, 0, 0];
            q[ax] = s * half[ax];
            q[a] = A;
            q[b] = B;
            const c = q.map((v, i) => Math.max(-half[i] + r, Math.min(half[i] - r, v)));
            const n = q.map((v, i) => v - c[i]);
            const l = Math.hypot(...n) || 1;
            for (let i = 0; i < 3; i++) n[i] /= l;
            const swell = puff * (1 - (A / half[a]) ** 2) * (1 - (B / half[b]) ** 2);
            for (let i = 0; i < 3; i++) P.push(c[i] + n[i] * r + (i === ax ? s * swell : 0));
            if (puff) {
              n[a] += (s * s * 2 * puff * A * (1 - (B / half[b]) ** 2)) / half[a] ** 2;
              n[b] += (2 * puff * B * (1 - (A / half[a]) ** 2)) / half[b] ** 2;
              const m = Math.hypot(...n);
              for (let i = 0; i < 3; i++) n[i] /= m;
            }
            N.push(...n);
            // u along the grain; on the end grain, whatever comes
            const along = ax === g ? A : q[g];
            const across = ax === g ? B : q[a === g ? b : a];
            UV.push(u0 + along, v0 + across + ax * 0.31 + s * 0.17);
          }
        const nb = L[b].length;
        for (let i = 0; i < L[a].length - 1; i++)
          for (let j = 0; j < nb - 1; j++) {
            const o = base + i * nb + j;
            if (s > 0) I.push(o, o + nb, o + nb + 1, o, o + nb + 1, o + 1);
            else I.push(o, o + nb + 1, o + nb, o, o + 1, o + nb + 1);
          }
      }
    return this.add(P, N, UV, I, { at: place(x, y, z, ry, rx, rz), tint, k });
  }

  /** A strip laid on something: its top and two slanting sides, nothing more. Its middle at 0, its foot at z 0. */
  bar(l, w, t, { at, tint } = {}) {
    const x = l / 2;
    const y = w / 2;
    const i = y * 0.62;
    const q = Math.SQRT1_2;
    return this.add(
      [-x, -i, t, x, -i, t, x, i, t, -x, i, t, -x, -y, 0, x, -y, 0, x, -i, t, -x, -i, t, x, y, 0, -x, y, 0, -x, i, t, x, i, t],
      [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, -q, q, 0, -q, q, 0, -q, q, 0, -q, q, 0, q, q, 0, q, q, 0, q, q, 0, q, q],
      [0, 0, l, 0, l, w, 0, w, 0, 0, l, 0, l, w, 0, w, 0, 0, l, 0, l, w, 0, w],
      [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11],
      { at, tint },
    );
  }

  /** A sheet: fn(u, v) → [x, y, z], u and v from 0 to 1. Its front is where du × dv points (flip: the other side). */
  sheet(fn, nu, nv, { flip = false, size = [1, 1], tint, at, tints = null, uv = null } = {}) {
    const P = [];
    const N = [];
    const UV = [];
    const I = [];
    const T = tints ? [] : null;
    const e = 1e-3;
    const u0 = this.rand();
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = i / nu;
        const v = j / nv;
        const c = fn(u, v);
        const a = fn(Math.min(1, u + e), v);
        const a0 = fn(Math.max(0, u - e), v);
        const b = fn(u, Math.min(1, v + e));
        const b0 = fn(u, Math.max(0, v - e));
        const du = [a[0] - a0[0], a[1] - a0[1], a[2] - a0[2]];
        const dv = [b[0] - b0[0], b[1] - b0[1], b[2] - b0[2]];
        let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        const l = (Math.hypot(...n) || 1) * (flip ? -1 : 1);
        n = n.map((x) => x / l);
        P.push(...c);
        N.push(...n);
        UV.push(...(uv ? uv(u, v) : [u0 + u * size[0], u0 + v * size[1]]));
        if (T) T.push(tints(u, v));
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const o = i * (nv + 1) + j;
        const q = [o, o + nv + 1, o + nv + 2, o, o + nv + 2, o + 1];
        I.push(...(flip ? [q[0], q[2], q[1], q[3], q[5], q[4]] : q));
      }
    return this.add(P, N, UV, I, { at, tint, tints: T });
  }

  /** Turned on a lathe: profile [[radius, height], …] from the bottom up. */
  turn(profile, { x = 0, y = 0, z = 0, seg = 24, tint, at = place(x, y, z), k, sides = 0 } = {}) {
    const P = [];
    const N = [];
    const UV = [];
    const I = [];
    const m = profile.length;
    const v0 = this.rand();
    seg = sides || seg;
    // (sides: flat ones, like a lantern's; their corners are doubled)
    const cols = sides ? sides * 2 : seg + 1;
    for (let c = 0; c < cols; c++) {
      const a = ((sides ? Math.floor((c + 1) / 2) : c) / seg) * Math.PI * 2;
      const an = sides ? ((Math.floor(c / 2) + 0.5) / seg) * Math.PI * 2 : a;
      for (let j = 0; j < m; j++) {
        const [r, h] = profile[j];
        const [r0, h0] = profile[Math.max(0, j - 1)];
        const [r1, h1] = profile[Math.min(m - 1, j + 1)];
        let nr = h1 - h0;
        let ny = -(r1 - r0);
        const l = Math.hypot(nr, ny) || 1;
        nr /= l;
        ny /= l;
        P.push(Math.cos(a) * r, h, Math.sin(a) * r);
        N.push(Math.cos(an) * nr, ny, Math.sin(an) * nr);
        UV.push(v0 + h, v0 + (a * r));
      }
    }
    for (let c = 0; c < cols - 1; c += sides ? 2 : 1)
      for (let j = 0; j < m - 1; j++) {
        const o = c * m + j;
        I.push(o, o + 1, o + m + 1, o, o + m + 1, o + m);
      }
    return this.add(P, N, UV, I, { at, tint, k });
  }

  /** A round rod along points; r: its radius, or fn(t 0…1). Ends are closed to a dome. */
  rod(points, r, { seg = 8, tint, closed = false, at, k, uvAlong = 1, uvR = 0, bow = false } = {}) {
    const pts = points.map((q) => new Vector3(...q));
    const n = pts.length;
    const rad = typeof r === 'function' ? r : () => r;
    const P = [];
    const N = [];
    const UV = [];
    const I = [];
    const t = new Vector3();
    const side = new Vector3();
    const up = new Vector3();
    let last = null;
    let len = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      t.subVectors(b, a).normalize();
      if (!last) side.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0).cross(t).normalize();
      else side.copy(last).addScaledVector(t, -last.dot(t)).normalize();
      last = side.clone();
      up.crossVectors(t, side);
      if (i) len += pts[i].distanceTo(pts[i - 1]);
      const R = rad(i / (n - 1));
      // (how it swells and tapers shows in its light, if it does so much)
      let lean = 0;
      if (bow) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(n - 1, i + 1);
        lean = -Math.max(-2.5, Math.min(2.5, (rad(i1 / (n - 1)) - rad(i0 / (n - 1))) / Math.max(1e-6, a.distanceTo(b))));
      }
      for (let j = 0; j <= seg; j++) {
        const an = (j / seg) * Math.PI * 2;
        const cx = Math.cos(an);
        const sy = Math.sin(an);
        const nx = side.x * cx + up.x * sy;
        const ny = side.y * cx + up.y * sy;
        const nz = side.z * cx + up.z * sy;
        P.push(pts[i].x + nx * R, pts[i].y + ny * R, pts[i].z + nz * R);
        const f = 1 / Math.hypot(1, lean);
        N.push((nx + t.x * lean) * f, (ny + t.y * lean) * f, (nz + t.z * lean) * f);
        UV.push(len * uvAlong, an * (uvR || R));
      }
    }
    const rows = closed ? n : n - 1;
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < seg; j++) {
        const o = i * (seg + 1) + j;
        const p = ((i + 1) % n) * (seg + 1) + j;
        I.push(o, p + 1, p, o, o + 1, p + 1);
      }
    return this.add(P, N, UV, I, { at, tint, k });
  }

  /** A moulding: a profile [[out, up], …] carried along points in a plane whose normal is `n`. `out` is to the right of the way it goes. */
  mould(points, profile, n, { closed = false, tint, at, k } = {}) {
    const pts = points.map((q) => new Vector3(...q));
    const Nn = new Vector3(...n).normalize();
    // (written down either way round: its outside is what faces away from it)
    const turn = profile.reduce((s, [a, b], i) => s + a * profile[(i + 1) % profile.length][1] - profile[(i + 1) % profile.length][0] * b, 0);
    if (turn < 0) profile = [...profile].reverse();
    const P = [];
    const N = [];
    const UV = [];
    const I = [];
    const a = new Vector3();
    const b = new Vector3();
    const s0 = new Vector3();
    const s1 = new Vector3();
    const c = pts.length;
    // each stretch of the profile is a strip of its own: its edges stay crisp
    for (let j = 0; j < profile.length - 1; j++) {
      const [o0, u0] = profile[j];
      const [o1, u1] = profile[j + 1];
      const l = Math.hypot(o1 - o0, u1 - u0) || 1;
      const no = (u1 - u0) / l;
      const nu = -(o1 - o0) / l;
      const base = P.length / 3;
      let len = 0;
      for (let i = 0; i < c + (closed ? 1 : 0); i++) {
        const q = pts[i % c];
        const prev = closed ? pts[(i - 1 + c) % c] : pts[Math.max(0, i - 1)];
        const next = closed ? pts[(i + 1) % c] : pts[Math.min(c - 1, i + 1)];
        a.subVectors(q, prev);
        b.subVectors(next, q);
        if (a.lengthSq() < 1e-12) a.copy(b);
        if (b.lengthSq() < 1e-12) b.copy(a);
        if (i) len += a.length();
        s0.crossVectors(a.normalize(), Nn);
        s1.crossVectors(b.normalize(), Nn);
        const cos = Math.max(0.35, Math.sqrt((1 + s0.dot(s1)) / 2));
        s0.add(s1).normalize();
        for (const [o, u] of [[o0, u0], [o1, u1]]) {
          P.push(q.x + (s0.x * o) / cos + Nn.x * u, q.y + (s0.y * o) / cos + Nn.y * u, q.z + (s0.z * o) / cos + Nn.z * u);
          N.push(s0.x * no + Nn.x * nu, s0.y * no + Nn.y * nu, s0.z * no + Nn.z * nu);
          UV.push(len, o + u + j * 0.13);
        }
      }
      const rows = c - 1 + (closed ? 1 : 0);
      for (let i = 0; i < rows; i++) {
        const o = base + i * 2;
        I.push(o, o + 1, o + 3, o, o + 3, o + 2);
      }
    }
    return this.add(P, N, UV, I, { at, tint, k });
  }

  /** → [{ part, matrix, mat, p, n, uv, c, i (typed arrays) }], always in the same order. */
  done() {
    const out = [];
    for (const [part, { matrix, meshes }] of this.parts)
      for (const [mat, g] of meshes)
        out.push({ part, matrix, mat, p: new Float32Array(g.p), n: new Float32Array(g.n), uv: new Float32Array(g.uv), c: new Float32Array(g.c), i: new Uint32Array(g.i) });
    return out;
  }
}

/**
 * The lines of the eight-pointed star and cross, the pattern of so many tiled walls, doors and lanterns: n × m stars a
 * pitch apart about the middle. → [[x0, y0, x1, y1], …]
 */
export function starLines(n, m, pitch) {
  const out = [];
  const R = pitch / 2;
  const r = (R * Math.SQRT1_2) / Math.cos(Math.PI / 8);
  for (let a = 0; a < n; a++)
    for (let b = 0; b < m; b++) {
      const cx = (a - (n - 1) / 2) * pitch;
      const cy = (b - (m - 1) / 2) * pitch;
      const pt = (k) => {
        const q = k % 2 ? r : R;
        const t = (k * Math.PI) / 8;
        return [cx + Math.cos(t) * q, cy + Math.sin(t) * q];
      };
      for (let k = 0; k < 16; k++) out.push([...pt(k), ...pt(k + 1)]);
    }
  return out;
}
