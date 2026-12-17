import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, clock, evaluate, LIMITS, MANALI_SISSU, tripProblem, whatWouldChange } from './engine/rules';
import type { Answer, Gate, GateResult, Inputs, Result, Route, Trip } from './engine/types';
import { ORDERS, ORDERS_CHECKED_AT } from './data/orders';
import { POINT } from './data/forecast';
import { findRoute, RouteError, routeForecast, type FoundRoute } from './data/route';
import { REPLAYS, replayInputs } from './data/replays';
import { PixelScene } from './PixelScene';
import { CAR_LABEL, CAR_LIST, CarPic, dayName, firstPlan, WelcomeCard, type Party, type Plan } from './WelcomeCard';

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

const LOW_ROAD_M = 1000; // below this, with no snow forecast, there is nothing for us to check

export default function App() {
  const [mode, setMode] = useState<string>('dec4'); // a replay id, or "live"
  const replay = REPLAYS.find((r) => r.id === mode);
  const [trip, setTrip] = useState<Trip>(() => REPLAYS.find((r) => r.id === 'dec4')!.trip);
  const [live, setLive] = useState<Inputs | null>(null);
  const [loading, setLoading] = useState(false);

  const [found, setFound] = useState<FoundRoute>({ route: MANALI_SISSU, spots: [POINT], km: null });
  const [lost, setLost] = useState<string | null>(null); // why a road could not be found
  const [playing, setPlaying] = useState(false); // the sky moves only after someone presses play
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const hold = () => { setPlaying(false); setPausedAt(null); }; // rest at the slider's time
  const [asking, setAsking] = useState(true); // the welcome card
  const [party, setParty] = useState<Party>({ kids: false, elders: false });
  const [tried, setTried] = useState<Plan>(() => firstPlan(nowIST()));
  const asked = useRef(0);
  const route = replay ? MANALI_SISSU : found.route;

  const choose = (id: string) => {
    asked.current++; setLost(null); setMode(id); hold();
    setTrip(REPLAYS.find((x) => x.id === id)!.trip);
  };
  const start = async (p: Plan) => {
    const id = ++asked.current;
    setAsking(false); setParty(p.party); setTried(p); hold();
    setMode('live'); setLost(null); setLoading(true); setLive(null);
    setTrip({ car: p.car, chains: p.chains, date: p.date, returnDate: p.oneWay ? p.date : p.backDate, leaveManali: p.goAt, leaveSissu: p.backAt, hasRoom: p.hasRoom, oneWay: p.oneWay });
    try {
      const f = await findRoute(p.from!, p.to!);
      if (id === asked.current) setFound({ ...f });
    } catch (e) {
      if (id === asked.current) { setLost(e instanceof RouteError ? e.message : 'The map did not answer. Try again in a minute.'); setLoading(false); }
    }
  };

  useEffect(() => {
    if (mode !== 'live') return;
    let gone = false;
    const load = async () => {
      setLoading(true);
      const base = { orders: ORDERS, ordersCheckedAt: ORDERS_CHECKED_AT, news: [] };
      try {
        const { hours: forecast, topM } = await routeForecast(found.spots, LIMITS.snowTempC);
        if (gone) return;
        if (topM < LOW_ROAD_M && !forecast.some((h) => h.tempC <= LIMITS.snowTempC && h.mm > 0)) setLost(`No snow on this road. It stays below ${LOW_ROAD_M.toLocaleString('en-IN')} m, and PahadSe checks snowy mountain roads.`);
        setLive({ ...base, now: nowIST(), forecast, forecastCheckedAt: nowIST() });
      } catch {
        // A failed check must show as a failed check, never as a dry day.
        if (!gone) setLive({ ...base, now: nowIST(), forecast: [], forecastCheckedAt: null });
      }
      if (!gone) setLoading(false);
    };
    void load();
    const tick = setInterval(() => setLive((v) => v && { ...v, now: nowIST() }), 60_000);
    return () => { gone = true; clearInterval(tick); };
  }, [mode, found]);

  const inputs = useMemo(() => (replay ? replayInputs(replay.now) : live), [replay, live]);
  const problem = lost ?? tripProblem(trip, inputs?.now ?? nowIST(), route);

  const r = !problem && inputs && !loading ? evaluate(trip, inputs, route) : null;
  const changes = r && inputs ? whatWouldChange(trip, inputs, route) : [];
  const fix = changes[0] && change(changes[0].label);
  const oneWay = !!trip.oneWay;
  const slide = oneWay ? 'leaveManali' as const : 'leaveSissu' as const; // the time the slider moves
  const hour = toHours(trip[slide] || '14:00');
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
  const overnight = !oneWay && trip.returnDate !== trip.date;
  const from = oneWay || overnight ? 6 : 10; // where the slider starts
  const tooSoon = !lost && !!problem && problem.includes('stay a night');

  return (
    <>
      <div className={`stage ${r?.answer ?? ''} ${shown >= 16.9 || shown < 6.6 ? 'late' : ''}`}>
        <PixelScene up={r?.up.status ?? 'CALL_FIRST'} back={r?.back.status ?? 'CALL_FIRST'} car={trip.car} tunnel={route.orders !== 'none'}
          playing={playing} pausedAt={pausedAt} onEnd={hold}
          leave={toHours(trip.leaveManali || '09:00')} home={toHours(trip.leaveSissu || '14:00') + nights * 24} oneWay={oneWay} snowAt={trip.date ? snowAt : () => 0} onClock={setNow}
          onCar={() => setTrip((t) => ({ ...t, car: CAR_LIST[(CAR_LIST.indexOf(t.car) + 1) % CAR_LIST.length] }))} />

        <header>
          <p className="brand">PahadSe</p>
          <button className="where" onClick={() => setAsking(true)}>{mode === 'live' && (lost || loading) ? `${tried.from?.name} to ${tried.to?.name}` : `${route.from.split(',')[0]} to ${route.to.split(',')[0]}`}<span>Change trip</span></button>
          <nav aria-label="Choose a day">
            <button aria-pressed={mode === 'live'} onClick={() => setAsking(true)}>My trip</button>
            {REPLAYS.map((x) => <button key={x.id} aria-pressed={mode === x.id} aria-label={`Replay ${x.tab}`} onClick={() => choose(x.id)}>{x.tab}</button>)}
          </nav>
        </header>

        <p className="clock" ><b>{clock(`${String(Math.floor(shown)).padStart(2, '0')}:${shown % 1 >= 0.5 ? '30' : '00'}`)}</b><span>{falling > 0 ? `snow ${Math.round(falling * 10) / 10} mm/h` : snow.size ? 'no snow' : 'no forecast'}</span>
          <button onClick={() => { if (playing) { setPausedAt(now); setPlaying(false); } else setPlaying(true); }}>{playing ? 'Stop' : pausedAt !== null ? 'Carry on' : 'Play the day'}</button></p>

        <main>
          <h1>{oneWay ? 'Will we get there?' : overnight ? 'Will we get home?' : 'Will we get home tonight?'}</h1>
          <div className="board" aria-live="polite">
            {problem ? <><p>{problem}</p>{tooSoon && <button className="fix" onClick={() => setTrip({ ...trip, returnDate: addDays(trip.returnDate, 1), leaveSissu: '10:00' })}>Stay one night</button>} <button className="fix" onClick={() => setAsking(true)}>Change trip</button></> : !r ? <p>Checking the forecast…</p> : (
              <>
                <h2>{TITLE[r.answer]}</h2>
                <p>{mainReason(r)?.text ?? 'Nothing in our sources goes against this trip.'}</p>
                {r.answer !== 'DONT_GO' && (party.kids || party.elders) && <p className="care">{party.kids ? 'With kids: pack snacks, milk and dry clothes.' : 'With grandparents: carry medicines for two days.'}</p>}
                {fix && <button className="fix" onClick={() => setTrip(fix(trip))}>Try: {changes[0].label[0].toLowerCase() + changes[0].label.slice(1)}</button>}
                {!fix && r.answer !== 'NO_CONFLICT' && (route.orders === 'none'
                  ? <a className="fix" href={policeSearch(route)} target="_blank" rel="noreferrer">Find the police number</a>
                  : <a className="fix" href="tel:01902225630">Call 01902-225630</a>)}
              </>
            )}
          </div>
          {r && inputs && <Proof r={r} inputs={inputs} route={route} />}
        </main>

        {r && <><GateSign gate="up" g={r.up} />{!oneWay && <GateSign gate="back" g={r.back} />}</>}
        <p className="town start">{route.from.split(',')[0]}</p><p className="town end">{route.to.split(',')[0]}</p>

        <form className="controls" onSubmit={(e) => e.preventDefault()}>
          <div className="cars" role="group" aria-label="Your car">
            {CAR_LIST.map((c) => <button type="button" key={c} aria-pressed={trip.car === c} onClick={() => up({ car: c })}><CarPic car={c} />{CAR_LABEL[c]}</button>)}
          </div>
          {mode === 'live' && <p className="dates"><b>{dayName(trip.date, nowIST())}</b>{oneWay ? 'One way' : overnight ? `Back ${dayName(trip.returnDate, nowIST())}` : 'Back the same day'}</p>}
          <label className="time"><span><span>Leave {(oneWay ? route.from : route.to).split(',')[0]} at <b>{trip[slide] ? clock(trip[slide]) : '…'}</b></span><span>Snow each hour</span></span>
            <SnowBars from={from} at={(h) => (trip.returnDate ? snowAt(h + (oneWay ? 0 : nights * 24)) : 0)} />
            <input type="range" onPointerDown={hold} min={from} style={{ '--dusk': `${((17.2 - from) / (22 - from)) * 100}%` } as CSSProperties} max={22} step={0.5} value={hour || 14} aria-valuetext={trip[slide] && clock(trip[slide])}
              onChange={(e) => { const v = Number(e.target.value); hold(); up({ [slide]: `${String(Math.floor(v)).padStart(2, '0')}:${v % 1 ? '30' : '00'}` }); }} />
          </label>
        </form>
      </div>

      <WelcomeCard open={asking} now={nowIST()} onClose={() => setAsking(false)} onPlan={start}
        start={mode === 'live' ? { ...tried, car: trip.car, chains: !!trip.chains, hasRoom: trip.hasRoom, goAt: trip.leaveManali, backAt: trip.leaveSissu, backDate: trip.returnDate } : tried}
        onWatch={() => { setAsking(false); choose('dec4'); setPlaying(true); }} />

      {inputs && !lost && <Details party={party} r={r} trip={trip} inputs={inputs} set={setTrip} note={replay} found={replay ? null : found} route={route} />}
    </>
  );
}

