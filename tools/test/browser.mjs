// Drives a Chrome of its own (a throwaway profile, no window) over its debugging protocol; nothing to install.
// CHROME: the browser to use, if it isn't found by itself.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FOUND = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => p && existsSync(p));

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function launch({ width = 1440, height = 810, scale = 1, args = [] } = {}) {
  if (!FOUND) throw new Error('No Chrome found: set CHROME to its path');
  const dir = mkdtempSync(join(tmpdir(), 'folio-test-'));
  const proc = spawn(FOUND, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--use-angle=metal', '--autoplay-policy=user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', `--window-size=${width},${height}`, ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  process.once('exit', () => proc.kill('SIGKILL')); // (a test cut short leaves no browser running)
  const ws = await new Promise((ok, no) => {
    let s = '';
    proc.stderr.on('data', (d) => {
      s += d;
      const m = /DevTools listening on (\S+)/.exec(s);
      if (m) ok(m[1]);
    });
    proc.on('exit', () => no(new Error('Chrome ended: ' + s.slice(-600))));
  });
  const base = ws.replace('ws://', 'http://').replace(/\/devtools.*/, '');
  const pages = await (await fetch(base + '/json')).json();
  const sock = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok) => (sock.onopen = ok));
  let id = 0;
  const waits = new Map();
  const log = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = waits.get(m.id);
      waits.delete(m.id);
      m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) log.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 900)}`);
    else if (m.method === 'Runtime.exceptionThrown') log.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  };
  const send = (method, params = {}) => new Promise((ok, no) => {
    waits.set(++id, { ok, no });
    sock.send(JSON.stringify({ id, method, params }));
  });
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('DOM.enable')]);
  const size = (w, h, dpr = scale, touch = false) => Promise.all([
    send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: touch }),
    send('Emulation.setTouchEmulationEnabled', { enabled: touch }),
  ]);
  await size(width, height);
  const page = {
    send, log, size,
    goto: async (url) => {
      await send('Page.navigate', { url });
      await sleep(300);
    },
    eval: async (fn, ...a) => {
      const expression = typeof fn === 'string' ? fn : `(${fn})(${a.map((x) => JSON.stringify(x)).join(',')})`;
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    until: async (what, fn, ms = 20000, ...a) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
        const v = await page.eval(fn, ...a).catch(() => false);
        if (v) return v;
      }
      throw new Error(`Waited ${ms} ms for ${what}\n${log.slice(-6).join('\n')}`);
    },
    shot: async (file) => {
      const { data } = await send('Page.captureScreenshot', { format: /jpe?g$/.test(file) ? 'jpeg' : 'png', ...(/jpe?g$/.test(file) && { quality: 88 }) });
      writeFileSync(file, Buffer.from(data, 'base64'));
    },
    move: (x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons, button: buttons ? 'left' : 'none' }),
    down: (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }),
    up: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }),
    click: async (x, y) => {
      await page.move(x, y);
      await page.down(x, y);
      await page.up(x, y);
    },
    drag: async (x0, y0, x1, y1, steps = 12) => {
      await page.move(x0, y0);
      await page.down(x0, y0);
      for (let i = 1; i <= steps; i++) {
        await page.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, 1);
        await sleep(12);
      }
      await page.up(x1, y1);
    },
    /** Press a control on the page, where it is on screen. */
    press: async (sel) => {
      const p = await page.eval((s) => {
        const el = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      }, sel);
      if (!p) throw new Error(`Nothing on screen matches ${sel}`);
      // as a person does: the hand comes near, tools that had faded come back, then it is pressed
      await page.move(...p);
      for (let i = 0; i < 12 && !(await page.eval((x, y, q) => !!document.elementFromPoint(x, y)?.closest(q), ...p, sel)); i++) await sleep(80);
      await page.click(...p);
    },
    key: async (key, mods = 0) => {
      const code = { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowRight: 39, ' ': 32 }[key] || key.toUpperCase().charCodeAt(0);
      const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, text, modifiers: mods });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers: mods });
    },
    type: (text) => send('Input.insertText', { text }),
    files: async (sel, files) => {
      const { root } = await send('DOM.getDocument');
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      await send('DOM.setFileInputFiles', { nodeId, files });
    },
    close: async () => {
      const gone = new Promise((ok) => proc.on('exit', ok));
      sock.close();
      proc.kill();
      await Promise.race([gone, sleep(3000)]);
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
  return page;
}
