// Works out the light in the library: what reaches every corner of it after it has been round the room, for every vertex
// js/room/build.js makes. The day's (from the window: assets/room/light.bin) and the lamps' (lamps.bin) are kept apart, so
// that the app can have any time of day, with the lamps up or down (js/room/mood.js). The sun itself is left out (the app casts its
// shadow as it goes), but not what it lights up around it. Run it again whenever the room's geometry changes:
//
//   node tools/bake.mjs [paths per vertex, 48]
//
// A small path tracer, on as many threads as there are cores. The renderer needs only the finished file.
import './three.mjs';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';

const { build } = await import('../js/room/build.js');
const { ROOM, WINDOW, SUN, DOOR } = await import('../js/room/plan.js');
const { LAMPS } = await import('../js/room/things.js');
const { SUNLIGHT, SKY, FILL, ALBEDO } = await import('../js/room/daylight.js');
const { Matrix4 } = await import('three');

const NEVER = new Set(['glass', 'garden', 'shade', 'glow', 'flame', 'gilt', 'ember', 'page', 'woodLace', 'brassLace', 'giltLace']); // let light by (or are too thin to matter)

// ------------------------------------------------------------------ the scene: three versions of it
function world(m, open) {
  const M = m.matrix.clone();
  if (open && /^(door|knob)/.test(m.part)) {
    const H = m.doorAt;
    M.copy(H).multiply(new Matrix4().makeRotationY(DOOR.open)).multiply(H.clone().invert()).multiply(m.matrix);
  }
  const e = M.elements;
  const n = m.p.length;
  const P = new Float32Array(n);
  const N = new Float32Array(n);
  for (let i = 0; i < n; i += 3) {
    const [x, y, z] = [m.p[i], m.p[i + 1], m.p[i + 2]];
    const [a, b, c] = [m.n[i], m.n[i + 1], m.n[i + 2]];
    for (let k = 0; k < 3; k++) {
      P[i + k] = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k];
      N[i + k] = e[k] * a + e[4 + k] * b + e[8 + k] * c;
    }
  }
  return { P, N };
}

function gather(meshes, { open, lap }) {
  const V = [];
  const A = [];
  for (const m of meshes) {
    if (NEVER.has(m.mat) || (m.part === 'lap' && !lap)) continue;
    const { P } = world(m, open);
    const al = ALBEDO[m.mat] || [0.5, 0.5, 0.5];
    for (let t = 0; t < m.i.length; t += 3) {
      const [a, b, c] = [m.i[t] * 3, m.i[t + 1] * 3, m.i[t + 2] * 3];
      V.push(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]);
      for (let k = 0; k < 3; k++) A.push(Math.min(0.85, al[k] * m.c[a + k]));
    }
  }
  return tree(new Float32Array(V), new Float32Array(A));
}