const toHours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;

/** Forecast snow for each hour, lined up with the slider below it. */
function SnowBars({ at, from }: { at: (hour: number) => number; from: number }) {
  const hours = Array.from({ length: 22 - from }, (_, i) => at(from + i));
  return <span className="bars" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }} role="img" aria-label={hours.some((m) => m > 0) ? 'Snow forecast for each hour' : 'No snow forecast'}>{hours.map((m, i) => <i key={i} style={{ height: m > 0 ? `${Math.min(100, 14 + m * 15)}%` : '0' }} />)}</span>;
}

/** A small note under the board: who said it, when, and the link. */
function Proof({ r, inputs, route }: { r: Result; inputs: Inputs; route: Route }) {
  const top = mainReason(r);
  const order = top?.kind === 'order' ? inputs.orders.find((o) => o.url === top.source?.url) : undefined;
  if (order) return (
    <p className="proof"><b>{order.sourceKind === 'news' ? 'News report' : 'Government notice'}</b> {niceDate(order.issuedAt)}<br />
      <a href={order.url} target="_blank" rel="noreferrer">Read it on {order.sourceName}</a>{order.sourceKind === 'news' && <span>Not the original order</span>}</p>
  );
  if (top?.kind === 'news' && top.source) return <p className="proof"><b>News report</b><br /><a href={top.source.url} target="_blank" rel="noreferrer">Read it on {top.source.name}</a></p>;
  return (
    <p className="proof"><b>{top?.kind === 'snow' ? 'Our snow warning' : 'What we checked'}</b> {stamp(inputs.forecastCheckedAt)}<br />
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Forecast by Open-Meteo</a><span>{route.orders === 'none' ? 'Road orders not checked' : top?.kind === 'snow' ? 'Not a police order' : 'No order found'}</span></p>
  );
}

