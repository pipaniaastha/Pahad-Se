import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, evaluate, LIMITS, MANALI_SISSU, tripProblem, whatWouldChange } from './engine/rules';
import { asSnow, degrees, plainSnow, SKY_WORDS, summary } from './engine/levels';
import type { Answer, ForecastHour, Gate, GateResult, Inputs, Result, Route, Trip } from './engine/types';
import { ORDERS, ORDERS_CHECKED_AT } from './data/orders';
import { findRoute, MANALI_SISSU_SPOTS, RouteError, routeForecast, type FoundRoute } from './data/route';
import { REPLAYS, replayInputs } from './data/replays';
import { DayWeather, TripSteps, type PlaceWeather } from './TripParts';
import { Details, policeSearch } from './Details';
import { canMove, clockAt, fiveDays, GATE, moveTo, niceDate, nightsOf, setTime as moveTime, SHORT, stamp, toHours, town } from './format';
import { DaySlider, whereAt } from './DaySlider';
import { PixelScene } from './PixelScene';
import { CAR_LIST, firstPlan, WelcomeCard, type Party, type Plan } from './WelcomeCard';

const TITLE: Record<Answer, string> = { DONT_GO: 'Don’t go.', CALL_FIRST: 'Call first.', NO_CONFLICT: 'No conflict found.' };

const nowIST = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

const LOW_ROAD_M = 1000; // below this, with no snow forecast, there is nothing for us to check

const tripFrom = (p: Plan): Trip => ({
  car: p.car, chains: p.chains, date: p.date, returnDate: p.oneWay ? p.date : p.backDate, leaveManali: p.goAt, leaveSissu: p.backAt, hasRoom: p.hasRoom, oneWay: p.oneWay,
});
/** What the card shows when it opens again: the places they picked and every change made since. */
const planFrom = (p: Plan, t: Trip): Plan => ({
  ...p, car: t.car, chains: !!t.chains, hasRoom: t.hasRoom, date: t.date, backDate: t.returnDate, goAt: t.leaveManali, backAt: t.leaveSissu, oneWay: !!t.oneWay,
});

/** A quick way to read one hour of forecast. Each amount covers the hour that ends at its label. */
function reader(name: string, forecast: ForecastHour[]): PlaceWeather {
  const byTime = new Map(forecast.map((h) => [h.time, h]));
  return { name, at: (date, hour) => {
    const next = Math.floor(hour) + 1;
    return byTime.get(`${addDays(date, Math.floor(next / 24))}T${String(next % 24).padStart(2, '0')}:00`);
  } };
}

