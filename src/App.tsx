import { useEffect, useMemo, useState } from 'react';
import { addDays, clock, evaluate, LIMITS, tripProblem, whatWouldChange } from './engine/rules';
import type { Answer, Car, Gate, GateResult, Inputs, Result, Trip } from './engine/types';
import { ORDERS, ORDERS_CHECKED_AT } from './data/orders';
import { liveForecast, POINT } from './data/forecast';
import { REPLAYS, replayInputs } from './data/replays';
import { PixelScene } from './PixelScene';

const TITLE: Record<Answer, string> = { DONT_GO: 'Don’t go.', CALL_FIRST: 'Call first.', NO_CONFLICT: 'No conflict found.' };
const SHORT: Record<Answer, string> = { DONT_GO: 'Blocked', CALL_FIRST: 'Call first', NO_CONFLICT: 'No conflict' };

const nowIST = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const niceDate = (d: string) =>
  new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const stamp = (t: string | null) => (t ? `${niceDate(t)}, ${clock(t)}` : 'not checked');

export default function App() {
  const [mode, setMode] = useState<string>('dec4'); // a replay id, or "live"
  const replay = REPLAYS.find((r) => r.id === mode);
  const [trip, setTrip] = useState<Trip>(() => REPLAYS.find((r) => r.id === 'dec4')!.trip);
  const [live, setLive] = useState<Inputs | null>(null);
  const [loading, setLoading] = useState(false);

  const choose = (id: string) => {
    setMode(id);
    const r = REPLAYS.find((x) => x.id === id);
    if (r) return setTrip(r.trip);
    const tomorrow = addDays(nowIST().slice(0, 10), 1);
    setTrip({ car: 'small', date: tomorrow, returnDate: tomorrow, leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false });
  };

  useEffect(() => {
    if (mode !== 'live') return;
    let gone = false;
    const load = async () => {
      setLoading(true);
      const base = { orders: ORDERS, ordersCheckedAt: ORDERS_CHECKED_AT, news: [] };
      try {
        const forecast = await liveForecast();
        if (!gone) setLive({ ...base, now: nowIST(), forecast, forecastCheckedAt: nowIST() });
      } catch {
        // A failed check must show as a failed check, never as a dry day.
        if (!gone) setLive({ ...base, now: nowIST(), forecast: [], forecastCheckedAt: null });
      }
      if (!gone) setLoading(false);
    };
    void load();
    const tick = setInterval(() => setLive((v) => v && { ...v, now: nowIST() }), 60_000);
    return () => { gone = true; clearInterval(tick); };
  }, [mode]);

  const inputs = useMemo(() => (replay ? replayInputs(replay.now) : live), [replay, live]);
  const problem = tripProblem(trip, inputs?.now ?? nowIST());

  const r = !problem && inputs && !loading ? evaluate(trip, inputs) : null;
  const changes = r && inputs ? whatWouldChange(trip, inputs) : [];
  const hour = toHours(trip.leaveSissu || '14:00');
  const nights = trip.returnDate && trip.date ? Math.round((Date.parse(trip.returnDate) - Date.parse(trip.date)) / 86_400_000) : 0;
  const [now, setNow] = useState(9); // the clock in the picture, in hours from the first midnight
  const snow = useMemo(() => new Map((inputs?.forecast ?? []).map((h) => [h.time, h.tempC <= LIMITS.snowTempC ? h.mm : 0])), [inputs]);
  // Each forecast amount covers the hour that ends at its label.
  const snowAt = (h: number) => {
    const next = Math.floor(h) + 1;
    return snow.get(`${addDays(trip.date, Math.floor(next / 24))}T${String(next % 24).padStart(2, '0')}:00`) ?? 0;
  };
  const shown = ((now % 24) + 24) % 24;
  const falling = trip.date ? snowAt(now) : 0;
  const up = (o: Partial<Trip>) => setTrip({ ...trip, ...o });
  const overnight = trip.returnDate !== trip.date;

  return (
    <>
      <div className={`stage ${r?.answer ?? ''} ${shown >= 16.9 || shown < 6.6 ? 'late' : ''}`}>
        <PixelScene up={r?.up.status ?? 'CALL_FIRST'} back={r?.back.status ?? 'CALL_FIRST'} car={trip.car} day={`${mode}${trip.date}`}
          leave={toHours(trip.leaveManali || '09:00')} home={hour + nights * 24} snowAt={trip.date ? snowAt : () => 0} onClock={setNow}
          onCar={() => setTrip((t) => ({ ...t, car: t.car === 'small' ? '4x4' : 'small' }))} />

        <header>
          <p className="brand">PahadSe</p>
          <nav aria-label="Choose a day">
            <button aria-pressed={mode === 'live'} onClick={() => choose('live')}>My trip</button>
            {REPLAYS.map((x) => <button key={x.id} aria-pressed={mode === x.id} aria-label={`Replay ${x.tab}`} onClick={() => choose(x.id)}>{x.tab}</button>)}
          </nav>
        </header>

        <p className="clock" aria-hidden="true"><b>{clock(`${String(Math.floor(shown)).padStart(2, '0')}:00`)}</b>{falling > 0 ? `snow ${Math.round(falling * 10) / 10} mm/h` : snow.size ? 'no snow' : 'no forecast'}</p>

        <main>
          <h1>Will we get home tonight?</h1>
          <div className="board" aria-live="polite">
            {problem ? <p>{problem}</p> : !r ? <p>Checking the forecast…</p> : (
              <>
                <h2>{TITLE[r.answer]}</h2>
                <p>{mainReason(r)?.text ?? 'Nothing in our sources goes against this trip.'}</p>
                {changes[0] && CHANGE[changes[0].label] && <button className="fix" onClick={() => setTrip(CHANGE[changes[0].label](trip))}>Try: {changes[0].label[0].toLowerCase() + changes[0].label.slice(1)}</button>}
                {!changes[0] && r.answer !== 'NO_CONFLICT' && <a className="fix" href="tel:01902225630">Call 01902-225630</a>}
              </>
            )}
          </div>
          {r && inputs && <Proof r={r} inputs={inputs} />}
        </main>

        {r && <><GateSign gate="up" g={r.up} /><GateSign gate="back" g={r.back} /></>}

        <form className="controls" onSubmit={(e) => e.preventDefault()}>
          <div className="cars" role="group" aria-label="Your car">
            {(['small', '4x4'] as Car[]).map((c) => <button type="button" key={c} aria-pressed={trip.car === c} onClick={() => up({ car: c })}>{c === 'small' ? 'Small car' : '4x4'}</button>)}
          </div>
          {mode === 'live' && <label className="day">Going on<input type="date" value={trip.date} onChange={(e) => up({ date: e.target.value, returnDate: overnight && e.target.value ? addDays(e.target.value, 1) : e.target.value })} /></label>}
          <label className="time"><span><span>Leave Sissu at <b>{trip.leaveSissu ? clock(trip.leaveSissu) : '…'}</b></span><span>Snow each hour</span></span>
            <SnowBars at={(h) => (trip.returnDate ? snowAt(h + nights * 24) : 0)} />
            <input type="range" min={10} max={22} step={0.5} value={hour || 14} aria-valuetext={trip.leaveSissu && clock(trip.leaveSissu)}
              onChange={(e) => { const v = Number(e.target.value); up({ leaveSissu: `${String(Math.floor(v)).padStart(2, '0')}:${v % 1 ? '30' : '00'}` }); }} />
          </label>
        </form>
      </div>

      {inputs && <Details r={r} trip={trip} inputs={inputs} set={setTrip} note={replay} />}
    </>
  );
}