// The reason worth showing first, when several apply.
const FIRST = ['closed', 'car', 'room', 'return', 'early', 'late', 'heavy-back', 'heavy-up', 'bike', 'news', 'heavy-later', 'stale-forecast', 'no-forecast', 'tunnel-hours', 'orders-unknown'];
function mainReason(r: Result) {
  const all = [...r.up.reasons, ...r.back.reasons].filter((x) => x.level === r.answer);
  const rank = (c: string) => (FIRST.includes(c) ? FIRST.indexOf(c) : 99);
  return all.sort((a, b) => rank(a.code) - rank(b.code))[0];
}

function change(label: string): ((t: Trip) => Trip) | undefined {
  if (label === 'Go in a 4x4') return (t) => ({ ...t, car: '4x4' });
  if (label === 'Fit snow chains') return (t) => ({ ...t, chains: true });
  if (label === 'Book a room in Lahaul') return (t) => ({ ...t, hasRoom: true });
  if (label.endsWith(' by 2 PM') && !label.includes(' and ')) return (t) => ({ ...t, leaveSissu: '14:00' });
}

const policeSearch = (r: Route) => `https://www.google.com/search?q=${encodeURIComponent(`police control room number ${r.to}`)}`;

function GateSign({ gate, g }: { gate: Gate; g: GateResult }) {
  return <p className={`sign ${gate} ${g.status}`}>{gate === 'up' ? 'Way up' : 'Way back'}<b>{SHORT[g.status]}</b></p>;
}

