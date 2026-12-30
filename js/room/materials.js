// What the library is made of, for the renderer: the pictures of tools/textures.mjs, and the light tools/bake.mjs worked out,
// which every vertex carries. The sun alone is drawn as it falls, with its shadow; what shines is a picture of the room
// itself, taken once.
import * as THREE from 'three';
import { SUNLIGHT } from './daylight.js';

export const EXPOSURE = 0.5;
const DIR = new URL('../../assets/room/', import.meta.url).href;
const OAK = new URL('../../assets/oak.webp', import.meta.url).href;

/** Shared by every material: the open book that lies there (its frame, half its size, how much of it), what is touched. */
export const shared = {
  bookM: { value: new THREE.Matrix4() },
  bookHalf: { value: new THREE.Vector2(0.17, 0.125) },
  bookOn: { value: 0 },
  hot: { value: new THREE.Vector4(0, 0, 0, 0) }, // what the pointer rests on: where, and how much lighter
  hotR: { value: 0.5 },
  // how strong the two baked lights are (mood.js)
  dayK: { value: new THREE.Vector3(1, 1, 1) },
  lampK: { value: new THREE.Vector3(1, 1, 1) },
};

const HEAD_V = /* glsl */ `
attribute vec4 aLight;
attribute vec4 aLamp;
uniform vec3 dayK;
uniform vec3 lampK;
#ifdef TWO_LIGHTS
attribute vec4 aShut;
attribute vec4 aLampShut;
uniform float shut;
#endif
varying vec3 vBaked;
varying vec3 vRoom;
vec3 unpack(vec4 q) { return q.rgb * exp2(q.a * 255.0 - 128.0); }
`;
const HEAD_F = /* glsl */ `
varying vec3 vBaked;
varying vec3 vRoom;
uniform mat4 bookM;
uniform vec2 bookHalf;
uniform float bookOn;
uniform vec4 hot;
uniform float hotR;
/** The shade under and round the book that lies there. */
float underBook(vec3 p) {
  if (bookOn < 0.004) return 1.0;
  vec3 q = (bookM * vec4(p, 1.0)).xyz;
  vec2 d = max(abs(q.xy) - bookHalf, 0.0);
  float over = max(-q.z, 0.0);
  float near = exp(-length(d) / (0.012 + 0.9 * over)) * smoothstep(0.03, -0.004, q.z) * smoothstep(-0.3, -0.02, q.z);
  float wide = exp(-length(d) / 0.055) * smoothstep(0.05, -0.02, q.z) * smoothstep(-0.4, -0.05, q.z);
  return 1.0 - bookOn * clamp(0.72 * near + 0.24 * wide, 0.0, 0.9);
}
`;

/** One material of the room. `far`: its light also tells which way it mostly comes from (the window, and from above). */
function lit(m, { two = false, bumpy = 0.8, twoSided = false } = {}) {
  if (two) m.defines = { ...m.defines, TWO_LIGHTS: '' };
  m.userData.shut = { value: 1 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { bookM: shared.bookM, bookHalf: shared.bookHalf, bookOn: shared.bookOn, hot: shared.hot, hotR: shared.hotR, dayK: shared.dayK, lampK: shared.lampK, shut: m.userData.shut });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEAD_V)
      .replace('#include <project_vertex>', `#include <project_vertex>
  vBaked = unpack(aLight) * dayK + unpack(aLamp) * lampK;
  #ifdef TWO_LIGHTS
  vBaked = mix(vBaked, unpack(aShut) * dayK + unpack(aLampShut) * lampK, shut);
  #endif
  // (an eye gets used to the dark between the shelves; a lens doesn't)
  vBaked *= 1.0 + 1.0 / (0.4 + dot(vBaked, vec3(0.3333)));
  vRoom = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD_F)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  {
    // the light that has been round the room; bumps catch it from where most of it comes
    vec3 toward = normalize((viewMatrix * vec4(normalize(vec3(0.0, 1.9, -2.7) - vRoom) * 0.8 + vec3(0.0, 0.55, 0.0), 0.0)).xyz);
    float shade = 1.0 + ${bumpy.toFixed(2)} * (dot(normal, toward) - dot(nonPerturbedNormal, toward));
    float cover = underBook(vRoom);
    float warm = hot.w * smoothstep(1.0, 0.35, length(vRoom - hot.xyz) / hotR);
    irradiance = vBaked * clamp(shade, 0.25, 1.9) * cover * (1.0 + 0.32 * warm);
    iblIrradiance = vec3(0.0);
    // a dark corner has nothing bright to mirror
    radiance *= smoothstep(0.0, 1.6, dot(vBaked, vec3(0.3333))) * cover;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    // the sun comes in by the window alone, and its shadow is drawn only there
    vec3 sc = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
    cover *= step(max(max(abs(sc.x - 0.5), abs(sc.y - 0.5)), abs(sc.z - 0.5)), 0.4985);
    #else
    cover = 0.0;
    #endif
    reflectedLight.directDiffuse *= cover;
    reflectedLight.directSpecular *= cover;
  }`);
    if (twoSided)
      // light through a leaf or a petal
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * 0.13 * max(0.0, dot(-normal, directionalLights[0].direction));
  #endif`);
  };
  m.customProgramCacheKey = () => `${two}|${bumpy}|${twoSided}`;
  return m;
}

