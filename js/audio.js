// Your recordings, and the one player there is for them. It belongs to the app, not to a place in it: it plays on while
// you walk about, open and shut books, or change between the 3D library and Classic Folio. Nothing plays by itself when Folio
// starts; it only remembers what you were listening to and where.
import * as store from './studystore.js';

export const KINDS = [
  { key: 'quran', name: 'Quran recitations' },
  { key: 'mutun', name: 'متون علمية', lang: 'ar', say: 'Scholarly texts' },
  { key: 'lecture', name: 'Lectures' },
  { key: 'lesson', name: 'Lessons' },
  { key: 'other', name: 'Other recordings' },
];
const FORMATS = [
  ['mp3', 'MP3', 'audio/mpeg'],
  ['m4a', 'M4A', 'audio/mp4; codecs="mp4a.40.2"'],
  ['m4b', 'M4B', 'audio/mp4; codecs="mp4a.40.2"'],
  ['aac', 'AAC', 'audio/aac'],
  ['wav', 'WAV', 'audio/wav; codecs="1"'],
  ['ogg', 'OGG', 'audio/ogg; codecs="vorbis"'],
  ['opus', 'Opus', 'audio/ogg; codecs="opus"'],
  ['flac', 'FLAC', 'audio/flac'],
];
const KEY = 'folio.listen';
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase();

