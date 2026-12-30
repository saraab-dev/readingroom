// Listening: the controls by the speaker, the small ones that stay in sight wherever you are while something is on, and
// the list of your recordings. The player itself is js/audio.js.
import { KINDS, Player, RATES } from './audio.js';
import { ICON } from './icons.js';
import { esc, fill, typing } from './ui-common.js';

export const clock = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};
const said = (s) => {
  s = Math.floor(s || 0);
  return [[Math.floor(s / 3600), 'hours'], [Math.floor(s / 60) % 60, 'minutes'], [s % 60, 'seconds']].filter(([n]) => n).map(([n, w]) => `${n} ${n === 1 ? w.slice(0, -1) : w}`).join(' ') || '0 seconds';
};
const kindName = (k) => `<span${k.lang ? ` lang="${k.lang}" dir="rtl"` : ''}>${k.name}</span>`;
const btn = (k, icon, name) => `<button type="button" class="ib" data-p="${k}" aria-label="${name}" title="${name}">${ICON[icon]}</button>`;
const text = (el, v) => el && el.textContent !== v && (el.textContent = v);

export class Listen {
  constructor(front) {
    this.front = front;
    this.app = front.app;
    const p = (this.player = new Player());
    // by the speaker
    const card = (this.card = document.createElement('section'));
    card.id = 'listening';
    card.className = 'sheet';
    card.setAttribute('aria-label', 'Listening');
    card.innerHTML = `<div class="now"><h2 dir="auto"></h2><p class="by" dir="auto"></p><p class="bad" role="alert" hidden></p></div>
      <div class="seek"><input type="range" data-p="seek" min="0" max="1" step="1" value="0" aria-label="Position"><div><time class="at"></time><time class="left"></time></div></div>
      <div class="keys">${btn('prev', 'before', 'The one before')}<button type="button" class="ib" data-p="back" aria-label="Back 15 seconds" title="Back 15 seconds">−15</button><button type="button" class="ib big" data-p="play"></button><button type="button" class="ib" data-p="on" aria-label="Forward 15 seconds" title="Forward 15 seconds">+15</button>${btn('next', 'after', 'The next one')}</div>
      <div class="more">${btn('stop', 'stop', 'Stop')}<label class="vol">${ICON.volume}<input type="range" data-p="volume" min="0" max="1" step="0.01" aria-label="Volume"></label><button type="button" class="ib" data-p="rate"></button><button type="button" class="ib" data-p="repeat">${ICON.repeat}<sup></sup></button></div>
      <button type="button" class="way" data-p="list">${ICON.index}<span>Recordings</span></button>`;
    // wherever you are
    const mini = (this.mini = document.createElement('section'));
    mini.id = 'mini';
    mini.setAttribute('aria-label', 'Playing');
    mini.hidden = true;
    mini.innerHTML = `<button type="button" class="ib" data-p="play"></button><button type="button" class="what" data-p="show" dir="auto"><b></b><time></time></button>${btn('stop', 'stop', 'Stop')}<i></i>`;
    document.body.append(card, mini);
    for (const el of [card, mini]) el.addEventListener('click', (e) => this.press(e.target.closest('[data-p]')?.dataset.p));
    this.seek = card.querySelector('[data-p="seek"]');
    this.vol = card.querySelector('[data-p="volume"]');
    this.seek.addEventListener('input', () => {
      this.sliding = true;
      fill(this.seek);
      text(card.querySelector('.at'), clock(+this.seek.value));
    });
    this.seek.addEventListener('change', () => {
      this.sliding = false;
      p.seek(+this.seek.value);
    });
    this.vol.addEventListener('input', () => p.setVolume(+this.vol.value));
    for (const r of [this.seek, this.vol]) r.addEventListener('keydown', (e) => e.key !== 'Escape' && e.stopPropagation());
    p.addEventListener('change', () => this.show());
    p.addEventListener('time', () => this.time());
    p.addEventListener('problem', (e) => this.app.ui.toast(e.detail, 6000));
    const input = (this.input = document.createElement('input'));
    input.type = 'file';
    input.id = 'sound-input';
    input.multiple = true;
    input.hidden = true;
    input.accept = ['audio/*', ...p.formats.map(([e]) => '.' + e)].join();
    input.addEventListener('change', () => {
      const files = [...input.files];
      input.value = '';
      if (files.length) this.take(files);
    });
    document.body.append(input);
    this.show();
  }

