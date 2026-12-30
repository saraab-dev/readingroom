// What you listen to and what you write beside your books: a database of its own (folio-study), so that the library's
// (store.js) stays as it is. Everything stays on the device.
//
// stores
//   tracks   { id, title, by, kind, series, fileName, type, size, duration, addedAt, position, playedAt, order }
//   sound    { id, blob }                      — the recording itself, as it was given
//   pages    { id, book, page, title, text, ink?, createdAt, updatedAt, gone? }     — the notebook. book: a book's id, or null; ink: room/handwriting.js
//   stickies { id, book, page, text, color, x, y, on?, turn, createdAt, updatedAt, gone? } — x, y: where it lies by the book; on: { u, v }, its
//              middle, if it is on the page itself (parts of the page's width and height)
//
// A page or a sticky note belongs to a book by the book's own id (store.js), which never changes; if the book goes, they
// stay. Every change is first put down in localStorage, at once, and crossed out there when the database has it: what was
// typed a moment before the power went is there the next time (recover).

const DB = 'folio-study';
const VERSION = 1;
let dbp = null;

function open() {
  dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ['tracks', 'sound']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      for (const s of ['pages', 'stickies']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' }).createIndex('book', 'book', { unique: false });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbp = null; }; // (a newer Folio in another tab)
      db.onclose = () => (dbp = null);
      resolve(db);
    };
    req.onerror = () => {
      if (req.error?.name === 'VersionError') {
        const again = indexedDB.open(DB); // (made by a newer Folio: at its own version)
        again.onsuccess = () => resolve(again.result);
        again.onerror = () => reject(again.error);
      } else reject(req.error);
    };
  }).catch((e) => {
    dbp = null;
    throw e;
  });
  return dbp;
}

async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = fn(t);
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = t.onabort = () => reject(t.error || new Error('Not saved'));
  });
}

