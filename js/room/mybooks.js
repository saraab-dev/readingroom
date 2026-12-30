// Your own books as they stand in the bookcase when you see it from the room: as thick, as tall and as coloured as they are
// (js/shelf.js has them ready when you come close, and takes over there). As many as the shelves hold.
import * as THREE from 'three';
import { Kit, place } from './kit.js';
import { book, fill } from './furniture.js';
import { CASES, MINE, SHELF, SHELF_CM, shelfY } from './plan.js';
import { SHELF_SCALE } from '../book3d.js';
import { hexToRgb } from '../textures.js';
import { seedOf } from '../years.js';

const S = SHELF_SCALE * SHELF_CM;
const linear = (hex) => hexToRgb(hex).map((v) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});

export class MyBooks {
  constructor(world, app) {
    this.world = world;
    this.app = app;
    this.group = new THREE.Group();
    this.others = new THREE.Group(); // the room's own, on the shelves yours leave free
    world.scene.add(this.group, this.others);
    this.sign = null;
  }

  /** Stand them anew if any came, went or changed. → whether they did. */
  sync() {
    const { shelf } = this.app;
    const sign = shelf.rows.map((r) => `${r.entries.map((e) => e.meta.id + (e.look?.cloth || '') + (Number.isFinite(e.x) && e.d ? '' : '?')).join()}:${r.selected}`).join('|');
    if (sign === this.sign) return false;
    this.sign = sign;
    this.clear();
    const K = new Kit(0.5);
    let last = 0; // the last of your shelves with a book of yours on it
    const half = CASES[MINE.bay].w / 2 - 0.04;
    const put = (e, x, y, turn = 0) => {
      if (!Number.isFinite(x) || !e.d) return 0; // (not laid out yet: it stands there the next time)
      const w = e.d.closedW * S;
      const h = e.d.Hc * S;
      const t = e.d.T * S;
      const k = 0.9 + 0.2 * seedOf(e.meta);
      const at = turn ? place(x + w / 2, y, 0.02, Math.PI / 2) : place(x, y, -0.036);
      book(K, at, t, h, w, { c: linear(e.look?.cloth || '#5a3a26'), bands: e.d.T > 1.4 ? 4 : 0, gilt: 0.7, k });
      return turn ? w : t;
    };
    K.at(CASES[MINE.bay].m, () => {
      const y = (i) => shelfY(MINE.rows[i]) + SHELF.board / 2 + 0.0005;
      if (shelf.rows.length > 1) {
        shelf.rows.slice(0, 3).forEach((r, i) => {
          let x = -half;
          for (const e of r.entries) {
            const t = e.d.T * S + 0.003;
            if (x + t > half) break;
            put(e, x + t / 2, y(i ? i + 1 : 0));
            x += t;
            last = 9;
          }
        });
        return;
      }
      // one long row: round the one you were at, as it will be when you come up to it; the others above and below
      const { entries } = shelf;
      const rest = [];
      for (const e of entries) {
        const x = e.x * SHELF_CM;
        const wide = (Math.abs(Math.cos(e.yaw)) > 0.5 ? e.d.closedW : e.d.T) * S;
        if (Math.abs(x) + wide / 2 > half) {
          rest.push(e);
          continue;
        }
        put(e, x, y(0), Math.cos(e.yaw) > 0.5 ? 1 : 0);
      }
      let i = 1;
      let x = -half;
      for (const e of rest) {
        const t = e.d.T * S + 0.003;
        if (x + t > half) {
          x = -half;
          if (++i >= MINE.rows.length) break;
        }
        put(e, x + t / 2, y(i));
        last = i;
        x += t;
      }
    });
    const O = new Kit(0.31);
    O.at(CASES[MINE.bay].m, () => {
      for (let i = last + 1; i < MINE.rows.length; i++) fill(O, half * 2, shelfY(MINE.rows[i]) + SHELF.board / 2, MINE.bay * 10 + MINE.rows[i]);
    });
    for (const [kit, group] of [[K, this.group], [O, this.others]])
      for (const m of kit.done()) {
        if (!m.p.length) continue;
        const mesh = this.world.mesh(m);
        mesh.castShadow = false;
        group.add(mesh);
      }
    return true;
  }

  clear() {
    for (const g of [this.group, this.others]) {
      for (const m of g.children) m.geometry.dispose();
      g.clear();
    }
  }
}
