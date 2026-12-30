// The way in, and the way between the two Folios: the 3D library (js/room/) and Classic Folio, the app as it always was.
// Both are the same app with the same books, marks, places and settings; the 3D library only gives Folio's shelf and reader
// a room to be in. None of its code or pictures is fetched until somebody goes there, and if it can't be shown (no WebGL to
// spare, a file missing, the graphics chip taken away), Classic Folio is there, untouched.
//
//   folio.place    'library' | 'classic': where you were last. ?classic and ?library in the address go before it.
//   folio.door     '0': straight in, without the door
//   folio.motion   'calm': no walks through the room. (Not set: as the system has it)
import { ICON } from './icons.js';
import { esc } from './ui-common.js';
import { Notes } from './studystore.js';

export class Front {
  constructor(app) {
    this.app = app;
    this.lib = null;
    this.player = null;
    this.system = matchMedia('(prefers-reduced-motion: reduce)');
    // the way back, in Classic Folio's own bar
    const b = (this.button = document.createElement('button'));
    b.type = 'button';
    b.className = 'ib';
    b.id = 'library-btn';
    b.innerHTML = `${ICON.door}<span>3D library</span>`;
    b.title = 'To the 3D library';
    b.setAttribute('aria-label', 'To the 3D library');
    b.addEventListener('click', () => this.toLibrary());
    document.querySelector('#bar .cap:last-child').prepend(b);
    try {
      // (what you were listening to is there again, silent)
      if (JSON.parse(localStorage.getItem('folio.listen'))?.id) this.sound();
    } catch { /* nothing was */ }
    const ask = new URLSearchParams(location.search);
    const place = ask.has('classic') ? 'classic' : ask.has('library') ? 'library' : this.pref('place');
    if (place === 'classic' || app.reader.isOpen) return;
    this.atTheDoor();
    if (this.pref('door') === '0' && place === 'library') this.enter();
    else this.fetch().catch(() => {});
  }

  pref(key, value) {
    try {
      if (value === undefined) return localStorage.getItem('folio.' + key);
      localStorage.setItem('folio.' + key, value);
    } catch { /* not kept */ }
    return value;
  }

  get calm() {
    const m = this.pref('motion');
    return m ? m === 'calm' : this.system.matches;
  }
  get notes() {
    return (this._notes ||= new Notes());
  }

