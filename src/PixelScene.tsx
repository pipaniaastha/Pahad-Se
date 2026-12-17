import { useEffect, useRef } from 'react';
import type { Answer, Car } from './engine/types';

// An original pixel scene, drawn in code. It only shows the answer. It never decides it.

interface Props {
  up: Answer; back: Answer; car: Car;
  leave: number; // hour they leave Manali
  home: number; // hour they leave Sissu. Past 24 means the next day.
  snowAt: (hour: number) => number; // forecast snow in mm for that hour
  onClock: (hour: number) => void;
  onCar: () => void;
  oneWay?: boolean; // the car stays at the far end
  tunnel: boolean; // draw the Atal Tunnel, or an open mountain road
  playing: boolean; // only true after someone presses play
  pausedAt: number | null; // where Stop was pressed. null: show the time they leave for home
  onEnd: () => void;
}
type Ctx = CanvasRenderingContext2D;

const INK: Record<string, string> = {
  r: '#d8483e', R: '#a8322f', g: '#3f8f6b', G: '#2b6a50', w: '#d9f0fb', k: '#26283b', h: '#9aa3b5', y: '#ffd866', b: '#6b4a35', s: '#f3f5fa', o: '#f08c2e',
};
export const CARS: Record<Car, string[]> = {
  small: [
    '......rrrrrr......',
    '.....rwwrwwwr.....',
    '....rwwwrwwwwr....',
    'rrrrrrrrrrrrrrrrr.',
    'rrrrrrrrrrrrrrrryy',
    'RRkkkRRRRRRkkkRRRR',
    '..khk......khk....',
    '..kkk......kkk....',
  ],
  '4x4': [
    '..bbbbbbbbbb......',
    '.gggggggggggg.....',
    '.gwwwgwwwgwwwg....',
    '.gwwwgwwwgwwwwg...',
    'kggggggggggggggggg',
    'kgggggggggggggggyy',
    'kGGkkkGGGGGGkkkGGG',
    '...khk......khk...',
    '...kkk......kkk...',
  ],
  bike: [
    '........kkk.......',
    '........kwwk......',
    '........kkk.......',
    '.......RRR........',
    '......RRRRRk......',
    '....kkRRR..kk.....',
    '....rrrrrrrry.....',
    '...kkkrrrrkkk.....',
    '...khk....khk.....',
    '...kkk....kkk.....',
  ],
  bus: [
    '.ssssssssssssssss.',
    '.swwwswwwswwwswwws',
    '.swwwswwwswwwswwws',
    '.swwwswwwswwwswwws',
    '.sssssssssssssssss',
    '.oooooooooooooooyy',
    '.ssssssssssssssssk',
    '.sskkksssssskkkssk',
    '...khk......khk...',
    '...kkk......kkk...',
  ],
};
const LAMP: Record<Answer, string> = { DONT_GO: '#ff5d4d', CALL_FIRST: '#ffb728', NO_CONFLICT: '#5fd0ff' };

// Sky colours through the day, top to bottom.
const SKY: [number, number[], number[]][] = [
  [6, [58, 74, 130], [244, 178, 150]], [9, [134, 200, 240], [206, 235, 250]], [15, [134, 200, 240], [206, 235, 250]],
  [16.8, [104, 132, 206], [255, 190, 150]], [17.8, [58, 66, 138], [232, 138, 156]], [19, [24, 32, 76], [74, 84, 146]], [24, [16, 22, 56], [46, 58, 112]],
];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c: number[]) => `rgb(${c.join(',')})`;
const SUNRISE = 7; const SUNSET = 17.35;
function sky(clock: number) {
  const h = clock < 6 ? 24 - clock : Math.min(24, clock); // before 6 AM, run the night backwards towards dawn
  const i = Math.max(0, SKY.findIndex((s, n) => n > 0 && h <= s[0]) - 1);
  const [a, b] = [SKY[i], SKY[i + 1]];
  const t = (h - a[0]) / (b[0] - a[0]);
  return [mix(a[1], b[1], t), mix(a[2], b[2], t)];
}
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const darkness = (clock: number) => (clock < 12 ? 1 - clamp((clock - 5.5) / 2) : clamp((clock - 15.8) / 2.7));

