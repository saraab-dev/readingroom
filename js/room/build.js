// The whole library, built: → [{ part, matrix, mat, p, n, uv, c, i }]. The same every time, here and in tools/bake.mjs.
import { Kit } from './kit.js';
import { house } from './house.js';
import { furniture } from './furniture.js';
import { soft } from './soft.js';
import { things } from './things.js';

export function build() {
  const K = new Kit(0.37);
  house(K);
  furniture(K);
  soft(K);
  things(K);
  return K.done();
}