const toHours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;

/** Forecast snow for each hour, lined up with the slider below it. */
function SnowBars({ at }: { at: (hour: number) => number }) {
  const hours = Array.from({ length: 12 }, (_, i) => at(10 + i));
  return <span className="bars" role="img" aria-label={hours.some((m) => m > 0) ? 'Snow forecast for each hour' : 'No snow forecast'}>{hours.map((m, i) => <i key={i} style={{ height: m > 0 ? `${Math.min(100, 14 + m * 15)}%` : '0' }} />)}</span>;
}

/** A small note under the board: who said it, when, and the link. */
function Proof({ r, inputs }: { r: Result; inputs: Inputs }) {
  const top = mainReason(r);
  const order = top?.kind === 'order' ? inputs.orders.find((o) => o.url === top.source?.url) : undefined;
  if (order) return (
    <p className="proof"><b>{order.sourceKind === 'news' ? 'News report' : 'Government notice'}</b> {niceDate(order.issuedAt)}<br />
      <a href={order.url} target="_blank" rel="noreferrer">Read it on {order.sourceName}</a>{order.sourceKind === 'news' && <span>Not the original order</span>}</p>
  );
  if (top?.kind === 'news' && top.source) return <p className="proof"><b>News report</b><br /><a href={top.source.url} target="_blank" rel="noreferrer">Read it on {top.source.name}</a></p>;
  return (
    <p className="proof"><b>{top?.kind === 'snow' ? 'Our snow warning' : 'What we checked'}</b> {stamp(inputs.forecastCheckedAt)}<br />
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Forecast by Open-Meteo</a><span>{top?.kind === 'snow' ? 'Not a police order' : 'No order found'}</span></p>
  );
}

