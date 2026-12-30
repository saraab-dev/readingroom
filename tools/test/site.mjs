// The website as it will stand online: node tools/build-site.mjs, then node tools/test/site.mjs
// The home page, its hours, every link and picture; the way into the app; and the app without a network after one visit.
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';
import { serve } from '../serve.mjs';

setTimeout(() => { console.log('FAIL  not through after 90 s'); process.exit(1); }, 90000).unref();
const { server, url } = await serve(0, '_site');
const p = await launch({ width: 1280, height: 800 });
try {
  await p.goto(url);
  await p.until('the room', () => document.querySelector('.room picture.on img')?.complete);
  const hour = () => p.eval(() => [document.documentElement.dataset.hour, document.querySelector('.path [aria-checked="true"]').dataset.hour, document.querySelector('.room picture.on').dataset.for].join());
  await p.press('.path [data-hour="night"]');
  await p.until('night', () => document.querySelector('.room picture.on').dataset.for === 'night', 8000);
  assert.equal(await hour(), 'night,night,night');
  await p.key('ArrowLeft');
  await p.until('dusk', () => document.querySelector('.room picture.on').dataset.for === 'dusk', 8000);
  assert.equal(await hour(), 'dusk,dusk,dusk');
  const lost = await p.eval(async () => {
    const all = [...document.querySelectorAll('a[href], img, link[href]')].map((e) => e.currentSrc || e.src || e.href).filter((u) => u.startsWith(location.origin));
    const bad = [];
    for (const u of new Set(all)) if (!(await fetch(u.split('#')[0])).ok) bad.push(u);
    return bad;
  });
  assert.deepEqual(lost, []);
  console.log('ok    home page');

  await p.press('.enter');
  await p.until('the door', () => !!document.querySelector('#front[data-ready]'), 40000);
  assert.equal(await p.eval(() => document.querySelector('#front h1').textContent + location.pathname + location.search), 'Maktaba/app/?library');
  await p.until('its worker', () => !!navigator.serviceWorker.controller, 20000);
  await sleep(1500);
  console.log('ok    into the app');

  await new Promise((done) => { server.close(done); server.closeAllConnections(); }); // no network any more
  await p.goto(`${url}app/?library`);
  await p.until('the door without a network', () => !!document.querySelector('#front[data-ready]'), 30000);
  await p.press('[data-a="enter"]');
  await p.until('the room without a network', () => window.folio.front.lib?.place === 'main' && !window.folio.front.lib.flight, 15000);
  console.log('ok    without a network');
  assert.deepEqual(p.log.filter((l) => /^(error|exception)/.test(l)), []);
  console.log('all well');
} catch (e) {
  process.exitCode = 1;
  console.log('FAIL ', e.stack.split('\n').slice(0, 5).join('\n      '), '\n', p.log.slice(-6).join('\n'));
} finally {
  await Promise.race([p.close(), sleep(3000)]);
  process.exit();
}
