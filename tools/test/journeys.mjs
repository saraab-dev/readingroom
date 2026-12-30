// Walks through the app in a real browser (Chrome, driven by browser.mjs) and checks what comes of it.
//   node tools/test/journeys.mjs              all of them, three at a time
//   node tools/test/journeys.mjs study sound  some
//   SHOTS=folder node tools/test/journeys.mjs with pictures of the places
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../serve.mjs';
import { launch, sleep } from './browser.mjs';

// ------------------------------------------------------------------ what they read and hear
function text(n) {
  const par = 'It was a quiet afternoon, and the light came slowly over the page. She read on, one line after another.';
  return `The Garden, Part ${n}\nby A. Tester\n\n${[1, 2, 3, 4].map((c) => `CHAPTER ${c}\n\n${Array(9).fill(par).join('\n\n')}`).join('\n\n\n')}\n`;
}
const arabic = `كتاب التجربة\n\n${[1, 2, 3].map((c) => `الفصل ${c}\n\n${Array(8).fill('كان المساء هادئا، وكان الضوء يدخل من النافذة على مهل، وهو يقرأ صفحة بعد صفحة.').join('\n\n')}`).join('\n\n\n')}\n`;
function wav(seconds, hz) {
  const n = 8000 * seconds;
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + 40 * Math.sin((i / 8000) * hz * 2 * Math.PI);
  return b;
}

