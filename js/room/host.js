// Folio at work in the 3D library. Its shelf, its book and its pages are the ones of Classic Folio, drawn by the same code
// onto its own canvas; here that canvas has no wall and lies over the room's. For the two to be one picture, both cameras
// must agree:
//
//   room camera = map · Folio's camera      map: Folio's space (centimetres) → the room (metres)
//
// On the shelf the map puts Folio's plank on a shelf of the bookcase. While you read it puts the open book on the blanket or
// on the stand, whatever way Folio is holding it just then: so when you zoom and pan, it is you who lean in. While a book
// is on its way there is no map: it is in your hands, and goes where you go.
import * as THREE from 'three';
import { SHELF_SCALE } from '../book3d.js';
import { BASE_Y } from '../shelf.js';
import { CASES, CM, LAP, MINE, MY_SHELF, SHELF, SHELF_CM, STAND } from './plan.js';
import { pose } from './views.js';

const FOV = 34;
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Matrix4();

export class Host {
  constructor(lib) {
    this.lib = lib;
    this.app = lib.app;
    this.fov = FOV;
    this.map = new THREE.Matrix4();
    this.rest = null; // the book you shut, lying where you read it: { entry, seat, m: where, in the room }
    this.away = false; // Folio's canvas follows the room's camera (else the room's follows Folio's)
    this.opacity = 0;
    this.want = 0;
    this.lost = new THREE.Matrix4();
    this.cm = CM;
  }
  seatFrame(seat) {
    return seat === 'table' ? STAND : LAP;
  }

  on() {
    const { app } = this;
    this.was = { plank: app.shelf.plankStyle, spacing: app.shelf.rowSpacing };
    app.host = this;
    app.shelf.setPlank('none', app.theme === 'dark');
    app.shelf.rowSpacing = SHELF.pitch / SHELF_CM;
    app.titles.group.visible = false;
    app.resize();
  }
  off() {
    const { app } = this;
    app.host = null;
    const { style } = app.canvas;
    style.opacity = style.visibility = style.pointerEvents = '';
    app.shelf.rowSpacing = this.was.spacing;
    app.shelf.setPlank(app.plank, app.theme === 'dark');
    app.titles.group.visible = true;
    app.lamps.group.visible = true;
    app.shelf.group.visible = !(app.reader.isOpen && app.reader.phase === 'reading');
    app.stage.strength = app.reader.isOpen ? 0 : 1;
    if (app.reader.model) app.reader.model.table.visible = true;
    app.resize();
    app.shelf.update(0, true);
  }

  // ---------------------------------------------------------------- what Folio asks
  /** The room there is to see round an open book (px). */
  get margins() {
    const { width: W, height: H } = this.app;
    const { lib } = this;
    const phone = W < 700;
    const small = phone || H > W * 1.1; // (or a tablet held upright)
    const desk = lib.seat === 'table';
    const m = { top: small ? 58 : 60, bottom: small && !phone ? 138 : 84, left: phone ? 8 : small ? 26 : Math.round(W * (desk ? 0.2 : 0.1)) };
    m.right = m.left;
    if (!small && desk && lib.desk?.bookOpen) {
      m.left = Math.round(W * 0.035);
      m.right = Math.round(W * 0.41);
    }
    m.key = `${lib.seat}${m.left},${m.right},${m.top}`;
    return m;
  }

  allows(tool) {
    if (!tool || this.lib.seat === 'table') return true;
    this.lib.toTheTable(tool);
    return false;
  }

  opening(entry) {
    const { rest } = this;
    this.from = rest && rest.entry === entry && this.away ? this.handed(rest) : null; // (null: from where Folio's shelf has it)
    this.rest = null;
    this.away = false;
    this.lib.bookOpening(entry);
  }

  /** The book lying there, as Folio has to hold it to be seen just where it is. */
  handed(rest) {
    const cam = this.app.camera;
    const at = this.standard(new THREE.Matrix4()).multiply(this.roomCam(_m).invert()).multiply(rest.raw);
    const out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
    at.decompose(out.pos, out.quat, _s);
    // (what is a centimetre there is one here: as far off as it is there)
    const k = 1 / CM;
    out.pos.sub(cam.position).multiplyScalar(k).add(cam.position);
    out.scale = _s.x * k;
    return out;
  }