export const newId = (k) => `${k}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// ------------------------------------------------------------------ recordings
export const listTracks = () => tx('tracks', 'readonly', (t) => t.objectStore('tracks').getAll());
export const putTrack = (m) => tx('tracks', 'readwrite', (t) => void t.objectStore('tracks').put(m));
/** The recording and what is known about it go in together, or not at all. */
export const addTrack = (m, blob) =>
  tx(['tracks', 'sound'], 'readwrite', (t) => {
    t.objectStore('tracks').put(m);
    t.objectStore('sound').put({ id: m.id, blob });
  });
export const getSound = async (id) => (await tx('sound', 'readonly', (t) => t.objectStore('sound').get(id)))?.blob || null;
export const deleteTrack = (id) =>
  tx(['tracks', 'sound'], 'readwrite', (t) => {
    t.objectStore('tracks').delete(id);
    t.objectStore('sound').delete(id);
  });

// ------------------------------------------------------------------ notes
const DRAFT = 'folio.draft.';
const MONTH = 30 * 864e5;

/** The notebook's pages and the sticky notes: kept in memory, saved as they change. */
export class Notes extends EventTarget {
  constructor() {
    super();
    this.pages = [];
    this.stickies = [];
    this.state = 'saved'; // 'saving' | 'saved' | 'failed'
    this.waiting = new Map(); // id → [store, what's to be saved]
  }

  /** Read once; what a crash left in the drafts goes in too. */
  /** Read it all anew (something else wrote there). */
  async again() {
    await this.flush();
    this.pages.length = this.stickies.length = 0;
    this.loading = null;
    await this.load();
    this.dispatchEvent(new Event('change'));
  }

  load() {
    return (this.loading ||= (async () => {
      const [pages, stickies] = await Promise.all(['pages', 'stickies'].map((s) => tx(s, 'readonly', (t) => t.objectStore(s).getAll())));
      const now = Date.now();
      for (const [store, list] of [['pages', pages], ['stickies', stickies]])
        for (const x of list) {
          if (x.gone && now - x.gone > MONTH) void tx(store, 'readwrite', (t) => void t.objectStore(store).delete(x.id)).catch(() => {});
          else this[store].push(x);
        }
      this.recover();
    })().catch((e) => {
      this.loading = null;
      throw e;
    }));
  }

  recover() {
    let keys = [];
    try {
      keys = Object.keys(localStorage).filter((k) => k.startsWith(DRAFT));
    } catch { /* no storage: no drafts */ }
    for (const k of keys) {
      try {
        const { store, x } = JSON.parse(localStorage.getItem(k));
        const old = this[store].find((y) => y.id === x.id);
        if (!old) this[store].push(x);
        else if ((x.updatedAt || 0) >= (old.updatedAt || 0)) Object.assign(old, x);
        this.queue(store, old || x);
      } catch {
        localStorage.removeItem(k);
      }
    }
  }

  /** Something changed: a page ('pages') or a sticky note ('stickies'). */
  save(store, x) {
    x.updatedAt = Date.now();
    if (!this[store].includes(x)) this[store].push(x);
    const draft = JSON.stringify({ store, x });
    const big = draft.length > 4e5; // (a page full of handwriting: localStorage is small, so it goes into the database at once)
    try {
      if (big) localStorage.removeItem(DRAFT + x.id);
      else localStorage.setItem(DRAFT + x.id, draft);
    } catch { /* full: the database may still have room */ }
    this.queue(store, x, big ? 0 : 350);
    this.dispatchEvent(new Event('change'));
  }

  queue(store, x, wait = 350) {
    this.waiting.set(x.id, [store, x]);
    this.say('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), wait);
  }

  /** Into the database now. What could not be saved is tried again, and is in the drafts meanwhile. */
  async flush() {
    clearTimeout(this.timer);
    if (this.flushing) return this.flushing.then(() => this.waiting.size && this.flush());
    const jobs = [...this.waiting.values()];
    if (!jobs.length) return;
    const stamps = jobs.map(([, x]) => x.updatedAt);
    this.flushing = tx(['pages', 'stickies'], 'readwrite', (t) => void jobs.forEach(([s, x]) => t.objectStore(s).put(x)))
      .then(() => {
        jobs.forEach(([, x], i) => {
          if (x.updatedAt !== stamps[i]) return; // (typed on meanwhile)
          this.waiting.delete(x.id);
          try {
            localStorage.removeItem(DRAFT + x.id);
          } catch {}
        });
        this.tries = 0;
        if (!this.waiting.size) this.say('saved');
      })
      .catch((e) => {
        console.warn('notes', e);
        this.say('failed');
        this.tries = (this.tries || 0) + 1;
        this.timer = setTimeout(() => this.flush(), Math.min(30000, 1500 * 2 ** this.tries));
      })
      .finally(() => (this.flushing = null));
    return this.flushing;
  }

  say(state) {
    if (this.state === state) return;
    this.state = state;
    this.dispatchEvent(new Event('state'));
  }

  remove(store, x) {
    x.gone = Date.now(); // (kept for a month)
    this.save(store, x);
  }
  restore(store, x) {
    delete x.gone;
    this.save(store, x);
  }

  /** A book's own (null: those that belong to none), in the order they were begun. */
  of(store, book) {
    return this[store].filter((x) => !x.gone && x.book === book).sort((a, b) => a.createdAt - b.createdAt);
  }
}

// ------------------------------------------------------------------ for the backup (backup.js)
export async function everything() {
  const [tracks, pages, stickies] = await Promise.all(['tracks', 'pages', 'stickies'].map((s) => tx(s, 'readonly', (t) => t.objectStore(s).getAll())));
  return { tracks, pages: pages.filter((x) => !x.gone), stickies: stickies.filter((x) => !x.gone) };
}

/** Bring them back: what is newer here stays. idOf: the id a book of the backup has here. sound(track) → its Blob. */
export async function bringBack({ tracks = [], pages = [], stickies = [] }, idOf, sound) {
  const here = await everything();
  for (const [s, list] of [['pages', pages], ['stickies', stickies]])
    for (const x of list) {
      const old = here[s].find((y) => y.id === x.id);
      if (!old || (x.updatedAt || 0) > (old.updatedAt || 0)) await tx(s, 'readwrite', (t) => void t.objectStore(s).put({ ...x, book: x.book && (idOf(x.book) || x.book) }));
    }
  for (const m of tracks) {
    if (here.tracks.some((y) => y.id === m.id)) continue;
    const blob = await sound(m);
    if (blob) await addTrack(m, new Blob([await blob.arrayBuffer()], { type: m.type }));
  }
}