/** A bounding volume tree, split where the surface area says. Everything in shared memory, for the workers. */
function tree(V, A) {
  const n = V.length / 9;
  const cen = new Float32Array(n * 3);
  const lo = new Float32Array(n * 3);
  const hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [V[9 * i + k], V[9 * i + 3 + k], V[9 * i + 6 + k]];
      lo[3 * i + k] = Math.min(a, b, c);
      hi[3 * i + k] = Math.max(a, b, c);
      cen[3 * i + k] = (lo[3 * i + k] + hi[3 * i + k]) / 2;
    }
  const order = new Uint32Array(n).map((_, i) => i);
  const box = new Float32Array(new SharedArrayBuffer(n * 2 * 24));
  const link = new Int32Array(new SharedArrayBuffer(n * 2 * 8)); // (first child or −first triangle − 1, count)
  let used = 1;
  const BINS = 12;
  const stack = [[0, 0, n]];
  const cnt = new Uint32Array(BINS);
  const bl = new Float32Array(BINS * 3);
  const bh = new Float32Array(BINS * 3);
  while (stack.length) {
    const [node, s, e] = stack.pop();
    const L = [1e9, 1e9, 1e9];
    const H = [-1e9, -1e9, -1e9];
    const cl = [1e9, 1e9, 1e9];
    const ch = [-1e9, -1e9, -1e9];
    for (let q = s; q < e; q++) {
      const i = order[q] * 3;
      for (let k = 0; k < 3; k++) {
        if (lo[i + k] < L[k]) L[k] = lo[i + k];
        if (hi[i + k] > H[k]) H[k] = hi[i + k];
        if (cen[i + k] < cl[k]) cl[k] = cen[i + k];
        if (cen[i + k] > ch[k]) ch[k] = cen[i + k];
      }
    }
    box.set([...L, ...H], node * 6);
    const count = e - s;
    const ext = ch.map((v, k) => v - cl[k]);
    const ax = ext.indexOf(Math.max(...ext));
    if (count <= 4 || ext[ax] < 1e-7) {
      link[2 * node] = -s - 1;
      link[2 * node + 1] = count;
      continue;
    }
    cnt.fill(0);
    bl.fill(1e9);
    bh.fill(-1e9);
    const scale = (BINS * 0.9999) / ext[ax];
    for (let q = s; q < e; q++) {
      const i = order[q] * 3;
      const b = Math.floor((cen[i + ax] - cl[ax]) * scale);
      cnt[b]++;
      for (let k = 0; k < 3; k++) {
        if (lo[i + k] < bl[3 * b + k]) bl[3 * b + k] = lo[i + k];
        if (hi[i + k] > bh[3 * b + k]) bh[3 * b + k] = hi[i + k];
      }
    }
    const right = new Float32Array(BINS);
    let l = [1e9, 1e9, 1e9];
    let h = [-1e9, -1e9, -1e9];
    let c = 0;
    const area = () => {
      const [a, b, d] = [h[0] - l[0], h[1] - l[1], h[2] - l[2]];
      return a * b + b * d + d * a;
    };
    const grow = (b) => {
      for (let k = 0; k < 3; k++) {
        l[k] = Math.min(l[k], bl[3 * b + k]);
        h[k] = Math.max(h[k], bh[3 * b + k]);
      }
      c += cnt[b];
    };
    for (let b = BINS - 1; b > 0; b--) {
      grow(b);
      right[b] = c ? area() * c : 0;
    }
    l = [1e9, 1e9, 1e9];
    h = [-1e9, -1e9, -1e9];
    c = 0;
    let best = Infinity;
    let at = -1;
    for (let b = 0; b < BINS - 1; b++) {
      grow(b);
      if (!c || c === count) continue;
      const cost = area() * c + right[b + 1];
      if (cost < best) {
        best = cost;
        at = b;
      }
    }
    let m = s;
    if (at >= 0)
      for (let q = s; q < e; q++) {
        const i = order[q];
        if (Math.floor((cen[3 * i + ax] - cl[ax]) * scale) <= at) {
          order[q] = order[m];
          order[m++] = i;
        }
      }
    if (m === s || m === e) m = (s + e) >> 1;
    link[2 * node] = used;
    link[2 * node + 1] = 0;
    stack.push([used, s, m], [used + 1, m, e]);
    used += 2;
  }
  // triangles in the tree's order: a corner and two edges
  const T = new Float32Array(new SharedArrayBuffer(n * 36));
  const C = new Float32Array(new SharedArrayBuffer(n * 12));
  for (let q = 0; q < n; q++) {
    const i = order[q] * 9;
    for (let k = 0; k < 3; k++) {
      T[9 * q + k] = V[i + k];
      T[9 * q + 3 + k] = V[i + 3 + k] - V[i + k];
      T[9 * q + 6 + k] = V[i + 6 + k] - V[i + k];
      C[3 * q + k] = A[order[q] * 3 + k];
    }
  }
  return { box, link, T, C };
}