  /** Where a book sets out from, and comes back to (reader.js); null: its place on Folio's shelf. */
  homePose(out) {
    if (this.app.reader.phase === 'closing') return this.restPose(out);
    if (!this.from) return null;
    out.pos.copy(this.from.pos);
    out.quat.copy(this.from.quat);
    out.scale = this.from.scale;
    return out;
  }

  /** While it is shut: the book lies where it lay open, its back board down. */
  restPose(out) {
    const r = this.app.reader;
    const F = r.poses.from;
    _p.set(0, 0, -r.d.bt).sub(r.d.center);
    _p.z += r.d.T / 2;
    out.quat.copy(F.quat);
    out.scale = F.scale;
    out.pos.copy(_p).multiplyScalar(F.scale).applyQuaternion(F.quat).add(F.pos);
    return out;
  }

  closing() {
    this.shutMap = this.readingMap(new THREE.Matrix4(), this.app.reader.root);
    this.shut = this.restPose({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 });
    this.twisted = this.app.reader.twist({ pos: this.shut.pos.clone(), quat: this.shut.quat.clone(), scale: this.shut.scale }, 0, true);
  }
  closed(entry) {
    const at = ({ pos, quat, scale }) => this.shutMap.clone().multiply(_c.compose(pos, quat, _s.setScalar(scale)));
    this.rest = { entry, raw: at(this.shut), m: at(this.twisted) };
    this.shutMap = null;
    this.away = true;
    this.lib.bookClosed(entry);
  }

  // ---------------------------------------------------------------- the two cameras
  standard(out) {
    const { camera, cameraBase } = this.app;
    camera.rotation.set(0, 0, 0);
    if (!this.app.reader.isOpen) camera.position.copy(cameraBase);
    camera.updateMatrixWorld();
    return out.copy(camera.matrixWorld);
  }
  roomCam(out) {
    const { pose } = this.lib;
    return out.compose(pose.pos, pose.quat, _s.setScalar(1));
  }

  shelfMap(out) {
    // (books in several rows: you go down the bookcase with them; past the third shelf the shelves pass by)
    const q = this.app.shelf.rowPos;
    const gone = q < 1 ? q : 1 + ((q - 1) % 1);
    return out.copy(MY_SHELF).multiply(_m.makeTranslation(0, -gone * this.app.shelf.rowSpacing, 0));
  }

  /** The map that lays the open book, held by Folio as `at` ({ position, quaternion, scale }), on your lap or the stand. */
  readingMap(out, at) {
    const { d } = this.app.reader;
    _p.set(0, 0, -d.bt).sub(d.center).negate();
    return out
      .copy(this.seatFrame(this.lib.seat))
      .scale(_s.setScalar(CM))
      .multiply(_m.makeTranslation(_p.x, _p.y, _p.z))
      .multiply(_c.compose(at.position, at.quaternion, _s.setScalar(at.scale.x ?? at.scale)).invert());
  }

  /** Where the room's camera has to be for a map, into `out` (a pose). */
  through(map, out) {
    const { camera } = this.app;
    _c.multiplyMatrices(map, this.standard(_m)).decompose(out.pos, out.quat, _s);
    out.fov = (2 * Math.atan(Math.tan((FOV * Math.PI) / 360) / (this.app.reader.isOpen ? camera.zoom : 1)) * 180) / Math.PI;
    return out;
  }
  shelfPose(out = pose()) {
    return this.through(this.shelfMap(new THREE.Matrix4()), out);
  }
  readPose(out = pose()) {
    const r = this.app.reader;
    if (r.phase === 'closing') return this.through(this.shutMap, out);
    if (r.phase === 'reading') return this.through(this.readingMap(new THREE.Matrix4(), r.root), out);
    const P = r.readPose(r.poses.c);
    return this.through(this.readingMap(new THREE.Matrix4(), { position: P.pos, quaternion: P.quat, scale: P.scale }), out);
  }

