// Writing by hand in the notebook: a pen, a pencil and a rubber on its page, over whatever is typed there. The strokes are
// Folio's own (js/ink.js draws them, so a hand looks the same here as in a book's margin) and are kept with the page:
//
//   page.ink   [{ tool, c, a, w, pts, wf, … }]   u across, v down, both as parts of the writing's width
//
// An Apple Pencil or another stylus writes at once, whatever is chosen; from then on fingers and palms leave no ink.
import { ICON } from '../icons.js';
import { drawStroke, makeStroke, pointFactors } from '../ink.js';

const COLORS = [['Blue-black', [30, 28, 52]], ['Red', [172, 36, 34]], ['Blue', [28, 68, 168]], ['Green', [26, 104, 70]]];
const WIDER = 1.9; // (the notebook's page is smaller than a book's: the same nib is broader on it)
const SHARP = 2.5;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const r2 = (x) => Math.round(x * 100) / 100;

export class Handwriting {
  constructor(desk) {
    this.desk = desk;
    const { nb, text } = desk;
    this.tool = null; // null: typing; 'pen' | 'pencil' | 'rubber'
    this.color = 0;
    this.done = [];
    this.undone = [];
    const bar = (this.bar = document.createElement('div'));
    bar.className = 'pens';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Type or write by hand');
    const b = (k, icon, name) => `<button type="button" data-pen="${k}" aria-label="${name}" title="${name}">${ICON[icon]}</button>`;
    bar.innerHTML = `${b('type', 'keyboard', 'Type')}${b('pen', 'mark', 'Write with a pen')}${b('pencil', 'pencilIcon', 'Write with a pencil')}${b('rubber', 'rubber', 'Rub out')}<span class="dyes">${COLORS.map(([name, c], i) => `<button type="button" data-dye="${i}" style="--c:rgb(${c})" aria-label="${name}" title="${name}"></button>`).join('')}</span><span class="gap"></span>${b('undo', 'undo', 'Undo')}${b('redo', 'redo', 'Redo')}`;
    nb.querySelector('header').after(bar);
    const sheet = (this.sheet = document.createElement('div'));
    sheet.className = 'sheet-of';
    text.before(sheet);
    sheet.append(text);
    const c = (this.canvas = document.createElement('canvas'));
    c.setAttribute('aria-hidden', 'true');
    sheet.append(c);
    bar.addEventListener('click', (e) => {
      const q = e.target.closest('button');
      if (!q) return;
      if (q.dataset.dye) {
        this.color = +q.dataset.dye;
        if (!this.tool || this.tool === 'rubber') this.pick('pen');
      } else if (q.dataset.pen === 'undo') this.undo();
      else if (q.dataset.pen === 'redo') this.redo();
      else this.pick(q.dataset.pen === 'type' ? null : q.dataset.pen);
      this.show();
    });
    text.addEventListener('scroll', () => this.draw(), { passive: true });
    c.addEventListener('wheel', (e) => {
      text.scrollTop += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    // (a stylus on the typed page: iPadOS would turn it into letters)
    text.addEventListener('touchstart', (e) => e.touches[0]?.touchType === 'stylus' && e.preventDefault(), { passive: false });
    for (const el of [text, c]) el.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    this.show();
  }

  pick(tool) {
    this.tool = tool;
    if (tool) this.desk.text.blur();
    else if (!this.desk.app.isTouch) this.desk.text.focus({ preventScroll: true });
    this.show();
  }
  show() {
    const { bar, tool } = this;
    for (const b of bar.querySelectorAll('[data-pen]')) {
      const k = b.dataset.pen;
      if (k === 'undo') b.disabled = !this.done.length;
      else if (k === 'redo') b.disabled = !this.undone.length;
      else b.setAttribute('aria-pressed', String(k === (tool || 'type')));
    }
    for (const b of bar.querySelectorAll('[data-dye]')) b.setAttribute('aria-pressed', String(+b.dataset.dye === this.color));
    this.sheet.toggleAttribute('data-hand', !!tool);
    this.canvas.style.cursor = tool === 'rubber' ? 'cell' : 'crosshair';
  }

  /** Another page is up. */
  page() {
    this.live = null;
    this.done = [];
    this.undone = [];
    this.show();
    this.draw();
  }
  get ink() {
    return this.desk.page?.ink || [];
  }

  /** A spot of the screen → on the page: u, v. The page is seen aslant: `desk.onPage` knows how. */
  at(e) {
    const p = this.desk.onPage(e.clientX, e.clientY);
    const { offsetLeft: x, offsetTop: y, offsetWidth: w } = this.sheet;
    return [(p.x - x) / w, (p.y - y + this.desk.text.scrollTop) / w];
  }

  down(e) {
    const stylus = e.pointerType === 'pen';
    if (stylus) {
      this.stylus = true;
      if (!this.tool) this.pick('pen');
    }
    if (!this.tool || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if ((this.stylus && !stylus) || this.live || this.rubbing) return; // (a palm; a second finger)
    const { canvas } = this;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch { /* gone again already */ }
    const rub = this.tool === 'rubber' || e.buttons === 32; // (the other end of the stylus)
    const press = (q) => (q.pointerType === 'pen' && q.pressure > 0 ? q.pressure : null);
    if (rub) this.rubbing = [];
    else {
      const s = makeStroke(this.tool);
      s.w = Math.round(s.w * WIDER * 1e5) / 1e5;
      if (this.tool === 'pen' || this.color) s.c = COLORS[this.color][1];
      this.live = s;
      this.press = press(e);
    }
    const add = (q) => {
      const [u, v] = this.at(q);
      if (rub) return this.rub(u, v);
      const { pts, wf, gf } = this.live;
      const n = pts.length;
      const p = press(q);
      if (p != null) this.press = this.press == null ? p : this.press + (p - this.press) * 0.5;
      if (n && Math.hypot(u - pts[n - 2], v - pts[n - 1]) < 0.0022) return;
      const f = pointFactors(this.live.tool, this.press, this.press == null ? 0 : 0.8, q.pointerType === 'pen' && q.altitudeAngle != null ? q.altitudeAngle : null);
      pts.push(r4(u), r4(v));
      wf.push(r2(f.wf));
      if (gf) gf.push(r2(f.gf));
    };
    add(e);
    this.draw();
    const off = new AbortController();
    const o = { signal: off.signal, capture: true };
    window.addEventListener('pointermove', (m) => {
      if (m.pointerId !== e.pointerId) return;
      m.stopImmediatePropagation();
      const all = m.getCoalescedEvents?.() || [];
      for (const q of all.length ? all : [m]) add(q);
      this.soon();
    }, o);
    const up = (u) => {
      if (u.pointerId !== e.pointerId) return;
      off.abort();
      if (rub) {
        const gone = this.rubbing;
        this.rubbing = null;
        if (gone.length) this.did({ out: gone });
      } else {
        const s = this.live;
        this.live = null;
        if (s && u.type === 'pointerup') {
          if (s.pts.length === 2) {
            s.pts.push(r4(s.pts[0] + 0.0012), s.pts[1]); // a dot
            s.wf.push(s.wf[0]);
            s.gf?.push(s.gf[0]);
          }
          this.desk.leaf().ink = [...this.ink, s];
          this.did({ in: [s] });
        }
      }
      this.draw();
    };
    window.addEventListener('pointerup', up, o);
    window.addEventListener('pointercancel', up, o);
  }

  rub(u, v) {
    const near = (s) => {
      const r = 0.022 + s.w / 2;
      for (let i = 0; i < s.pts.length; i += 2) {
        const [ax, ay] = [s.pts[i], s.pts[i + 1]];
        const [bx, by] = [s.pts[i + 2] ?? ax, s.pts[i + 3] ?? ay];
        const [dx, dy] = [bx - ax, by - ay];
        const t = Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(ax + dx * t - u, ay + dy * t - v) < r) return true;
      }
      return false;
    };
    const gone = this.ink.filter(near);
    if (!gone.length) return;
    this.rubbing.push(...gone);
    this.desk.leaf().ink = this.ink.filter((s) => !gone.includes(s));
  }

  did(op) {
    this.done.push(op);
    this.undone = [];
    this.keep();
  }
  undo() {
    const op = this.done.pop();
    if (!op) return;
    this.swap(op.out || [], op.in || []);
    this.undone.push(op);
    this.keep();
  }
  redo() {
    const op = this.undone.pop();
    if (!op) return;
    this.swap(op.in || [], op.out || []);
    this.done.push(op);
    this.keep();
  }
  swap(back, gone) {
    this.desk.leaf().ink = [...this.ink.filter((s) => !gone.includes(s)), ...back];
  }
  keep() {
    this.desk.keep();
    this.show();
    this.draw();
  }

  soon() {
    this.raf ||= requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }
  draw() {
    const { canvas: c, sheet, live } = this;
    const [w, h] = [sheet.offsetWidth, sheet.offsetHeight];
    if (!w || !h) return;
    const [W, H] = [Math.round(w * SHARP), Math.round(h * SHARP)];
    if (c.width !== W || c.height !== H) [c.width, c.height] = [W, H];
    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, W, H);
    const top = this.desk.text.scrollTop * SHARP;
    x.setTransform(1, 0, 0, 1, 0, -top);
    for (const s of live ? [...this.ink, live] : this.ink) {
      let [lo, hi] = [Infinity, -Infinity];
      for (let i = 1; i < s.pts.length; i += 2) [lo, hi] = [Math.min(lo, s.pts[i]), Math.max(hi, s.pts[i])];
      if (hi * W < top - 40 || lo * W > top + H + 40) continue;
      drawStroke(x, s, W, W);
    }
  }
}
