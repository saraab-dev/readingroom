// Where you look from, for every place in the library. A pose: { pos, quat, fov } — the fov upright, in degrees.
import * as THREE from 'three';
import { CHAIR, DESK, SPEAKER } from './plan.js';
import { clamp } from '../anim.js';

const DEG = Math.PI / 180;
export const pose = () => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 40 });

const eye = new THREE.Vector3();
const to = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const M = new THREE.Matrix4();
function look(out, frame, from, at, fov) {
  eye.set(...from);
  to.set(...at);
  if (frame) {
    eye.applyMatrix4(frame);
    to.applyMatrix4(frame);
  }
  out.pos.copy(eye);
  out.quat.setFromRotationMatrix(M.lookAt(eye, to, up));
  out.fov = fov;
  return out;
}
/** As much as `fov` shows upright, but never less than `wide` degrees across (a phone held upright sees more upright). */
const atLeast = (fov, wide, aspect, most = 82) => clamp(Math.max(fov, (2 * Math.atan(Math.tan((wide * DEG) / 2) / aspect)) / DEG), 10, most);

export const VIEWS = {
  door: (o, a) => look(o, null, [-0.05, 1.42, 5.75], [-0.05, a < 0.8 ? 1.3 : 1.34, 2.5], atLeast(44, 34, a)),
  main: (o, a) => look(o, null, a < 0.8 ? [0.12, 1.5, 2.3] : [0, 1.45, 2.85], a < 0.8 ? [0.12, 1.12, -2.6] : [0, 1.32, -2.6], atLeast(46, a < 0.8 ? 52 : 62, a)),
  listen: (o, a) => (a < 0.8 ? look(o, SPEAKER, [0.1, 0.42, 1.25], [0, 0.0, 0], atLeast(36, 34, a)) : look(o, SPEAKER, [0.2, 0.32, 1.02], [0.2, 0.13, 0], atLeast(34, 42, a))),
  chair: (o, a) => look(o, CHAIR, [0, 1.16, 0.12], [0.1, 0.66, 1.3], atLeast(50, 46, a)),
  table: (o, a) => look(o, DESK, a < 0.8 ? [0, 1.42, 0.62] : [0, 1.3, 0.6], [0, 0.82, -0.06], atLeast(46, 50, a)),
};

/** Between two poses, by way of `via` (a point it bends towards) if there is one. */
export function blend(out, a, b, t, via = null) {
  if (via) {
    const k = 1 - t;
    out.pos.set(0, 0, 0).addScaledVector(a.pos, k * k).addScaledVector(via, 2 * k * t).addScaledVector(b.pos, t * t);
  } else out.pos.lerpVectors(a.pos, b.pos, t);
  out.quat.slerpQuaternions(a.quat, b.quat, t);
  out.fov = a.fov + (b.fov - a.fov) * t;
  return out;
}
export const VIA = {
  chair: new THREE.Vector3(0.25, 1.3, 0.25), // round the arm, and down into it
  table: new THREE.Vector3(0.75, 1.42, 0.1),
  shelf: new THREE.Vector3(-0.5, 1.4, -0.35),
};