  press(k) {
    const p = this.player;
    ({
      play: () => (p.track || p.tracks.length ? p.toggle() : this.list()),
      stop: () => p.stop(),
      prev: () => p.prev(),
      next: () => p.next(),
      back: () => p.skip(-15),
      on: () => p.skip(15),
      rate: () => p.setRate(RATES[(RATES.indexOf(p.rate) + 1) % RATES.length]),
      repeat: () => p.setRepeat({ off: 'all', all: 'one', one: 'off' }[p.repeat]),
      list: () => this.list(),
      show: () => {
        const { lib } = this.front;
        if (lib && this.app.host && !this.app.reader.isOpen && lib.place !== 'listen') lib.to('listen');
        else this.list();
      },
    })[k]?.();
  }
  toggle() {
    this.press('play');
  }

  // ---------------------------------------------------------------- what is on
  show() {
    const p = this.player;
    const { card, mini } = this;
    const m = p.track;
    const on = p.wanted || p.playing;
    for (const el of [card, mini]) {
      const b = el.querySelector('[data-p="play"]');
      if (b.dataset.on === String(on)) continue;
      b.dataset.on = on;
      b.innerHTML = ICON[on ? 'pause' : 'play'];
      b.setAttribute('aria-label', on ? 'Pause' : 'Play');
      b.title = on ? 'Pause' : 'Play';
    }
    text(card.querySelector('h2'), m ? m.title : p.tracks.length ? 'Choose a recording' : 'No recordings yet');
    const kind = m && KINDS.find((k) => k.key === m.kind);
    text(card.querySelector('.by'), m ? [m.by, m.series || kind?.name].filter(Boolean).join(' · ') : 'Recitations, lessons and lectures you add stay on this device');
    const bad = card.querySelector('.bad');
    bad.hidden = !p.problem;
    text(bad, p.problem || '');
    for (const k of ['prev', 'next', 'back', 'on', 'stop']) card.querySelector(`[data-p="${k}"]`).disabled = !m;
    this.seek.disabled = !m;
    text(card.querySelector('[data-p="list"] span'), p.tracks.length ? 'Recordings' : 'Add recordings');
    const rate = card.querySelector('[data-p="rate"]');
    text(rate, `${p.rate}×`);
    rate.setAttribute('aria-label', `Speed: ${p.rate} times`);
    const rep = card.querySelector('[data-p="repeat"]');
    rep.setAttribute('aria-pressed', String(p.repeat !== 'off'));
    rep.setAttribute('aria-label', { off: 'Repeat: off', all: 'Repeat: all of this kind', one: 'Repeat: this one' }[p.repeat]);
    rep.title = rep.getAttribute('aria-label');
    text(rep.querySelector('sup'), p.repeat === 'one' ? '1' : '');
    if (document.activeElement !== this.vol || !this.vol.matches(':active')) this.vol.value = p.volume;
    fill(this.vol);
    mini.hidden = !(m && p.active);
    document.body.toggleAttribute('data-sound', !mini.hidden);
    text(mini.querySelector('b'), m ? m.title : '');
    this.rows();
    this.time();
  }

  time() {
    const p = this.player;
    const d = p.duration;
    const t = p.time;
    if (!this.sliding) {
      this.seek.max = Math.max(1, Math.floor(d));
      this.seek.value = t;
      this.seek.setAttribute('aria-valuetext', `${said(t)} of ${said(d)}`);
      fill(this.seek);
      text(this.card.querySelector('.at'), clock(t));
    }
    text(this.card.querySelector('.left'), p.track ? `−${clock(d - t)}` : '');
    text(this.mini.querySelector('time'), `${clock(t)} / ${clock(d)}`);
    this.mini.querySelector('i').style.width = `${d ? (100 * t) / d : 0}%`;
  }

  // ---------------------------------------------------------------- the recordings
  async take(files, kind = this.kind || 'other') {
    const { ui } = this.app;
    const res = await this.player.add(files, kind, (i, n, name) => ui.toast(name, 60000, (i + 0.5) / n));
    const say = [];
    if (res.added.length) say.push(`${res.added.length} added`);
    if (res.known.length) say.push(`${res.known.length} already here`);
    for (const f of res.failed.slice(0, 3)) say.push(`${f.name}: ${f.why}`);
    if (res.failed.length > 3) say.push(`and ${res.failed.length - 3} more`);
    const msg = say.join('. ') || 'Nothing new';
    ui.toast(msg[0].toUpperCase() + msg.slice(1), res.failed.length ? 9000 : 2600);
    if (this.app.ui.panelMode === 'sound') this.list();
    return res;
  }