export class Player extends EventTarget {
  constructor() {
    super();
    this.el = new Audio();
    this.el.preload = 'metadata';
    this.tracks = [];
    this.track = null;
    this.playing = false;
    this.wanted = false; // play was pressed (it may still be loading)
    this.active = false; // started in this visit, and not stopped since
    this.repeat = 'off'; // 'off' | 'all' | 'one'
    this.problem = null;
    /** What this browser can play of the kinds there are. */
    this.formats = FORMATS.filter(([, , type]) => this.el.canPlayType(type));
    let was = {};
    try {
      was = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch { /* the first time */ }
    this.el.volume = Math.min(1, Math.max(0, was.volume ?? 0.8));
    this.rate = RATES.includes(was.rate) ? was.rate : 1;
    this.repeat = ['all', 'one'].includes(was.repeat) ? was.repeat : 'off';
    this.last = was;
    const { el } = this;
    el.addEventListener('timeupdate', () => {
      if (this.track && Math.abs(el.currentTime - (this.savedAt ?? -9)) > 5) this.keep();
      this.say('time');
    });
    el.addEventListener('playing', () => ((this.playing = true), this.say()));
    el.addEventListener('pause', () => {
      this.playing = false;
      this.keep();
      this.say();
    });
    el.addEventListener('waiting', () => this.say());
    el.addEventListener('ended', () => this.ended());
    el.addEventListener('error', () => el.src && this.track && this.fail());
    el.addEventListener('volumechange', () => (this.keep(), this.say()));
    addEventListener('pagehide', () => this.keep());
    this.media();
  }

  say(type = 'change') {
    this.dispatchEvent(new Event(type));
  }

  /** More were brought in from a backup. */
  async again() {
    await this.load();
    for (const m of await store.listTracks()) if (!this.tracks.some((t) => t.id === m.id)) this.tracks.push(m);
    this.sort();
    this.say();
  }

  /** What is there, and what you were listening to: ready, silent. */
  load() {
    return (this.loading ||= (async () => {
      this.tracks = await store.listTracks();
      this.sort();
      const m = this.last.id && this.tracks.find((t) => t.id === this.last.id);
      if (m && !this.track) {
        // (the last seconds before Folio was shut are only in localStorage)
        if (Number.isFinite(this.last.t)) m.position = this.last.t;
        this.track = m;
      }
      this.say();
    })().catch((e) => {
      this.loading = null;
      throw e;
    }));
  }

  sort() {
    const at = (m) => KINDS.findIndex((k) => k.key === m.kind);
    this.tracks.sort((a, b) => at(a) - at(b) || (a.series || '').localeCompare(b.series || '') || (a.order ?? a.addedAt) - (b.order ?? b.addedAt));
  }

  get time() {
    return this.ready ? this.el.currentTime : this.track?.position || 0;
  }
  get duration() {
    return this.ready && Number.isFinite(this.el.duration) ? this.el.duration : this.track?.duration || 0;
  }
  get volume() {
    return this.el.volume;
  }

  // ---------------------------------------------------------------- playing
  /** Put a recording on. A second call while the first still loads takes its place. */
  async put(m, play = true) {
    const turn = (this.turn = {});
    if (this.track && this.track !== m) this.keep();
    this.wanted = play;
    this.problem = null;
    if (this.track !== m || !this.ready) {
      this.el.pause();
      this.ready = false;
      this.track = m;
      this.say();
      let blob = null;
      try {
        blob = await store.getSound(m.id);
      } catch (e) {
        console.warn('sound', e);
      }
      if (this.turn !== turn) return;
      if (!blob) return this.fail('This recording is missing. Add its file again.');
      this.release();
      this.url = URL.createObjectURL(blob);
      this.el.src = this.url;
      const ok = await new Promise((done) => {
        this.el.addEventListener('loadedmetadata', () => done(true), { once: true });
        this.el.addEventListener('error', () => done(false), { once: true });
      });
      if (this.turn !== turn || !ok) return;
      this.ready = true;
      this.el.playbackRate = this.el.defaultPlaybackRate = this.rate;
      const end = this.el.duration;
      const at = m.position || 0;
      if (at > 1 && !(at > end - 2)) this.el.currentTime = at;
      this.tell();
    }
    if (this.wanted) await this.start();
  }

  async start() {
    this.active = true;
    try {
      await this.el.play();
      this.track.playedAt = Date.now();
      this.keep();
    } catch (e) {
      if (e.name === 'AbortError') return; // (paused, or another put on, meanwhile)
      this.wanted = false;
      this.say();
      if (e.name !== 'NotAllowedError') this.fail();
    }
  }

  play() {
    if (this.track) return this.put(this.track);
    if (this.tracks[0]) return this.put(this.tracks[0]);
  }
  pause() {
    this.wanted = false;
    this.el.pause();
    this.say();
  }
  toggle() {
    return this.wanted || this.playing ? this.pause() : this.play();
  }

  /** Off, and back to its beginning. */
  stop() {
    this.wanted = false;
    this.turn = null;
    this.el.pause();
    if (this.track) this.track.position = 0;
    if (this.ready) this.el.currentTime = 0;
    this.active = false;
    this.keep();
    this.say();
  }

  seek(t) {
    if (!this.track) return;
    t = Math.min(Math.max(0, t), Math.max(0, this.duration - 0.2));
    if (this.ready) this.el.currentTime = t;
    else this.track.position = t;
    this.keep();
    this.say('time');
  }
  skip(d) {
    this.seek(this.time + d);
  }

  /** Those it goes on with: of the same kind. */
  get queue() {
    return this.tracks.filter((t) => t.kind === this.track?.kind);
  }
  next(auto = false) {
    const q = this.queue;
    const i = q.indexOf(this.track);
    const m = q[i + 1] || (this.repeat === 'all' || !auto ? q[0] : null);
    if (!m) return;
    if (auto || m !== this.track) this.track.position = auto ? 0 : this.time;
    if (m === this.track) this.seek(0);
    else m.position = m.position > m.duration - 3 ? 0 : m.position;
    return this.put(m, auto || this.wanted);
  }
  prev() {
    const q = this.queue;
    const i = q.indexOf(this.track);
    if (this.time > 4 || i <= 0) return this.seek(0);
    return this.put(q[i - 1], this.wanted);
  }
  ended() {
    this.playing = false;
    if (this.repeat === 'one') {
      this.el.currentTime = 0;
      return void this.start();
    }
    const last = this.track;
    const q = this.queue;
    if (this.repeat === 'all' || q.indexOf(last) < q.length - 1) return void this.next(true);
    this.wanted = false;
    last.position = 0;
    this.ready && (this.el.currentTime = 0);
    this.keep();
    this.say();
  }

  setVolume(v) {
    this.el.volume = Math.min(1, Math.max(0, v));
  }
  setRate(r) {
    this.rate = r;
    this.el.playbackRate = this.el.defaultPlaybackRate = r;
    this.keep();
    this.say();
  }
  setRepeat(r) {
    this.repeat = r;
    this.keep();
    this.say();
  }

  fail(why = 'This recording could not be played.') {
    this.wanted = this.playing = this.ready = false;
    this.problem = why;
    this.say();
    this.dispatchEvent(new CustomEvent('problem', { detail: why }));
  }

  release() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }

  /** Where you are, now and for the next visit. */
  keep() {
    const m = this.track;
    if (m && this.ready) {
      m.position = this.el.currentTime;
      this.savedAt = m.position;
      store.putTrack(m).catch((e) => console.warn('position', e));
    }
    try {
      localStorage.setItem(KEY, JSON.stringify({ id: m?.id, t: m?.position, volume: this.el.volume, rate: this.rate, repeat: this.repeat }));
    } catch {}
  }