/** Sun by day, moon by night, each crossing the sky in a half circle. */
function arc(clock: number, W: number, H: number) {
  const isDay = clock >= SUNRISE && clock < SUNSET;
  const part = isDay ? (clock - SUNRISE) / (SUNSET - SUNRISE) : ((clock < SUNRISE ? clock + 24 : clock) - SUNSET) / (24 - SUNSET + SUNRISE);
  const at = (f: number) => [W * (W < 150 ? 0.5 : 0.69) - Math.cos(f * Math.PI) * W * (W < 150 ? 0.44 : 0.28), H * 0.56 - Math.sin(f * Math.PI) * H * 0.43];
  return { isDay, at, spot: at(part) };
}
/** A steady, uneven yes or no, for rough edges. */
export const rounded = (n: number) => noise(Math.floor(n / 2)) > 0.5;
const noise = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export function sprite(c: Ctx, art: string[], x: number, y: number, flip = false) {
  art.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    c.fillStyle = INK[ch];
    c.fillRect(x + (flip ? row.length - 1 - i : i), y + j, 1, 1);
  }));
}

function layout(W: number, H: number) {
  const floor = Math.round(H * (W < 150 ? 0.7 : 0.745));
  const road = (x: number) => {
    const t = x / W;
    const rise = Math.sin(Math.min(1, t / 0.42) * Math.PI / 2) * 9 - Math.max(0, (t - 0.64) / 0.36) ** 1.4 * 7;
    return Math.round(floor - rise);
  };
  return { road, x: { manali: W * 0.05, gate1: W * 0.29, in: W * 0.42, out: W * 0.62, gate2: W * 0.755, sissu: W * 0.86 } };
}

export function tree(c: Ctx, x: number, y: number, s: number) {
  c.fillStyle = INK.b; c.fillRect(x, y - 2, 2, 2);
  for (let t = 0; t < 3; t++) for (let j = 0; j < s; j++) {
    const w = 1 + j + t; const yy = y - 3 - (2 - t) * (s - 1) - (s - 1 - j);
    c.fillStyle = '#2f6b5c'; c.fillRect(x + 1 - w, yy, w * 2, 1);
    c.fillStyle = '#f6fbff'; c.fillRect(x + 1 - w, yy, Math.max(1, w - 1), j < s - 1 ? 1 : 0);
  }
}
export function house(c: Ctx, x: number, y: number) {
  c.fillStyle = '#8a5638'; c.fillRect(x, y - 8, 14, 8);
  c.fillStyle = '#6f432c'; for (let i = 0; i < 8; i += 2) c.fillRect(x, y - 8 + i, 14, 1);
  c.fillStyle = '#5b3524'; c.fillRect(x + 10, y - 17, 2, 5);
  c.fillStyle = '#f8fcff'; for (let j = 0; j < 6; j++) c.fillRect(x - 2 + j, y - 8 - j, 18 - j * 2, 1);
  c.fillStyle = '#4a2c1f'; c.fillRect(x + 6, y - 5, 3, 5);
}
export const windows = (c: Ctx, x: number, y: number) => { c.fillRect(x + 2, y - 6, 2, 2); c.fillRect(x + 11, y - 6, 2, 2); };

