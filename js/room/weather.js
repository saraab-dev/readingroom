// Rain and snow beyond the window: one sheet just outside the glass. It moves only while you can see it (library.js).
import * as THREE from 'three';
import { ROOM, WINDOW } from './plan.js';

export class Weather {
  constructor() {
    const { w, sill, spring } = WINDOW;
    this.u = { t: { value: 0 }, much: { value: 0 }, snow: { value: 0 }, tint: { value: new THREE.Color() } };
    const wide = 2 * w + 0.5;
    const high = spring + w - sill + 0.4;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `varying vec2 vU;
uniform float t, much, snow;
uniform vec3 tint;
float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fall(vec2 u, float n, float speed, float len, float thin) {
  u.x += u.y * 0.05;
  float col = floor(u.x * n);
  float r = h1(vec2(col, n));
  float y = u.y * len + t * speed * (0.8 + 0.4 * r) + r * 17.0;
  float k = h1(vec2(col, floor(y)));
  float f = fract(y);
  float x = abs(fract(u.x * n) - 0.5 - (k - 0.5) * 0.6);
  return step(0.45, k) * smoothstep(thin, 0.0, x) * smoothstep(0.0, 0.1, f) * smoothstep(0.55, 0.1, f);
}
float flakes(vec2 u, float n, float speed, float size) {
  u.y += t * speed;
  u.x += 0.02 * sin(t * 0.7 + u.y * 9.0);
  vec2 g = u * n;
  vec2 c = floor(g);
  vec2 o = vec2(h1(c), h1(c + 7.7));
  return step(0.35, o.x) * smoothstep(size, size * 0.25, length(fract(g) - 0.25 - 0.5 * o));
}
void main() {
  vec2 u = vec2(vU.x, vU.y * 1.25);
  float a = snow > 0.5
    ? flakes(u, 9.0, 0.13, 0.12) + 0.8 * flakes(u + 3.1, 16.0, 0.1, 0.13) + 0.5 * flakes(u + 8.3, 27.0, 0.07, 0.15)
    : 0.62 * fall(u, 52.0, 3.4, 2.4, 0.1) + 0.4 * fall(u + 0.37, 95.0, 2.9, 3.6, 0.14);
  // drops that stand on the pane
  if (snow < 0.5) {
    vec2 g = vU * vec2(26.0, 32.0);
    vec2 c = floor(g);
    vec2 o = vec2(h1(c + 1.3), h1(c + 5.9));
    a += step(0.72, h1(c)) * 0.5 * smoothstep(0.16, 0.07, length((fract(g) - 0.2 - 0.6 * o) * vec2(1.0, 0.8)));
  }
  gl_FragColor = vec4(tint, clamp(a, 0.0, 1.0) * much);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), m);
    this.mesh.position.set(0, sill + high / 2 - 0.2, ROOM.back - 0.3);
    this.mesh.visible = false;
    this.mesh.name = 'weather';
  }

  get moving() {
    return this.mesh.visible;
  }

  set({ weather, air }) {
    const on = weather === 'rain' || weather === 'snow';
    this.mesh.visible = on;
    if (!on) return;
    this.u.snow.value = weather === 'snow' ? 1 : 0;
    this.u.much.value = weather === 'snow' ? 0.9 : 0.55;
    this.u.tint.value.setRGB(...air.map((v) => v * 1.05 + 0.05));
  }
}