// ------------------------------------------------------------------ the ways
const J = {
  async classic(p) {
    await p.app('?classic');
    await p.books('one.txt', 'two.txt');
    await p.pic('classic');
    assert.equal(await p.eval(() => !!folio.host || !!document.querySelector('#room')), false);
    assert.equal(await p.eval(() => performance.getEntriesByType('resource').filter((r) => /\/(js|assets)\/room\//.test(r.name)).length), 0, 'nothing of the 3D library is fetched');
    await p.open();
    await p.eval(() => folio.reader.setTool('pen'));
    assert.equal(await p.eval(() => folio.reader.tool), 'pen');
    await p.key('Escape');
    await p.key('ArrowRight');
    await p.until('the page to turn', () => folio.reader.s === 1);
    await sleep(900);
    const s = await p.eval(() => folio.reader.s);
    await p.key('Escape');
    await p.until('the book to shut', () => !folio.reader.isOpen);
    // on to the 3D library and back: the same books, the same place in them
    await p.press('#library-btn');
    await p.until('the 3D library', () => !!folio.host, 25000);
    await p.eval(() => folio.front.lib.read('chair'));
    await p.at('shelf');
    await p.open();
    await p.eval((n) => void (window.wasAt = n), s);
    await p.until('the same place', () => folio.reader.s === window.wasAt, 4000);
    await p.eval(() => folio.front.toClassic());
    await sleep(500);
    assert.deepEqual(await p.eval(() => [folio.reader.isOpen, !!folio.host, !!document.querySelector('#room')]), [true, false, false]);
  },

  async chair(p) {
    await p.app('');
    await p.books('one.txt', 'two.txt');
    await p.until('the door', () => !!document.querySelector('#front[data-ready]'), 25000);
    await p.pic('door');
    await p.press('[data-a="enter"]');
    await p.at('main', 9000);
    await p.pic('main');
    await p.press('.plaque[data-go="chair"]');
    await p.at('shelf');
    await p.pic('shelf');
    await p.press('[data-do="open"]');
    await p.reading();
    await p.key('ArrowRight');
    await sleep(1200);
    await p.key('ArrowRight');
    await sleep(1200);
    await p.pic('chair');
    await p.press('#tray [data-tool="pen"]');
    assert.equal(await p.eval(() => document.querySelector('#word p').textContent), 'Move to the table if you would like to take notes.');
    assert.equal(await p.eval(() => folio.reader.tool), null);
    const was = await p.eval(() => [folio.reader.meta.id, folio.reader.s]);
    await p.press('#word .way.main');
    await sleep(300);
    await p.at('table');
    assert.deepEqual(await p.eval(() => [folio.reader.meta.id, folio.reader.s]), was);
    assert.equal(await p.eval(() => folio.reader.tool), 'pen');
    await p.press('[data-do="chair"]');
    await sleep(300);
    await p.at('chair');
    await p.key('Escape');
    await p.until('the book to shut', () => !folio.reader.isOpen);
    await sleep(1200);
    assert.equal(await p.eval(() => folio.front.lib.place), 'chair', 'you stay in the chair');
    await p.press('[data-do="again"]');
    await p.reading();
    await p.eval((n) => void (window.wasAt = n), was[1]);
    await p.until('the last leaves to fall over, to your place', () => folio.reader.s === window.wasAt, 4000);
    // leaving while it is being shut
    await p.eval(() => { const L = folio.front.lib; L.to('main'); setTimeout(() => L.read('table'), 200); });
    await sleep(700);
    await p.at('shelf');
    await p.until('the shelf to be there', () => folio.host.opacity === 1 && !folio.reader.isOpen);
  },

  async study(p) {
    await p.app('?library');
    await p.books('one.txt');
    await p.inside();
    await p.eval(() => folio.front.lib.read('table'));
    await p.at('shelf');
    await p.open();
    await p.key('ArrowRight');
    await sleep(1300);
    await p.pic('table');
    // a pen out of the cup
    const pen = await p.eval(() => { const L = folio.front.lib; const v = L.anchors.chair.clone().set(0, 0.04, 0).applyMatrix4(L.world.parts.get('pencil').matrix).project(L.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; });
    await p.click(...pen);
    await sleep(500);
    assert.equal(await p.eval(() => folio.reader.tool), 'pencil', 'the pencil was taken from the cup');
    await p.key('Escape');
    await p.press('[data-do="notebook"]');
    await p.until('the notebook', () => !document.querySelector('#nb').hidden);
    await sleep(700);
    await p.type('A note on this page');
    await p.until('it to be kept', () => folio.front.notes.state === 'saved' && folio.front.notes.pages.length === 1);
    await p.pic('notebook');
    await p.press('[data-nb="new"]');
    await p.type('ملاحظة ثانية');
    await sleep(900);
    assert.equal(await p.eval(() => folio.front.notes.pages.filter((x) => !x.gone).length), 2);
    await p.press('[data-nb="bin"]');
    assert.equal(await p.eval(() => folio.front.notes.pages.filter((x) => !x.gone).length), 1);
    await sleep(600); // (the offer has slid in, and holds still)
    await p.press('#toast button');
    await p.until('it to be undone', () => folio.front.notes.pages.filter((x) => !x.gone).length === 2, 3000);
    await p.press('[data-nb="shut"]');
    await sleep(1600);
    await p.press('[data-do="sticky"]');
    await p.until('the sticky note', () => !!document.querySelector('#sticky'), 6000);
    await p.type('Ask about this');
    await p.press('#sticky [data-ok]');
    await sleep(400);
    await p.pic('sticky');
    // moved by hand
    const spot = () => p.eval(() => { const L = folio.front.lib; const s = [...L.desk.sheets.values()][0]; const v = L.anchors.chair.clone().set(0, 0, 0).applyMatrix4(s.at).project(L.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; });
    const [x, y] = await spot();
    await p.drag(x, y, x - 30, y - 90);
    await sleep(500);
    const now = await spot();
    assert.ok(Math.hypot(now[0] - x, now[1] - y) > 40, `it moved: ${[x, y]} → ${now}`);
    // the tab is gone in the middle of a word
    await p.click(...now);
    await sleep(300);
    await p.type(' now');
    await p.app('?library', false);
    const kept = await p.eval(async () => { await folio.front.notes.load(); const n = folio.front.notes; return { pages: n.pages.map((q) => q.text).sort(), st: n.stickies.map((q) => [q.text, q.x !== null, q.book === folio.metas[0].id]) }; });
    assert.deepEqual(kept.pages, ['A note on this page', 'ملاحظة ثانية'].sort());
    assert.ok(kept.st.length === 1 && kept.st[0][0].includes('now') && kept.st[0][1] && kept.st[0][2], JSON.stringify(kept.st));
  },

  /** A sticky note from beside the book onto its page, written on there, turned away with the page, and back again. */
  async stick(p) {
    await p.app('?library');
    await p.books('one.txt');
    await p.inside();
    await p.eval(() => folio.front.lib.read('table'));
    await p.at('shelf');
    await p.open();
    for (const s of [1, 2]) {
      await p.key('ArrowRight');
      await p.eval((n) => void (window.next = n), s);
      await p.until('the page to turn', () => folio.reader.s === window.next && !folio.reader.flights.length);
    }
    await sleep(600);
    await p.press('[data-do="sticky"]');
    await p.until('the sticky note', () => !!document.querySelector('#sticky'), 6000);
    await p.type('Ask about this');
    await p.press('#sticky [data-ok]');
    await sleep(300);
    const note = () => p.eval(() => { const x = folio.front.notes.stickies[0]; return { on: x.on || null, page: x.page, x: x.x, text: x.text, stuck: [...folio.reader.ink.stuck.keys()], sheets: folio.front.lib.desk.sheets.size }; });
    const side = () => p.eval(() => { const L = folio.front.lib; const s = [...L.desk.sheets.values()][0]; const v = L.anchors.chair.clone().set(0, 0, 0).applyMatrix4(s.at).project(L.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; });
    const right = await p.eval(() => folio.reader.spreadPages().right);
    const from = await side();
    // carried over the book: a picture in your hand
    await p.move(...from);
    await p.down(...from);
    for (let i = 1; i <= 10; i++) await p.move(from[0] + ((900 - from[0]) * i) / 10, from[1] + ((330 - from[1]) * i) / 10, 1);
    await sleep(200);
    assert.equal(await p.eval(() => document.querySelectorAll('.in-hand').length), 1, 'it is in your hand');
    await p.pic('stick-hand');
    await p.up(900, 330);
    await sleep(500);
    let n = await note();
    assert.ok(n.on && n.page === right && n.stuck.includes(right) && n.sheets === 0, JSON.stringify(n));
    assert.equal(await p.eval(() => document.querySelectorAll('.in-hand').length), 0);
    await p.pic('stick-page');
    // a tap writes on it, and turns nothing
    const s = await p.eval(() => folio.reader.s);
    await p.click(900, 330);
    await p.until('it to be written on', () => !!document.querySelector('#sticky'), 3000);
    await p.type(', please');
    await p.pic('stick-write');
    await p.press('#sticky [data-ok]');
    assert.equal((await note()).text, 'Ask about this, please');
    assert.equal(await p.eval(() => folio.reader.s), s);
    // moved on the page
    const was = (await note()).on;
    await p.drag(900, 330, 960, 480);
    await sleep(300);
    n = await note();
    assert.ok(n.on && n.on.v > was.v + 0.1, `moved on the page: ${JSON.stringify([was, n.on])}`);
    // it goes with its page, and is there when that comes back; a pen writes beside it as ever
    await p.key('ArrowRight');
    await sleep(350);
    await p.pic('stick-turning');
    await p.until('the page to turn', () => !folio.reader.flights.length);
    assert.equal(await p.eval((x, y) => !!folio.front.lib.desk.stuckAt(x, y), 960, 480), false);
    await p.key('ArrowLeft');
    await p.until('the page to come back', () => folio.reader.s === window.next && !folio.reader.flights.length);
    await sleep(300);
    assert.equal(await p.eval((x, y) => !!folio.front.lib.desk.stuckAt(x, y), 960, 480), true);
    await p.eval(() => folio.reader.setTool('pen'));
    await p.drag(620, 300, 660, 420);
    assert.equal(await p.eval(() => folio.reader.ink.count()), 1);
    await p.eval(() => folio.reader.setTool(null));
    // kept
    await p.until('it to be kept', () => folio.front.notes.state === 'saved');
    await p.app('?library', false);
    await p.inside();
    await p.eval(() => folio.front.lib.read('table'));
    await p.at('shelf');
    await p.open();
    await p.until('the last leaves to fall', () => folio.reader.s === 2 && !folio.reader.flights.length);
    await sleep(500);
    n = await note();
    assert.ok(n.on && n.stuck.includes(right), 'there again after a restart');
    await p.pic('stick-again');
    // off the page, beside the book
    await p.drag(960, 480, 1300, 640);
    await sleep(500);
    n = await note();
    assert.ok(!n.on && n.x !== null && n.sheets === 1 && !n.stuck.length, JSON.stringify(n));
    await p.pic('stick-side');
    // with the button, there and back; removed, and undone
    await p.click(...(await side()));
    await p.until('it to be written on', () => !!document.querySelector('#sticky'), 3000);
    await p.press('#sticky [data-put]');
    await sleep(400);
    assert.ok((await note()).on, 'put on the page with the button');
    const at = await p.eval(() => { for (let y = 100; y < 700; y += 15) for (let x = 200; x < 1200; x += 15) if (folio.front.lib.desk.stuckAt(x, y)) return [x + 25, y + 25]; });
    await p.click(...at);
    await p.until('it to be written on', () => !!document.querySelector('#sticky'), 3000);
    await p.press('#sticky [data-x]');
    await sleep(700);
    assert.equal((await note()).stuck.length, 0);
    await p.press('#toast button');
    await sleep(400);
    assert.equal((await note()).stuck.length, 1, 'brought back onto its page');
  },

  /** The notebook without a book: from the main room, with no books at all; its pages are nobody's. */
  async alone(p) {
    await p.app('?library');
    await p.inside();
    await p.press('.plaque[data-go="write"]');
    await p.at('table');
    await p.until('the notebook', () => !document.querySelector('#nb').hidden, 8000);
    await sleep(900);
    await p.type('Only for me');
    await p.until('it to be kept', () => folio.front.notes.state === 'saved' && folio.front.notes.pages.length === 1);
    await p.pic('alone');
    assert.deepEqual(await p.eval(() => { const x = folio.front.notes.pages[0]; return [x.book, x.page, x.text]; }), [null, null, 'Only for me']);
    await p.press('[data-nb="shut"]');
    await sleep(1900);
    assert.equal(await p.eval(() => document.querySelector('#nb').hidden && !folio.front.lib.desk.lining.mesh.visible), true, 'it is shut');
    await p.press('[data-do="notebook"]');
    await p.until('the same page again', () => !document.querySelector('#nb').hidden && document.querySelector('#nb-text').value === 'Only for me', 8000);
    // beside a book it is the book's; your own pages are in the list
    await p.books('one.txt');
    await p.eval(() => folio.front.lib.read('table'));
    await p.at('shelf');
    await p.open();
    await p.press('[data-do="notebook"]');
    await p.until('the notebook', () => !document.querySelector('#nb').hidden, 8000);
    assert.equal(await p.eval(() => document.querySelector('#nb-text').value), '');
    await sleep(900);
    await p.pic('alone-beside');
    await p.type('About the book');
    assert.equal(await p.eval(() => folio.front.notes.pages.find((x) => x.text === 'About the book').book === folio.metas[0].id), true);
    await p.press('[data-nb="all"]');
    await sleep(500);
    await p.eval(() => [...document.querySelectorAll('.note-row')].find((b) => /Only for me/.test(b.textContent)).click());
    await sleep(500);
    assert.equal(await p.eval(() => document.querySelector('#nb-text').value), 'Only for me');
    // the book is shut: the notebook has the desk to itself; opened again: beside it
    await p.press('[data-nb="shut"]');
    await sleep(1700);
    await p.eval(() => folio.reader.close());
    await p.until('the book to shut', () => !folio.reader.isOpen && !folio.front.lib.flight);
    await sleep(500);
    await p.press('[data-do="notebook"]');
    await p.until('the notebook', () => !document.querySelector('#nb').hidden && folio.host.opacity === 0, 8000);
    assert.equal(await p.eval(() => document.querySelector('#nb-text').value), 'About the book');
    await sleep(900);
    await p.pic('alone-rest');
    await p.press('[data-do="again"]');
    await p.reading();
    await sleep(900);
    assert.equal(await p.eval(() => folio.host.opacity), 1);
    await p.pic('alone-again');
    await p.press('[data-nb="shut"]');
    await sleep(1700);
    await p.eval(() => folio.front.lib.to('main'));
    await p.at('main');
    assert.equal(await p.eval(() => folio.host.opacity), 0);
  },

  async sound(p) {
    await p.app('?library');
    await p.books('one.txt');
    await p.inside();
    await p.eval(() => folio.front.lib.to('listen'));
    await p.at('listen');
    await p.until('the player', () => document.querySelector('#listening')?.getClientRects().length > 0, 6000);
    await p.files('#sound-input', ['long.wav', 'short.wav', 'broken.mp3'].map(p.file));
    await p.until('the recordings', () => folio.front.player.tracks.length === 2, 9000);
    await sleep(400);
    assert.match(await p.eval(() => document.querySelector('#toast').textContent), /broken\.mp3/);
    await p.eval(() => { const q = folio.front.player; window.first = q; q.put(q.tracks.find((t) => t.duration > 30)); q.setVolume(0.35); });
    await p.until('it to play', () => folio.front.player.playing && folio.front.player.time > 0.4, 20000);
    await sleep(500);
    await p.pic('listen');
    const on = async (where) => {
      const s = await p.eval(() => [folio.front.player === window.first, folio.front.player.playing, folio.front.player.time, folio.front.player.volume]);
      assert.ok(s[0] && s[1] && s[3] === 0.35, `${where}: ${s}`);
      assert.ok(s[2] > (on.t || 0), `${where}: it goes on (${on.t} → ${s[2]})`);
      on.t = s[2];
    };
    await p.eval(() => folio.front.lib.read('chair'));
    await p.at('shelf');
    await on('at the shelf');
    await p.open();
    await on('reading');
    await p.eval(() => folio.front.lib.move('table'));
    await p.at('table');
    await on('at the table');
    await p.eval(() => folio.front.toClassic());
    await sleep(500);
    await on('Classic Folio');
    await p.eval(() => folio.front.toLibrary().then(() => 1));
    await on('back');
    await p.press('#mini [data-p="play"]');
    await sleep(400);
    const t = await p.eval(() => folio.front.player.time);
    await p.app('?library', false);
    await p.until('the player', () => !!folio.front.player?.track, 9000);
    const s = await p.eval(() => [folio.front.player.playing, folio.front.player.time, folio.front.player.volume]);
    assert.ok(!s[0] && Math.abs(s[1] - t) < 1 && s[2] === 0.35, `after a restart: ${s}, was at ${t}`);
  },

  /** The room as you like it: every hour, view and weather can be had, changes the picture, and is kept. */
  async mood(p) {
    await p.app('?library');
    await p.inside();
    const seen = () => p.eval(() => {
      const { lib } = folio.front;
      return new Promise((ok) => {
        lib.dirty = 2;
        folio.invalidate();
        setTimeout(() => {
          const c = Object.assign(document.createElement('canvas'), { width: 40, height: 25 });
          const x = c.getContext('2d');
          lib.world.renderer.render(lib.world.scene, lib.camera);
          x.drawImage(lib.world.renderer.domElement, 0, 0, 40, 25);
          const d = x.getImageData(0, 0, 40, 25).data;
          let s = 0;
          for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
          ok(s / (d.length / 4) / 3);
        }, 60);
      });
    });
    await p.press('[data-do="mood"]');
    await p.until('the choices', () => !!document.querySelector('.mood [data-v="night"]'), 3000);
    const light = {};
    for (const t of ['noon', 'dusk', 'night']) {
      await p.eval((v) => document.querySelector(`.mood [data-k="time"] [data-v="${v}"]`).click(), t);
      await p.until(`${t} to have come`, () => !folio.front.lib.world.from, 6000);
      light[t] = await seen();
    }
    assert.ok(light.noon > light.night * 1.2, `midday is lighter than night: ${JSON.stringify(light)}`);
    for (const [k, v] of [['view', 'courtyard'], ['view', 'mountains'], ['view', 'sea'], ['view', 'desert'], ['weather', 'snow'], ['weather', 'rain'], ['lamps', 'off'], ['lamps', 'full'], ['glow', 'candle'], ['walls', 'sage'], ['wood', 'oak']]) {
      await p.eval((a, b) => document.querySelector(`.mood [data-k="${a}"] [data-v="${b}"]`).click(), k, v);
      await sleep(60);
      assert.equal(await p.eval((a, b) => document.querySelector(`.mood [data-k="${a}"] [data-v="${b}"]`).getAttribute('aria-checked'), k, v), 'true');
    }
    await p.until('it to have come', () => !folio.front.lib.world.from, 6000);
    assert.ok(await p.eval(() => folio.front.lib.world.weather.moving), 'it rains');
    await p.app('?library', false);
    await p.inside();
    assert.deepEqual(await p.eval(() => { const c = folio.front.lib.choice; return [c.time, c.view, c.weather, c.walls]; }), ['night', 'desert', 'rain', 'sage']);
    await p.eval(() => { folio.front.lib.setMood({ ...folio.front.lib.choice, time: 'dusk', view: 'courtyard', weather: 'clear', walls: 'cream', wood: 'walnut', lamps: 'auto', glow: 'warm' }); });
    await p.until('dusk', () => !folio.front.lib.world.from, 6000);
    await sleep(300);
    await p.pic('dusk');
    await p.press('[data-do="mood"]');
    await p.eval(() => { document.querySelector('.mood [data-v="night"]').click(); });
    await p.until('night', () => !folio.front.lib.world.from, 6000);
    await sleep(300);
    await p.pic('night');
  },

  /** Writing by hand in the notebook: drawn, undone, rubbed out, and there again after a restart; typing beside it. */
  async pen(p) {
    await p.app('?library');
    await p.books('one.txt');
    await p.inside();
    await p.eval(() => folio.front.lib.read('table'));
    await p.at('shelf');
    await p.open();
    await p.press('[data-do="notebook"]');
    await p.until('the notebook', () => !document.querySelector('#nb').hidden, 8000);
    await sleep(500);
    await p.press('[data-pen="pen"]');
    const [x, y, w, h] = await p.eval(() => { const r = document.querySelector('.sheet-of').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    const line = async (f) => {
      const at = (t) => { const [u, v] = f(t); return [x + w * u, y + h * v]; };
      await p.down(...at(0));
      for (let i = 1; i <= 24; i++) await p.move(...at(i / 24), 1);
      await p.up(...at(1));
    };
    const ink = () => p.eval(() => folio.front.notes.pages.filter((q) => !q.gone).map((q) => (q.ink || []).map((s) => s.tool).join()).join('|'));
    await line((t) => [0.12 + 0.7 * t, 0.2 + 0.04 * Math.sin(t * 18)]);
    await p.press('[data-dye="2"]');
    await line((t) => [0.25 + 0.12 * Math.cos(t * 6.3), 0.5 + 0.08 * Math.sin(t * 6.3)]);
    await p.press('[data-pen="pencil"]');
    await line((t) => [0.5 + 0.35 * t, 0.45 + 0.1 * t]);
    assert.equal(await ink(), 'pen,pen,pencil');
    await p.press('[data-pen="undo"]');
    assert.equal(await ink(), 'pen,pen');
    await p.press('[data-pen="redo"]');
    assert.equal(await ink(), 'pen,pen,pencil');
    await p.press('[data-pen="rubber"]');
    await line((t) => [0.7, 0.4 + 0.2 * t]);
    assert.equal(await ink(), 'pen,pen', 'the pencil line is rubbed out');
    await p.press('[data-pen="type"]');
    await p.eval(() => document.querySelector('#nb-text').focus());
    await p.type('Typed beside it');
    await p.pic('pen');
    await p.until('it to be kept', () => folio.front.notes.state === 'saved', 6000);
    await p.app('?library', false);
    await p.eval(() => folio.front.notes.load().then(() => 1));
    assert.equal(await ink(), 'pen,pen');
    assert.equal(await p.eval(() => folio.front.notes.pages[0].text), 'Typed beside it');
  },

  async arabic(p) {
    await p.app('?library');
    await p.books('arabic.txt');
    await p.inside();
    await p.eval(() => folio.front.lib.read('chair'));
    await p.at('shelf');
    await p.open();
    assert.equal(await p.eval(() => !!folio.reader.meta.rtl), true);
    const s = await p.eval(() => folio.reader.s);
    await p.key('ArrowLeft'); // (onwards, in a book read from the right)
    await sleep(1400);
    assert.notEqual(await p.eval(() => folio.reader.s), s);
    await p.key('ArrowLeft');
    await sleep(1500);
    await p.pic('arabic');
    await p.key('Escape');
    await p.until('the book to shut', () => !folio.reader.isOpen);
    await sleep(1300);
    await p.pic('arabic-shut');
  },

  async trouble(p) {
    await p.app('?library');
    await p.books('one.txt', 'two.txt');
    await p.inside();
    await p.eval(() => { const L = folio.front.lib; ['listen', 'main', 'shelf', 'main', 'listen', 'shelf'].forEach((w, i) => setTimeout(() => L.to(w), i * 150)); });
    await sleep(1100);
    await p.at('shelf');
    await p.eval(() => folio.front.lib.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
    await p.until('Classic Folio', () => !folio.host && !document.querySelector('#room'), 5000);
    await p.open();
    await p.eval(() => { folio.reader.close(); });
    await p.until('the book to shut', () => !folio.reader.isOpen);
    await p.press('#library-btn');
    await p.until('the 3D library again', () => !!folio.host, 25000);
    // no 3D to be had at all
    await p.app('?library', false, () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { return this.id === 'room' && /webgl/.test(k) ? null : g.call(this, k, o); }; });
    await p.until('word of it', () => /Classic Folio/.test(document.querySelector('#front .said')?.textContent || ''), 25000);
    p.expected = /WebGL|library/;
    await p.press('[data-a="classic"]');
    await sleep(800);
    await p.open();
  },
};

// ------------------------------------------------------------------ to walk with
async function walk(name) {
  const dir = mkdtempSync(join(tmpdir(), 'folio-journey-'));
  const file = (f) => join(dir, f);
  for (const [f, b] of [['one.txt', text(1)], ['two.txt', text(2)], ['arabic.txt', arabic], ['long.wav', wav(90, 220)], ['short.wav', wav(3, 330)], ['broken.mp3', 'no sound']]) writeFileSync(file(f), b);
  const { url, server } = await serve();
  const p = await launch({ width: 1440, height: 900, scale: 1 });
  const base = p.until;
  p.file = file;
  p.until = (what, fn, ms = 12000) => base(what, fn, ms);
  p.app = async (q, fresh = true, first = null) => {
    await p.goto(url + (q ? `${q}&dev` : '?dev'));
    if (first) await p.eval(first);
    await p.until('the app', () => !!(window.folio && folio.front && folio.reader), 15000);
    if (!fresh) await sleep(500);
  };
  p.books = async (...names) => {
    await p.files('#file-input', names.map(file));
    await base('the books', (n) => folio.metas.length >= n && !folio.importing, 30000, names.length).catch(() => p.until('the books', () => folio.metas.length > 0 && !folio.importing));
    await sleep(500);
  };
  p.inside = async () => {
    await p.until('the room', () => !!folio.front.lib?.host, 25000);
    await p.eval(() => { localStorage.setItem('folio.door', '0'); folio.front.enter(); });
    await p.at('main');
  };
  p.at = async (place, ms = 9000) => {
    await p.eval((w) => void (window.wanted = w), place);
    await p.until(place, () => folio.front.lib.place === window.wanted && !folio.front.lib.flight, ms);
  };
  p.reading = () => p.until('the book to lie open', () => folio.reader.phase === 'reading' && !folio.front.lib?.flight, 15000).then(() => sleep(400));
  p.open = async () => {
    await p.eval(() => { folio.openSelected(); });
    await p.reading();
  };
  p.pic = async (n) => {
    if (process.env.SHOTS) await p.shot(join(process.env.SHOTS, `${n}.png`));
  };
  try {
    await J[name](p);
    const bad = p.log.filter((l) => /^(error|exception)/i.test(l) && !(p.expected && p.expected.test(l)));
    assert.deepEqual(bad, [], 'no errors in the console');
    console.log(`ok    ${name}`);
  } catch (e) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}: ${e.stack.split('\n').slice(0, 6).join('\n      ')}\n      ${p.log.slice(-4).join('\n      ')}`);
  } finally {
    await Promise.race([p.close(), sleep(4000)]);
    server.close();
    rmSync(dir, { recursive: true, force: true });
    process.exit();
  }
}

if (process.argv[2] === '--one') {
  setTimeout(() => { console.log(`FAIL  ${process.argv[3]}: still not through after 100 s`); process.exit(1); }, 100000).unref();
  await walk(process.argv[3]);
} else {
  if (process.env.SHOTS) mkdirSync(process.env.SHOTS, { recursive: true });
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(J);
  let bad = 0;
  const line = async () => {
    for (let n; (n = names.shift()); ) await new Promise((ok) => spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', n], { stdio: 'inherit' }).on('exit', (c) => (c && bad++, ok())));
  };
  await Promise.all([line(), line(), line()]);
  console.log(bad ? `${bad} failed` : 'all well');
  process.exitCode = bad ? 1 : 0;
}