export default function App() {
  const [plan, setPlan] = useState<Plan>(() => firstPlan(nowIST())); // what the card asked
  const [trip, setTrip] = useState<Trip>(() => tripFrom(plan));
  const [planned, setPlanned] = useState(plan.date); // the first day shown on top
  const [pastDay, setPastDay] = useState<string | null>(null); // a replay, or null for their own trip
  const mine = useRef(trip); // their own trip, kept while they look at a past day
  const replay = REPLAYS.find((x) => x.id === pastDay);

  const [found, setFound] = useState<FoundRoute>({ route: MANALI_SISSU, spots: MANALI_SISSU_SPOTS, km: null });
  const [finding, setFinding] = useState(false);
  const [live, setLive] = useState<{ inputs: Inputs; each: ForecastHour[][] } | null>(null);
  const [lost, setLost] = useState<string | null>(null); // why a road could not be checked
  const [time, setTime] = useState(nowIST);

  const [asking, setAsking] = useState(true); // the welcome card
  const [party, setParty] = useState<Party>(plan.party);
  const [place, setPlace] = useState(1);
  const [sunAt, setSunAt] = useState<number | null>(null); // the hour they dragged the sun to
  const asked = useRef(0);

  const start = async (p: Plan) => {
    const id = ++asked.current;
    setAsking(false); setPastDay(null); setPlan(p); setParty(p.party); setTrip(tripFrom(p)); setPlanned(p.date);
    setPlace(1); setLost(null); setLive(null); setFinding(true);
    try {
      const f = await findRoute(p.from!, p.to!);
      if (id === asked.current) { setLive(null); setFound({ ...f }); } // never show the last road’s forecast for this one
    } catch (e) {
      if (id === asked.current) setLost(e instanceof RouteError ? e.message : 'The map did not answer. Try again in a minute.');
    }
    if (id === asked.current) setFinding(false);
  };
  const look = (id: string) => { if (!replay) mine.current = trip; setPastDay(id); setTrip(REPLAYS.find((x) => x.id === id)!.trip); };
  const goBack = () => { setPastDay(null); setTrip(mine.current); };

  useEffect(() => {
    let gone = false;
    const load = async () => {
      const base = { orders: ORDERS, ordersCheckedAt: ORDERS_CHECKED_AT, news: [] };
      try {
        const { hours: forecast, each, topM } = await routeForecast(found.spots, LIMITS.snowTempC);
        if (gone) return;
        if (topM < LOW_ROAD_M && !forecast.some((h) => asSnow(h) > 0)) setLost(`No snow on this road. It stays below ${LOW_ROAD_M.toLocaleString('en-IN')} m, and PahadSe checks snowy mountain roads.`);
        setLive({ inputs: { ...base, now: nowIST(), forecast, forecastCheckedAt: nowIST() }, each });
      } catch {
        // A failed check must show as a failed check, never as a dry day.
        if (!gone) setLive({ inputs: { ...base, now: nowIST(), forecast: [], forecastCheckedAt: null }, each: [] });
      }
    };
    void load();
    return () => { gone = true; };
  }, [found]);
  useEffect(() => {
    const tick = setInterval(() => { setTime(nowIST()); setLive((v) => v && { ...v, inputs: { ...v.inputs, now: nowIST() } }); }, 60_000);
    return () => clearInterval(tick);
  }, []);

  const route = replay ? MANALI_SISSU : found.route;
  const from = replay ? 'Manali' : town(finding || lost ? plan.from!.name : route.from);
  const to = replay ? 'Sissu' : town(finding || lost ? plan.to!.name : route.to);
  const inputs = useMemo(() => (replay ? replayInputs(replay.now) : finding ? null : live?.inputs ?? null), [replay, live, finding]);
  const now = inputs?.now ?? time;
  const problem = replay ? null : lost ?? (finding ? null : tripProblem(trip, now, route));
  const r = !problem && inputs ? evaluate(trip, inputs, route) : null;
  const changes = r && inputs ? whatWouldChange(trip, inputs, route) : [];
  const fix = changes[0] && change(changes[0].label);

  // The weather at each end, and at the worst point in between.
  const places = useMemo<PlaceWeather[]>(() => {
    if (!inputs) return [];
    const each = live?.each ?? [];
    if (replay) return [reader('Atal Tunnel', inputs.forecast)];
    if (!each.length) return [reader(`${from} to ${to}`, [])];
    const tunnel = route.orders === 'full';
    return [reader(from, each[0]), tunnel ? reader('Atal Tunnel', each[1]) : reader('Worst point on the way', inputs.forecast), reader(to, each[each.length - 1])];
  }, [inputs, live, replay, from, to, route]);
  const here = places[Math.min(place, places.length - 1)];

  const nights = trip.oneWay ? 0 : nightsOf(trip);
  const view = trip.oneWay ? 'up' : 'back'; // the picture shows the drive home, because that is the question
  const day = view === 'back' ? trip.returnDate : trip.date;
  const hour = sunAt ?? toHours(view === 'back' ? trip.leaveSissu : trip.leaveManali);
  // A new time or day puts the sun back at the time they set off.
  useEffect(() => setSunAt(null), [trip.date, trip.returnDate, trip.leaveManali, trip.leaveSissu, trip.oneWay, pastDay]);
  const at = here?.at(day, hour);
  const sky = summary([at]);
  const days = fiveDays(planned, trip, time);
  const pickDay = (t: Trip) => { if (!days.includes(t.date)) setPlanned(t.date); setTrip(t); };
  const fixNight = !lost && !!problem?.includes('stay a night') && canMove({ ...trip, returnDate: addDays(trip.returnDate, 1) }, trip.date, now);

  const later = moveTime(trip, 'back', toHours(trip.leaveSissu), route, now);
  const fixTime = !lost && problem && !tripProblem(later, now, route) ? later : null;

  return (
    <>
      <div className={`stage ${r?.answer ?? ''} ${hour >= 16.9 || hour < 6.6 ? 'late' : ''}`}>
        <PixelScene up={r?.up.status ?? 'CALL_FIRST'} back={r?.back.status ?? 'CALL_FIRST'} car={trip.car} tunnel={route.orders !== 'none'}
          hour={hour} driveHours={route.hours} sameDay={nights === 0} leave={toHours(trip.leaveManali)} goHome={toHours(trip.leaveSissu)} oneWay={!!trip.oneWay} snowAt={() => (at ? asSnow(at) : 0)}
          onCar={() => setTrip((t) => ({ ...t, car: CAR_LIST[(CAR_LIST.indexOf(t.car) + 1) % CAR_LIST.length] }))} />

        <header>
          <p className="brand">PahadSe</p>
          <button className="where" onClick={() => setAsking(true)}>{from} to {to}<span>Change trip</span></button>
          {replay ? (
            <div className="pastday"><b>Past day: {replay.tab}</b><button onClick={goBack}>Back to my trip</button></div>
          ) : (
            <nav aria-label="Your day and the next four">
              {days.map((d) => {
                const t = moveTo(trip, d); const ok = canMove(trip, d, now);
                const a = ok && inputs && !lost && !tripProblem(t, now, route) ? evaluate(t, inputs, route).answer : null;
                return <button key={d} aria-pressed={d === trip.date} disabled={!ok && d !== trip.date} onClick={() => pickDay(t)}>{niceDate(d).replace(',', '').split(' ').slice(0, 2).join(' ')}<i> {niceDate(d).split(' ').pop()}</i><small className={a ?? ''}>{a ? SHORT[a] : '…'}</small></button>;
              })}
            </nav>
          )}
        </header>

        <p className="clock">
          <b>{clockAt(hour)}</b>{' '}
          <span>{sky ? `${SKY_WORDS[sky.sky]}, ${degrees(sky.tempC)}` : lost ? 'Not checked' : inputs ? 'No forecast' : 'Checking…'}</span>
          {here && <small><span>{whereAt(trip, route, hour, r)}{nights > 0 ? `, ${niceDate(day)}` : ''}</span><span>Weather at {here.name === 'Atal Tunnel' ? 'the Atal Tunnel' : here.name.startsWith('Worst') ? 'the worst point' : here.name}</span></small>}
        </p>

        <main>
          <h1>{trip.oneWay ? 'Will we get there?' : nights ? 'Will we get home?' : 'Will we get home tonight?'}</h1>
          <div className="board" aria-live="polite">
            {problem ? <><p>{problem}</p><div className="acts">{fixTime && <button className="fix" onClick={() => setTrip(fixTime)}>Start back at {clockAt(toHours(fixTime.leaveSissu))}</button>}{fixNight && <button className="fix" onClick={() => setTrip({ ...trip, returnDate: addDays(trip.returnDate, 1), leaveSissu: '10:00' })}>Stay one night</button>}<button className="fix" onClick={() => setAsking(true)}>Change trip</button></div></> : !r ? <p>Checking the road and the forecast…</p> : (
              <>
                <h2>{TITLE[r.answer]}</h2>
                <p>{plainSnow(mainReason(r)?.text ?? 'Nothing in our sources goes against this trip.')}</p>
                <div className="acts">{fix && <button className="fix" onClick={() => setTrip(fix(trip))}>Try: {changes[0].label[0].toLowerCase() + changes[0].label.slice(1)}</button>}
                {!fix && r.answer !== 'NO_CONFLICT' && (route.orders === 'none'
                  ? <a className="fix" href={policeSearch(route)} target="_blank" rel="noreferrer">Find the police number</a>
                  : <a className="fix" href="tel:01902225630">Call 01902-225630</a>)}<Proof key={`${pastDay}${r.answer}${mainReason(r)?.code}`} r={r} inputs={inputs!} route={route} /></div>
              </>
            )}
          </div>
        </main>

        {r && <><GateSign gate="up" g={r.up} />{!trip.oneWay && <GateSign gate="back" g={r.back} />}</>}
        {!lost && <DaySlider hour={hour} setHour={setSunAt} day={day} place={here} />}
        {!lost && <a className="more" href="#trip">See your trip<i aria-hidden="true" /></a>}
        <p className="town start">{from}</p><p className="town end">{to}</p>
      </div>

      {!lost && !finding && (
        <div className="below">
          <TripSteps trip={trip} set={setTrip} route={route} now={now} places={places} answer={r?.answer ?? null} text={problem ?? (r ? mainReason(r)?.text ?? 'Nothing in our sources goes against this trip.' : 'Checking the forecast…')} />
          <DayWeather trip={trip} route={route} places={places} place={place} setPlace={setPlace} loading={!inputs} />
          {r && inputs && <Details r={r} trip={trip} inputs={inputs} set={pickDay} choose={look} replay={replay} found={found} route={route} party={party} days={days} />}
        </div>
      )}

      <WelcomeCard open={asking} now={time} onClose={() => setAsking(false)} onPlan={start} start={planFrom(plan, replay ? mine.current : trip)} />
    </>
  );
}

