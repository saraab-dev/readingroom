// The writing in the room: the brass-framed cards over the things you can go to, and, at the foot of the screen, where you
// can go from here. They are ordinary buttons (for a keyboard, a finger, a screen reader); the things themselves can be
// touched as well (library.js).
import * as THREE from 'three';
import { ICON } from '../icons.js';
import { esc } from '../ui-common.js';

const CARDS = [
  { id: 'chair', name: 'Read in Chair', icon: 'open', go: (L) => L.read('chair') },
  { id: 'listen', name: 'Listen', icon: 'sound', go: (L) => L.to('listen') },
  { id: 'table', name: 'Read at Table', icon: 'open', go: (L) => L.read('table') },
  { id: 'write', name: 'Notebook', icon: 'notebook', go: (L) => L.write() },
  { id: 'shelf', name: 'Bookshelf', icon: 'shelf', go: (L) => L.to('shelf') },
];
const _v = new THREE.Vector3();

export class Signs {
  constructor(lib) {
    this.lib = lib;
    const box = (this.box = document.createElement('div'));
    box.id = 'signs';
    box.innerHTML = `<h1 class="sr">Your library</h1>
      <nav class="cards" aria-label="In the library">${CARDS.map((c) => `<button type="button" class="plaque" data-go="${c.id}"><span>${ICON[c.icon]}${c.name}</span></button>`).join('')}</nav>
      <nav id="ways" aria-label="Where to"></nav>
      <div id="word" role="status" aria-live="polite" hidden></div>`;
    document.body.append(box);
    this.cards = new Map([...box.querySelectorAll('.plaque')].map((b) => [b.dataset.go, b]));
    this.ways = box.querySelector('#ways');
    this.word = box.querySelector('#word');
    for (const [id, b] of this.cards) {
      b.addEventListener('click', () => {
        if (lib.place === 'main') CARDS.find((c) => c.id === id).go(lib);
      });
      const thing = () => lib.things.find((t) => t.id === id);
      const on = () => lib.place === 'main' && lib.warm(thing());
      b.addEventListener('pointerenter', on);
      b.addEventListener('focus', on);
      b.addEventListener('pointerleave', () => lib.unhot());
      b.addEventListener('blur', () => lib.unhot());
    }
    this.ways.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]');
      if (b) this.act(b.dataset.do);
    });
  }

  act(what) {
    const { lib } = this;
    const { app, front, desk } = lib;
    const { rest } = lib.host;
    ({
      main: () => lib.to('main'),
      classic: () => front.toClassic(),
      settings: () => app.ui.openSettings(),
      mood: () => lib.openMood(),
      door: () => {
        lib.go('door');
        front.atTheDoor();
      },
      open: () => app.openSelected(),
      seat: () => {
        lib.sit(lib.seat === 'chair' ? 'table' : 'chair');
        this.sync();
      },
      again: () => rest && app.openBookById(rest.entry.meta.id),
      choose: () => lib.to('shelf'),
      chair: () => lib.move('chair'),
      table: () => lib.move('table'),
      notebook: () => desk.toggleBook(),
      sticky: () => desk.peel(),
      notes: () => desk.list(),
    })[what]?.();
  }

  /** What there is to do here. */
  sync() {
    const { lib } = this;
    const { app, place, seat } = lib;
    const { reader } = app;
    const b = (k, name, icon, { cls = '', short = false } = {}) => `<button type="button" data-do="${k}" class="way ${cls}"${short ? ` aria-label="${name}" title="${name}"` : ''}>${icon ? ICON[icon] : ''}${short ? '' : `<span>${name}</span>`}</button>`;
    const other = seat === 'chair' ? b('table', 'Read at Table', 'open') : b('chair', 'Read in Chair', 'chair');
    const tools = place === 'table' ? b('notebook', 'Notebook', 'notebook') + b('sticky', 'Sticky note', 'sticky') + b('notes', 'All notes', 'index', { short: true }) : '';
    let html = '';
    if (place === 'main') html = `<div class="lot">${b('door', 'To the door', 'door', { short: true })}</div><div class="lot end">${b('mood', 'Time of day, view and lamps', 'sunset', { short: true })}${b('classic', 'Classic Folio', 'book')}${b('settings', 'Settings', 'settings', { short: true })}</div>`;
    else if (place === 'shelf') {
      const none = !app.metas.length;
      html = `<div class="lot">${b('main', 'Main room', 'left')}</div>
        <div class="lot mid">${none ? '' : `<button type="button" data-do="seat" class="way" aria-label="Read ${seat === 'chair' ? 'in the chair' : 'at the table'}. Change"><small>To read</small> ${seat === 'chair' ? 'in the chair' : 'at the table'}${ICON.arrange}</button>${b('open', 'Open Book', 'open', { cls: 'main' })}`}</div>
        <div class="lot end">${b('classic', 'Classic Folio', 'book')}</div>`;
    } else if (place === 'listen') html = `<div class="lot">${b('main', 'Main room', 'left')}</div><div class="lot end">${b('mood', 'Time of day, view and lamps', 'sunset', { short: true })}</div>`;
    else if (reader.isOpen && reader.phase !== 'closing') html = `<div class="lot reading">${b('main', 'Main room', 'left', { short: true })}${other}</div>${tools ? `<div class="lot end reading">${tools}</div>` : ''}`;
    else if (place === 'chair' || place === 'table') {
      const { rest } = lib.host;
      html = `<div class="lot">${b('main', 'Main room', 'left')}</div><div class="lot mid">${rest ? b('again', 'Open again', 'open', { cls: 'main' }) : ''}${b('choose', rest ? 'Another book' : 'Choose a book', 'shelf', { cls: rest ? '' : 'main' })}${other}</div>${tools ? `<div class="lot end">${tools}</div>` : ''}`;
    }
    if (html !== this.html) this.ways.innerHTML = this.html = html;
    const main = place === 'main';
    for (const c of this.cards.values()) c.tabIndex = main ? 0 : -1;
    this.box.querySelector('.cards').toggleAttribute('inert', !main);
    this.box.toggleAttribute('data-moving', !!lib.flight && lib.flight.t < 0.7);
    if (place !== seat) this.hush();
  }

  /** The cards stand over their things. */
  lay() {
    const { lib } = this;
    const show = lib.place === 'main';
    this.box.toggleAttribute('data-moving', !!lib.flight && lib.flight.t < 0.7);
    if (!show && !this.shown) return;
    this.shown = show;
    const small = lib.w < 700;
    const placed = [];
    for (const [id, b] of this.cards) {
      _v.copy(lib.anchors[id]).project(lib.camera);
      if (_v.z > 1) continue;
      const w = b.offsetWidth / 2 + 8;
      const x = Math.min(Math.max(((_v.x + 1) / 2) * lib.w, w), lib.w - w);
      let y = Math.max(((1 - _v.y) / 2) * lib.h, 40);
      if (small) for (const p of placed) if (Math.abs(p.x - x) < p.w + w - 8 && Math.abs(p.y - y) < 54) y = p.y + (y < p.y ? -54 : 54);
      placed.push({ x, y, w });
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  warm(id) {
    for (const [k, b] of this.cards) b.toggleAttribute('data-hot', k === id);
  }

  /** A word, with something to do about it. */
  say(text, what, go) {
    const w = this.word;
    w.innerHTML = `<p>${esc(text)}</p><button type="button" class="way main">${esc(what)}</button><button type="button" class="way" aria-label="Close">${ICON.close}</button>`;
    w.hidden = false;
    const [yes, no] = w.querySelectorAll('button');
    yes.addEventListener('click', () => (this.hush(), go()));
    no.addEventListener('click', () => this.hush());
    clearTimeout(this.wordT);
    this.wordT = setTimeout(() => this.hush(), 12000);
    if (this.lib.app.tabbing) yes.focus();
  }
  hush() {
    clearTimeout(this.wordT);
    this.word.hidden = true;
  }

  dispose() {
    this.hush();
    this.box.remove();
  }
}