  // ---------------------------------------------------------------- the collection
  /** Add recordings. Only what really plays here is taken. → { added, known, failed: [{ name, why }] } */
  async add(files, kind = 'other', step = () => {}) {
    await this.load();
    const res = { added: [], known: [], failed: [] };
    for (const [i, f] of files.entries()) {
      step(i, files.length, f.name);
      if (this.tracks.some((t) => t.fileName === f.name && t.size === f.size)) {
        res.known.push(f.name);
        continue;
      }
      const why = await this.unfit(f);
      if (typeof why === 'string') {
        res.failed.push({ name: f.name, why });
        continue;
      }
      const tag = await tagsOf(f);
      const m = {
        id: store.newId('a'), title: tag.title || f.name.replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ').trim().slice(0, 200) || 'Recording', by: tag.by || '', kind, series: tag.series || '',
        fileName: f.name, type: f.type || FORMATS.find(([e]) => e === extOf(f.name))?.[2].split(';')[0] || 'audio/mpeg', size: f.size, duration: why.duration, addedAt: Date.now() + i, position: 0, playedAt: 0,
      };
      try {
        await store.addTrack(m, new Blob([f], { type: m.type }));
        this.tracks.push(m);
        res.added.push(m);
      } catch (e) {
        console.warn('add', e);
        res.failed.push({ name: f.name, why: /quota/i.test(e.name + e.message) ? 'there is no room left on this device' : 'it could not be saved' });
      }
    }
    this.sort();
    this.say();
    return res;
  }

  /** Does it play? → { duration }, or why not. */
  unfit(f) {
    const names = this.formats.map(([, n]) => n);
    if (!f.size) return Promise.resolve('the file is empty');
    if (!/^audio\//.test(f.type) && !this.formats.some(([e]) => e === extOf(f.name))) return Promise.resolve(`not a recording Maktaba can play (${names.join(', ')})`);
    return new Promise((done) => {
      const url = URL.createObjectURL(f);
      const a = new Audio();
      const end = (r) => {
        clearTimeout(t);
        a.onloadedmetadata = a.onerror = a.ondurationchange = null;
        a.removeAttribute('src');
        a.load();
        URL.revokeObjectURL(url);
        done(r);
      };
      const t = setTimeout(() => end('it could not be read'), 15000);
      a.preload = 'metadata';
      a.onerror = () => end('it is damaged, or in a format this browser can’t play');
      a.onloadedmetadata = () => {
        if (Number.isFinite(a.duration)) return end(a.duration > 0 ? { duration: a.duration } : 'there is no sound in it');
        // (some recorders leave the length out: it is known once the end has been looked for)
        a.ondurationchange = () => Number.isFinite(a.duration) && end({ duration: a.duration });
        a.currentTime = 1e7;
      };
      a.src = url;
    });
  }

  async edit(m, patch) {
    Object.assign(m, patch);
    this.sort();
    await store.putTrack(m);
    if (m === this.track) this.tell();
    this.say();
  }

  async remove(m) {
    if (m === this.track) {
      this.stop();
      this.release();
      this.el.removeAttribute('src');
      this.el.load();
      this.ready = false;
      this.track = null;
      this.keep();
    }
    this.tracks = this.tracks.filter((t) => t !== m);
    await store.deleteTrack(m.id);
    this.say();
  }

  // ---------------------------------------------------------------- the keyboard's own keys, the lock screen
  media() {
    const s = navigator.mediaSession;
    if (!s) return;
    const on = { play: () => this.play(), pause: () => this.pause(), stop: () => this.stop(), previoustrack: () => this.prev(), nexttrack: () => this.next(), seekbackward: () => this.skip(-15), seekforward: () => this.skip(15), seekto: (e) => this.seek(e.seekTime) };
    for (const [k, f] of Object.entries(on)) try { s.setActionHandler(k, f); } catch { /* not here */ }
  }
  tell() {
    if (navigator.mediaSession && self.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: this.track.title, artist: this.track.by || '', album: this.track.series || '' });
  }
}

/** What an MP3 says of itself (ID3v2: its title, who speaks, the series). Only text, cut to a length; anything odd is left out. */
async function tagsOf(file) {
  const out = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (String.fromCharCode(...head.slice(0, 3)) !== 'ID3' || head[3] < 3 || head[3] > 4) return out;
    const loose = (b, o) => ((b[o] & 127) << 21) | ((b[o + 1] & 127) << 14) | ((b[o + 2] & 127) << 7) | (b[o + 3] & 127);
    const b = new Uint8Array(await file.slice(10, 10 + Math.min(loose(head, 6), 262144)).arrayBuffer());
    const view = new DataView(b.buffer);
    const want = { TIT2: 'title', TPE1: 'by', TALB: 'series' };
    for (let o = head[5] & 64 ? (head[3] === 4 ? loose(b, 0) : view.getUint32(0) + 4) : 0; o + 11 < b.length && b[o]; ) {
      const id = String.fromCharCode(...b.slice(o, o + 4));
      const n = head[3] === 4 ? loose(b, o + 4) : view.getUint32(o + 4);
      if (!/^[A-Z0-9]{4}$/.test(id) || n < 1) break;
      if (want[id] && o + 10 + n <= b.length) {
        const kind = ['windows-1252', 'utf-16', 'utf-16be', 'utf-8'][b[o + 10]];
        if (kind) out[want[id]] = new TextDecoder(kind).decode(b.slice(o + 11, o + 10 + n)).split('\0')[0].replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 200);
      }
      o += 10 + n;
    }
  } catch { /* the file's name will do */ }
  return out;
}