/** Who said it, when, and the link. It stays out of the picture until someone asks. */
function Proof({ r, inputs, route }: { r: Result; inputs: Inputs; route: Route }) {
  const [open, setOpen] = useState(false);
  const top = mainReason(r);
  const order = top?.kind === 'order' ? inputs.orders.find((o) => o.url === top.source?.url) : undefined;
  const news = top?.kind === 'news' ? top.source : undefined;
  return (
    <div className="proof" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button className="who-said" aria-expanded={open} onClick={() => setOpen(!open)}>Who says?</button>
      {open && (
        <div className="note">
          <button className="shut" aria-label="Close" onClick={() => setOpen(false)}>×</button>
          <b>{order ? (order.sourceKind === 'news' ? 'News report' : 'Government notice') : news ? 'News report' : top?.kind === 'snow' ? 'Our snow warning' : 'What we checked'}</b>
          <p>{order ? niceDate(order.issuedAt) : stamp(inputs.forecastCheckedAt)}</p>
          <p><a href={order?.url ?? news?.url ?? 'https://open-meteo.com/'} target="_blank" rel="noreferrer">{order ? `Read it on ${order.sourceName}` : news ? `Read it on ${news.name}` : 'Forecast by Open-Meteo'}</a></p>
          <p>{order ? (order.sourceKind === 'news' ? 'This is not the original order.' : '') : news ? '' : route.orders === 'none' ? 'Road orders are not checked here.' : top?.kind === 'snow' ? 'This is not a police order.' : 'No order was found.'}</p>
        </div>
      )}
    </div>
  );
}

// The reason worth showing first, when several apply.
const FIRST = ['closed', 'car', 'room', 'return', 'early', 'late', 'heavy-back', 'heavy-up', 'bike', 'news', 'heavy-later', 'old-order', 'stale-forecast', 'no-forecast', 'tunnel-hours', 'orders-unknown'];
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

function GateSign({ gate, g }: { gate: Gate; g: GateResult }) {
  return <p className={`sign ${gate} ${g.status}`}>{gate === 'up' ? 'Way up' : 'Way back'}<b>{GATE[g.status]}</b></p>;
}