  // ---------------------------------------------------------------- the door
  atTheDoor() {
    if (this.door) return;
    const { app } = this;
    const last = [...app.metas].filter((m) => m.openedAt).sort((a, b) => b.openedAt - a.openedAt)[0];
    const el = (this.door = document.createElement('section'));
    el.id = 'front';
    el.setAttribute('aria-label', 'Welcome');
    el.innerHTML = `<div class="words"><h1>Maktaba</h1><p>Your library</p>
      <button type="button" class="way main" data-a="enter">${ICON.door}<span>Enter</span></button>
      ${last ? `<button type="button" class="way" data-a="go-on" dir="auto">${ICON.open}<span>Continue <i>${esc(last.title)}</i></span></button>` : ''}
      <button type="button" class="way" data-a="classic">${ICON.book}<span>Classic Folio</span></button>
      <p class="said" role="status"></p></div>`;
    document.body.append(el);
    document.body.dataset.front = '';
    el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'enter') this.enter();
      if (a === 'classic') this.toClassic();
      if (a === 'go-on') this.enter(last.id);
    });
    el.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation());
    if (this.lib?.host) el.dataset.ready = '';
    el.querySelector('[data-a="enter"]').focus({ preventScroll: true });
  }
  shutDoor() {
    const el = this.door;
    if (!el) return;
    this.door = null;
    delete document.body.dataset.front;
    el.inert = true;
    el.classList.add('gone');
    setTimeout(() => el.remove(), 700);
  }
  say(text) {
    const p = this.door?.querySelector('.said');
    if (p) p.textContent = text;
  }

  // ---------------------------------------------------------------- the 3D library
  /** Its code, its room: once. */
  fetch() {
    if (this.fetching) return this.fetching;
    const turn = (this.turn = {}); // (left meanwhile? Then it isn't wanted any more)
    return (this.fetching = (async () => {
      const { Library } = await import('./room/library.js');
      if (this.turn !== turn) throw new Error('left');
      const lib = new Library(this.app, this);
      this.lib = lib;
      try {
        await lib.load();
        if (lib.gone) throw new Error('left');
      } catch (e) {
        lib.leave();
        if (this.lib === lib) this.lib = null;
        throw e;
      }
      this.keepRoom();
      if (this.door) {
        lib.begin('door');
        this.door.dataset.ready = '';
      }
      return lib;
    })().catch((e) => {
      if (this.turn === turn) this.fetching = null;
      if (e.message !== 'left') {
        console.error('library', e);
        this.say('The 3D library could not be opened here. All of your books are in Classic Folio.');
      }
      throw e;
    }));
  }

  /** So that the room is there without a network, too: the worker (sw.js) keeps it, now or as soon as there is one. */
  keepRoom() {
    const sw = navigator.serviceWorker;
    if (!sw || this.keeping) return;
    this.keeping = true;
    const ask = () => sw.controller?.postMessage('room');
    sw.addEventListener('controllerchange', ask); // (a first visit; a new version)
    ask();
  }

  async enter(book = null) {
    if (this.entering) return;
    this.entering = true;
    this.say('Lighting the lamps…');
    try {
      const lib = await this.fetch();
      if (!this.door) return;
      this.pref('place', 'library');
      const quick = book || this.pref('door') === '0';
      this.shutDoor();
      if (quick) {
        lib.begin('main');
        if (book) this.app.openBookById(book);
      } else lib.enter();
    } catch { /* (it has been said) */ } finally {
      this.entering = false;
    }
  }

  /** From Classic Folio: where you were, with the book you have open. */
  async toLibrary() {
    if (this.app.host || this.going) return;
    this.going = true;
    document.body.dataset.going = '';
    this.app.ui.escape();
    try {
      const lib = await this.fetch();
      const { reader } = this.app;
      while (reader.isOpen && reader.phase !== 'reading') await new Promise((ok) => setTimeout(ok, 60)); // (a book on its way arrives first)
      lib.begin('main');
      this.pref('place', 'library');
    } catch {
      this.app.ui.toast('The 3D library could not be opened here', 6000);
    } finally {
      this.going = false;
      delete document.body.dataset.going;
    }
  }

  /** To Classic Folio. An open book stays open, the sound plays on. */
  toClassic() {
    this.pref('place', 'classic');
    this.shutDoor();
    this.drop();
  }
  drop() {
    const { lib } = this;
    this.lib = this.fetching = this.turn = null;
    lib?.leave();
    this.app.ui.pokeChrome();
    this.app.invalidate();
  }
  /** The graphics chip was taken away: nothing of yours is in it. */
  lost() {
    this.shutDoor();
    this.drop();
    this.app.ui.toast('The 3D library stopped. Everything is as you left it', 9000);
  }

  /** A book is being opened. Still at the door, with no room behind it yet (one given to the desktop app)? Then it is read in Classic Folio. */
  opened() {
    if (this.door && !this.app.host) this.drop();
    this.shutDoor();
  }
  /** You are on your way to a place: what belongs to it is fetched. */
  headed(place) {
    if (place === 'listen') this.sound().catch((e) => console.error('sound', e));
  }
  arrived() {}

  /** A backup came: its notes and recordings are here now, too. */
  async brought() {
    try {
      await this._notes?.again();
      if (this.player || localStorage.getItem('folio.listen')) await (await this.sound()).player.again();
      this.lib?.desk?.sync();
    } catch (e) {
      console.error('brought', e);
    }
  }

  // ---------------------------------------------------------------- the sound
  /** The player and what belongs to it (listen.js), when first wanted. */
  sound() {
    return (this._sound ||= import('./listen.js').then(async ({ Listen }) => {
      const s = new Listen(this);
      this.player = s.player;
      await s.player.load().catch((e) => {
        console.error('recordings', e);
        this.app.ui.toast('Your recordings could not be read', 6000);
      });
      return s;
    }));
  }

  // ---------------------------------------------------------------- Settings (ui-panel.js)
  settings(pane) {
    const s = document.createElement('section');
    const sw = (id, name, on) => `<div class="line"><span>${name}</span><button type="button" class="switch" id="${id}" role="switch" aria-checked="${on}" aria-label="${name}"></button></div>`;
    s.innerHTML = `<h3>3D library</h3><div class="line"><span>${this.app.host ? 'You are in the 3D library' : 'You are in Classic Folio'}</span><button type="button" class="btn" id="st-place">${this.app.host ? 'Classic Folio' : '3D library'}</button></div>
      ${this.lib?.host ? '<div class="line"><span>Time of day, view and lamps</span><button type="button" class="btn" id="st-mood">Choose</button></div>' : ''}${sw('st-door', 'Begin at the door', this.pref('door') !== '0')}${sw('st-calm', 'Less movement', this.calm)}`;
    pane.prepend(s);
    s.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'st-place') {
        this.app.ui.closePanel();
        return this.app.host ? this.toClassic() : this.toLibrary();
      }
      if (b.id === 'st-mood') return this.lib.openMood();
      const on = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(on));
      if (b.id === 'st-door') this.pref('door', on ? '1' : '0');
      else this.pref('motion', on ? 'calm' : 'full');
    });
  }
}
