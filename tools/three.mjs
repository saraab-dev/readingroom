// Lets Node read the app's own modules: 'three' is the copy in vendor/, as in index.html's import map.
import { registerHooks } from 'node:module';
const url = new URL('../vendor/three/three.module.min.js', import.meta.url).href;
registerHooks({ resolve: (name, ctx, next) => (name === 'three' ? { url, shortCircuit: true } : next(name, ctx)) });
