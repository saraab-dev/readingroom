// The room as you like it: the time of day, what lies outside the window, the weather, the lamps, walls and wood. What is
// chosen is kept as one small record (folio.mood); `moodOf` turns it into numbers for the renderer (world.js: setMood).
// The light itself was worked out once (tools/bake.mjs), the day's and the lamps' apart: here each is given its strength.

export const CHOICES = {
  time: { name: 'Time of day', of: [['clock', 'As it is now'], ['dawn', 'Dawn'], ['morning', 'Morning'], ['noon', 'Midday'], ['golden', 'Golden hour'], ['dusk', 'Dusk'], ['night', 'Night']] },
  view: { name: 'Outside the window', of: [['garden', 'Garden'], ['courtyard', 'Courtyard'], ['mountains', 'Mountains'], ['sea', 'Sea'], ['desert', 'Desert']] },
  weather: { name: 'Weather', of: [['clear', 'Clear'], ['cloudy', 'Cloudy'], ['rain', 'Rain'], ['snow', 'Snow']] },
  lamps: { name: 'Lamps', of: [['auto', 'By the hour'], ['off', 'Off'], ['low', 'Low'], ['full', 'Bright']] },
  glow: { name: 'Lamplight', of: [['candle', 'Candle'], ['warm', 'Warm'], ['white', 'Soft white']] },
  walls: { name: 'Walls', of: [['cream', 'Cream', '#e6d3ae'], ['sage', 'Sage', '#a9b58c'], ['rose', 'Rose clay', '#cf9a7f'], ['blue', 'Dusk blue', '#7f93a8']] },
  wood: { name: 'Wood', of: [['walnut', 'Walnut', '#6b3a1e'], ['oak', 'Oak', '#a8783f'], ['dark', 'Dark', '#35211a']] },
};
export const USUAL = { time: 'golden', view: 'garden', weather: 'clear', lamps: 'auto', glow: 'warm', walls: 'cream', wood: 'walnut' };

/**
 * day: the baked daylight times this; sun: its own light, from: which way it stands; lamp: how far up the lamps are of
 * themselves; air: how bright and what colour it is outside; expo: the camera's; page: [how bright a page is, how warm]
 */
const TIMES = {
  dawn: { day: [0.5, 0.5, 0.72], sun: [6.4, 3.6, 2.3], from: [-0.42, 0.3, -0.86], lamp: 0.8, air: [1.7, 1.45, 1.6], expo: 0.56, page: [0.93, 0.13] },
  morning: { day: [0.92, 1.1, 1.5], sun: [12, 10.4, 7.6], from: [-0.4, 0.55, -0.74], lamp: 0.35, air: [3.3, 3.5, 3.7], expo: 0.48, page: [0.985, 0.05] },
  noon: { day: [1.12, 1.4, 1.98], sun: [15, 14, 11.8], from: [0.06, 0.86, -0.5], lamp: 0.12, air: [3.9, 4.1, 4.3], expo: 0.45, page: [1, 0] },
  golden: { day: [1, 1, 1], sun: [13, 9.4, 5.5], from: [0.2, 0.62, -0.86], lamp: 1, air: [3.5, 3.5, 3.5], expo: 0.5, page: [0.965, 0.16] },
  dusk: { day: [0.27, 0.23, 0.36], sun: [3.4, 1.15, 0.5], from: [0.4, 0.2, -0.9], lamp: 1.12, air: [1.15, 0.95, 1.1], expo: 0.6, page: [0.9, 0.24] },
  night: { day: [0.022, 0.036, 0.075], sun: [0.2, 0.28, 0.46], from: [-0.24, 0.66, -0.72], lamp: 1.15, air: [0.5, 0.55, 0.7], expo: 0.66, page: [0.86, 0.3] },
};
// (a painted view has the hour's light in it already; the garden's picture has not)
const PAINTED = { dawn: 1.3, morning: 0.85, noon: 0.88, golden: 0.95, dusk: 1.6, night: 1.35 };
const LAMPS = { off: 0, low: 0.42, full: 1.35 };
const GLOW = { candle: [0.8, 0.62, 0.42], warm: [1, 1, 1], white: [0.92, 1.24, 1.95] };
const WALLS = { cream: [1, 1, 1], sage: [0.63, 0.82, 0.62], rose: [0.98, 0.7, 0.6], blue: [0.42, 0.58, 0.84] };
const WOODS = { walnut: [1, 1, 1], oak: [1.75, 1.85, 1.75], dark: [0.42, 0.4, 0.46] };

