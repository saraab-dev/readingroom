// What lies on the desk to study with: the notebook, the cup with its pens, the sticky notes. They are things in the room;
// what is written with them is Folio's (the pens: js/ink.js) or kept beside it (js/studystore.js), always by the book's own id.
// The writing itself is ordinary text in the page, laid exactly over the paper as it is seen (`onto`): sharp, selectable,
// typed with any keyboard, from the left or from the right.
import * as THREE from 'three';
import { ICON } from '../icons.js';
import { esc } from '../ui-common.js';
import { clamp, easeInOutSine, smoothstep } from '../anim.js';
import { DESK, DESK_TOP } from './plan.js';
import { place } from './kit.js';
import { NOTE, NOTEBOOK } from './things.js';
import { lit } from './materials.js';
import { newId } from '../studystore.js';
import { Handwriting } from './handwriting.js';

const TOOLS = { pen: 'pen', pencil: 'pencil', pencil2: 'pencil', yellow: 'yellow', pink: 'pink' };
const COLORS = ['#f6e27a', '#f5b8c4', '#bfe0b0', '#b9d9ef'];
const PAGE = { w: 420, h: 594 };
const STICKY = 240;
const ON_PAGE = 0.34; // a sticky note on a page of a book: as a part of the page's width
const N = 9; // points along a sticky note
const box = (a, b, c, d, e, f) => new THREE.Box3(new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f));
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const INTO_DESK = DESK.clone().invert();

/** Lay an element of w × h over four points of the screen (top left, top right, bottom right, bottom left). */
function onto(el, w, h, [p0, p1, p2, p3]) {
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  const q = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / q;
  const k = (dx1 * dy3 - dx3 * dy1) / q;
  const m = [p1.x - p0.x + g * p1.x, p1.y - p0.y + g * p1.y, 0, g, p3.x - p0.x + k * p3.x, p3.y - p0.y + k * p3.y, 0, k, 0, 0, 1, 0, p0.x, p0.y, 0, 1];
  for (let i = 0; i < 4; i++) {
    m[i] /= w;
    m[4 + i] /= h;
  }
  el.style.transform = `matrix3d(${m.map((x) => +x.toFixed(9)).join()})`;
  el.laid = m;
}
/** And back: a spot of the screen, on an element laid like that. */
function off({ laid: m }, x, y) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[12], m[1], m[5], m[13], m[3], m[7], m[15]];
  const u = (e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e);
  const v = (f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f);
  const w = (d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d);
  return { x: u / w, y: v / w };
}
const part = (a, b, t) => easeInOutSine(clamp((t - a) / (b - a), 0, 1));
const mixM = (out, A, B, t, lift = 0) => {
  A.decompose(_a, _qa, _s);
  B.decompose(_b, _qb, _s);
  _a.lerp(_b, t);
  _a.y += lift * Math.sin(Math.PI * t);
  return out.compose(_a, _qa.slerp(_qb, t), _s.set(1, 1, 1));
};

export class Desk {
  constructor(lib) {
    this.lib = lib;
    this.app = lib.app;
    this.parts = lib.world.parts;
    this.notes = lib.front.notes;
    this.notes.load().then(() => this.sync(), (e) => {
      console.error('notes', e);
      this.app.ui.toast('Your notes could not be read', 6000);
    });
    // how far each is on its way: [now, wanted, seconds it takes]
    // (slide: the notebook, from where it lies to where you write. fold: 1 beside a book, its cover turned right round
    //  behind it; 0 by itself, open before you with the cover at its left)
    this.k = { slide: [0, 0, 1.5], fold: [0, 0, 0.7], cup: [0, 0, 0.7] };
    for (const t of Object.keys(TOOLS)) this.k[t] = [0, 0, 0.3];
    this.near = {};
    this.bookOpen = false;
    this.loose = false; // the notebook is for itself: its pages belong to no book, whichever lies there
    this.sheets = new Map(); // sticky notes there are to see: id → { x, mesh, t, … }
    this.page = null;
    this.book = undefined;
    this.build();
    this.lining = this.liner();
    this.off = new AbortController();
    this.notes.addEventListener('state', () => this.saying(), { signal: this.off.signal });
    for (const type of ['resize', 'scroll']) window.visualViewport?.addEventListener(type, () => (this.lib.dirty = 2), { signal: this.off.signal });
    for (const type of ['focusin', 'focusout']) this.nb.addEventListener(type, () => setTimeout(() => (this.lib.dirty = 2), 50), { signal: this.off.signal });
  }