  // ---------------------------------------------------------------- frames
  /** After Folio's own frame: the room's. */
  frame(dt) {
    const k = this.opacity;
    if (this.want !== k) {
      const step = dt / (this.lib.calm ? 0.12 : 0.28);
      this.opacity = this.want > k ? Math.min(this.want, k + step) : Math.max(this.want, k - step);
      const { style } = this.app.canvas;
      style.opacity = this.opacity.toFixed(3);
      style.visibility = this.opacity > 0 ? '' : 'hidden';
      if (this.opacity > 0) this.app.invalidate();
      this.lib.dirty = 2;
    }
    this.lib.frame(dt);
  }
  show(on, now = false) {
    this.want = on ? 1 : 0;
    const { style } = this.app.canvas;
    if (now) {
      this.opacity = this.want;
      style.opacity = this.opacity;
      style.visibility = on ? '' : 'hidden';
    }
    if (on) {
      style.visibility = '';
      this.app.invalidate();
    }
  }

  /** Folio draws (main.js): only its books, and their shade on the board. */
  draw(renderer, scene, cam) {
    const { app } = this;
    const { shelf, reader, stage } = app;
    const onShelf = !reader.isOpen && !this.rest;
    renderer.setClearColor(0x000000, 0);
    // (the first time it is drawn though nobody sees it: its shaders are ready then, and the way to the shelf doesn't falter)
    if (this.opacity === 0 && this.want === 0 && (this.warm || !shelf.entries.length || reader.isOpen)) return void renderer.clear();
    this.warm = true;
    shelf.group.visible = !reader.isOpen;
    app.lamps.group.visible = false;
    app.titles.group.visible = false;
    if (reader.model) reader.model.table.visible = false;
    if (!onShelf) stage.mesh.visible = false;
    else stage.strength = 1;
    // Folio's camera is where the room's is
    const turned = this.away && !reader.isOpen;
    const fov = cam.fov;
    const zoom = cam.zoom;
    _p.copy(cam.position);
    if (turned) {
      const map = this.rest ? this.lost.copy(this.rest.m) : this.shelfMap(this.lost);
      map.invert().multiply(this.roomCam(_m)).decompose(cam.position, cam.quaternion, _s);
    } else cam.quaternion.identity();
    if (turned || !reader.isOpen || reader.phase === 'opening') {
      cam.fov = this.lib.pose.fov;
      cam.zoom = 1;
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (this.rest) {
      for (const e of shelf.all.values()) e.slot.visible = false;
      const { slot } = this.rest.entry;
      slot.visible = true;
      slot.position.set(0, 0, 0);
      slot.rotation.set(0, 0, 0);
      slot.scale.setScalar(1);
    } else if (turned) {
      stage.stale = true;
      stage.render(renderer, cam);
      stage.stale = true;
    }
    const clip = onShelf && !this.lib.reaching;
    if (clip) this.clip(renderer, cam);
    renderer.render(scene, cam);
    if (clip) renderer.setScissorTest(false);
    if (app.magnifier.enabled && reader.isOpen) app.magnifier.render(renderer, scene, cam, stage.uniforms.under.value, reader.model.group.position.z);
    if (this.rest) this.rest.entry.slot.scale.setScalar(SHELF_SCALE);
    cam.fov = fov;
    cam.zoom = zoom;
    cam.position.copy(_p);
    cam.quaternion.identity();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (this.rest) app.shelf.update(0, false);
  }

  /** Only what stands between the bookcase's posts. */
  clip(renderer, cam) {
    const { width: W, height: H } = this.app;
    const half = (CASES[MINE.bay].w / 2 - 0.034) / SHELF_CM;
    const x = (s) => {
      _p2.set(s * half, BASE_Y, -36 + 3).project(cam);
      return ((_p2.x + 1) / 2) * W;
    };
    const l = Math.max(0, x(-1));
    const r = Math.min(W, x(1));
    renderer.clear();
    if (r - l < 4) return;
    renderer.setScissor(l, 0, r - l, H);
    renderer.setScissorTest(true);
  }
}
const _p2 = new THREE.Vector3();