export function hourNow(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  return h < 5 ? 'night' : h < 7.5 ? 'dawn' : h < 11 ? 'morning' : h < 15.5 ? 'noon' : h < 18.5 ? 'golden' : h < 20.5 ? 'dusk' : 'night';
}

/** What was kept, or what of it still means something. */
export function readMood(text) {
  const out = { ...USUAL };
  try {
    const was = JSON.parse(text || '{}');
    for (const [k, { of }] of Object.entries(CHOICES)) if (of.some(([id]) => id === was[k])) out[k] = was[k];
  } catch { /* the usual, then */ }
  return out;
}

export function moodOf(c) {
  const time = c.time === 'clock' ? hourNow() : c.time;
  const T = TIMES[time];
  const wet = c.weather === 'rain' || c.weather === 'snow';
  const grey = c.weather !== 'clear';
  const white = c.weather === 'snow' ? 1.3 : 1; // (snow lights a room from below)
  const day = T.day.map((v, i) => v * (grey ? [0.42, 0.52, 0.72][i] * white * (wet && white === 1 ? 0.82 : 1) : 1));
  const sun = T.sun.map((v) => v * (grey ? 0 : 1));
  const up = c.lamps === 'auto' ? Math.max(T.lamp, grey ? 0.75 : 0) : LAMPS[c.lamps];
  const l = Math.hypot(...T.from);
  const dark = c.lamps === 'off' && (time === 'night' || time === 'dusk');
  return {
    time, view: c.view, weather: c.weather,
    day, sun, from: T.from.map((v) => v / l),
    lamp: GLOW[c.glow].map((v) => v * up),
    air: c.view === 'garden' ? T.air.map((v, i) => v * (grey ? [0.52, 0.58, 0.64][i] * white : 1)) : [1, 1, 1].map(() => PAINTED[time] * (grey ? 0.85 : 1)),
    expo: T.expo * (grey ? 1.12 : 1) * (dark ? 1.9 : 1),
    page: [T.page[0] - (grey ? 0.02 : 0) - (dark ? 0.05 : 0), dark ? 0.04 : T.page[1] * (c.glow === 'white' ? 0.55 : 1)],
    walls: WALLS[c.walls], wood: WOODS[c.wood],
  };
}

/** From one mood to another: everything that is a number, a part of the way. */
export function between(a, b, t) {
  const mix = (x, y) => (Array.isArray(x) ? x.map((v, i) => mix(v, y[i])) : typeof x === 'number' ? x + (y - x) * t : t < 0.5 ? x : y);
  return Object.fromEntries(Object.keys(b).map((k) => [k, mix(a[k], b[k])]));
}

