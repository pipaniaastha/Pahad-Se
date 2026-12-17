import { useEffect, useMemo, useState } from 'react';
import { addDays, clock, evaluate, isRushDay, tripProblem, whatWouldChange } from './engine/rules';
import type { Answer, Car, GateResult, Inputs, Result, Trip } from './engine/types';
import { ORDERS, ORDERS_CHECKED_AT } from './data/orders';
import { liveForecast, POINT } from './data/forecast';
import { REPLAYS, replayInputs } from './data/replays';

const HEAD: Record<Answer, { title: string; sub: string }> = {
  DONT_GO: { title: 'Don’t go to Sissu', sub: 'This plan conflicts with an order, your timings or our snow warning.' },
  CALL_FIRST: { title: 'Call the police first', sub: 'Something here needs a human answer before you leave.' },
  NO_CONFLICT: { title: 'No conflict found', sub: 'In the sources we checked. This is not a promise about the road.' },
};
const SHORT: Record<Answer, string> = { DONT_GO: 'Blocked', CALL_FIRST: 'Call first', NO_CONFLICT: 'No conflict' };
const WORD: Record<Answer, string> = { DONT_GO: 'Don’t go', CALL_FIRST: 'Call the police first', NO_CONFLICT: 'No conflict found' };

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

  return (
    <>
      <div className="band" aria-hidden="true" />
      <header className="top">
        <p className="brand">PahadSe <span lang="hi">पहाड़ से</span></p>
        <p className="route">Manali to Sissu, and back</p>
      </header>

      <main>
        <h1>If we go up, will we get home tonight?</h1>

        <nav className="days" aria-label="Choose a day">
          <button className={mode === 'live' ? 'on live' : 'live'} aria-pressed={mode === 'live'} onClick={() => choose('live')}>Check my trip</button>
          <span>or replay a real day</span>
          {REPLAYS.map((r) => (
            <button key={r.id} className={mode === r.id ? 'on' : ''} aria-pressed={mode === r.id} onClick={() => choose(r.id)}>{r.tab}</button>
          ))}
        </nav>

        {replay && <p className="replay"><b>Replay.</b> It is {clock(replay.now)} on {niceDate(replay.now)}. The app sees only what was published by then.</p>}

        <div className="grid">
          <TripForm trip={trip} set={setTrip} lockDate={!!replay} />
          <section aria-live="polite">
            {problem ? <p className="notice">{problem}</p>
              : loading || !inputs ? <p className="notice">Checking the forecast…</p>
              : <Answers trip={trip} inputs={inputs} after={replay?.note} />}
          </section>
        </div>
      </main>

      <footer>
        <p>Snow is checked at one point near the tunnel ({POINT.lat}° N, {POINT.lon}° E, 3,060 m). Solang and Sissu can have different weather.</p>
        <p>Snow limits are our own starting values, not official ones. Forecast by <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).</p>
      </footer>
    </>
  );
}

function TripForm({ trip, set, lockDate }: { trip: Trip; set: (t: Trip) => void; lockDate: boolean }) {
  const up = (o: Partial<Trip>) => set({ ...trip, ...o });
  const overnight = trip.returnDate !== trip.date;
  return (
    <form className="form" onSubmit={(e) => e.preventDefault()}>
      <fieldset>
        <legend>Your car</legend>
        <div className="pick">
          {(['small', '4x4'] as Car[]).map((c) => (
            <label key={c}><input type="radio" name="car" checked={trip.car === c} onChange={() => up({ car: c })} /><span>{c === 'small' ? 'Small car' : '4x4'}</span></label>
          ))}
        </div>
      </fieldset>
      <label>Going up on
        <input type="date" value={trip.date} disabled={lockDate} onChange={(e) => up({ date: e.target.value, returnDate: overnight && e.target.value ? addDays(e.target.value, 1) : e.target.value })} />
      </label>
      <div className="two">
        <label>Leave Manali<input type="time" value={trip.leaveManali} onChange={(e) => up({ leaveManali: e.target.value })} /></label>
        <label>Leave Sissu<input type="time" value={trip.leaveSissu} onChange={(e) => up({ leaveSissu: e.target.value })} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={overnight} onChange={(e) => trip.date && up({ returnDate: e.target.checked ? addDays(trip.date, 1) : trip.date })} />Staying one night, back the next day</label>
      <label className="check"><input type="checkbox" checked={trip.hasRoom} onChange={(e) => up({ hasRoom: e.target.checked })} />We have a confirmed room in Lahaul</label>
    </form>
  );
}