// The reason worth showing first, when several apply.
const FIRST = ['closed', 'car', 'room', 'return', 'early', 'late', 'heavy-back', 'heavy-up', 'news', 'heavy-later'];
function mainReason(r: Result) {
  const all = [...r.up.reasons, ...r.back.reasons].filter((x) => x.level === r.answer);
  const rank = (c: string) => (FIRST.includes(c) ? FIRST.indexOf(c) : 99);
  return all.sort((a, b) => rank(a.code) - rank(b.code))[0];
}

const CHANGE: Record<string, (t: Trip) => Trip> = {
  'Go in a 4x4': (t) => ({ ...t, car: '4x4' }),
  'Leave Sissu by 2 PM': (t) => ({ ...t, leaveSissu: '14:00' }),
  'Book a room in Lahaul': (t) => ({ ...t, hasRoom: true }),
};

function GateSign({ gate, g }: { gate: Gate; g: GateResult }) {
  return <p className={`sign ${gate} ${g.status}`}>{gate === 'up' ? 'Way up' : 'Way back'}<b>{SHORT[g.status]}</b></p>;
}

function Details({ r, trip, inputs, set, note }: { r: Result | null; trip: Trip; inputs: Inputs; set: (t: Trip) => void; note?: { now: string; note: string } }) {
  const up = (o: Partial<Trip>) => set({ ...trip, ...o });
  const sources = r ? [...new Map([...r.up.reasons, ...r.back.reasons].flatMap((x) => (x.source ? [[x.source.url, x.source] as const] : []))).values()] : [];
  return (
    <div className="below">
      <details>
        <summary>Change more</summary>
        <div className="row">
          <label>Leave Manali<input type="time" value={trip.leaveManali} onChange={(e) => up({ leaveManali: e.target.value })} /></label>
          <label className="tick"><input type="checkbox" checked={trip.returnDate !== trip.date} onChange={(e) => trip.date && up({ returnDate: e.target.checked ? addDays(trip.date, 1) : trip.date })} />Back the next day</label>
          <label className="tick"><input type="checkbox" checked={trip.hasRoom} onChange={(e) => up({ hasRoom: e.target.checked })} />Room booked in Lahaul</label>
        </div>
      </details>
      {r && <>
        <details>
          <summary>Why this answer?</summary>
          <div className="cols">
            {(['up', 'back'] as Gate[]).map((g) => (
              <section key={g}><h3>{g === 'up' ? 'Way up' : 'Way back'}</h3>{r[g].reasons.length ? <ul>{r[g].reasons.map((x) => <li key={x.code + x.text}>{x.text}</li>)}</ul> : <p>Nothing found.</p>}</section>
            ))}
            <section><h3>What officials allow</h3>{r.officials.map((o) => <p key={o}>{o}</p>)}</section>
            <section><h3>Our snow warning</h3><p>{r.snowWarning} This is ours, not a police order.</p></section>
          </div>
        </details>
        <details>
          <summary>Who to call and what to pack</summary>
          <div className="cols">
            <section className="calls"><h3>Call</h3>
              {/* TODO: ring both numbers before making the site public. */}
              <p><a href="tel:01902225630">01902-225630</a> Kullu emergency centre</p>
              <p><a href="tel:8988092298">89880-92298</a> Lahaul-Spiti police</p>
              <p><a href="tel:112">112</a> Emergency</p>
            </section>
            <section><h3>Pack</h3><p>Food, water, warm clothes, medicines and a charged phone. Have a confirmed room too, in case you are held at Sissu.</p></section>
            <section><h3>If snow starts up there</h3><p>Stay sheltered. Call the police before moving.</p></section>
            {r.advice.length > 0 && <section><h3>Good to know</h3>{r.advice.map((a) => <p key={a}>{a}</p>)}</section>}
          </div>
        </details>
        <details>
          <summary>Sources</summary>
          <div className="cols">
            <section>{sources.map((x) => <p key={x.url}>{x.kind === 'news' ? 'News report' : 'Official order'}: <a href={x.url}>{x.name}</a></p>)}
              <p>Orders checked {stamp(inputs.ordersCheckedAt)}.</p><p>Forecast checked {stamp(inputs.forecastCheckedAt)}, from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).</p></section>
            <section><p>Snow is checked at one point near the tunnel ({POINT.lat}° N, {POINT.lon}° E, 3,060 m). The snow limits are ours, not official.</p></section>
            {note && <section><p><b>Replay.</b> The app knows only what was published by {stamp(note.now)}. {note.note}</p></section>}
          </div>
        </details>
      </>}
      <p className="promise">{note ? `Replay of ${niceDate(trip.date)}, checked the evening before. ` : ''}An answer here is not a promise about the road.</p>
    </div>
  );
}