export { lit };

export class Materials {
  constructor(renderer, changed) {
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.changed = changed;
    this.loads = [];
    this.made = new Map();
    this.pics = new Map();
  }

  pic(name, { size = 1, sizeV = size, color = true, wrap = true, url = `${DIR}${name}.webp` } = {}) {
    const key = `${name}|${size}|${sizeV}|${color}`;
    if (this.pics.has(key)) return this.pics.get(key);
    let ok;
    this.loads.push(new Promise((done) => (ok = done)));
    const t = new THREE.TextureLoader().load(url, () => { ok(); this.changed(); }, undefined, () => { console.warn('room: missing picture', name); ok(); });
    if (wrap) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / size, 1 / sizeV);
    }
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = this.aniso;
    this.pics.set(key, t);
    return t;
  }

  /** The material `name`; two: it carries the light of the door open and shut. */
  get(name, two = false) {
    const key = name + (two ? '+' : '');
    if (!this.made.has(key)) this.made.set(key, this.make(name, two));
    return this.made.get(key);
  }

  make(name, two) {
    const std = (o, k = {}) => {
      const m = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 1, ...o }), { two, ...k });
      if (o.bumpMap) m.bumpScale = o.bumpScale ?? 1;
      return m;
    };
    if (name.endsWith('Lace')) return this.get(name.slice(0, -4), two);
    switch (name) {
      case 'wood': {
        const map = this.pic('oak', { url: OAK, size: 1.5, sizeV: 0.42 });
        return std({ map, bumpMap: map, bumpScale: 0.35, roughness: 0.46, color: new THREE.Color(0.94, 1.07, 1.12) });
      }
      case 'floor': {
        const map = this.pic('oak', { url: OAK, size: 1.1, sizeV: 0.31 });
        return std({ map, bumpMap: map, bumpScale: 0.3, roughness: 0.42, color: new THREE.Color(0.72, 0.59, 0.55) });
      }
      case 'wall': return std({ roughness: 0.93, bumpMap: this.pic('plaster', { size: 0.9, color: false }), bumpScale: 0.6, color: new THREE.Color(0.86, 0.84, 0.8) });
      case 'stone': return std({ roughness: 0.6, bumpMap: this.pic('plaster', { size: 0.5, color: false }), bumpScale: 0.8, color: new THREE.Color(0.7, 0.68, 0.64) });
      case 'trim': return std({ roughness: 0.55, color: new THREE.Color(0.9, 0.88, 0.84) });
      case 'rug': return std({ map: this.pic('rug', { wrap: false }), roughness: 1, bumpMap: this.pic('linen', { size: 0.0085, sizeV: 0.0066, color: false }), bumpScale: 1.2 });
      case 'linen': return std({ roughness: 0.95, bumpMap: this.pic('linen', { size: 0.075, color: false }), bumpScale: 1.0, color: new THREE.Color(0.86, 0.84, 0.8) }, { bumpy: 1.0 });
      case 'knit': return std({ roughness: 1, bumpMap: this.pic('yarn', { size: 0.06, sizeV: 0.0565, color: false }), bumpScale: 0.6, color: new THREE.Color(0.88, 0.86, 0.82) }, { bumpy: 1.15 });
      case 'cushion': return std({ map: this.pic('cushion', { wrap: false }), roughness: 0.85, bumpMap: this.pic('linen', { size: 0.12, color: false }), bumpScale: 0.5 });
      case 'leather': return std({ roughness: 0.58, bumpMap: this.pic('leather', { size: 0.05, color: false }), bumpScale: 0.7 });
      case 'edges': return std({ roughness: 0.95 });
      case 'gilt': return std({ roughness: 0.36, metalness: 0.85, color: new THREE.Color(0.83, 0.58, 0.24) });
      case 'brass': return std({ roughness: 0.27, metalness: 0.95, color: new THREE.Color(0.84, 0.6, 0.27) });
      case 'leaf': return std({ roughness: 0.5, side: THREE.DoubleSide }, { twoSided: true });
      case 'petal': return std({ roughness: 0.85, side: THREE.DoubleSide }, { twoSided: true });
      case 'ceramic': return std({ roughness: 0.3 });
      case 'paint': return std({ roughness: 0.5 });
      case 'black': return std({ roughness: 0.42 });
      case 'grille': return std({ roughness: 1, bumpMap: this.pic('linen', { size: 0.03, color: false }), bumpScale: 1.6 });
      case 'basket': return std({ roughness: 0.75, bumpMap: this.pic('yarn', { size: 0.06, sizeV: 0.03, color: false }), bumpScale: 1 });
      case 'print': return std({ map: this.pic('print', { wrap: false }), roughness: 0.9 });
      case 'page': return std({ roughness: 0.95, color: new THREE.Color(0.86, 0.79, 0.66) });
      case 'garden': return new THREE.MeshBasicMaterial({ map: this.pic('garden', { wrap: false }), color: new THREE.Color(3.5, 3.5, 3.5), fog: false });
      case 'glass': return new THREE.MeshBasicMaterial({ color: 0xffe2ad, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending });
      case 'shade': return new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vU; varying vec3 vN; void main() { vU = uv; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        uniforms: { lampK: shared.lampK, dayK: shared.dayK },
        fragmentShader: `varying vec2 vU; varying vec3 vN;
uniform vec3 lampK; uniform vec3 dayK;
void main() {
  // the bulb behind the cloth, its pleats
  float b = 0.42 + 0.85 * exp(-pow((vU.y - 0.42) / 0.36, 2.0));
  float pleat = 0.93 + 0.07 * cos(vU.x * 276.46);
  gl_FragColor = vec4(mix(vec3(2.6, 1.35, 0.52), vec3(4.2, 2.75, 1.35), b * 0.8) * b * pleat * lampK + vec3(0.9, 0.78, 0.58) * dayK * pleat * (1.0 - min(1.0, lampK.r)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
      case 'glow': return new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vV = -p.xyz; vN = normalMatrix * normal; vY = uv.x; gl_Position = projectionMatrix * p; }',
        uniforms: { lampK: shared.lampK },
        fragmentShader: `varying vec3 vN; varying vec3 vV; uniform vec3 lampK;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV)));
  gl_FragColor = vec4(vec3(3.4, 1.75, 0.62) * (0.35 + 0.75 * f * f) * lampK, 0.42 * min(1.0, 0.25 + lampK.r));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
      case 'flame': return new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 9.5, 3.4) });
      case 'ember': return new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.2, 0.08) });
      case 'gap': return new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.007, 0.004) });
      default: return std({});
    }
  }

  dispose() {
    for (const m of this.made.values()) m.dispose();
    for (const t of this.pics.values()) t.dispose();
  }
}

/** The sun, as three.js wants it. */
export const sunColor = () => new THREE.Color(...SUNLIGHT);