// ------------------------------------------------------------------ outside
const W = 480;
const H = 336;
const SKIES = { dawn: ['#7f8fb4', '#f3b99a'], morning: ['#7fb0dc', '#e8eee6'], noon: ['#4d97d8', '#d3e8f2'], golden: ['#d9b47a', '#ffe6a8'], dusk: ['#3d3f72', '#e8804e'], night: ['#0a1230', '#27345c'] };
const mixHex = (a, b, t) => {
  [a, b] = [toHex(a), toHex(b)];
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`;
};

/** A picture of what is out there, soft as things far behind a window are. → canvas; `photo`: the garden's own picture. */
export function paintView({ time, view, weather }, photo) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const grey = weather !== 'clear';
  const snow = weather === 'snow';
  const night = time === 'night';
  const [top, low] = grey ? (night ? ['#10141f', '#232a3a'] : time === 'dusk' ? ['#3a3f50', '#6d6b75'] : ['#8e9aa6', '#ccd2d4']) : SKIES[time];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sky = x.createLinearGradient(0, 0, 0, H * 0.72);
  sky.addColorStop(0, top);
  sky.addColorStop(1, low);
  x.fillStyle = sky;
  x.fillRect(0, 0, W, H);
  const light = { dawn: 0.62, morning: 0.95, noon: 1, golden: 0.9, dusk: 0.36, night: 0.1 }[time] * (grey ? 0.8 : 1);
  const lit = (hex, far = 0) => mixHex(mixHex(night ? '#050912' : '#141220', snow ? mixHexHex(hex, '#eef2f5', 0.7) : hex, light), toHex(low), far);
  if (!grey) {
    if (night) {
      x.fillStyle = '#dfe6ff';
      for (let i = 0; i < 90; i++) {
        x.globalAlpha = 0.25 + 0.7 * rnd();
        x.beginPath();
        x.arc(rnd() * W, rnd() * H * 0.6, 0.5 + rnd() * 0.9, 0, 7);
        x.fill();
      }
      x.globalAlpha = 1;
      orb(x, W * 0.43, H * 0.33, 9, '#fbf6df', 'rgba(190,205,255,.34)', 60);
    } else if (time !== 'noon') orb(x, W * { dawn: 0.45, morning: 0.4, golden: 0.56, dusk: 0.55 }[time], H * { dawn: 0.52, morning: 0.24, golden: 0.3, dusk: 0.56 }[time], 12, '#fffbe6', { dawn: 'rgba(255,196,150,.8)', morning: 'rgba(255,250,225,.75)', golden: 'rgba(255,232,160,.85)', dusk: 'rgba(255,140,80,.8)' }[time], 110);
  } else
    for (let i = 0; i < 26; i++) {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 60);
      g.addColorStop(0, night ? 'rgba(60,70,92,.3)' : 'rgba(245,247,248,.3)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.save();
      x.translate(rnd() * W, rnd() * H * 0.55);
      x.scale(1.6, 0.5);
      x.fillStyle = g;
      x.fillRect(-60, -60, 120, 120);
      x.restore();
    }
  const line = (y, amp, wave, color, sharp = 1) => {
    const o = [rnd() * 9, rnd() * 9, rnd() * 9];
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(0, H);
    for (let i = 0; i <= W; i += 3) {
      const u = (i / W) * wave;
      const n = Math.abs(Math.sin(u * 3.1 + o[0])) * 0.55 + Math.abs(Math.sin(u * 7.3 + o[1])) * 0.28 + Math.abs(Math.sin(u * 17 + o[2])) * 0.17 * sharp;
      x.lineTo(i, y - amp * n);
    }
    x.lineTo(W, H);
    x.fill();
  };
  const tree = (cx, base, r, color) => {
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 7;
      const d = Math.sqrt(rnd()) * r;
      x.fillStyle = color;
      x.globalAlpha = 0.55;
      x.beginPath();
      x.arc(cx + Math.cos(a) * d, base - r + Math.sin(a) * d * 0.85, r * (0.18 + 0.2 * rnd()), 0, 7);
      x.fill();
    }
    x.globalAlpha = 1;
  };
  const palm = (px, base, h, color) => {
    x.strokeStyle = color;
    x.lineWidth = h * 0.045;
    x.beginPath();
    x.moveTo(px, base);
    x.quadraticCurveTo(px + h * 0.05, base - h * 0.5, px + h * 0.02, base - h);
    x.stroke();
    x.lineWidth = h * 0.035;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.03 + (0.94 * i) / 8);
      x.beginPath();
      x.moveTo(px + h * 0.02, base - h);
      x.quadraticCurveTo(px + Math.cos(a) * h * 0.27, base - h + Math.sin(a) * h * 0.3, px + Math.cos(a) * h * 0.46, base - h + Math.sin(a) * h * 0.1 + h * 0.13);
      x.stroke();
    }
  };
  if (view === 'garden' && photo?.width) {
    // the garden's picture is of a golden evening: at another hour it takes that hour's light
    x.globalAlpha = time === 'golden' && !grey ? 1 : night ? 0.96 : 0.82;
    x.drawImage(photo, 0, 0, W, H);
    x.globalAlpha = 1;
    if (time !== 'golden' || grey) {
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = { dawn: '#c9b6c6', morning: '#e6f2f0', noon: '#eaf5f5', golden: '#f0ead8', dusk: '#b79ab0', night: '#4a5f94' }[time];
      x.fillRect(0, 0, W, H);
      if (grey) {
        x.globalCompositeOperation = 'saturation';
        x.globalAlpha = 0.6;
        x.fillStyle = '#808080';
        x.fillRect(0, 0, W, H);
        x.globalAlpha = 1;
      }
      x.globalCompositeOperation = 'source-over';
      if (night && !grey) orb(x, W * 0.45, H * 0.52, 4, '#fbf6df', 'rgba(190,205,255,.3)', 46);
    }
  } else if (view === 'garden') for (let i = 0; i < 9; i++) tree((i / 8) * W, H * 0.86, 40 + rnd() * 26, lit('#5f7d3c', 0.15));
  if (view === 'mountains') {
    line(H * 0.6, 92, 1.4, lit('#8393a8', 0.6));
    line(H * 0.65, 66, 2.1, lit('#5d7285', 0.35));
    line(H * 0.7, 34, 3.4, lit('#4c6a55', 0.16), 1.5);
    water(x, H * 0.7, H * 0.84, low, lit('#4a6a7c', 0.25));
    line(H * 0.88, 22, 6, lit('#3d5a34'), 2);
  }
  if (view === 'sea') {
    water(x, H * 0.56, H, lit('#7fb3c6', 0.3), lit('#25657f', 0.05));
    if (!grey) {
      const at = W * (night ? 0.43 : { dawn: 0.45, morning: 0.4, noon: 0.5, golden: 0.56, dusk: 0.55 }[time]);
      x.fillStyle = night ? '#cfd8ff' : '#fff3cf';
      for (let i = 0; i < 90; i++) {
        const v = rnd();
        x.globalAlpha = 0.5 * (1 - v * 0.6);
        x.fillRect(at + (rnd() - 0.5) * (18 + 110 * v) - 5, H * 0.565 + v * H * 0.36, 6 + 14 * v, 1.3);
      }
      x.globalAlpha = 1;
    }
    line(H * 0.575, 16, 0.7, lit('#6d8390', 0.55));
    line(H * 0.95, 14, 3, lit('#c8b184'));
  }
  if (view === 'desert') {
    line(H * 0.64, 34, 1.1, lit('#c79a6c', 0.5), 0);
    line(H * 0.72, 42, 0.8, lit('#cf9558', 0.22), 0);
    line(H * 0.86, 40, 0.6, lit('#b97a42'), 0);
    for (const [px, h] of [[0.34, 60], [0.38, 78], [0.62, 66]]) palm(px * W, H * 0.8, h, lit('#4c5a30'));
  }
  if (view === 'courtyard') {
    // a dome between two slender towers, an arcade before them, palms
    const stone = lit('#e2cfa8', 0.18);
    const shade = lit('#a98d63', 0.16);
    line(H * 0.63, 20, 3, lit('#7c8c66', 0.4), 1.5);
    x.fillStyle = stone;
    x.fillRect(W * 0.4, H * 0.47, W * 0.2, H * 0.3);
    x.fillStyle = lit('#5b8a7d', 0.15);
    x.beginPath();
    x.moveTo(W * 0.41, H * 0.48);
    x.bezierCurveTo(W * 0.392, H * 0.36, W * 0.44, H * 0.3, W * 0.488, H * 0.285);
    x.lineTo(W * 0.5, H * 0.225);
    x.lineTo(W * 0.512, H * 0.285);
    x.bezierCurveTo(W * 0.56, H * 0.3, W * 0.608, H * 0.36, W * 0.59, H * 0.48);
    x.fill();
    for (const u of [0.335, 0.665]) {
      x.fillStyle = stone;
      x.fillRect(W * u - 5, H * 0.27, 10, H * 0.5);
      x.fillRect(W * u - 8, H * 0.36, 16, 4);
      x.beginPath();
      x.moveTo(W * u - 6, H * 0.27);
      x.lineTo(W * u, H * 0.18);
      x.lineTo(W * u + 6, H * 0.27);
      x.fill();
    }
    x.fillStyle = stone;
    x.fillRect(0, H * 0.6, W, H * 0.2);
    x.fillStyle = night ? '#9a6428' : time === 'dusk' ? '#a86c3c' : shade;
    for (let i = 0; i < 13; i++) {
      const a = (i + 0.5) * (W / 13);
      x.beginPath();
      x.moveTo(a - 12, H * 0.8);
      x.lineTo(a - 12, H * 0.7);
      x.quadraticCurveTo(a - 11, H * 0.655, a, H * 0.63);
      x.quadraticCurveTo(a + 11, H * 0.655, a + 12, H * 0.7);
      x.lineTo(a + 12, H * 0.8);
      x.fill();
    }
    x.fillStyle = lit('#cbb78e', 0.05);
    x.fillRect(0, H * 0.8, W, H * 0.2);
    water(x, H * 0.84, H * 0.9, low, lit('#4f8a8a', 0.1), W * 0.36, W * 0.64);
    for (const [px, h] of [[0.27, 88], [0.735, 100], [0.4, 52]]) palm(px * W, H * 0.83, h, lit('#4a6636'));
  }
  if (grey) {
    // the far end of it goes in the mist
    const g = x.createLinearGradient(0, H * 0.35, 0, H);
    g.addColorStop(0, night ? 'rgba(28,34,48,.5)' : 'rgba(196,203,207,.5)');
    g.addColorStop(1, 'rgba(180,188,192,0)');
    x.fillStyle = g;
    x.fillRect(0, H * 0.35, W, H * 0.65);
  }
  // out of focus: down to a small picture and up again (every browser can do that)
  const s = document.createElement('canvas');
  const k = view === 'garden' ? 1 : 0.42;
  s.width = Math.round(W * k);
  s.height = Math.round(H * k);
  const y = s.getContext('2d');
  y.imageSmoothingQuality = 'high';
  y.drawImage(c, 0, 0, s.width, s.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(s, 0, 0, W, H);
  return c;
}
const toHex = (s) => (s[0] === '#' ? s : `#${s.match(/\d+/g).slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join('')}`);
function mixHexHex(a, b, t) {
  return toHex(mixHex(a, b, t));
}
function orb(x, cx, cy, r, core, halo, wide) {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, wide);
  g.addColorStop(0, halo);
  g.addColorStop(1, halo.replace(/[\d.]+\)$/, '0)'));
  x.fillStyle = g;
  x.fillRect(cx - wide, cy - wide, wide * 2, wide * 2);
  x.fillStyle = core;
  x.beginPath();
  x.arc(cx, cy, r, 0, 7);
  x.fill();
}
function water(x, y0, y1, far, near, x0 = 0, x1 = W) {
  const g = x.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, far);
  g.addColorStop(1, near);
  x.fillStyle = g;
  x.fillRect(x0, y0, x1 - x0, y1 - y0);
}