  list() {
    const { ui } = this.app;
    const p = this.player;
    this.kind ||= p.track?.kind || 'quran';
    const names = p.formats.map(([, n]) => n);
    const body = ui.openPanel(
      'sound',
      'Recordings',
      `<section><div class="kinds-row" role="radiogroup" aria-label="Kind">${KINDS.map((k) => `<button type="button" role="radio" data-kind="${k.key}" aria-checked="${k.key === this.kind}"${k.say ? ` title="${k.say}"` : ''}>${kindName(k)}</button>`).join('')}</div></section>
       <section><button type="button" class="btn main wide" data-add>${ICON.plus}Add recordings</button><p class="quiet">${names.slice(0, -1).join(', ')} and ${names.at(-1)}. They stay on this device.</p></section>
       <section id="tracks"></section>`,
    );
    body.querySelector('.kinds-row').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b) return;
      this.kind = b.dataset.kind;
      body.querySelectorAll('[data-kind]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      this.editing = null;
      this.rows(true);
    });
    body.querySelector('[data-add]').addEventListener('click', () => this.input.click());
    body.querySelector('#tracks').addEventListener('click', (e) => this.row(e));
    this.rows(true);
  }

  rows(anew = false) {
    const box = document.getElementById('tracks');
    if (!box || this.app.ui.panelMode !== 'sound') return;
    const p = this.player;
    const list = p.tracks.filter((m) => m.kind === this.kind);
    const sign = JSON.stringify([this.kind, this.editing, list.map((m) => [m.id, m.title, m.by, m.series])]);
    if (anew || box.dataset.sign !== sign) {
      box.dataset.sign = sign;
      let series = null;
      box.innerHTML = list.length
        ? `<ul class="tracks">${list
            .map((m) => {
              const head = m.series && m.series !== series ? `<li class="series" dir="auto">${esc(m.series)}</li>` : '';
              series = m.series;
              if (m.id === this.editing)
                return `${head}<li class="edit" data-id="${m.id}"><div class="card"><input data-f="title" value="${esc(m.title)}" aria-label="Title" dir="auto"><input data-f="by" value="${esc(m.by)}" placeholder="Reciter or speaker" aria-label="Reciter or speaker" dir="auto"><input data-f="series" value="${esc(m.series)}" placeholder="Series" aria-label="Series" dir="auto"><select data-f="kind" aria-label="Kind">${KINDS.map((k) => `<option value="${k.key}"${k.key === m.kind ? ' selected' : ''}>${k.name}</option>`).join('')}</select></div><div class="line"><button type="button" class="btn red" data-del>Remove</button><button type="button" class="btn main" data-done>Done</button></div></li>`;
              return `${head}<li data-id="${m.id}"><button type="button" class="track"><i></i><span dir="auto"><b>${esc(m.title)}</b><small></small></span></button><button type="button" class="ib" data-edit aria-label="Edit ${esc(m.title)}" title="Edit">${ICON.info}</button></li>`;
            })
            .join('')}</ul>`
        : '<p class="quiet none">Nothing here yet</p>';
      box.querySelectorAll('input').forEach((f) => typing(f, () => this.done()));
    }
    for (const li of box.querySelectorAll('li[data-id]')) {
      const m = list.find((x) => x.id === li.dataset.id);
      const here = m === p.track;
      li.toggleAttribute('data-here', here);
      const i = li.querySelector('i');
      if (!i) continue;
      const icon = here && (p.wanted || p.playing) ? 'pause' : 'play';
      if (i.dataset.i !== icon) i.innerHTML = ICON[(i.dataset.i = icon)];
      const at = here ? p.time : m.position;
      text(li.querySelector('small'), [m.by, at > 5 ? `${clock(at)} of ${clock(m.duration)}` : clock(m.duration)].filter(Boolean).join(' · '));
    }
  }

  row(e) {
    const p = this.player;
    const li = e.target.closest('li[data-id]');
    const b = e.target.closest('button');
    const m = li && p.tracks.find((x) => x.id === li.dataset.id);
    if (!m || !b) return;
    if ('edit' in b.dataset) {
      this.done();
      this.editing = m.id;
      this.rows(true);
    } else if ('done' in b.dataset) this.done();
    else if ('del' in b.dataset) {
      // (it takes a second press: a recording can't be brought back)
      if (!b.dataset.sure) {
        b.dataset.sure = 1;
        b.textContent = 'Remove for good';
        return;
      }
      this.editing = null;
      p.remove(m).catch(() => this.app.ui.toast('It could not be removed', 4000));
    } else if (m === p.track) p.toggle();
    else p.put(m);
  }
  done() {
    const li = document.querySelector('#tracks .edit');
    this.editing = null;
    const m = li && this.player.tracks.find((x) => x.id === li.dataset.id);
    if (!m) return;
    const patch = Object.fromEntries([...li.querySelectorAll('[data-f]')].map((f) => [f.dataset.f, f.value.trim()]));
    patch.title ||= m.title;
    this.player.edit(m, patch).catch(() => this.app.ui.toast('It could not be saved', 4000));
    this.rows(true);
  }
}