function backdrop(c: Ctx, W: number, H: number, hour: number, tunnel: boolean) {
  const [top, low] = sky(hour);
  const bands = 14; const skyH = Math.round(H * 0.74);
  for (let y = 0; y < H; y++) { c.fillStyle = rgb(mix(top, low, Math.min(bands, Math.floor(y / skyH * bands)) / bands)); c.fillRect(0, y, W, 1); }
  const dark = darkness(hour);
  if (dark > 0.4) for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(255,255,255,${dark * (0.4 + noise(i) * 0.6)})`; c.fillRect(Math.floor((0.46 + noise(i + 9) * 0.54) * W), Math.floor(noise(i + 70) * H * 0.45), 1, 1); }

  const { isDay, at, spot } = arc(hour, W, H);
  c.fillStyle = 'rgba(255,255,255,.5)';
  for (let i = 0; i <= 24; i++) { const [ax, ay] = at(i / 24); c.fillRect(Math.round(ax), Math.round(ay), i % 6 ? 1 : 2, i % 6 ? 1 : 2); }
  const [sx, sy] = spot.map(Math.round);
  const low2 = isDay ? clamp((sy / H - 0.25) / 0.3) : 0;
  c.fillStyle = isDay ? `rgba(255,${226 - low2 * 70},140,.28)` : 'rgba(214,226,255,.16)'; c.fillRect(sx - 9, sy - 9, 18, 18); c.fillRect(sx - 7, sy - 7, 14, 14);
  c.fillStyle = isDay ? rgb(mix([255, 240, 170], [255, 160, 96], low2)) : '#eef1fb'; c.fillRect(sx - 5, sy - 5, 10, 10);
  if (isDay) { c.fillStyle = 'rgba(255,255,255,.65)'; c.fillRect(sx - 3, sy - 3, 6, 6); }
  else { c.fillStyle = '#c3cbe6'; c.fillRect(sx - 3, sy - 2, 3, 3); c.fillRect(sx + 2, sy + 1, 2, 2); c.fillRect(sx + 1, sy - 4, 1, 1); }

  const { road, x } = layout(W, H);
  const peaks = (list: number[][], body: string, shade: string, snow: string, snowShade: string, cap: number) => {
    for (let px = 0; px < W; px++) {
      let best = 1e9; let side = 0; let peakY = 0;
      for (const [cx, cy, slope] of list) {
        const d = px - cx * W; const y = cy * H + Math.abs(d) * slope + Math.round(noise(Math.floor(px / 3) + cx * 50) * 3);
        if (y < best) { best = y; side = d; peakY = cy * H; }
      }
      const y0 = Math.floor(best / 1);
      const capTo = peakY + cap * H + (noise(Math.floor(px / 2) + cap * 90) - 0.5) * 12;
      const lit = side < (noise(Math.floor(px / 2)) - 0.5) * 4;
      c.fillStyle = lit ? body : shade; c.fillRect(px, y0, 1, H - y0);
      if (capTo > y0) { c.fillStyle = lit ? snow : snowShade; c.fillRect(px, y0, 1, Math.round(capTo - y0)); }
    }
  };
  peaks([[0.06, 0.54, 0.8], [0.24, 0.5, 0.7], [0.8, 0.36, 0.95], [0.97, 0.44, 0.8]], '#9dbfe0', '#8bb0d6', '#eef7fe', '#cfe3f5', 0.1);
  peaks([[0.53, 0.2, 1.25]], '#6d93c2', '#587fb1', '#ffffff', '#cfe2f5', 0.22);

  for (let px = 0; px < W; px++) {
    const y = road(px); const through = tunnel && px > x.in && px < x.out;
    c.fillStyle = '#dcebf8'; c.fillRect(px, y - 2, 1, H);
    if (!through) { c.fillStyle = '#5d6b86'; c.fillRect(px, y, 1, 4); c.fillStyle = '#dfe6f0'; if (px % 8 < 3) c.fillRect(px, y + 2, 1, 1); }
    const f = Math.round(y + 9 + Math.sin(px / W * 9) * 2.5);
    c.fillStyle = '#ffffff'; c.fillRect(px, f, 1, H - f);
    if (noise(Math.floor(px / 12) + 3) > 0.6) { c.fillStyle = '#d3e6f7'; c.fillRect(px, f + 4 + Math.floor(noise(Math.floor(px / 12)) * 8), 1, 1); }
  }
  if (tunnel) for (const px of [x.in, x.out]) {
    const gx = Math.round(px); const y = road(gx);
    c.fillStyle = '#b9c8dc'; c.fillRect(gx - 8, y - 12, 16, 16); c.fillRect(gx - 6, y - 14, 12, 2);
    c.fillStyle = '#f8fcff'; c.fillRect(gx - 7, y - 15, 14, 2); c.fillStyle = '#26283b'; c.fillRect(gx - 5, y - 9, 10, 13); c.fillRect(gx - 4, y - 11, 8, 2);
  }
  for (const [t, s] of [[0.015, 5], [0.19, 5], [0.215, 4], [0.35, 4], [0.685, 4], [0.71, 5], [0.985, 5]]) tree(c, Math.round(t * W), road(t * W) + 1, s);
}

export function PixelScene(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  const play = useRef({ clock: props.leave, hold: 0 });
  live.current = props;
  // Play starts in the morning, or carries on from where Stop was pressed.
  useEffect(() => { if (props.playing) play.current = { clock: live.current.pausedAt ?? live.current.leave, hold: 400 }; }, [props.playing, props.leave, props.home]);

  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stage = document.createElement('canvas'); const s = stage.getContext('2d')!;
    let W = 0; let H = 0; let key = ''; let raf = 0; let last = 0; let told = -1; let flakes = 0; let done = false; let carX = 0; let carY = 0;
    const puffs: { x: number; y: number; t: number }[] = [];

    const resize = () => {
      const box = canvas.getBoundingClientRect(); const px = box.width < 700 ? 3 : 5;
      W = canvas.width = stage.width = Math.ceil(box.width / px); H = canvas.height = stage.height = Math.ceil(box.height / px); key = '';
    };
    const watch = new ResizeObserver(resize); watch.observe(canvas); resize();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 50 || !W) return;
      const dt = Math.min(120, now - last); last = now;
      const { up, back, car, leave, home: homeTime, snowAt, onClock, tunnel, playing, pausedAt, onEnd, oneWay } = live.current;
      const goHome = oneWay ? leave + 900 : homeTime;
      const rest = still || !playing;
      const { road, x } = layout(W, H); const cw = 18;
      const g1 = x.gate1 - cw - 3; const g2 = x.gate2 + 5;

      // Move the clock: slowly while driving, quickly while waiting.
      const p = play.current;
      const atG1 = leave + 1.2; const inSissu = Math.min(leave + 2.5, goHome); const atG2 = goHome + 0.3;
      const stuckUp = up === 'DONT_GO'; const stuckBack = back === 'DONT_GO';
      const end = stuckUp ? atG1 + 4 : oneWay ? inSissu + 1 : stuckBack ? Math.max(goHome + 5, Math.ceil(goHome / 24) * 24) : goHome + 2;
      if (rest) p.clock = pausedAt ?? (oneWay ? leave : goHome);
      else if (p.hold > 0) p.hold -= dt;
      else {
        const waiting = (stuckUp && p.clock > atG1) || (p.clock > inSissu && p.clock < goHome) || (stuckBack && p.clock > atG2);
        const before = p.clock;
        p.clock += dt / 1000 * (waiting ? (goHome - leave > 24 && p.clock < goHome ? (oneWay ? 0.6 : Math.max(5, (goHome - leave) / 6)) : 1.7) : 0.6);
        for (const [gate, a] of [[atG1, up], [atG2, back]] as [number, Answer][]) if (a === 'CALL_FIRST' && before < gate && p.clock >= gate) p.hold = 1100;
        if (p.clock >= goHome && before < goHome) p.hold = Math.max(p.hold, 500);
        if (p.clock >= end) { p.clock = end; if (done) { done = false; onEnd(); } else { p.hold = 2200; done = true; } } else done = false;
      }
      const clock = ((p.clock % 24) + 24) % 24; const dark = darkness(clock);
      const quarter = Math.floor(p.clock * 4 + 0.001) / 4;
      if (quarter !== told) { told = quarter; onClock(quarter); }
      const tick = Math.round(clock * 12);
      const want2 = `${tick}${tunnel}`;
      if (key !== want2) { backdrop(s, W, H, tick / 12, tunnel); key = want2; }
      c.drawImage(stage, 0, 0);

      // Where the car is depends only on the clock and the two gates.
      const go = (from: number, to: number, a: number, b: number) => from + (to - from) * clamp((p.clock - a) / (b - a));
      let pos: number; const home = p.clock >= goHome - 0.02 && !stuckUp;
      if (p.clock <= atG1 || stuckUp) pos = go(x.manali, g1, leave, atG1);
      else if (p.clock < goHome) pos = go(g1, x.sissu, atG1, inSissu);
      else if (p.clock <= atG2 || stuckBack) pos = go(x.sissu, g2, goHome, atG2);
      else pos = go(g2, x.manali, atG2, goHome + 2);
      if (rest && pausedAt === null && stuckBack && !stuckUp) pos = g2;
      const inside = tunnel && pos + cw / 2 > x.in && pos + cw / 2 < x.out;

      const houses = [W * 0.045, W * 0.115, W * 0.885, W * 0.945].map(Math.round);
      houses.forEach((hx) => house(c, hx, road(hx) - 1));
      // a small snowman waiting in Sissu
      const mx = Math.round(W * 0.82); const my = road(mx) + 9;
      c.fillStyle = '#ffffff'; c.fillRect(mx - 1, my - 5, 7, 5); c.fillRect(mx, my - 9, 5, 4); c.fillStyle = '#c3d8ec'; c.fillRect(mx + 4, my - 4, 2, 4);
      c.fillStyle = '#26283b'; c.fillRect(mx + 1, my - 8, 1, 1); c.fillRect(mx + 3, my - 8, 1, 1); c.fillRect(mx, my - 11, 5, 2); c.fillStyle = '#d8483e'; c.fillRect(mx, my - 6, 5, 1); c.fillRect(mx + 4, my - 5, 1, 2);

      const idle = Math.floor(now / 260) % 2; const still2 = pos === g1 || pos === g2 || pos === x.sissu;
      carX = Math.round(pos); carY = road(pos + cw / 2) - CARS[car].length + 2 - (still2 ? 0 : idle);
      if (!inside) sprite(c, CARS[car], carX, carY, home);

      // night falls over everything, then lights go on top
      if (dark > 0) {
        const shade = rgb(mix([255, 255, 255], [128, 140, 212], dark));
        c.globalCompositeOperation = 'multiply'; c.fillStyle = shade;
        const from = Math.round(H * 0.3); for (let j = 0; j < 8; j++) { c.globalAlpha = (j + 1) / 8; c.fillRect(0, from + j * 4, W, j < 7 ? 4 : H); }
        c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      }
      if (dark > 0.1) {
        if (tunnel) for (const px of [x.in, x.out]) { const gx = Math.round(px); const y = road(gx); for (let i = 3; i >= 0; i--) { c.fillStyle = `rgba(255,190,92,${dark * 0.2})`; c.fillRect(gx - 5 - i * 2, y - 9 - i * 2, 10 + i * 4, 13 + i * 2); } c.fillStyle = `rgba(255,214,130,${dark * 0.85})`; c.fillRect(gx - 4, y - 8, 8, 12); }
      }
      for (const f of [0.155, 0.375, 0.665, 0.965]) {
        const gx = Math.round(W * f); const y = road(gx); c.fillStyle = '#3b3f58'; c.fillRect(gx, y - 10, 1, 10);
        if (dark > 0.1) { c.fillStyle = `rgba(255,206,110,${dark * 0.2})`; c.fillRect(gx - 4, y - 15, 9, 9); c.fillRect(gx - 2, y - 17, 5, 13); }
        c.fillStyle = dark > 0.1 ? '#ffe08a' : '#8d95ab'; c.fillRect(gx - 1, y - 12, 3, 2);
      }
      c.fillStyle = dark > 0.15 ? '#ffd866' : '#b9d4e6'; houses.forEach((hx) => windows(c, hx, road(hx) - 1));
      if (dark > 0.15 && !inside) { c.fillStyle = 'rgba(255,226,140,.45)'; for (let i = 0; i < 9; i++) c.fillRect(home ? carX - 2 - i : carX + cw + 1 + i, carY + 4 - Math.floor(i / 4), 1, 2 + Math.floor(i / 2)); }
      houses.forEach((hx, n) => { for (let i = 0; i < 4; i++) { const r = ((now / 900 + i + n * 0.4) % 4); c.fillStyle = `rgba(240,246,252,${0.75 - r * 0.18})`; c.fillRect(hx + 10 + Math.round(Math.sin(r * 1.6 + n) * 1.5), road(hx) - 20 - Math.round(r * 4), 2 + (r > 2 ? 1 : 0), 2); } });

      ([[x.gate1, up, false, !home], [x.gate2, back, !home && !rest, home]] as [number, Answer, boolean, boolean][]).slice(0, oneWay ? 1 : 2).forEach(([px, a, letIn, active]) => {
        const gx = Math.round(px); const y = road(gx) + 1;
        // Red, amber or blue light. The gate ahead of the car pulses, and all lights grow at night.
        const beat = active && !still ? 0.5 + Math.sin(now / (a === 'DONT_GO' ? 190 : 420)) * 0.5 : 0.4;
        const size = 6 + dark * 4 + beat * 3; c.fillStyle = LAMP[a];
        for (const [k, o] of [[1.7, 0.1], [1.25, 0.14], [0.8, 0.22]]) { c.globalAlpha = o * (0.75 + dark * 0.7); const R = size * k; for (let j = -Math.floor(R); j <= R; j++) { const w = Math.round(Math.sqrt(R * R - j * j)); c.fillRect(gx - w, y - 17 + j, w * 2, 1); } }
        c.globalAlpha = 0.16 + dark * 0.14; c.fillRect(gx - 9, y + 4, 18, 2); c.fillRect(gx - 6, y + 6, 12, 1); c.globalAlpha = 1;
        c.fillRect(gx - 2, y - 19, 4, 4); c.fillStyle = '#fff'; c.fillRect(gx - 1, y - 18, 1, 1);
        c.fillStyle = '#3b3f58'; c.fillRect(gx - 1, y - 15, 2, 15);
        const lift = letIn ? 1.35 : a === 'DONT_GO' ? 0 : a === 'CALL_FIRST' ? 0.6 : 1.35;
        for (let i = 1; i < 18; i++) { c.fillStyle = Math.floor(i / 3) % 2 ? '#fff' : '#d8483e'; c.fillRect(gx + Math.round(Math.cos(lift) * i), y - 10 - Math.round(Math.sin(lift) * i), lift ? 2 : 1, 2); }
      });

      // snow, only when the forecast has snow in this hour
      const mm = snowAt(p.clock); const want = mm > 0 ? W * H / 420 * Math.min(1, 0.2 + mm / 4) : 0;
      flakes += (want - flakes) * (still ? 1 : 0.12); const n = Math.round(flakes);
      c.fillStyle = '#ffffff';
      for (let i = 0; i < n; i++) { const v = 0.012 + noise(i) * 0.014; const y = still ? noise(i + 5) * H : (noise(i + 5) * H + now * v) % H; const xx = (noise(i + 33) * W + (still ? 0 : Math.sin(now / 900 + i) * 2) - y * 0.12 + W) % W; c.fillRect(Math.floor(xx), Math.floor(y), i % 5 ? 1 : 2, i % 5 ? 1 : 2); }
      for (const q of puffs) { const r = (now - q.t) / 60; c.fillStyle = `rgba(255,255,255,${1 - r / 9})`; for (let i = 0; i < 8; i++) c.fillRect(Math.round(q.x + Math.cos(i * 0.8) * r), Math.round(q.y + Math.sin(i * 0.8) * r * 0.7 - r * 0.4), 2, 2); }
      while (puffs[0] && now - puffs[0].t > 540) puffs.shift();
    };
    raf = requestAnimationFrame(draw);

    const click = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect(); const px = (e.clientX - box.left) / box.width * W; const py = (e.clientY - box.top) / box.height * H;
      if (px > carX - 3 && px < carX + 21 && py > carY - 4 && py < carY + 14) live.current.onCar();
      else puffs.push({ x: px, y: py, t: performance.now() });
    };
    canvas.addEventListener('pointerdown', click);
    return () => { cancelAnimationFrame(raf); watch.disconnect(); canvas.removeEventListener('pointerdown', click); };
  }, []);

  return <canvas ref={ref} className="scene" aria-hidden="true" />;
}
