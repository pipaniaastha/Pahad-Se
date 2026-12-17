import { useEffect, useRef, useState } from 'react';
import type { Car } from './engine/types';
import { PLACES } from './data/route';
import { CARS, house, rounded, sprite, tree, windows } from './PixelScene';

export interface Party { kids: boolean; elders: boolean }
export interface Plan { from: string; to: string; date: string; car: Car; chains: boolean; party: Party }

interface Props { open: boolean; start: Plan; min: string; max: string; onClose: () => void; onPlan: (p: Plan) => void; onWatch: () => void }

export const CAR_LIST: Car[] = ['small', '4x4', 'bike', 'bus'];
export const CAR_LABEL: Record<Car, string> = { small: 'Normal car', '4x4': '4x4', bike: 'Bike', bus: 'Tempo or bus' };
const HINT: Record<Car, string> = { small: 'Swift, Creta', '4x4': 'Thar, Jimny', bike: 'or scooter', bus: 'over 10 seats' };

/** The first thing people see: five easy questions, no map words. */
export function WelcomeCard({ open, start, min, max, onClose, onPlan, onWatch }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [p, setP] = useState(start);
  const set = (o: Partial<Plan>) => setP((x) => ({ ...x, ...o }));
  const who = (o: Partial<Party>) => set({ party: { ...p.party, ...o } });

  useEffect(() => {
    const d = box.current!;
    if (open && !d.open) { setP(start); d.showModal(); d.querySelector('h2')?.focus(); }
    if (!open && d.open) d.close();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const adults = !p.party.kids && !p.party.elders;
  return (
    <dialog ref={box} className="card" aria-labelledby="card-title" onClose={onClose}>
      <Corner side="left" /><Corner side="right" />
      <div className="paper">
        <CozyHome />
        <button type="button" className="x" aria-label="Close" onClick={() => box.current?.close()}>×</button>
        <form onSubmit={(e) => { e.preventDefault(); onPlan(p); }}>
          <h2 id="card-title" tabIndex={-1}>Going to the snow?</h2>
          <p className="lead">Tell us your trip. We’ll check if you can get back home.</p>

          <div className="trip">
            <label>From<input required list="places" value={p.from} placeholder="Manali" onFocus={(e) => e.target.select()} onChange={(e) => set({ from: e.target.value })} /></label>
            <label>To<input required list="places" value={p.to} placeholder="Sissu" onFocus={(e) => e.target.select()} onChange={(e) => set({ to: e.target.value })} /></label>
            <label className="when">Which day?<input required type="date" min={min} max={max} value={p.date} onChange={(e) => set({ date: e.target.value })} /></label>
          </div>

          <fieldset>
            <legend>How are you going?</legend>
            <div className="rides">
              {CAR_LIST.map((c) => (
                <label key={c} className="tile"><input type="radio" name="car" checked={p.car === c} onChange={() => set({ car: c })} /><span><CarPic car={c} /><b>{CAR_LABEL[c]}</b><small>{HINT[c]}</small></span></label>
              ))}
            </div>
            <p className="tip">{p.car === 'small' ? <label><input type="checkbox" checked={p.chains} onChange={(e) => set({ chains: e.target.checked })} />We have snow chains</label> : p.car === '4x4' ? 'A big SUV is not always a 4x4. Check yours has 4WD.' : p.car === 'bike' ? 'We’ll say no if snow or ice is likely.' : 'Police often stop these first when it snows.'}</p>
          </fieldset>

          <fieldset>
            <legend>Who’s coming?</legend>
            <div className="who">
              <label className="tile"><input type="checkbox" checked={adults} onChange={() => set({ party: { kids: false, elders: false } })} /><span><b>Just adults</b></span></label>
              <label className="tile"><input type="checkbox" checked={p.party.kids} onChange={(e) => who({ kids: e.target.checked })} /><span><b>Kids</b></span></label>
              <label className="tile"><input type="checkbox" checked={p.party.elders} onChange={(e) => who({ elders: e.target.checked })} /><span><b>Grandparents</b></span></label>
            </div>
          </fieldset>

          <button className="ask">Can we go?</button>
          <button type="button" className="watch" onClick={onWatch}>Wanna have fun in the snow? Take a ride!</button>
        </form>
        <datalist id="places">{PLACES.map((x) => <option key={x} value={x} />)}</datalist>
      </div>
    </dialog>
  );
}

function useArt(w: number, h: number, paint: (c: CanvasRenderingContext2D, now: number) => void, moves = false) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext('2d')!;
    const draw = () => { c.clearRect(0, 0, w, h); paint(c, performance.now()); };
    draw();
    if (!moves || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(draw, 90);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={w} height={h} aria-hidden="true" />;
}

export const CarPic = ({ car }: { car: Car }) => useArt(18, 10, (c) => sprite(c, CARS[car], 0, 10 - CARS[car].length));

/** A cabin under the mountains at dusk, with the lights on. */
const CozyHome = () => useArt(140, 46, (c, now) => {
  const bands = ['#4b5aa6', '#6467ae', '#8a74b4', '#b683b3', '#dc98ab', '#f3b3a2', '#fbcaa4'];
  bands.forEach((b, i) => { c.fillStyle = b; c.fillRect(0, i * 5, 140, i === bands.length - 1 ? 20 : 5); });
  c.fillStyle = '#eef1fb'; c.fillRect(112, 5, 6, 6); c.fillStyle = '#c3cbe6'; c.fillRect(113, 7, 2, 2);
  for (const [px, py] of [[14, 4], [30, 9], [52, 3], [70, 8], [92, 4], [128, 10], [101, 12]]) { c.fillStyle = '#ffffffcc'; c.fillRect(px, py, 1, 1); }
  const peak = (cx: number, top: number, slope: number, a: string, b: string, cap: number) => {
    for (let x = 0; x < 140; x++) {
      const y = Math.round(top + Math.abs(x - cx) * slope + (rounded(x + cx) ? 1 : 0)); if (y > 40) continue;
      c.fillStyle = x < cx ? a : b; c.fillRect(x, y, 1, 46 - y);
      const s = top + cap + (x % 4 < 2 ? 2 : -1); if (s > y) { c.fillStyle = x < cx ? '#ffffff' : '#dbe3f6'; c.fillRect(x, y, 1, s - y); }
    }
  };
  peak(26, 15, 0.75, '#7f86c4', '#6f76b6', 7); peak(112, 18, 0.7, '#7f86c4', '#6f76b6', 6); peak(70, 8, 0.95, '#5f69ad', '#525b9f', 10);
  for (let x = 0; x < 140; x++) { const y = 37 + Math.round(Math.sin(x / 17) * 1.5); c.fillStyle = '#ffffff'; c.fillRect(x, y, 1, 46 - y); if (x % 13 < 4) { c.fillStyle = '#d3def4'; c.fillRect(x, y + 4, 1, 1); } }
  for (const [x, y, s] of [[10, 41, 5], [22, 39, 4], [40, 40, 4], [98, 40, 4], [117, 39, 4], [129, 41, 5]]) tree(c, x, y, s);
  c.fillStyle = 'rgba(255,205,110,.35)'; c.fillRect(56, 38, 30, 3); c.fillRect(60, 41, 22, 1);
  house(c, 64, 40); c.fillStyle = Math.sin(now / 500) > -0.9 ? '#ffd866' : '#f4bd45'; windows(c, 64, 40);
  for (let i = 0; i < 4; i++) { const r = (now / 900 + i) % 4; c.fillStyle = `rgba(255,255,255,${0.8 - r * 0.2})`; c.fillRect(74 + Math.round(Math.sin(r * 1.7) * 1.5), 21 - Math.round(r * 4), r > 2 ? 3 : 2, 2); }
  c.fillStyle = '#ffffff'; for (let i = 0; i < 26; i++) c.fillRect((i * 53 + Math.round(Math.sin(now / 900 + i) * 2) + 140) % 140, Math.floor((i * 17 + now * (0.004 + (i % 3) * 0.002)) % 46), 1, 1);
}, true);

/** Snowy trees, and a friend, peeking out from the sides of the card. */
function Corner({ side }: { side: 'left' | 'right' }) {
  const art = useArt(34, 40, (c) => {
    tree(c, 10, 38, 9); tree(c, 23, 39, 6);
    c.fillStyle = '#ffffff'; c.fillRect(1, 37, 32, 2); c.fillRect(4, 36, 24, 1); c.fillStyle = '#d3e6f7'; c.fillRect(0, 39, 34, 1);
    if (side === 'right') {
      c.fillStyle = '#ffffff'; c.fillRect(26, 31, 7, 6); c.fillRect(27, 26, 5, 5); c.fillStyle = '#26283b'; c.fillRect(28, 28, 1, 1); c.fillRect(30, 28, 1, 1); c.fillRect(27, 24, 5, 2); c.fillStyle = '#d8483e'; c.fillRect(27, 31, 5, 1); c.fillRect(31, 32, 1, 2);
    }
  });
  return <div className={`corner ${side}`}>{art}</div>;
}