// ------------------------------------------------------------------ on every thread
function tracer({ box, link, T, C }) {
  const stack = new Int32Array(96);
  let hitT = 0;
  let hitI = -1;
  /** any: is there anything before `far`? else the nearest: hitI, hitT */
  const cast = (ox, oy, oz, dx, dy, dz, far, any) => {
    const ix = 1 / (dx || 1e-12);
    const iy = 1 / (dy || 1e-12);
    const iz = 1 / (dz || 1e-12);
    let sp = 0;
    stack[sp++] = 0;
    hitT = far;
    hitI = -1;
    while (sp) {
      const node = stack[--sp];
      const b = node * 6;
      const x0 = (box[b] - ox) * ix;
      const x1 = (box[b + 3] - ox) * ix;
      const y0 = (box[b + 1] - oy) * iy;
      const y1 = (box[b + 4] - oy) * iy;
      const z0 = (box[b + 2] - oz) * iz;
      const z1 = (box[b + 5] - oz) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      const end = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), hitT);
      if (near > end) continue;
      const first = link[2 * node];
      if (first >= 0) {
        // the nearer child last, so that it's looked at first
        const a = first * 6;
        const mid = (box[a] - box[a + 6] + box[a + 3] - box[a + 9]) * dx + (box[a + 1] - box[a + 7] + box[a + 4] - box[a + 10]) * dy + (box[a + 2] - box[a + 8] + box[a + 5] - box[a + 11]) * dz;
        if (mid > 0) {
          stack[sp++] = first;
          stack[sp++] = first + 1;
        } else {
          stack[sp++] = first + 1;
          stack[sp++] = first;
        }
        continue;
      }
      const s = -first - 1;
      for (let q = s, e = s + link[2 * node + 1]; q < e; q++) {
        const i = q * 9;
        const ax = T[i + 3], ay = T[i + 4], az = T[i + 5];
        const bx = T[i + 6], by = T[i + 7], bz = T[i + 8];
        const px = dy * bz - dz * by;
        const py = dz * bx - dx * bz;
        const pz = dx * by - dy * bx;
        const det = ax * px + ay * py + az * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const inv = 1 / det;
        const tx = ox - T[i], ty = oy - T[i + 1], tz = oz - T[i + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * az - tz * ay;
        const qy = tz * ax - tx * az;
        const qz = tx * ay - ty * ax;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv;
        if (t > 1e-5 && t < hitT) {
          hitT = t;
          hitI = q;
          if (any) return true;
        }
      }
    }
    return hitI >= 0;
  };

  let seed = 1;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const E = [0, 0, 0, 0, 0, 0]; // the lamps', the window's
  const { w: ww, sill, spring } = WINDOW;
  const top = spring + ww;
  const area = 2 * ww * (top - sill);
  /** What reaches a spot straight from the lamps and the sky in the window, added to E (irradiance). */
  const direct = (x, y, z, nx, ny, nz, k0, k1, k2, all) => {
    // a lamp at a time, or all of them
    for (let j = all ? 0 : Math.floor(rnd() * LAMPS.length), e = all ? LAMPS.length : j + 1; j < e; j++) {
      const L = LAMPS[j];
      const s = 0.035;
      const dx = L.at[0] + (rnd() - 0.5) * s - x;
      const dy = L.at[1] + (rnd() - 0.5) * s * 2 - y;
      const dz = L.at[2] + (rnd() - 0.5) * s - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2);
      const cos = (dx * nx + dy * ny + dz * nz) / d;
      if (cos <= 0) continue;
      let I = L.w * (all ? 1 : LAMPS.length);
      if (L.shade === 'cone') {
        // open below and above; what comes through the cloth is softer
        const u = -dy / d;
        I *= 0.6 + 1.5 * step(0.55, 0.85, -u) + 1.0 * step(0.75, 0.95, u);
      }
      const irr = (I * cos) / Math.max(d2, 0.004);
      if (irr < 1e-4 || cast(x, y, z, dx / d, dy / d, dz / d, d - 0.055, true)) continue;
      E[0] += irr * L.c[0] * k0;
      E[1] += irr * L.c[1] * k1;
      E[2] += irr * L.c[2] * k2;
    }
    if (z < ROOM.back - 0.05 || z > ROOM.front + 0.5) return;
    const px = (rnd() - 0.5) * 2 * ww;
    const py = sill + rnd() * (top - sill);
    if (py > spring && px * px + (py - spring) * (py - spring) > ww * ww) return;
    const dx = px - x;
    const dy = py - y;
    const dz = ROOM.back - 0.14 - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2);
    const cos = (dx * nx + dy * ny + dz * nz) / d;
    if (cos <= 0 || dz >= 0) return;
    const irr = (cos * (-dz / d) * area) / Math.max(d2, 0.01);
    if (cast(x, y, z, dx / d, dy / d, dz / d, d, true)) return;
    const up = Math.min(1, Math.max(0, dy / d + 0.35));
    for (let k = 0; k < 3; k++) E[3 + k] += irr * (SKY.low[k] + (SKY.high[k] - SKY.low[k]) * up) * (k === 0 ? k0 : k === 1 ? k1 : k2);
  };
  const step = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  return function light(P, N, from, to, spp, out) {
    for (let v = from; v < to; v++) {
      const i = v * 3;
      const [nx, ny, nz] = [N[i], N[i + 1], N[i + 2]];
      seed = Math.imul(v + 1, 0x9e3779b1);
      // a frame about the normal
      const s = nz >= 0 ? 1 : -1;
      const a = -1 / (s + nz);
      const b = nx * ny * a;
      const t0 = 1 + s * nx * nx * a, t1 = s * b, t2 = -s * nx;
      const b0 = b, b1 = s + ny * ny * a, b2 = -ny;
      const sum = [0, 0, 0, 0, 0, 0];
      const r1 = rnd();
      const r2 = rnd();
      const x = P[i] + nx * 0.0025, y = P[i + 1] + ny * 0.0025, z = P[i + 2] + nz * 0.0025;
      const near = Math.max(4, spp >> 2);
      for (let q = 0; q < spp; q++) {
        E.fill(0);
        if (q < near) {
          direct(x, y, z, nx, ny, nz, 1, 1, 1, true);
          for (let c = 0; c < 6; c++) sum[c] += (E[c] * spp) / near;
          E.fill(0);
        }
        // an even spread of directions, thicker about the normal
        const u = (q + r1) / spp;
        const ph = 2 * Math.PI * ((q * 0.61803398875 + r2) % 1);
        const sr = Math.sqrt(u);
        const cx = Math.cos(ph) * sr, cy = Math.sin(ph) * sr, cz = Math.sqrt(1 - u);
        let dx = t0 * cx + b0 * cy + nx * cz, dy = t1 * cx + b1 * cy + ny * cz, dz = t2 * cx + b2 * cy + nz * cz;
        let ox = x, oy = y, oz = z;
        let k0 = 1, k1 = 1, k2 = 1;
        for (let bounce = 0; bounce < 4; bounce++) {
          if (!cast(ox, oy, oz, dx, dy, dz, 40, false)) break;
          const h = hitI * 9;
          const c = hitI * 3;
          ox += dx * hitT;
          oy += dy * hitT;
          oz += dz * hitT;
          const e1x = T[h + 3], e1y = T[h + 4], e1z = T[h + 5], e2x = T[h + 6], e2y = T[h + 7], e2z = T[h + 8];
          let mx = e1y * e2z - e1z * e2y, my = e1z * e2x - e1x * e2z, mz = e1x * e2y - e1y * e2x;
          const l = Math.hypot(mx, my, mz) || 1;
          const f = mx * dx + my * dy + mz * dz > 0 ? -1 / l : 1 / l;
          mx *= f;
          my *= f;
          mz *= f;
          ox += mx * 0.0015;
          oy += my * 0.0015;
          oz += mz * 0.0015;
          k0 *= C[c];
          k1 *= C[c + 1];
          k2 *= C[c + 2];
          if (!bounce) {
            E[3] += FILL[0] * k0;
            E[4] += FILL[1] * k1;
            E[5] += FILL[2] * k2;
          }
          const sun = mx * SUN.x + my * SUN.y + mz * SUN.z;
          // (irradiance here → what it sends back is that × albedo / π; a direction drawn by the cosine stands for π)
          if (sun > 0 && oz > ROOM.back - 0.3 && !cast(ox, oy, oz, SUN.x, SUN.y, SUN.z, 12, true)) {
            E[3] += sun * SUNLIGHT[0] * k0;
            E[4] += sun * SUNLIGHT[1] * k1;
            E[5] += sun * SUNLIGHT[2] * k2;
          }
          direct(ox, oy, oz, mx, my, mz, k0, k1, k2, false);
          if (bounce === 3) break;
          const u1 = rnd();
          const p1 = 2 * Math.PI * rnd();
          const zz = 1 - 2 * u1;
          const rr = Math.sqrt(1 - zz * zz);
          dx = mx + Math.cos(p1) * rr;
          dy = my + Math.sin(p1) * rr;
          dz = mz + zz;
          const m = Math.hypot(dx, dy, dz) || 1;
          dx /= m;
          dy /= m;
          dz /= m;
        }
        // (a chance hit right by a lamp would be a bright speck: no single way counts for more than this)
        for (let w = 0; w < 6; w += 3) {
          const most = Math.max(E[w], E[w + 1], E[w + 2]);
          const k = most > 10 ? 10 / most : 1;
          for (let c = 0; c < 3; c++) sum[w + c] += E[w + c] * k;
        }
      }
      for (let c = 0; c < 6; c++) out[2 * i + c] = sum[c] / spp;
    }
  };
}