function Answers({ trip, inputs, after }: { trip: Trip; inputs: Inputs; after?: string }) {
  const r = evaluate(trip, inputs);
  const changes = whatWouldChange(trip, inputs);
  const other: Car = trip.car === 'small' ? '4x4' : 'small';
  const otherAnswer = evaluate({ ...trip, car: other }, inputs).answer;
  const sources = [...new Map([...r.up.reasons, ...r.back.reasons].flatMap((x) => (x.source ? [[x.source.url, x.source] as const] : []))).values()];

  return (
    <div className={`answer ${r.answer}`}>
      <div className="verdict">
        <h2>{HEAD[r.answer].title}</h2>
        <p>{HEAD[r.answer].sub}</p>
      </div>

      <Road r={r} />

      <div className="gates">
        <GateCard title="Way up" place="Solang gate" g={r.up} />
        <GateCard title="Way back" place="Sissu gate" g={r.back} />
      </div>

      <dl className="facts">
        <dt>What officials allow</dt><dd>{r.officials.map((o) => <p key={o}>{o}</p>)}</dd>
        <dt>Our snow warning</dt><dd><p>{r.snowWarning}</p><p className="small">This is ours, not a police order.</p></dd>
        <dt>Same trip in a {other === '4x4' ? '4x4' : 'small car'}</dt><dd><p>{WORD[otherAnswer]}</p></dd>
      </dl>

      {r.answer !== 'NO_CONFLICT' && (
        <section className="change">
          <h3>What would change this answer?</h3>
          {changes.length ? <ul>{changes.map((c) => <li key={c.label}><b>{c.label}</b><span>{WORD[c.answer]}</span></li>)}</ul>
            : <p>Changing your car, return time or room does not improve it. {r.answer === 'DONT_GO' ? 'Choose another day.' : 'Call before you leave.'}</p>}
        </section>
      )}

      {r.answer !== 'NO_CONFLICT' && <Calls trip={trip} />}

      <section>
        <h3>Ready to leave?</h3>
        <ul className="ready">
          <li>A confirmed room for tonight, in case you are held on the way back</li>
          <li>Food, water, warm clothes, medicines and a charged phone</li>
          <li>A date you can change{isRushDay(trip.date) ? ', because this is a rush day' : ''}</li>
        </ul>
        {r.advice.map((a) => <p key={a} className="small">{a}</p>)}
        <p className="small">If snow starts while you are up there, stay where you are protected and call the police before moving.</p>
      </section>

      <section className="from">
        <h3>Where this comes from</h3>
        {sources.map((s) => <p key={s.url}>{s.kind === 'news' ? 'News report' : 'Official order'}: <a href={s.url}>{s.name}</a></p>)}
        <p>Orders checked {stamp(inputs.ordersCheckedAt)}. Forecast checked {stamp(inputs.forecastCheckedAt)}.</p>
        {after && <p><b>About this day:</b> {after}</p>}
      </section>
    </div>
  );
}

function GateCard({ title, place, g }: { title: string; place: string; g: GateResult }) {
  return (
    <section className={`gate ${g.status}`}>
      <p className="place">{place}</p>
      <h3>{title}: {SHORT[g.status]}</h3>
      {g.reasons.length ? <ul>{g.reasons.map((x) => <li key={x.code + x.text}>{x.text}</li>)}</ul> : <p>Nothing found against this part of your trip.</p>}
    </section>
  );
}

function Calls({ trip }: { trip: Trip }) {
  return (
    <section className="calls">
      <h3>Who to call</h3>
      {/* TODO: ring both numbers before making the site public. */}
      <p><a href="tel:01902225630">01902-225630</a> Kullu District Emergency Centre</p>
      <p><a href="tel:8988092298">89880-92298</a> Lahaul-Spiti Police Control Room</p>
      <p><a href="tel:112">112</a> Emergency</p>
      <p className="ask">Ask: “Is my {trip.car === 'small' ? 'small car' : '4x4'} allowed from Solang to Sissu on {niceDate(trip.date)}, and can I come back at {clock(trip.leaveSissu)}?”</p>
    </section>
  );
}

/** The road, drawn as a ridge with its two gates. */
function Road({ r }: { r: Result }) {
  const label = `Way up: ${SHORT[r.up.status]}. Way back: ${SHORT[r.back.status]}.`;
  const bar = (x: number, y: number, s: Answer) => (
    <g className={`bar ${s}`} transform={`translate(${x} ${y})`}>
      <rect x="-3" y="-30" width="6" height="30" rx="2" />
      <rect className="arm" x="0" y="-29" width="42" height="7" rx="2" transform={`rotate(${s === 'DONT_GO' ? 0 : s === 'CALL_FIRST' ? -32 : -72} 0 -26)`} />
    </g>
  );
  return (
    <svg className="road" viewBox="0 0 640 170" role="img" aria-label={label}>
      <path className="far" d="M0 120 70 64l46 34 72-70 58 58 50-40 84 78 62-66 54 50 60-52 84 70v44H0z" />
      <path className="near" d="M0 170v-28l150-22 120-44 60-20 70 24 120 22 120 14v54z" />
      <path className="way" d="M24 144 C120 134 160 122 258 84 M392 82 C470 98 520 106 616 120" />
      <path className="tunnel" d="M258 84 L392 82" />
      {bar(170, 119, r.up.status)}
      {bar(470, 100, r.back.status)}
      <text x="24" y="163">Manali</text>
      <text x="170" y="147" textAnchor="middle">Solang</text>
      <text x="325" y="112" textAnchor="middle">Atal Tunnel</text>
      <text x="616" y="143" textAnchor="end">Sissu</text>
    </svg>
  );
}
