// The library as the renderer has it: every part of build.js a group of meshes with their light, the sun and its one shadow,
// what the brass mirrors, the glow about the lamps.
import * as THREE from 'three';
import { build } from './build.js';
import { Materials, EXPOSURE, sunColor } from './materials.js';
import { ROOM, SUN, WINDOW, DOOR } from './plan.js';
import { LAMPS } from './things.js';
import { shared } from './materials.js';
import { between, moodOf, paintView } from './mood.js';
import { Weather } from './weather.js';

const LIGHT = ['light', 'lamps'].map((n) => new URL(`../../assets/room/${n}.bin`, import.meta.url).href); // the day's, the lamps'
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();

export class World {
  constructor(renderer, changed) {
    this.renderer = renderer;
    this.changed = changed;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0.02, 0.013, 0.008);
    this.parts = new Map(); // name → Group, its matrix its place (rest: where it belongs)
    this.mats = new Materials(renderer, changed);
    this.doorOpen = 0;
  }

  async load() {
    const light = LIGHT.map((u) => fetch(u).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    const meshes = build();
    const [day, lamps] = (await Promise.all(light)).map((b) => readLight(b, meshes));
    this.assemble(meshes, day && lamps ? { day, lamps } : null);
    this.sun();
    this.glows();
    this.weather = new Weather();
    this.scene.add(this.weather.mesh);
    await Promise.all(this.mats.loads);
  }

  assemble(meshes, baked) {
    for (const [i, m] of meshes.entries()) {
      const two = /^(door|knob)/.test(m.part);
      const mesh = this.mesh(m, baked && [baked.day.open[i], baked.lamps.open[i]], two && (baked ? [baked.day.shut.get(i), baked.lamps.shut.get(i)] : about(m.p.length / 3)));
      let part = this.parts.get(m.part);
      if (!part) {
        part = new THREE.Group();
        part.name = m.part;
        part.matrixAutoUpdate = false;
        part.matrix.copy(m.matrix);
        part.userData.rest = m.matrix.clone();
        this.parts.set(m.part, part);
        this.scene.add(part);
      }
      part.add(mesh);
    }
    this.parts.get('lap').visible = false;
    // (for touch and mouse: what a part takes up)
    for (const p of this.parts.values()) {
      p.userData.box = new THREE.Box3();
      for (const c of p.children) {
        c.geometry.computeBoundingBox();
        p.userData.box.union(c.geometry.boundingBox);
      }
    }
  }

  /** One piece as three.js has it. `light`: from the baker; without: what is about on a shelf by the window. */
  mesh(m, light = null, shut = null) {
    const g = new THREE.BufferGeometry();
    const n = m.p.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(m.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(packNormals(m.n), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(m.c, 3));
    const put = (name, a) => g.setAttribute(name, new THREE.BufferAttribute(a, 4, true));
    const [day, lamp] = light || about(n);
    put('aLight', day);
    put('aLamp', lamp);
    if (shut) {
      put('aShut', shut[0]);
      put('aLampShut', shut[1]);
    }
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(m.i) : m.i, 1));
    const mesh = new THREE.Mesh(g, this.mats.get(m.mat, !!shut));
    mesh.name = `${m.part}/${m.mat}`;
    mesh.matrixAutoUpdate = false;
    const clear = m.mat === 'glass' || m.mat === 'glow' || m.mat === 'flame' || m.mat === 'garden';
    mesh.castShadow = !clear && m.part !== 'hall' && m.mat !== 'gap';
    mesh.receiveShadow = !clear && m.part !== 'hall'; // (without: no sun at all)
    return mesh;
  }

  sun() {
    const s = new THREE.DirectionalLight(sunColor(), 1);
    const { w, sill, spring } = WINDOW;
    s.target.position.set(0, (sill + spring + w) / 2, ROOM.back);
    s.position.copy(s.target.position).addScaledVector(SUN, 5);
    s.castShadow = true;
    const c = s.shadow.camera;
    [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-1.05, 1.05, 1.05, -1.05, 0.5, 12];
    s.shadow.mapSize.set(2048, 2048);
    s.shadow.radius = 5;
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.006;
    this.scene.add(s, s.target);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.light = s;
  }

  /** Light in the air about every lamp, and, very faintly, in the sun's way from the window. */
  glows() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [t, a] of [[0, 1], [0.08, 0.62], [0.2, 0.3], [0.42, 0.1], [0.7, 0.025], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(c);
    this.halo = new THREE.Group();
    for (const l of LAMPS) {
      const m = new THREE.SpriteMaterial({ map, color: new THREE.Color(...l.c).multiplyScalar(l.shade ? 0.34 : 0.62), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      const s = new THREE.Sprite(m);
      s.position.set(...l.at);
      s.scale.setScalar(l.shade ? 1.15 : 0.72);
      s.userData.own = m.color.clone();
      this.halo.add(s);
    }
    this.scene.add(this.halo);
    // shafts: a few sheets along the sun, each only just there
    const shaft = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vU;
uniform vec3 tint;
void main() {
  float bars = 0.55 + 0.45 * smoothstep(0.0, 0.2, abs(fract(vU.x * 3.0) - 0.5) * -1.0 + 0.46);
  float a = smoothstep(0.0, 0.22, vU.x) * smoothstep(1.0, 0.78, vU.x) * pow(1.0 - vU.y, 1.5) * smoothstep(0.0, 0.05, vU.y);
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.4) * tint * a * bars * 0.03, 1.0);
  #include <colorspace_fragment>
}` });
    this.shaft = shaft;
    this.shafts = new THREE.Group();
    for (let i = 0; i < 6; i++) this.shafts.add(new THREE.Mesh(new THREE.BufferGeometry(), shaft));
    this.scene.add(this.shafts);
    this.beams(SUN);
  }

  /** The sheets of light, along the sun as it stands. */
  beams(sun) {
    const { w, sill, spring } = WINDOW;
    this.shafts.children.forEach(({ geometry }, i) => {
      const y = sill + 0.1 + ((spring + w - sill - 0.15) * i) / 5;
      const half = y > spring ? Math.sqrt(Math.max(0, w * w - (y - spring) ** 2)) : w;
      const len = Math.min(5, y / Math.max(0.05, sun.y));
      const a = [-half, y, ROOM.back + 0.02];
      const b = [half, y, ROOM.back + 0.02];
      const go = (p) => [p[0] - sun.x * len, p[1] - sun.y * len, p[2] - sun.z * len];
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...go(b), ...go(a)], 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.computeBoundingSphere();
    });
  }

  // ---------------------------------------------------------------- the hour, the weather, the lamps
  /** Have it so (mood.js), at once or, in `secs`, from how it is now. */
  setMood(choice, secs = 0) {
    this.to = moodOf(choice);
    this.from = this.mood && secs ? this.mood : null;
    this.moodT = this.from ? 0 : 1;
    this.moodD = secs;
    this.showing = null;
    if (!this.from) this.apply(this.to);
  }
  /** → is it still changing? */
  moodFrame(dt) {
    if (!this.from) return false;
    this.moodT = Math.min(1, this.moodT + dt / this.moodD);
    const t = this.moodT;
    this.apply(t < 1 ? between(this.from, this.to, t * t * (3 - 2 * t)) : this.to);
    if (t < 1) return true;
    this.from = null;
    this.mirror(); // (what shines has something else to mirror now)
    return true;
  }

  apply(m) {
    this.mood = m;
    const { light, renderer, mats } = this;
    shared.dayK.value.set(...m.day);
    renderer.toneMappingExposure = m.expo;
    light.color.setRGB(...m.sun);
    _v.set(...m.from).normalize();
    if (_v.distanceToSquared(this.stands || (this.stands = new THREE.Vector3())) > 1e-8) {
      this.stands.copy(_v);
      light.position.copy(light.target.position).addScaledVector(_v, 5);
      light.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
      this.beams(_v);
    }
    // (white is what the shafts were made for)
    this.shaft.uniforms.tint.value.setRGB(m.sun[0] / 13, m.sun[1] / 9.4, m.sun[2] / 5.5);
    this.shafts.visible = Math.max(...m.sun) > 0.6;
    for (const [name, k] of [['wall', m.walls], ['wood', m.wood]])
      for (const two of ['', '+']) {
        const mat = mats.made.get(name + two);
        if (!mat) continue;
        const own = (mat.userData.own ||= mat.color.clone());
        mat.color.setRGB(own.r * k[0], own.g * k[1], own.b * k[2]);
      }
    // outside
    const key = `${m.time}|${m.view}|${m.weather}`;
    const out = mats.get('garden');
    if (key !== this.showing) {
      this.showing = key;
      this.photo ||= mats.pic('garden', { wrap: false });
      const usual = key === 'golden|garden|clear';
      const old = this.painted;
      this.painted = null;
      if (usual) out.map = this.photo;
      else {
        this.painted = out.map = new THREE.CanvasTexture(paintView(m, this.photo.image));
        out.map.colorSpace = THREE.SRGBColorSpace;
        if (m.view !== 'garden') {
          // (only the middle of the sheet is seen through the window: the view is painted for just that)
          out.map.wrapS = out.map.wrapT = THREE.MirroredRepeatWrapping;
          out.map.repeat.set(2.1, 1.7);
          out.map.offset.set(-0.55, -0.33);
        }
      }
      old?.dispose();
    }
    out.color.setRGB(...m.air);
    this.weather.set(m);
    this.lamps(this.hall || 0);
  }

  /** How far up the lamps are. Before the door they are never quite out: hall 0…1, how far you are out there. */
  lamps(hall) {
    this.hall = hall;
    const k = this.mood.lamp;
    const up = Math.max(...k);
    const least = up < 0.8 ? [0.8, 0.8, 0.8] : k;
    const v = k.map((x, i) => x + (least[i] - x) * hall);
    shared.lampK.value.set(...v);
    this.mats.get('flame').color.setRGB(16 * v[0], 9.5 * v[1], 3.4 * v[2]);
    for (const s of this.halo.children) {
      const { own } = s.userData;
      s.material.color.setRGB(own.r * v[0], own.g * v[1], own.b * v[2]);
    }
    this.halo.visible = Math.max(...v) > 0.02;
  }

  /** What shines mirrors the room: a picture of it all round, from its middle, taken once. */
  mirror() {
    const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cube = new THREE.CubeCamera(0.1, 30, target);
    cube.position.set(0.2, 1.35, 0.2);
    const tone = this.renderer.toneMapping;
    this.renderer.toneMapping = THREE.NoToneMapping;
    const shone = this.shafts.visible;
    this.shafts.visible = false;
    cube.update(this.renderer, this.scene);
    this.shafts.visible = shone;
    this.renderer.toneMapping = tone;
    const pm = new THREE.PMREMGenerator(this.renderer);
    const env = pm.fromCubemap(target.texture);
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = 1;
    this.env?.dispose();
    this.env = env;
    pm.dispose();
    target.dispose();
  }

  /** 0 shut … 1 open. */
  setDoor(t) {
    this.doorOpen = t;
    const door = this.parts.get('door');
    const { rest } = door.userData;
    door.matrix.copy(rest).multiply(_m.makeRotationY(DOOR.open * t));
    for (const k of ['knobIn', 'knobOut']) {
      const p = this.parts.get(k);
      p.matrix.copy(door.matrix).multiply(_m.copy(rest).invert()).multiply(p.userData.rest);
      if (this.turned) p.matrix.multiply(_m.makeRotationY(this.turned * (k === 'knobIn' ? -1 : 1)));
    }
    for (const p of ['door', 'knobIn', 'knobOut']) for (const c of this.parts.get(p).children) c.material.userData.shut && (c.material.userData.shut.value = 1 - t);
    this.renderer.shadowMap.needsUpdate = true;
  }

  dispose() {
    this.scene.traverse((o) => o.geometry && o.geometry.dispose());
    this.mats.dispose();
    this.env && this.env.dispose();
    this.painted?.dispose();
  }
}

/** The light there is about on a shelf by the window, for what was never baked: the day's, the lamps'. */
export const about = (n) => [[190, 150, 102, 129], [120, 72, 34, 128]].map((q) => {
  const a = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) a.set(q, i * 4);
  return a;
});
function packNormals(n) {
  const out = new Int16Array(n.length);
  for (let i = 0; i < n.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, n[i])) * 32767);
  return out;
}

/** light.bin (tools/bake.mjs) → a piece for every mesh; null if it was made for another room. */
function readLight(buf, meshes) {
  if (!buf || buf.byteLength < 4) return null;
  const n = new Uint32Array(buf, 0, 1)[0];
  const doors = meshes.map((m, i) => (/^(door|knob)/.test(m.part) ? i : -1)).filter((i) => i >= 0);
  if (n !== meshes.length + doors.length) return void console.warn('room: light.bin is for another room (tools/bake.mjs)') || null;
  const counts = new Uint32Array(buf, 4, n);
  let at = 4 + 4 * n;
  const open = [];
  const shut = new Map();
  for (let i = 0; i < n; i++) {
    const want = meshes[i < meshes.length ? i : doors[i - meshes.length]].p.length / 3;
    if (counts[i] !== want) return void console.warn('room: light.bin is for another room (tools/bake.mjs)') || null;
    const piece = new Uint8Array(buf, at, want * 4);
    if (i < meshes.length) open.push(piece);
    else shut.set(doors[i - meshes.length], piece);
    at += want * 4;
  }
  return { open, shut };
}