function Details({ r, trip, inputs, set, note, found, route, party }: {
  party: Party;
  r: Result | null; trip: Trip; inputs: Inputs; set: (t: Trip) => void; note?: { now: string; note: string }; found: FoundRoute | null; route: Route;
}) {
  const tracked = route.orders !== 'none';
  const up = (o: Partial<Trip>) => set({ ...trip, ...o });
  const sources = r ? [...new Map([...r.up.reasons, ...r.back.reasons].flatMap((x) => (x.source ? [[x.source.url, x.source] as const] : []))).values()] : [];
  return (
    <div className="below">
      <details>
        <summary>Change more</summary>
        <div className="row">
          <label>Leave {route.from}<input type="time" value={trip.leaveManali} onChange={(e) => up({ leaveManali: e.target.value })} /></label>
          {trip.car === 'small' && <label className="tick"><input type="checkbox" checked={!!trip.chains} onChange={(e) => up({ chains: e.target.checked })} />We have snow chains</label>}
          {tracked && <label className="tick"><input type="checkbox" checked={trip.hasRoom} onChange={(e) => up({ hasRoom: e.target.checked })} />Room booked in Lahaul</label>}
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
              {tracked ? <><p><a href="tel:01902225630">01902-225630</a> Kullu emergency centre</p>
              <p><a href="tel:8988092298">89880-92298</a> Lahaul-Spiti police</p></> : <p><a href={policeSearch(route)} target="_blank" rel="noreferrer">Find the police number for {route.to}</a></p>}
              <p><a href="tel:112">112</a> Emergency</p>
            </section>
            <section><h3>Pack</h3><p>Food, water, warm clothes, medicines and a charged phone. Have a confirmed room too, in case you are held at {route.to}.</p>{party.kids && <p>For kids: snacks, milk or formula, dry socks and gloves, a blanket, and any medicine they take.</p>}{party.elders && <p>For grandparents: medicines for two days, warm layers and a blanket.</p>}</section>
            <section><h3>If snow starts up there</h3><p>Stay sheltered. Call the police before moving.</p></section>
            {r.advice.length > 0 && <section><h3>Good to know</h3>{r.advice.map((a) => <p key={a}>{a}</p>)}</section>}
          </div>
        </details>
        <details>
          <summary>Sources</summary>
          <div className="cols">
            <section>{sources.map((x) => <p key={x.url}>{x.kind === 'news' ? 'News report' : 'Official order'}: <a href={x.url}>{x.name}</a></p>)}
              <p>{tracked ? `Orders checked ${stamp(inputs.ordersCheckedAt)}.` : 'Road orders are not tracked here yet.'}</p><p>Forecast checked {stamp(inputs.forecastCheckedAt)}, from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).</p></section>
<section><p>{found?.km ? <>Snow is checked at {found.spots.length} points along {found.km} km of road. The snowiest point counts each hour. We allow {route.hours} hours each way. Road from <a href="https://project-osrm.org/">OSRM</a>, place search by <a href="https://photon.komoot.io/">Photon</a>, map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.</>
              : <>Snow is checked at one point near the tunnel ({POINT.lat}° N, {POINT.lon}° E, 3,060 m).</>} The snow limits are ours, not official.</p></section>
            {note && <section><p><b>Replay.</b> The app knows only what was published by {stamp(note.now)}. {note.note}</p></section>}
          </div>
        </details>
      </>}
      <p className="promise">{note ? `Replay of ${niceDate(trip.date)}, checked the evening before. ` : ''}An answer here is not a promise about the road.</p>
    </div>
  );
}
