// The 3D library: where you are in it, the way from one place to the next, and what can be touched. What you read
// (js/reader.js), what you listen to (js/audio.js) and what you write (desk.js) each keep their own state: going from
// one place to another changes none of them.
//
//   place   'door' 'main' 'shelf' 'listen' 'chair' 'table'
//   seat    'chair' | 'table' — where a book you open is read
import * as THREE from 'three';
import { easeInOutSine, lerp, smoothstep } from '../anim.js';
import { pose, blend, VIEWS, VIA } from './views.js';
import { CASES, CHAIR, DESK, DESK_TOP, DOOR, MINE, SPEAKER, STAND, TABLE } from './plan.js';
import { World } from './world.js';
import { Host } from './host.js';
import { MyBooks } from './mybooks.js';
import { Signs } from './signs.js';
import { Desk } from './desk.js';
import { shared } from './materials.js';
import { hourNow, readMood } from './mood.js';
import { openMood } from './moodpanel.js';

const NOTES_ONLY_AT_TABLE = 'Move to the table if you would like to take notes.';
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const box = (...a) => new THREE.Box3(new THREE.Vector3(...a.slice(0, 3)), new THREE.Vector3(...a.slice(3)));

export class Library {
  constructor(app, front) {
    this.app = app;
    this.front = front;
    this.place = 'door';
    this.seat = front.pref('seat') === 'table' ? 'table' : 'chair';
    this.pose = pose();
    this.drawn = pose();
    this.flight = null;
    this.door = { t: 0, to: 0 };
    this.dirty = 2;
    this.hot = null;
    this.glow = 0;
    this.strain = 0;
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.05, 30);
    this.ray = new THREE.Raycaster();
  }

  /** Held upright (a phone, or a tablet on its short side): one thing at a time, the notebook over the book. */
  get tall() {
    return this.w < 700 || this.h > this.w * 1.1;
  }

  /** A phone on its side: hardly any height. */
  get low() {
    return this.h < 500 && !this.tall;
  }

  get calm() {
    return this.front.calm;
  }

  /** Everything that can fail does so here: Classic Folio needs none of it. */
  async load() {
    const canvas = (this.canvas = document.createElement('canvas'));
    canvas.id = 'room';
    canvas.setAttribute('aria-hidden', 'true'); // (every thing in it has its button: signs.js)
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    this.app.canvas.before(canvas);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (!this.gone) this.front.lost();
    });
    this.sharp = this.moving = Math.min(devicePixelRatio || 1, 2);
    this.world = new World(r, () => (this.dirty = 2));
    await this.world.load();
    if (this.gone) return;
    this.choice = readMood(this.front.pref('mood'));
    this.world.setMood(this.choice);
    this.pages();
    this.world.setDoor(1);
    this.world.mirror();
    this.world.setDoor(0);
    this.ahead();
    this.host = new Host(this);
    this.books = new MyBooks(this.world, this.app);
    this.desk = new Desk(this);
    this.signs = new Signs(this);
    this.hotspots();
    this.bind();
    this.size();
  }

  // ---------------------------------------------------------------- the hour, the view, the lamps (mood.js)
  setMood(choice) {
    this.choice = choice;
    this.front.pref('mood', JSON.stringify(choice));
    this.hour = hourNow();
    this.world.setMood(choice, this.calm ? 0 : 1.4);
    if (this.calm) this.world.mirror();
    this.pages();
    this.dirty = 2;
    this.app.invalidate();
  }
  openMood() {
    openMood(this);
  }
  /** Folio's own canvas takes the hour's light, too; never so little that it can't be read by. */
  pages() {
    const [bright, warm] = this.world.to.page;
    const { style } = document.body;
    style.setProperty('--page-light', bright.toFixed(3));
    style.setProperty('--page-warm', warm.toFixed(3));
  }
  air(dt) {
    const { world } = this;
    if (world.moodFrame(dt)) this.dirty = 2;
    // (following the clock)
    if (this.choice.time === 'clock' && (this.tick = (this.tick || 0) + dt) > 20) {
      this.tick = 0;
      if (hourNow() !== (this.hour ||= hourNow())) this.setMood(this.choice);
    }
    const hall = smoothstep(3.1, 4.4, this.pose.pos.z);
    if (hall !== (world.hall || 0)) {
      world.lamps(hall);
      this.dirty = 2;
    }
    // rain and snow fall while they can be seen: twenty-four pictures a second are plenty
    if (!world.weather.moving || this.calm || !(this.place === 'main' || this.place === 'listen')) return;
    world.weather.u.t.value += Math.min(dt, 0.1);
    this.fell = (this.fell || 0) + dt;
    if (this.fell > 0.04) {
      this.fell = 0;
      this.dirty = Math.max(this.dirty, 1);
    }
  }

  /** What is seen only later (the blanket) goes to the graphics chip now, not in the middle of sitting down. */
  ahead() {
    const { scene, parts } = this.world;
    const lap = parts.get('lap');
    const tiny = new THREE.WebGLRenderTarget(4, 4);
    lap.visible = true;
    lap.traverse((o) => (o.frustumCulled = false));
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setRenderTarget(tiny);
    this.renderer.render(scene, this.camera);
    this.renderer.setRenderTarget(null);
    lap.traverse((o) => (o.frustumCulled = true));
    lap.visible = false;
    this.renderer.shadowMap.needsUpdate = true;
    tiny.dispose();
  }

  /** Come in: at the door, or, coming from Classic Folio, straight where you were. */
  begin(place) {
    this.host.on();
    this.host.show(false, true);
    const { reader } = this.app;
    this.host.away = !reader.isOpen;
    if (reader.isOpen) {
      place = this.seat;
      this.host.show(true, true);
      this.app.reader.resize();
    }
    this.place = place;
    if (place !== 'door') this.door.t = this.door.to = 1;
    this.world.setDoor(this.door.t);
    this.books.sync();
    this.flight = null;
    this.settle();
    this.dirty = 3;
    this.app.invalidate();
  }

  leave() {
    this.gone = true;
    this.off?.abort();
    this.signs?.dispose();
    this.desk?.dispose();
    if (this.host && this.app.host) this.host.off();
    this.world?.dispose();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.canvas?.remove();
    delete document.body.dataset.place;
    for (const k of ['data-tall', 'data-low']) document.body.removeAttribute(k);
    for (const k of ['--page-light', '--page-warm']) document.body.style.removeProperty(k);
  }

  // ---------------------------------------------------------------- places
  /** Where the camera belongs now. */
  aim(out) {
    const { reader } = this.app;
    if (reader.isOpen && this.place === this.seat && !(reader.phase === 'closing' && this.host.want === 0)) return this.host.readPose(out);
    if (this.place === 'shelf') return this.host.shelfPose(out);
    return VIEWS[this.place](out, this.app.width / this.app.height);
  }

  /** Go there. On the way already? Then from wherever you are now. */
  go(place, { dur = null, then = null } = {}) {
    const from = pose();
    from.pos.copy(this.pose.pos);
    from.quat.copy(this.pose.quat);
    from.fov = this.pose.fov;
    const was = this.place;
    this.place = place;
    this.front.headed(place);
    this.unhot();
    const far = from.pos.distanceTo(this.aim(pose()).pos);
    const t = this.calm ? 0 : dur ?? Math.min(2.6, 0.9 + far * 0.5);
    if (this.moving < this.sharp) this.resized = true;
    this.flight = { from, t: 0, dur: t, then, via: was !== place && far > 0.8 ? VIA[place] : null };
    if (this.calm) this.canvas.animate([{ opacity: 0.0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    this.settle();
  }

  /** What there is to see and to press here. */
  settle() {
    const { reader } = this.app;
    document.body.dataset.place = this.place;
    if (this.place !== this.seat) this.host.show(this.place === 'shelf' && !this.flight);
    this.signs.sync();
    this.desk.sync();
    this.app.canvas.setAttribute('aria-label', reader.isOpen ? 'The open book' : 'Your books');
  }

  enter() {
    if (this.place !== 'door') return;
    this.door.to = 1;
    if (this.calm) this.door.t = 1;
    this.go('main', { dur: 3.1 });
    this.flight.door = true;
  }

  /** A main place. An open book is shut first (and your place in it kept). */
  to(place) {
    const { reader } = this.app;
    this.app.ui.escape();
    if (place === this.place && !reader.isOpen) return;
    if (reader.isOpen) {
      this.host.show(false);
      reader.close();
    }
    if (this.place === 'shelf' && place !== 'shelf') this.books.sync();
    this.go(place);
  }
  back() {
    if (this.place === 'main' || this.place === 'door') return;
    this.to('main');
  }

  /** Read there: first the shelf, to choose a book (or the one that lies there already). */
  read(seat) {
    const { reader } = this.app;
    if (reader.isOpen && reader.phase !== 'closing') return this.move(seat);
    this.sit(seat);
    if (this.place === 'shelf') this.settle();
    else if (reader.isOpen) this.go('shelf'); // (still being shut: it goes back to the shelf with you)
    else this.to('shelf');
  }
  /** To the desk with nothing but the notebook. */
  write() {
    if (this.place !== 'main') return;
    this.sit('table');
    this.host.rest = null;
    this.go('table', { then: () => this.desk.ownNotes() });
  }
  sit(seat) {
    if (this.seat === seat) return;
    this.seat = seat;
    this.front.pref('seat', seat);
  }

  /** From the chair to the table or back, the book in your hands. */
  move(seat, then = null) {
    const { reader, ui } = this.app;
    ui.hideToast();
    if (!reader.isOpen) {
      const { rest } = this.host;
      this.sit(seat);
      if (rest) return this.app.openBookById(rest.entry.meta.id);
      return this.go(seat);
    }
    if (reader.phase === 'closing') return;
    this.sit(seat);
    if (seat === 'chair' && reader.tool) reader.setTool(null);
    this.go(seat, { dur: 2.2, then });
    reader.resize();
    ui.pokeChrome();
  }
  toTheTable(tool) {
    this.signs.say(NOTES_ONLY_AT_TABLE, 'Move to the table', () => this.move('table', () => {
      const { reader } = this.app;
      if (tool && reader.isOpen && reader.tool !== tool) reader.setTool(tool);
    }));
  }

  // (host.js tells)
  bookOpening() {
    this.front.opened();
    if (this.place === 'door') this.door.t = this.door.to = 1;
    const here = this.place === this.seat;
    this.host.show(true, this.place === 'shelf' || !!this.host.from);
    this.go(this.seat, { dur: here ? 1.15 : 2.5 });
  }
  bookClosed() {
    if (this.place !== this.seat) {
      this.host.rest = null;
      this.settle();
      return;
    }
    this.go(this.place, { dur: 0.95 });
    this.host.show(true);
  }

  // ---------------------------------------------------------------- frames
  size() {
    const { width: w, height: h } = this.app;
    this.w = w;
    this.h = h;
    this.coarse = !!this.flight && this.moving < this.sharp;
    this.renderer.setPixelRatio(this.coarse ? this.moving : this.sharp);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    document.body.toggleAttribute('data-tall', this.tall);
    document.body.toggleAttribute('data-low', this.low || (this.w < 1000 && !this.tall));
    this.dirty = 2;
  }

  frame(dt) {
    if (this.gone) return;
    const { reader } = this.app;
    if (this.w !== this.app.width || this.h !== this.app.height || this.resized) {
      this.resized = false;
      this.size();
      this.desk.stale = true;
    }
    const f = this.flight;
    if (f) {
      f.t = f.dur > 0 ? Math.min(1, f.t + dt / f.dur) : 1;
      let e = easeInOutSine(f.t);
      if (f.door) e = smoothstep(0.26, 1, f.t) * 0.35 + easeInOutSine(Math.max(0, (f.t - 0.2) / 0.8)) * 0.65; // (the door first)
      blend(this.pose, f.from, this.aim(this._to || (this._to = pose())), e, f.via);
      this.dirty = 2;
      if (this.place === 'shelf' && f.t > 0.4 && !reader.isOpen) this.host.show(true);
      if (f.t >= 1) {
        this.flight = null;
        this.settle();
        this.front.arrived(this.place);
        f.then && f.then();
      }
    } else this.aim(this.pose);
    const p = this.pose;
    const q = this.drawn;
    if (p.pos.distanceToSquared(q.pos) > 1e-10 || 1 - Math.abs(p.quat.dot(q.quat)) > 1e-10 || Math.abs(p.fov - q.fov) > 1e-4) {
      this.dirty = 2;
      if (this.host.away && this.host.opacity > 0) this.app.invalidate();
    }

    // the door
    const D = this.door;
    if (D.t !== D.to) {
      D.t = Math.min(D.to, D.t + dt / 2.1);
      this.world.turned = -0.9 * smoothstep(0, 0.12, D.t) * (1 - smoothstep(0.3, 0.45, D.t));
      this.world.setDoor(this.swing(D.t));
      this.dirty = 2;
    }

    // the blanket is over your knees while you sit there
    const sitting = this.place === 'chair' && (!f || f.t > 0.62);
    const lap = this.world.parts.get('lap');
    if (lap.visible !== sitting) {
      lap.visible = sitting;
      this.world.renderer.shadowMap.needsUpdate = true;
      this.dirty = 2;
    }
    this.world.parts.get('deskChair').visible = !(this.place === 'table' && (!f || f.t > 0.4));
    this.books.group.visible = !(this.place === 'shelf' && this.host.opacity > 0.55) || reader.isOpen;
    // your own books come and go
    if (this.place !== 'shelf' && !reader.isOpen && (this.checkT = (this.checkT || 0) + dt) > 1) {
      this.checkT = 0;
      if (this.books.sync()) this.dirty = 2;
    }

    this.air(dt);
    this.shade();
    if (this.desk.frame(dt)) this.dirty = 2;
    this.light(dt);

    // what the pointer rests on is a little lighter
    const want = this.hot ? 1 : 0;
    if (this.glow !== want) {
      this.glow = want > this.glow ? Math.min(1, this.glow + dt * 6) : Math.max(0, this.glow - dt * 6);
      this.dirty = 2;
    }
    shared.hot.value.w = this.glow;

    this.pace(dt);
    if (this.dirty > 0) {
      this.dirty--;
      this.draw();
    }
    const { style } = this.app.canvas;
    const hands = (reader.isOpen && this.host.want === 1) || (this.place === 'shelf' && this.host.opacity > 0.5);
    style.pointerEvents = hands ? 'auto' : 'none';
  }

  swing(t) {
    const k = smoothstep(0.14, 1, t);
    return k * (1 + 0.012 * Math.sin(k * Math.PI));
  }

  /** The shade the open book throws on what it lies on. */
  shade() {
    const { reader } = this.app;
    const { rest, opacity } = this.host;
    let on = 0;
    if (this.place === this.seat && (reader.isOpen || rest)) {
      const lies = reader.isOpen ? (reader.phase === 'opening' ? smoothstep(0.8, 1.5, reader.tl) : 1) : 1;
      on = lies * opacity * (this.flight ? smoothstep(0.75, 1, this.flight.t) : 1);
      const d = reader.isOpen ? reader.d : rest.entry.d;
      const open = reader.isOpen ? reader.openness : 0;
      if (reader.isOpen) _m.copy(this.host.seatFrame(this.seat));
      else _m.copy(rest.m).multiply(new THREE.Matrix4().makeScale(1 / this.host.cm, 1 / this.host.cm, 1 / this.host.cm));
      shared.bookM.value.copy(_m).invert();
      const c = this.host.cm;
      shared.bookHalf.value.set(lerp(d.closedW / 2, reader.isOpen ? reader.halfWidth : 0, open) * c, (d.Hc / 2) * c);
    }
    if (Math.abs(on - shared.bookOn.value) > 0.004) this.dirty = 2;
    shared.bookOn.value = on;
  }

  /** The speaker's light while it plays. */
  light(dt) {
    const p = this.front.player;
    const plays = !!(p && p.playing);
    this.beat = plays ? (this.beat || 0) + dt : 0;
    const want = plays ? 1 : 0;
    this.lit = lerp(this.lit || 0, want, 1 - Math.exp(-dt * 4));
    const seen = this.place === 'main' || this.place === 'listen';
    const v = this.lit < 0.01 ? 0 : this.lit * (this.calm ? 1 : 0.82 + 0.18 * Math.sin(this.beat * 2.6));
    const m = this.world.mats.get('ember');
    if (seen && Math.abs(v - (this.emberV ?? -1)) > 0.02) {
      this.emberV = v;
      m.color.setRGB(0.35 + 2.3 * v, 0.2 + 1.05 * v, 0.08 + 0.26 * v);
      const cone = this.world.parts.get('cone');
      cone.matrix.copy(cone.userData.rest).multiply(_m.makeTranslation(0, 0, 0.0011 * (plays && !this.calm ? Math.sin(this.beat * 9) : 0) * this.lit));
      const knob = this.world.parts.get('volume');
      knob.matrix.copy(knob.userData.rest).multiply(_m.makeRotationZ(2.4 - 4.8 * (p ? p.volume : 0.8)));
      this.dirty = Math.max(this.dirty, 1);
    }
  }

  draw() {
    const { camera, pose: p, drawn } = this;
    camera.position.copy(p.pos);
    camera.quaternion.copy(p.quat);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    drawn.pos.copy(p.pos);
    drawn.quat.copy(p.quat);
    drawn.fov = p.fov;
    this.renderer.render(this.world.scene, camera);
    this.signs.lay();
    this.desk.lay();
  }

  /**
   * A device that can't keep up gets a coarser picture while you move about, and the full one as soon as you stand still.
   * What counts as slow is measured by its own pace at rest (some screens and power savers give 30 pictures a second).
   */
  pace(dt) {
    if (!this.flight) {
      if (this.dirty <= 0) this.rest = lerp(this.rest || dt, dt, 0.05);
      if (this.coarse) {
        this.coarse = false;
        this.strain = 0;
        this.size();
      }
      return;
    }
    const slow = dt > 0.022 && dt > 1.45 * (this.rest || 0.0167);
    this.strain += ((slow ? 1 : 0) - this.strain) * 0.08;
    if (this.strain < 0.6 || this.moving <= 0.75) return;
    this.moving = Math.max(0.75, this.moving * 0.75);
    this.strain = 0;
    this.size();
  }

  // ---------------------------------------------------------------- what can be touched
  hotspots() {
    const bay = CASES[MINE.bay];
    this.things = [
      { id: 'chair', m: CHAIR, box: box(-0.46, 0, -0.46, 0.46, 1.0, 0.48), at: [0, 0.4, 0.1, 0.62], in: ['main'], go: () => this.read('chair') },
      { id: 'listen', m: SPEAKER, box: box(-0.13, -0.02, -0.12, 0.13, 0.3, 0.12), at: [0, 0.14, 0, 0.3], in: ['main', 'listen'], go: () => (this.place === 'listen' ? this.front.sound().then((s) => s.toggle()) : this.to('listen')) },
      { id: 'listen', m: new THREE.Matrix4().makeTranslation(...TABLE), box: box(-0.33, 0, -0.33, 0.33, 0.68, 0.33), at: [0.13, 0.8, 0.08, 0.3], in: ['main'], go: () => this.to('listen') },
      { id: 'table', m: DESK, box: box(-0.78, 0, -0.38, 0.78, DESK_TOP + 0.35, 0.95), at: [0, 0.78, 0, 0.85], in: ['main'], go: () => this.read('table') },
      { id: 'shelf', m: bay.m, box: box(-bay.w / 2, 0, -0.32, bay.w / 2, 2.75, 0.04), at: [0, 1.4, 0, 0.75], in: ['main'], go: () => this.to('shelf') },
      { id: 'book', m: null, box: box(-0.11, -0.13, -0.03, 0.11, 0.13, 0.05), at: [0, 0, 0, 0.2], in: ['chair', 'table'], when: () => !!this.host.rest && !this.desk.bookOpen, go: () => this.app.openBookById(this.host.rest.entry.meta.id) },
      ...this.desk.things(),
    ];
    this.anchors = {
      chair: new THREE.Vector3(0, 1.08, -0.2).applyMatrix4(CHAIR),
      listen: new THREE.Vector3(0, 0.36, 0.02).applyMatrix4(SPEAKER),
      table: new THREE.Vector3(-0.12, DESK_TOP + 0.44, 0).applyMatrix4(DESK),
      write: new THREE.Vector3(0, 0, 0.03).applyMatrix4(this.world.parts.get('notebook').userData.rest),
      shelf: new THREE.Vector3(0, 1.98, 0.03).applyMatrix4(bay.m),
    };
    void DOOR;
    void STAND;
  }

  /** What is under the pointer, if it can be touched here. */
  pick(x, y) {
    if ((this.flight && this.flight.t < 0.7) || this.place === 'door') return null;
    _v.set((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0);
    this.ray.setFromCamera(_v, this.camera);
    let best = null;
    let far = Infinity;
    for (const t of this.things) {
      if (!t.in.includes(this.place) || (t.when && !t.when())) continue;
      const m = t.m ? (typeof t.m === 'function' ? t.m() : t.m) : t.id === 'book' ? this.restAt() : null;
      if (!m) continue;
      const ray = this.ray.ray.clone().applyMatrix4(_m.copy(m).invert());
      const b = typeof t.box === 'function' ? t.box() : t.box;
      const hit = b.containsPoint(ray.origin) ? null : ray.intersectBox(b, _v);
      if (!hit) continue;
      const d = hit.applyMatrix4(m).distanceTo(this.ray.ray.origin) - (t.over || 0);
      if (d < far) [best, far] = [t, d];
    }
    return best;
  }
  restAt() {
    const { rest, cm } = this.host;
    return rest.m.clone().scale(_v.setScalar(1 / cm));
  }

  warm(t) {
    if (t === this.hot) return;
    this.hot = t;
    if (t) {
      const m = t.m ? (typeof t.m === 'function' ? t.m() : t.m) : this.restAt();
      const [x, y, z, r] = t.at;
      _v.set(x, y, z).applyMatrix4(m);
      shared.hot.value.set(_v.x, _v.y, _v.z, this.glow);
      shared.hotR.value = r;
    }
    this.signs.warm(t && t.id);
    this.dirty = 2;
  }
  unhot() {
    this.warm(null);
  }

  bind() {
    this.off = new AbortController();
    const on = (el, type, fn, o = {}) => el.addEventListener(type, fn, { signal: this.off.signal, ...o });
    const c = this.canvas;
    on(c, 'pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (this.desk.dragging) return;
      const t = this.pick(e.clientX, e.clientY);
      this.warm(t);
      c.style.cursor = t ? 'pointer' : '';
    });
    on(c, 'pointerleave', () => this.unhot());
    let down = null;
    on(c, 'pointerdown', (e) => {
      this.app.ui.escape();
      document.activeElement?.blur?.();
      if (this.desk.down(e)) return;
      down = [e.clientX, e.clientY];
    });
    on(c, 'pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 10) return void (down = null);
      down = null;
      const t = this.pick(e.clientX, e.clientY);
      if (t) t.go();
    });
    // while a book is open, Folio's canvas lies over the room: what lies beside the book is the room's
    const s = this.app.canvas;
    let mine = null;
    on(window, 'pointerdown', (e) => {
      if (e.target !== s || this.place !== 'table' || !this.app.reader.isOpen || this.app.reader.phase !== 'reading') return;
      if (this.desk.stuckAt(e.clientX, e.clientY)) {
        if (this.desk.down(e)) e.stopImmediatePropagation();
        return;
      }
      if (this.app.reader.hitBook(e.clientX, e.clientY)) return void this.desk.endSticky();
      const t = this.pick(e.clientX, e.clientY);
      if (this.desk.down(e)) return void e.stopImmediatePropagation();
      if (!t) return;
      mine = t;
      e.stopImmediatePropagation();
      e.preventDefault();
    }, { capture: true });
    on(window, 'pointerup', (e) => {
      if (!mine) return;
      e.stopImmediatePropagation();
      const t = this.pick(e.clientX, e.clientY);
      if (t === mine) t.go();
      mine = null;
    }, { capture: true });
    on(s, 'pointermove', (e) => {
      if (e.pointerType === 'touch' || e.buttons || this.place !== 'table' || !this.app.reader.isOpen) return;
      const note = !!this.desk.stuckAt(e.clientX, e.clientY);
      if (note || this.overNote) s.style.cursor = note ? 'grab' : this.app.reader.tool ? 'crosshair' : 'default';
      this.overNote = note;
      const t = this.app.reader.hitBook(e.clientX, e.clientY) ? null : this.pick(e.clientX, e.clientY);
      if (t !== this.hot) {
        this.warm(t);
        s.style.cursor = t ? 'pointer' : this.app.reader.tool ? 'crosshair' : 'default';
      }
    });
    // words picked up can be marked, too: that is taking notes
    on(document.getElementById('picked'), 'click', (e) => {
      const b = e.target.closest('[data-mark],[data-dye]');
      if (!b || this.seat === 'table') return;
      e.stopImmediatePropagation();
      this.toTheTable(null);
    }, { capture: true });
  }

  /** A key, when it isn't Folio's to have (main.js: onKey). → true: it has been dealt with. */
  key(e) {
    const { reader, ui } = this.app;
    if (reader.isOpen) return false;
    if (this.place === 'shelf') {
      if (e.key !== 'Escape') return false;
      if (!ui.escape()) this.back();
      return true;
    }
    if (e.key === 'Escape') {
      if (!ui.escape() && !this.desk.escape()) this.back();
      return true;
    }
    if (e.key === '/' || e.metaKey || e.ctrlKey) return false;
    return true;
  }
}