/** Corners look at the light from a little way in on their own faces, not from the crack where two pieces meet. */
function inward(m, P) {
  const n = P.length / 3;
  const to = new Float32Array(P.length);
  const k = new Float32Array(n);
  for (let t = 0; t < m.i.length; t += 3)
    for (let c = 0; c < 3; c++) {
      const mid = (P[3 * m.i[t] + c] + P[3 * m.i[t + 1] + c] + P[3 * m.i[t + 2] + c]) / 3;
      for (let q = 0; q < 3; q++) {
        to[3 * m.i[t + q] + c] += mid;
        if (!c) k[m.i[t + q]]++;
      }
    }
  for (let i = 0; i < n; i++) {
    if (!k[i]) continue;
    const d = [0, 1, 2].map((c) => to[3 * i + c] / k[i] - P[3 * i + c]);
    const l = Math.hypot(...d);
    if (l > 1e-6) for (let c = 0; c < 3; c++) P[3 * i + c] += d[c] * Math.min(0.25, 0.012 / l);
  }
}

if (!isMainThread) {
  const lights = workerData.scenes.map(tracer);
  const { jobs, next, spp } = workerData;
  for (;;) {
    const j = Atomics.add(next, 0, 1);
    if (j >= jobs.length) break;
    const { scene, P, N, out, from, to } = jobs[j];
    lights[scene](P, N, from, to, spp, out);
  }
  parentPort.postMessage('done');
} else {
  const spp = +(process.argv[2] || 48);
  const t0 = Date.now();
  const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${m}`);
  const meshes = build();
  const doorAt = meshes.find((m) => m.part === 'door').matrix;
  for (const m of meshes) m.doorAt = doorAt;
  const scenes = [gather(meshes, { open: true }), gather(meshes, { open: false }), gather(meshes, { open: true, lap: true })];
  say(`${scenes[0].T.length / 9} triangles sorted`);
  const share = (a) => {
    const s = new Float32Array(new SharedArrayBuffer(a.length * 4));
    s.set(a);
    return s;
  };
  const DARK = new Set(['garden', 'glass', 'glow', 'flame', 'ember', 'gap']);
  const list = [];
  for (const m of meshes) list.push({ m, open: true, scene: m.part === 'hall' ? 1 : m.part === 'lap' ? 2 : 0 });
  for (const m of meshes) if (/^(door|knob)/.test(m.part)) list.push({ m, open: false, scene: 1 }); // (the door shut comes after everything else)
  const jobs = [];
  for (const it of list) {
    const { P, N } = world(it.m, it.open);
    inward(it.m, P);
    it.out = share(new Float32Array(P.length * 2));
    if (DARK.has(it.m.mat) || it.m.part === 'garden') continue;
    const [sp, sn] = [share(P), share(N)];
    for (let a = 0, n = P.length / 3; a < n; a += 1500) jobs.push({ scene: it.scene, P: sp, N: sn, out: it.out, from: a, to: Math.min(n, a + 1500) });
  }
  const next = new Int32Array(new SharedArrayBuffer(4));
  const watch = setInterval(() => say(`${Math.min(100, Math.round((100 * next[0]) / jobs.length))} %`), 10000);
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { scenes, jobs, next, spp } });
    w.on('message', ok);
    w.on('error', no);
  })));
  clearInterval(watch);
  say('traced');

  // a little smoothing along the surface takes the grain out
  const bytes = [[], []];
  for (const [of, { m, out }] of [0, 1].flatMap((o) => list.map((l) => [o, l]))) {
    const n = m.p.length / 3;
    const E = new Float32Array(3 * n);
    for (let i = 0; i < 3 * n; i++) E[i] = out[2 * i - (i % 3) + (of ? 0 : 3)];
    // (one spot of the surface, though pieces meet there: they share its light)
    const spots = new Map();
    const same = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const k = [0, 1, 2].map((c) => `${Math.round(m.p[3 * i + c] * 2000)},${Math.round(m.n[3 * i + c] * 4)}`).join();
      if (!spots.has(k)) spots.set(k, i);
      same[i] = spots.get(k);
    }
    for (let pass = 0; pass < (/wall/.test(m.mat) ? 7 : /knit|linen|rug|trim|page|stone/.test(m.mat) ? 4 : 2); pass++) {
      const sum = Float32Array.from(E, (v) => v * 1.2);
      const w = new Float32Array(n).fill(1.2);
      for (let t = 0; t < m.i.length; t += 3)
        for (let q = 0; q < 3; q++) {
          const a = same[m.i[t + q]];
          const b = same[m.i[t + ((q + 1) % 3)]];
          if (a === b) continue;
          const k = Math.max(0, m.n[3 * a] * m.n[3 * b] + m.n[3 * a + 1] * m.n[3 * b + 1] + m.n[3 * a + 2] * m.n[3 * b + 2]) ** 6 * 0.5;
          for (let c = 0; c < 3; c++) {
            sum[3 * a + c] += E[3 * b + c] * k;
            sum[3 * b + c] += E[3 * a + c] * k;
          }
          w[a] += k;
          w[b] += k;
        }
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) E[3 * i + c] = sum[3 * same[i] + c] / w[same[i]];
    }
    const b = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const v = Math.max(E[3 * i], E[3 * i + 1], E[3 * i + 2], 1e-6);
      const e = Math.max(-20, Math.min(20, Math.ceil(Math.log2(v))));
      for (let c = 0; c < 3; c++) b[4 * i + c] = Math.min(255, Math.round((E[3 * i + c] / 2 ** e) * 255));
      b[4 * i + 3] = e + 128;
    }
    bytes[of].push(b);
  }
  // [how many meshes, the vertices of each], then four bytes a vertex: red, green, blue, and their common power of two + 128
  mkdirSync(new URL('../assets/room/', import.meta.url), { recursive: true });
  for (const [name, of] of [['light.bin', bytes[0]], ['lamps.bin', bytes[1]]]) {
    const head = new Uint32Array([of.length, ...of.map((b) => b.length / 4)]);
    const file = Buffer.concat([Buffer.from(head.buffer), ...of]);
    writeFileSync(new URL(`../assets/room/${name}`, import.meta.url), file);
    say(`${name}, ${(file.length / 1e6).toFixed(1)} MB`);
  }
}