  // ---------------------------------------------------------------- the notebook's page
  build() {
    const nb = (this.nb = document.createElement('section'));
    nb.id = 'nb';
    nb.className = 'paper';
    nb.hidden = true;
    nb.setAttribute('aria-label', 'Notebook');
    nb.innerHTML = `<header><input id="nb-title" placeholder="Title" aria-label="Title of this page" dir="auto" autocomplete="off" maxlength="200"><button type="button" data-nb="link" class="link"></button></header>
      <textarea id="nb-text" aria-label="Your notes" dir="auto" spellcheck="false" placeholder="Write here"></textarea>
      <footer><button type="button" data-nb="prev" aria-label="Previous page" title="Previous page">${ICON.left}</button><span class="n"></span><button type="button" data-nb="next" aria-label="Next page" title="Next page">${ICON.right}</button><button type="button" data-nb="new" aria-label="New page" title="New page">${ICON.plus}</button><i class="saved" role="status"></i><button type="button" data-nb="all" aria-label="All notes" title="All notes">${ICON.index}</button><button type="button" data-nb="bin" aria-label="Remove this page" title="Remove this page">${ICON.trash}</button><button type="button" data-nb="shut" aria-label="Close the notebook" title="Close the notebook">${ICON.close}</button></footer>`;
    document.body.append(nb);
    this.title = nb.querySelector('#nb-title');
    this.text = nb.querySelector('#nb-text');
    this.hand = new Handwriting(this);
    const typed = () => {
      const p = this.leaf();
      p.title = this.title.value;
      p.text = this.text.value;
      this.keep();
    };
    for (const f of [this.title, this.text]) {
      f.addEventListener('input', typed);
      f.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') f.blur();
        if (e.key === 'Enter' && f === this.title) this.text.focus();
      });
      f.addEventListener('blur', () => this.notes.flush());
    }
    nb.addEventListener('click', (e) => {
      const b = e.target.closest('[data-nb]');
      if (!b) return;
      const list = this.mine();
      const i = list.indexOf(this.page);
      ({
        prev: () => this.turn(i < 0 ? list.at(-1) : list[i - 1]),
        next: () => this.turn(list[i + 1] || null),
        new: () => this.turn(null),
        all: () => this.list(),
        shut: () => this.toggleBook(false),
        link: () => this.link(),
        bin: () => this.page && this.removePage(this.page),
      })[b.dataset.nb]();
    });
  }

  /** The book it is about: the open one, or the one that lies there shut. */
  get meta() {
    const { reader } = this.app;
    return reader.isOpen ? reader.meta : this.lib.host.rest?.entry.meta || null;
  }
  /** … and the one the notebook is about (null: none). */
  get about() {
    return this.loose ? null : this.meta;
  }
  mine() {
    return this.notes.of('pages', this.about?.id ?? null);
  }
  pageHere() {
    const { reader } = this.app;
    if (!reader.isOpen || reader.phase !== 'reading') return null;
    const { left, right } = reader.spreadPages();
    return reader.solo ? reader.pageHere() : left || right || null;
  }
  blank() {
    return { id: newId('p'), book: this.about?.id ?? null, page: this.about ? this.pageHere() : null, title: '', text: '', createdAt: Date.now(), updatedAt: Date.now() };
  }

  /** The page there is to write on: a new one becomes real with the first thing on it. */
  leaf() {
    return this.page || (this.page = this.blank());
  }
  keep() {
    this.notes.save('pages', this.leaf());
    this.count();
  }
  onPage(x, y) {
    return off(this.nb, x, y);
  }

  /** Show this page of the notebook (null: a new one, kept once something is on it). */
  turn(p) {
    this.notes.flush();
    this.page = p || null;
    this.title.value = p?.title || '';
    this.text.value = p?.text || '';
    this.text.scrollTop = 0;
    this.count();
    this.hand.page();
    if (!p && this.bookOpen && !this.app.isTouch && !this.hand.tool) this.text.focus({ preventScroll: true });
  }
  count() {
    const list = this.mine();
    const i = list.indexOf(this.page);
    const $ = (k) => this.nb.querySelector(`[data-nb="${k}"]`);
    this.nb.querySelector('.n').textContent = i < 0 ? 'New page' : `${i + 1} of ${list.length}`;
    $('prev').disabled = i === 0 || !list.length;
    $('next').disabled = i < 0;
    $('new').disabled = i < 0;
    $('bin').disabled = i < 0;
    const { reader } = this.app;
    const n = this.page ? this.page.page : this.pageHere();
    const { about } = this;
    const say = (x) => (reader.isOpen ? reader.pageName(x) : x);
    const link = $('link');
    link.textContent = n ? `p. ${say(n)}` : about ? 'No page' : '';
    link.hidden = !about;
    link.title = n ? `Belongs to page ${say(n)}. Go there` : 'Belongs to no page. Put it to this one';
    link.setAttribute('aria-label', link.title);
    this.saying();
  }
  saying() {
    const el = this.nb.querySelector('.saved');
    el.textContent = !this.page ? '' : { saving: 'Saving…', saved: 'Saved', failed: 'Not saved yet; trying again' }[this.notes.state];
    el.toggleAttribute('data-bad', this.notes.state === 'failed');
  }
  /** To the page it was written beside; there already (or it has none): from now on it belongs to the page you are at. */
  link() {
    const { reader } = this.app;
    const here = this.pageHere();
    const p = this.page;
    if (!here || !p) return;
    const at = reader.spreadPages();
    if (p.page && p.page !== at.left && p.page !== at.right) return reader.goToPage(p.page);
    p.page = p.page ? null : here;
    this.notes.save('pages', p);
    this.count();
  }
  removePage(p) {
    const list = this.mine();
    const i = list.indexOf(p);
    this.notes.remove('pages', p);
    if (p === this.page) this.turn(list[i + 1] || list[i - 1] || null);
    this.app.ui.undoable(ICON.trash, 'Removed: a page of the notebook', () => {
      this.notes.restore('pages', p);
      this.turn(p);
    });
  }

  toggleBook(on = !this.bookOpen) {
    if (on === this.bookOpen) return;
    if (on && this.lib.place !== 'table') return;
    this.bookOpen = on;
    if (on) {
      if (this.k.slide[0] === 0) this.k.fold[0] = this.beside ? 1 : 0;
      const list = this.mine();
      const here = this.pageHere();
      this.turn((this.page && list.includes(this.page) && this.page) || list.filter((p) => p.page === here).at(-1) || list.at(-1) || null);
      document.activeElement?.blur?.();
    } else {
      this.nb.hidden = true;
      this.loose = false;
      this.notes.flush();
    }
    this.app.ui.pokeChrome();
    if (this.app.reader.isOpen) this.app.reader.resize();
    this.app.invalidate();
    this.stale = true;
  }

  /** The notebook for itself: pages that belong to no book. x: the one to show. */
  ownNotes(x = null) {
    if (this.lib.place !== 'table') return;
    this.notes.flush();
    this.loose = true;
    this.book = null;
    this.page = null;
    if (x || this.bookOpen) this.turn(x || this.mine().at(-1) || null);
    this.toggleBook(true);
  }

  /** Is there a book beside it (or no room but for its one page)? */
  get beside() {
    return this.app.reader.isOpen || this.lib.tall;
  }

  /** The paper inside its cover. */
  liner() {
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = 504;
    const g = c.getContext('2d');
    g.fillStyle = '#efe3c8';
    g.fillRect(0, 0, 360, 504);
    g.strokeStyle = 'rgba(140, 95, 45, 0.5)';
    g.lineWidth = 1.5;
    g.strokeRect(17, 17, 326, 470);
    g.strokeRect(22, 22, 316, 460);
    const m = this.slip(c, 2, [215, 182, 138, 129], [255, 205, 145, 129]);
    m.mesh.visible = false;
    return m;
  }

  /** A piece of paper in the room with a picture on it, n × n points; lit as the desk is. */
  slip(c, n, light = [150, 124, 90, 129], lamp = [240, 178, 118, 129]) {
    const g = new THREE.PlaneGeometry(1, 1, n - 1, n - 1);
    for (const [name, q] of [['aLight', light], ['aLamp', lamp]]) {
      const all = new Uint8Array(n * n * 4);
      for (let i = 0; i < n * n; i++) all.set(q, i * 4);
      g.setAttribute(name, new THREE.BufferAttribute(all, 4, true));
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mesh = new THREE.Mesh(g, lit(new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide }), { bumpy: 1 }));
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    this.lib.world.scene.add(mesh);
    return { mesh, map, c };
  }

  // ---------------------------------------------------------------- the sticky notes
  /** A new one, off the stack. */
  peel() {
    if (this.lib.place !== 'table') return;
    const x = { id: newId('s'), book: this.meta?.id ?? null, page: this.pageHere(), text: '', color: COLORS[0], x: null, y: null, turn: (Math.random() - 0.5) * 0.12, createdAt: Date.now(), updatedAt: Date.now() };
    this.notes.save('stickies', x);
    if (this.onIt(x)) return this.edit({ x, px: { x: this.lib.w / 2, y: this.lib.h * 0.36 } });
    this.fresh = x.id;
    this.sync();
  }

  /** Those that belong here: the book's, for the pages you have open and for the book as a whole. */
  here() {
    const { reader } = this.app;
    const all = this.notes.of('stickies', this.meta?.id ?? null).filter((x) => !this.onIt(x)); // (those on a page: stick)
    if (!reader.isOpen || reader.phase === 'opening') return reader.isOpen ? [] : all.filter((x) => !x.page);
    const { left, right } = reader.spreadPages();
    return all.filter((x) => !x.page || x.page === left || x.page === right);
  }

  sync() {
    if (!this.lib.world) return;
    const at = this.lib.place === 'table';
    this.k.cup[1] = at ? 1 : 0;
    if (!at && this.bookOpen) this.toggleBook(false);
    if (!at) this.endSticky();
    this.stick();
    const id = this.about?.id ?? null;
    if (id !== this.book) {
      this.book = id;
      if (this.bookOpen) this.turn(this.mine().at(-1) || null);
      else this.page = null;
    }
    const want = at && !this.lib.flight ? this.here() : [];
    for (const [k, s] of this.sheets) if (!want.includes(s.x)) s.to = 0;
      else s.to = 1;
    for (const x of want) if (!this.sheets.has(x.id)) this.sheets.set(x.id, this.sheet(x));
    this.stale = true;
    this.lib.dirty = 2;
  }

  /** Is there no room beside the open book (a phone)? Then its notes are all on their pages. */
  get noSide() {
    return this.lib.tall && this.app.reader.isOpen;
  }
  onIt(x) {
    return !!x.page && (!!x.on || this.noSide);
  }
  /** Where a note comes to lie on a page that nobody has put it on: near the upper corner, each a little lower. */
  slot(i) {
    return { u: 0.76 - 0.05 * (i % 4), v: 0.18 + 0.1 * (i % 6) };
  }

  /** Those on the pages of the open book: Folio's own page carries them (js/ink.js), so they turn and zoom with it. */
  stick() {
    const { reader } = this.app;
    const ink = reader.isOpen ? reader.ink : null;
    this.stuckTo = ink;
    this.stuckTall = this.noSide;
    if (!ink) return;
    const by = new Map();
    for (const x of this.notes.of('stickies', reader.meta.id)) {
      if (!this.onIt(x) || x === this.editing?.x || x === this.lifted) continue;
      const pic = this.picture();
      this.paint(pic, x);
      const there = by.get(x.page) || by.set(x.page, []).get(x.page);
      there.push({ ...(x.on || this.slot(there.length)), w: ON_PAGE, turn: x.turn, pic, x });
    }
    if (by.size || ink.stuck.size) ink.setStuck(by);
  }
  /** The sticky note on a page under this spot of the screen: { x, hit }, or null. */
  stuckAt(cx, cy) {
    const { reader } = this.app;
    if (!reader.isOpen || reader.phase !== 'reading' || !reader.ink?.stuck.size) return null;
    const hit = reader.hitPage(cx, cy);
    const n = hit && reader.ink.stuckAt(hit.page, hit.u, hit.v);
    return n ? { x: n.x, n, hit } : null;
  }
  picture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    return c;
  }

  /** Onto page n of the open book, its middle at (u, v); all of it on the page. */
  putOn(x, n, u, v) {
    const { aspect } = this.app.reader.ink;
    const half = ON_PAGE / 2 + 0.01;
    x.book = this.app.reader.meta.id;
    x.page = n;
    x.on = { u: +clamp(u, half, 1 - half).toFixed(4), v: +clamp(v, half * aspect, 1 - half * aspect).toFixed(4) };
    x.x = x.y = null;
  }

  sheet(x) {
    const s = { x, ...this.slip(this.picture(), N), t: this.fresh === x.id ? 0 : 0.7, to: 1, at: new THREE.Matrix4(), size: 1 };
    this.write(s);
    return s;
  }

  /** What is on it, onto its picture (the page's own text takes its place while you write). */
  write(s) {
    if (!s.mesh) return this.stick(); // (it is on a page)
    this.paint(s.c, s.x, s.x === this.editing?.x);
    s.map.needsUpdate = true;
    this.lib.dirty = 2;
  }
  paint(canvas, x, bare = false) {
    const c = canvas.getContext('2d');
    c.fillStyle = x.color;
    c.fillRect(0, 0, 512, 512);
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, 'rgba(0,0,0,.05)');
    g.addColorStop(0.16, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 512);
    if (!bare) {
      const rtl = /^[^A-Za-z\u00c0-\u024f]*[\u0590-\u08ff]/.test(x.text);
      c.fillStyle = '#2b241a';
      c.direction = rtl ? 'rtl' : 'ltr';
      c.textAlign = 'start';
      c.textBaseline = 'top';
      let size = 60;
      let lines;
      for (;;) {
        c.font = `${size}px "Folio Serif", Georgia, serif`;
        lines = [];
        for (const par of x.text.split('\n')) {
          let line = '';
          for (const w of par.split(/(?<=\s)/)) {
            if (line && c.measureText(line + w).width > 440) [lines, line] = [[...lines, line], w];
            else line += w;
          }
          lines.push(line);
        }
        if (lines.length * size * 1.25 <= 430 || size <= 22) break;
        size -= 5;
      }
      lines.slice(0, Math.floor(440 / (size * 1.25))).forEach((l, i) => c.fillText(l, rtl ? 476 : 36, 40 + i * size * 1.25));
    }
  }

  // ---------------------------------------------------------------- where things lie
  /** A spot of the screen (0…1) on a plane over the desk. */
  under(u, v, y = DESK_TOP + 0.002) {
    const p = this.view;
    const { camera } = this.lib;
    const cam = this._cam || (this._cam = camera.clone());
    cam.aspect = camera.aspect;
    cam.fov = p.fov;
    cam.position.copy(p.pos);
    cam.quaternion.copy(p.quat);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    _v.set(u * 2 - 1, 1 - v * 2, 0.5).unproject(cam).sub(p.pos).normalize();
    const t = _v.y < -0.01 ? (y - p.pos.y) / _v.y : 0.6;
    // (on the desk, not past its edge)
    const at = _v.multiplyScalar(clamp(t, 0.1, 1.4)).add(p.pos).applyMatrix4(INTO_DESK);
    at.set(clamp(at.x, -0.7, 0.7), y, clamp(at.z, -0.25, 0.3));
    return at.applyMatrix4(DESK).setY(y).clone();
  }

  /** Work out where everything comes to lie, for the view there will be. */
  plan() {
    const { lib } = this;
    this.view = lib.aim({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 40 });
    const small = lib.tall;
    this.view.pos = this.view.pos.clone();
    const { pos, quat, fov } = this.view;
    const tan = Math.tan((fov * Math.PI) / 360);
    const aspect = lib.w / lib.h;
    // a notebook held up before you: the middle of its page at (u, v) of the screen, `tall` of its height
    const hold = (u, v, tall, x = 0, y = 0, z = 0) => {
      _v.set((u * 2 - 1) * tan * aspect, (1 - v * 2) * tan, -1).applyQuaternion(quat).multiplyScalar(NOTEBOOK.h / (tall * 2 * tan)).add(pos);
      _q.copy(quat).multiply(_qa.setFromEuler(new THREE.Euler(x, y, z)));
      return new THREE.Matrix4().compose(_v, _q, _s.set(1, 1, 1)).multiply(place(0, 0, -NOTEBOOK.t));
    };
    const fits = (most, wide) => Math.min(most, (wide * aspect * NOTEBOOK.h) / NOTEBOOK.w);
    // beside the book, a little towards you; on the way there it is opened further off, where its cover has room to go round
    this.near.beside = small ? hold(0.5, 0.485, fits(0.8, 0.93)) : hold(0.785, 0.485, fits(0.8, 0.37), -0.13, -0.07, -0.006);
    this.near.ajar = small ? hold(0.72, 0.5, fits(0.5, 0.42)) : hold(0.9, 0.42, fits(0.56, 0.25), -0.08, -0.3, 0);
    // by itself: both its halves before you
    const own = fits(0.8, 0.4);
    const half = (own * NOTEBOOK.w) / NOTEBOOK.h / aspect / 2;
    this.near.own = hold(0.5 + half, 0.475, own, -0.1);
    this.near.ownAjar = hold(0.5 + half * 0.8, 0.55, own * 0.72, -0.3);
    this.stale = false;
    if (this.near.cup && (this.app.reader.zoom > 1.02 || this.bookOpen)) return; // (these stay as they are)
    this.moved = true;
    // the cup: near your left hand
    const c = this.under(small ? 0.1 : 0.105, small ? 0.2 : 0.42);
    this.near.cup = new THREE.Matrix4().makeRotationY(-Math.PI / 2 + 0.3).setPosition(c.x, DESK_TOP + 0.0016, c.z);
  }

  /** Where the i-th sticky note lies: where you put it, if that can be seen, else in the row beside the book. */
  spot(s, i) {
    const small = this.lib.tall;
    const { x } = s;
    if (x.x != null) {
      const p = _v.set(x.x, DESK_TOP + 0.003, x.y).applyMatrix4(DESK).clone();
      const at = p.clone().project(this._cam);
      if (Math.abs(at.x) < 0.94 && Math.abs(at.y) < 0.9 && !(this.app.reader.isOpen && this.overBook(at))) return p;
    }
    if (small) return this.under(0.3 + 0.24 * (i % 3), 0.17 + 0.03 * Math.floor(i / 3), DESK_TOP + 0.003 + i * 0.0006);
    const side = this.bookOpen ? 0 : 1; // (in front of the stack; more of them lie over each other, each a little lower)
    const col = side ? 0.915 : 0.075;
    return this.under(col - (0.02 + 0.012 * (i % 2)) * (side ? 1 : -1) * (i > 0), 0.72 + 0.05 * (i % 4), DESK_TOP + 0.003 + i * 0.0012);
  }
  overBook(at) {
    const { reader } = this.app;
    const b = reader.projectBook(reader.readFit());
    const x = ((at.x + 1) / 2) * this.lib.w;
    const y = ((1 - at.y) / 2) * this.lib.h;
    return x > b.left - 20 && x < b.right + 20 && y > b.top - 10 && y < b.bottom + 10;
  }

  frame(dt) {
    let moving = false;
    const { reader } = this.app;
    const { lib } = this;
    const calm = lib.calm;
    const at = lib.place === 'table';
    // the pen in your hand stands out of the cup
    for (const t of Object.keys(TOOLS)) this.k[t][1] = at && reader.isOpen && reader.tool && t === reader.tool ? 1 : 0;
    this.k.slide[1] = this.bookOpen ? 1 : 0;
    this.k.fold[1] = this.beside ? 1 : 0;
    // a book that lies there shut makes way for the notebook, which is on its own then
    const { host } = lib;
    if (at && !lib.flight && host.rest && !reader.isOpen) {
      const want = this.k.slide[0] > 0.25 ? 0 : 1;
      if (host.want !== want) host.show(!!want);
    }
    if (reader.isOpen && (reader.ink !== this.stuckTo || this.stuckTall !== this.noSide)) this.sync();
    for (const k of Object.values(this.k)) {
      if (k[0] === k[1]) continue;
      k[0] = calm ? k[1] : k[1] > k[0] ? Math.min(k[1], k[0] + dt / k[2]) : Math.max(k[1], k[0] - dt / k[2]);
      moving = true;
    }
    if (at && !lib.flight) {
      const spread = reader.isOpen ? `${reader.phase}${reader.s}` : '-';
      if (spread !== this.spread) {
        this.spread = spread;
        this.sync();
        if (this.bookOpen) this.count();
      }
    }
    // (the book moves over for the notebook, or the page is seen larger: what lies by it goes with the view)
    if (at && this.view && !lib.flight) {
      const { pos, fov } = lib.pose;
      if (pos.distanceToSquared(this.view.pos) > 1e-8 || Math.abs(fov - this.view.fov) > 0.01) this.stale = true;
    }
    if (this.stale && at && !(reader.isOpen && reader.phase === 'opening' && lib.flight)) {
      this.plan();
      moving = true;
    }
    if (moving && this.near.cup) this.pose();
    if (this.sheets.size && this.stickies(dt, calm)) moving = true;
    return moving;
  }

  pose() {
    const P = this.parts;
    // the notebook: up from the desk, opened on its way, and before you. All of it hangs on one number, so it can turn back anywhere
    const nb = P.get('notebook');
    const t = this.k.slide[0];
    const fold = easeInOutSine(this.k.fold[0]);
    const { beside, ajar, own, ownAjar } = this.near;
    mixM(_m1, ownAjar, ajar, fold);
    mixM(_m2, own, beside, fold);
    mixM(_m1, nb.userData.rest, _m1, part(0, 0.5, t), 0.03);
    mixM(nb.matrix, _m1, _m2, part(0.4, 1, t));
    const turn = part(0.26, 0.6, t) * 3.02 + part(0.46, 0.8, t) * 3.24 * fold;
    const { w, h } = NOTEBOOK;
    const cover = P.get('cover');
    const back = smoothstep(Math.PI, Math.PI * 1.9, turn); // (round behind, it lies against the other board)
    cover.matrix.copy(nb.matrix).multiply(place(-w / 2 - 0.001 * back, 0, (NOTEBOOK.t - 0.0011) * (1 - back) - 0.0016 * back)).multiply(_m1.makeRotationY(-turn));
    const { mesh } = this.lining;
    mesh.visible = turn > 0.01;
    mesh.matrix.copy(cover.matrix).multiply(place(w / 2, 0, -0.00125)).multiply(_m1.makeRotationY(Math.PI)).scale(_v.set(w - 0.006, h - 0.006, 1));
    mesh.matrixWorldNeedsUpdate = true;
    const cup = P.get('cup');
    mixM(cup.matrix, cup.userData.rest, this.near.cup, easeInOutSine(this.k.cup[0]), 0.03);
    const inv = cup.userData.rest.clone().invert();
    for (const t of Object.keys(TOOLS)) {
      const p = P.get(t);
      if (p) p.matrix.copy(cup.matrix).multiply(inv).multiply(p.userData.rest).multiply(new THREE.Matrix4().makeTranslation(0, -0.045 * smoothstep(0, 1, this.k[t][0]), 0));
    }
  }

  stickies(dt, calm) {
    let moving = false;
    let i = 0;
    const stack = this.parts.get('notes').userData.rest;
    for (const [id, s] of this.sheets) {
      const was = s.t;
      if (s.to) s.t = calm ? 1 : Math.min(1, s.t + dt / 1.05);
      else s.size = calm ? 0 : Math.max(0, s.size - dt / 0.22);
      if (s.to && s.size < 1) s.size = Math.min(1, s.size + dt / 0.22);
      if (!s.to && s.size === 0) {
        this.drop(id, s);
        moving = true;
        continue;
      }
      const k = i++;
      if (!this.near.cup || s.held) {
        moving = moving || s.held;
        if (!s.held) continue;
      }
      if (s.t === was && s.t === 1 && s.size === 1 && s.i === k && !this.moved && !s.held) continue;
      moving = true;
      s.i = k;
      const p = s.held ? s.held : this.spot(s, k);
      s.end = new THREE.Matrix4().makeRotationY(-Math.PI / 2 + s.x.turn).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.3)).setPosition(p.x, p.y + 0.011, p.z);
      // it comes away from one corner, bends as it is lifted, and lies down again
      const go = smoothstep(0.3, 1, s.t);
      const from = stack.clone().multiply(place(0, 0, 0.012));
      mixM(s.at, from, s.end, go, 0.1);
      const peel = smoothstep(0, 0.32, s.t) * (1 - smoothstep(0.4, 1, s.t));
      this.bend(s.mesh.geometry, peel, 0.05 + 0.1 * (1 - go) * smoothstep(0.2, 0.5, s.t));
      s.mesh.matrix.copy(s.at).multiply(new THREE.Matrix4().makeScale(s.size, s.size, s.size));
      s.mesh.matrixWorldNeedsUpdate = true;
      if (s.t === 1 && this.fresh === id) {
        this.fresh = null;
        this.edit(s);
      }
    }
    this.moved = false;
    return moving;
  }

  /** A square of paper: how far a corner is lifted (0…1), how much all of it is bent. */
  bend(g, peel, curl) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const u = (i % N) / (N - 1) - 0.5;
      const v = 0.5 - Math.floor(i / N) / (N - 1);
      const d = clamp((u - v + 0.45) / 1.45, 0, 1); // (from the glued edge, top left, to the lower right corner)
      const c = 0.5 - v;
      const z = peel * 0.7 * d * d + curl * c * c;
      p.setXYZ(i, u * NOTE * (1 - 0.1 * peel * d), v * NOTE * (1 - 0.1 * peel * d), z * NOTE);
      const s = peel * 1.0 * d;
      n.setXYZ(i, -s, s + curl * 2 * c, 1);
    }
    p.needsUpdate = n.needsUpdate = true;
  }

  drop(id, s) {
    this.lib.world.scene.remove(s.mesh);
    s.mesh.geometry.dispose();
    s.mesh.material.dispose();
    s.map.dispose();
    this.sheets.delete(id);
  }

  // ---------------------------------------------------------------- writing on a sticky note
  edit(s) {
    if (this.editing === s) return;
    this.endSticky();
    this.editing = s;
    const el = (this.ed = document.createElement('section'));
    el.id = 'sticky';
    el.className = 'paper';
    el.setAttribute('aria-label', 'Sticky note');
    el.innerHTML = `<textarea aria-label="Sticky note" dir="auto" spellcheck="false" maxlength="600"></textarea><footer>${COLORS.map((c, i) => `<button type="button" data-c="${c}" style="--c:${c}" aria-label="${['Yellow', 'Rose', 'Green', 'Blue'][i]}"></button>`).join('')}<button type="button" data-x aria-label="Remove this note" title="Remove this note">${ICON.trash}</button><button type="button" data-put></button><button type="button" data-ok aria-label="Done" title="Done">${ICON.check}</button></footer>`;
    const t = el.querySelector('textarea');
    t.value = s.x.text;
    t.addEventListener('input', () => {
      s.x.text = t.value;
      this.notes.save('stickies', s.x);
    });
    t.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.endSticky();
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.c) {
        s.x.color = b.dataset.c;
        this.notes.save('stickies', s.x);
        this.write(s);
        el.style.setProperty('--paper', b.dataset.c);
      } else if ('x' in b.dataset) this.removeSticky(s.x);
      else if ('put' in b.dataset) this.shift(s.x);
      else this.endSticky();
    });
    el.style.setProperty('--paper', s.x.color);
    const put = el.querySelector('[data-put]');
    put.hidden = this.noSide || !this.pageHere();
    put.innerHTML = ICON[s.x.on ? 'offPage' : 'onPage'];
    put.title = s.x.on ? 'Put it beside the book' : 'Put it on the page';
    put.setAttribute('aria-label', put.title);
    document.body.append(el);
    this.write(s);
    this.lay();
    t.focus({ preventScroll: true });
  }
  endSticky() {
    const s = this.editing;
    if (!s) return false;
    this.editing = null;
    this.ed.remove();
    this.ed = null;
    this.notes.flush();
    if (!s.mesh || this.sheets.has(s.x.id)) this.write(s);
    return true;
  }
  /** From beside the book onto its page, or back (with a button; by hand: down). */
  shift(x) {
    this.endSticky();
    const n = this.pageHere();
    if (x.on) x.on = null;
    else if (n) {
      const there = this.app.reader.ink.stuck.get(n)?.length || 0;
      const { u, v } = this.slot(there);
      this.putOn(x, n, u, v);
    }
    this.notes.save('stickies', x);
    this.sync();
  }
  removeSticky(x) {
    this.endSticky();
    this.notes.remove('stickies', x);
    this.sync();
    this.app.ui.undoable(ICON.trash, 'Removed: a sticky note', () => {
      this.notes.restore('stickies', x);
      this.sync();
    });
  }

  /** The texts, over their papers. */
  lay() {
    const { lib } = this;
    const { camera } = lib;
    const px = (m, x, y, z) => {
      _v.set(x, y, z).applyMatrix4(m).project(camera);
      return { x: ((_v.x + 1) / 2) * lib.w, y: ((1 - _v.y) / 2) * lib.h };
    };
    const open = this.bookOpen && this.k.slide[0] > 0.62 && lib.place === 'table';
    if (this.nb.hidden === open) {
      this.nb.hidden = !open;
      if (open) {
        this.count();
        this.hand.draw();
        if (!this.page && !this.app.isTouch && !this.hand.tool) this.text.focus({ preventScroll: true });
      }
    }
    // a keyboard on the screen (a tablet's, a phone's) takes the lower half: what you type on is held up over it
    const vv = window.visualViewport;
    const room = vv && lib.h - vv.height > 140 ? { top: vv.offsetTop, h: vv.height, w: vv.width } : null;
    const held = !!(open && (lib.low || (room && this.nb.contains(document.activeElement)))); // (a phone on its side: always)
    if (held !== !!this.held) {
      this.held = held;
      this.nb.toggleAttribute('data-held', held);
      if (!held) {
        this.nb.style.height = '';
        this.nb.removeAttribute('data-tight');
      }
    }
    if (held) {
      const [W, H, top] = room ? [room.w, room.h, room.top] : [lib.w, lib.h, 0];
      const w = Math.min(W - 16, lib.low ? 560 : 620);
      const k = w / PAGE.w;
      const h = Math.min(PAGE.h, (H - 16) / k);
      this.nb.style.height = `${h}px`;
      this.nb.toggleAttribute('data-tight', !!room && h < 300 && document.activeElement === this.text);
      const [l, y] = [(lib.w - w) / 2, top + 8];
      onto(this.nb, PAGE.w, h, [{ x: l, y }, { x: l + w, y }, { x: l + w, y: y + h * k }, { x: l, y: y + h * k }]);
      if (this.heldAt !== h) {
        this.heldAt = h;
        this.hand.soon();
      }
    } else if (open) {
      const { w, h, t } = NOTEBOOK;
      const m = this.parts.get('notebook').matrix;
      const [x, y, z] = [(w - 0.0065) / 2, (h - 0.0075) / 2, t - 0.0021];
      onto(this.nb, PAGE.w, PAGE.h, [px(m, -x - 0.001, y, z), px(m, x - 0.001, y, z), px(m, x - 0.001, -y, z), px(m, -x - 0.001, -y, z)]);
    }
    const s = this.editing;
    if (s) {
      const e = NOTE / 2;
      const q = s.px ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: s.px.x + i, y: s.px.y + j })) : [px(s.at, -e, e, 0), px(s.at, e, e, 0), px(s.at, e, -e, 0.003), px(s.at, -e, -e, 0.003)];
      // (to write on, it is held up to you, never smaller than can be read)
      const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
      const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
      const half = Math.max(112, (q[1].x - q[0].x) / 2);
      const x = clamp(cx, half + 8, lib.w - half - 8);
      const y = room ? room.top + Math.max(half + 8, Math.min(room.h / 2, room.h - half - 8)) : clamp(cy, half + 60, lib.h - half - 90);
      onto(this.ed, STICKY, STICKY, [{ x: x - half, y: y - half }, { x: x + half, y: y - half }, { x: x + half, y: y + half }, { x: x - half, y: y + half }]);
    }
  }

  // ---------------------------------------------------------------- touch
  things() {
    const at = (name) => () => this.parts.get(name).matrix;
    const { w, h, t } = NOTEBOOK;
    const tool = (name) => ({
      id: name, m: at(name), box: box(-0.009, -0.004, -0.009, 0.009, 0.1, 0.009), at: [0, 0.04, 0, 0.09], over: 0.03, in: ['table'],
      go: () => {
        const { reader } = this.app;
        if (!reader.isOpen) return this.app.ui.toast('Open a book to write in it', 2600);
        reader.setTool(TOOLS[name]);
        this.app.ui.pokeChrome();
      },
    });
    return [
      { id: 'notebook', m: at('notebook'), box: box(-w / 2, -h / 2, 0, w / 2, h / 2, t + 0.004), at: [0, 0, 0, 0.17], in: ['table'], when: () => !this.bookOpen, go: () => this.toggleBook(true) },
      { id: 'write', m: at('notebook'), box: box(-w / 2, -h / 2, 0, w / 2, h / 2, 0.05), at: [0, 0, 0, 0.2], over: 1, in: ['main'], go: () => this.lib.write() },
      { id: 'notes', m: at('notes'), box: box(-NOTE / 2, -NOTE / 2, 0, NOTE / 2, NOTE / 2, 0.02), at: [0, 0, 0, 0.09], in: ['table'], go: () => this.peel() },
      ...Object.keys(TOOLS).map(tool),
    ];
  }

  /**
   * A press on a sticky note, on the desk or on a page: hold of it to move it, or, if it's only a tap, to write on it.
   * Let go of over a page it is on that page; beside the book it lies on the desk.
   */
  down(e) {
    if (this.lib.place !== 'table' || this.lib.flight) return false;
    const { reader } = this.app;
    const on = this.stuckAt(e.clientX, e.clientY);
    let s = on || reader.hitBook?.(e.clientX, e.clientY) ? null : this.sheetAt(e.clientX, e.clientY);
    if (!s && !on) {
      if (this.editing) this.endSticky();
      return false;
    }
    e.preventDefault();
    this.endSticky();
    const x = on ? on.x : s.x;
    const [x0, y0] = [e.clientX, e.clientY];
    const grip = on ? [on.hit.u - on.n.u, on.hit.v - on.n.v] : [0, 0]; // (where on it you have it)
    let far = false;
    this.dragging = true;
    const off = new AbortController();
    const o = { signal: off.signal, capture: true };
    window.addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId) return;
      m.stopImmediatePropagation();
      if (!far && Math.hypot(m.clientX - x0, m.clientY - y0) < 7) return;
      if (!far) {
        far = true;
        this.lifted = x;
        if (on) this.stick();
        if (!s) {
          this.sheets.set(x.id, (s = this.sheet(x)));
          s.t = 1;
        }
      }
      s.held = this.under(clamp(m.clientX / this.lib.w, 0.04, 0.96), clamp(m.clientY / this.lib.h, 0.1, 0.9), DESK_TOP + 0.014);
      // (the book is drawn over the room: over it, the note is a picture in the page)
      const over = reader.isOpen && reader.hitBook(m.clientX, m.clientY);
      s.mesh.visible = !over;
      this.carry(over ? x : null, m.clientX, m.clientY, grip);
      this.lib.dirty = 2;
    }, o);
    const up = (u) => {
      if (u.pointerId !== e.pointerId) return;
      u.stopImmediatePropagation();
      off.abort();
      this.dragging = false;
      this.lifted = null;
      this.carry(null);
      if (!far) return void (u.type === 'pointerup' && this.edit(s || { x, px: { x: x0, y: y0 } }));
      const hit = u.type === 'pointerup' && reader.isOpen ? reader.hitPage(u.clientX, u.clientY) : null;
      const at = s.held;
      s.held = null;
      s.mesh.visible = true;
      if (hit) this.putOn(x, hit.page, hit.u - grip[0], hit.v - grip[1]);
      else if (u.type === 'pointerup' && !this.noSide) {
        x.on = null;
        _v.copy(at).applyMatrix4(INTO_DESK);
        x.x = +_v.x.toFixed(4);
        x.y = +_v.z.toFixed(4);
      }
      if (this.onIt(x)) this.drop(x.id, s);
      if (u.type === 'pointerup') this.notes.save('stickies', x);
      this.moved = true;
      this.sync();
    };
    window.addEventListener('pointerup', up, o);
    window.addEventListener('pointercancel', up, o);
    return true;
  }
  /** The note in your hand over the book, as large as it will be on the page (x: null: none is). */
  carry(x, cx, cy, grip) {
    if (!x) {
      this.inHand?.remove();
      this.inHand = null;
      return;
    }
    const { reader } = this.app;
    if (!this.inHand) {
      const c = (this.inHand = this.picture());
      c.className = 'in-hand';
      this.paint(c, x);
      document.body.append(c);
    }
    const [a, b] = [reader.bookPoint(cx - 20, cy), reader.bookPoint(cx + 20, cy)];
    const page = a && b ? (40 / Math.max(0.01, Math.abs(b.x - a.x))) * reader.d.Wp : this.lib.w * 0.3; // px
    const { style } = this.inHand;
    style.width = style.height = `${(ON_PAGE * page).toFixed(1)}px`;
    style.transform = `translate(${(cx - grip[0] * page).toFixed(1)}px, ${(cy - (grip[1] * page) / reader.ink.aspect).toFixed(1)}px) translate(-50%, -50%) rotate(${x.turn}rad)`;
  }
  sheetAt(x, y) {
    const { ray, camera, w, h } = this.lib;
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
    let best = null;
    let far = Infinity;
    for (const s of this.sheets.values()) {
      if (s.t < 1 || !s.to) continue;
      const r = ray.ray.clone().applyMatrix4(s.at.clone().invert());
      const t = -r.origin.z / r.direction.z;
      if (t <= 0 || t > far) continue;
      r.at(t, _v);
      if (Math.abs(_v.x) < NOTE / 2 && Math.abs(_v.y) < NOTE / 2) [best, far] = [s, t];
    }
    return best;
  }

  /** Esc: the last thing in hand is put away. */
  escape() {
    if (this.endSticky()) return true;
    if (!this.bookOpen) return false;
    this.toggleBook(false);
    return true;
  }

  // ---------------------------------------------------------------- all of it, as a list
  list() {
    const { ui, reader, metas } = this.app;
    const name = (id) => metas.find((m) => m.id === id)?.title || (id ? 'A book that is no longer here' : 'On no book');
    const its = this.meta?.id ?? null;
    const all = [...this.notes.pages.map((x) => ['pages', x]), ...this.notes.stickies.map((x) => ['stickies', x])].filter(([, x]) => !x.gone && (x.text || x.title || x.ink?.length));
    const groups = new Map([[its, []]]);
    for (const [s, x] of all.sort((a, b) => (a[1].page || 0) - (b[1].page || 0) || a[1].createdAt - b[1].createdAt)) (groups.get(x.book) || groups.set(x.book, []).get(x.book)).push([s, x]);
    const row = ([s, x]) => `<li><button type="button" class="note-row" data-id="${x.id}" data-s="${s}"><i style="--c:${s === 'stickies' ? esc(x.color) : 'transparent'}">${ICON[s === 'pages' ? 'notebook' : 'sticky']}</i><span dir="auto"><b>${esc(x.title || x.text.split('\n')[0].slice(0, 80) || 'Written by hand')}</b>${x.title && x.text ? `<small>${esc(x.text.slice(0, 120))}</small>` : ''}</span>${x.page ? `<em>${x.page}</em>` : ''}</button><button type="button" class="ib" data-bin="${x.id}" data-s="${s}" aria-label="Remove">${ICON.trash}</button></li>`;
    const body = ui.openPanel('notes', 'Notes', [...groups].map(([id, list]) => `<section><h3 dir="auto">${esc(name(id))}</h3>${list.length ? `<ul class="notes">${list.map(row).join('')}</ul>` : '<p class="quiet">Nothing written yet</p>'}</section>`).join(''));
    body.querySelectorAll('.notes').forEach((ul) => ul.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const store = b?.dataset.s;
      const x = store && this.notes[store].find((y) => y.id === (b.dataset.id || b.dataset.bin));
      if (!x) return;
      if (b.dataset.bin) {
        if (store === 'pages') this.removePage(x);
        else this.removeSticky(x);
        return this.list();
      }
      ui.closePanel();
      if (!x.book && store === 'pages') return this.ownNotes(x);
      if (x.book !== its) {
        if (metas.some((m) => m.id === x.book)) this.app.openBookById(x.book, x.page || undefined);
        return;
      }
      if (x.page && reader.isOpen) reader.goToPage(x.page);
      if (store === 'pages') {
        this.loose = false;
        this.book = its;
        this.toggleBook(true);
        this.turn(x);
      }
    }));
  }

  dispose() {
    this.off.abort();
    this.endSticky();
    this.notes.flush();
    this.nb.remove();
    this.carry(null);
    if (this.app.reader.isOpen) this.app.reader.ink?.setStuck(new Map());
    this.lib.world.scene.remove(this.lining.mesh);
    for (const it of [this.lining.mesh.geometry, this.lining.mesh.material, this.lining.map]) it.dispose();
    for (const [id, s] of this.sheets) this.drop(id, s);
  }
}
