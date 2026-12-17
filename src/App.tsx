import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, clock, evaluate, LIMITS, MANALI_SISSU, tripProblem, whatWouldChange } from './engine/rules';
import type { Answer, ForecastHour, Gate, GateResult, Inputs, Result, Route, Trip } from './engine/types';
import { ORDERS, ORDERS_CHECKED_AT } from './data/orders';
import { POINT } from './data/forecast';
import { findRoute, RouteError, routeForecast, type FoundRoute } from './data/route';
import { REPLAYS, replayInputs } from './data/replays';
import { pastCount, quieterDay, rush, USUAL, type RushLevel } from './engine/rush';
import { asSnow, coldLevel, COLD_MEANS, COLD_STEPS, degrees, plainSnow, snowLevel, SNOW_MEANS, SNOW_STEPS, SNOW_WORDS, type ColdLevel, type SnowLevel } from './engine/levels';
import { Icon, type IconName } from './Icon';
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

/** The forecast reaches today and nine more days. Both days of the trip must be inside it. */
const tripDays = (t: Trip, now: string) => {
  const today = now.slice(0, 10);
  const nights = Math.round((Date.parse(t.returnDate) - Date.parse(t.date)) / 86_400_000);
  return {
    open: (d: string) => (d > today || (d === today && t.leaveManali > now.slice(11, 16))) && addDays(d, nights) <= addDays(today, 9),
    move: (d: string): Trip => ({ ...t, date: d, returnDate: addDays(d, nights) }),
  };
};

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
  const sky = useMemo(() => new Map((inputs?.forecast ?? []).map((h) => [h.time, h])), [inputs]);
  // Each forecast amount covers the hour that ends at its label.
  const skyAt = (h: number) => {
    const next = Math.floor(h) + 1;
    return trip.date ? sky.get(`${addDays(trip.date, Math.floor(next / 24))}T${String(next % 24).padStart(2, '0')}:00`) : undefined;
  };
  const snowAt = (h: number) => { const x = skyAt(h); return x ? asSnow(x) : 0; };
  const shown = ((now % 24) + 24) % 24;
  const here = skyAt(now);
  const weather = here
    ? <><i className={`snow-${snowLevel(asSnow(here))}`}>{SNOW_WORDS[snowLevel(asSnow(here))]}{asSnow(here) >= SNOW_STEPS.light && `: ${SNOW_MEANS[snowLevel(asSnow(here))].toLowerCase()}`}</i><i className={`cold-${coldLevel(here.tempC)}`}>{degrees(here.tempC)}: {COLD_MEANS[coldLevel(here.tempC)].toLowerCase()}</i></>
    : <i>No forecast</i>;
  const [chart, setChart] = useState<'snow' | 'cold'>('snow');
  const today = nowIST().slice(0, 10);
  const days = tripDays(trip, nowIST());
  const firstTab = [addDays(trip.date || today, -1), today].sort()[1];
  const tabs = Array.from({ length: 4 }, (_, i) => addDays([firstTab, addDays(today, 6)].sort()[0], i));
  const up = (o: Partial<Trip>) => setTrip({ ...trip, ...o });
  const overnight = !oneWay && trip.returnDate !== trip.date;
  const from = oneWay || overnight ? 6 : 10; // where the slider starts
  const tooSoon = !lost && !!problem && problem.includes('stay a night');

  return (
    <>
      <div className={`stage ${r?.answer ?? ''} ${shown >= 16.9 || shown < 6.6 ? 'late' : ''}`}>
        <PixelScene up={r?.up.status ?? 'CALL_FIRST'} back={r?.back.status ?? 'CALL_FIRST'} car={trip.car} tunnel={route.orders !== 'none'}
          playing={playing} pausedAt={pausedAt} onEnd={hold}
          leave={toHours(trip.leaveManali || '09:00')} home={toHours(trip.leaveSissu || '14:00') + nights * 24} oneWay={oneWay} snowAt={snowAt} onClock={setNow}
          onCar={() => setTrip((t) => ({ ...t, car: CAR_LIST[(CAR_LIST.indexOf(t.car) + 1) % CAR_LIST.length] }))} />

        <header>
          <p className="brand">PahadSe</p>
          <button className="where" onClick={() => setAsking(true)}>{mode === 'live' && (lost || loading) ? `${tried.from?.name} to ${tried.to?.name}` : `${route.from.split(',')[0]} to ${route.to.split(',')[0]}`}<span>Change trip</span></button>
          {mode === 'live' ? (
            <nav aria-label="Your day">
              {tabs.map((d) => <button key={d} aria-pressed={d === trip.date} disabled={d !== trip.date && !days.open(d)} aria-label={niceDate(d)} onClick={() => { hold(); setTrip(days.move(d)); }}>{niceDate(d).replace(',', '').split(' ').slice(0, 2).join(' ')}</button>)}
            </nav>
          ) : (
            <nav aria-label="Past days">
              <button onClick={() => setAsking(true)}>My trip</button>
              {REPLAYS.map((x) => <button key={x.id} aria-pressed={mode === x.id} aria-label={`Replay ${x.tab}`} onClick={() => choose(x.id)}>{x.tab}</button>)}
            </nav>
          )}
        </header>

        <p className="clock" ><b>{clock(`${String(Math.floor(shown)).padStart(2, '0')}:${shown % 1 >= 0.5 ? '30' : '00'}`)}</b><span className="sky">{weather}</span>
          {r && inputs && <a className={`crowd ${rush(trip.date, inputs.forecast).level}`} href="#rush">{RUSH[rush(trip.date, inputs.forecast).level]} day</a>}
          <button onClick={() => { if (playing) { setPausedAt(now); setPlaying(false); } else setPlaying(true); }}>{playing ? 'Stop' : pausedAt !== null ? 'Carry on' : 'Play the day'}</button></p>

        <main>
          <h1>{oneWay ? 'Will we get there?' : overnight ? 'Will we get home?' : 'Will we get home tonight?'}</h1>
          <div className="board" aria-live="polite">
            {problem ? <><p>{problem}</p>{tooSoon && <button className="fix" onClick={() => setTrip({ ...trip, returnDate: addDays(trip.returnDate, 1), leaveSissu: '10:00' })}>Stay one night</button>} <button className="fix" onClick={() => setAsking(true)}>Change trip</button></> : !r ? <p>Checking the forecast…</p> : (
              <>
                <h2>{TITLE[r.answer]}</h2>
                <p>{plainSnow(mainReason(r)?.text ?? 'Nothing in our sources goes against this trip.')}</p>
                {r.answer !== 'DONT_GO' && (party.kids || party.elders) && <p className="care">{party.kids ? 'With kids: pack snacks, milk and dry clothes.' : 'With grandparents: carry medicines for two days.'}</p>}
                <div className="acts">{fix && <button className="fix" onClick={() => setTrip(fix(trip))}>Try: {changes[0].label[0].toLowerCase() + changes[0].label.slice(1)}</button>}
                {!fix && r.answer !== 'NO_CONFLICT' && (route.orders === 'none'
                  ? <a className="fix" href={policeSearch(route)} target="_blank" rel="noreferrer">Find the police number</a>
                  : <a className="fix" href="tel:01902225630">Call 01902-225630</a>)}<Proof key={`${mode}${r.answer}${mainReason(r)?.code}`} r={r} inputs={inputs!} route={route} /></div>
              </>
            )}
          </div>
        </main>

        {r && <><GateSign gate="up" g={r.up} />{!oneWay && <GateSign gate="back" g={r.back} />}</>}
        <p className="town start">{route.from.split(',')[0]}</p><p className="town end">{route.to.split(',')[0]}</p>

        <form className="controls" onSubmit={(e) => e.preventDefault()}>
          <div className="cars" role="group" aria-label="Your car">
            {CAR_LIST.map((c) => <button type="button" key={c} aria-pressed={trip.car === c} onClick={() => up({ car: c })}><CarPic car={c} />{CAR_LABEL[c]}</button>)}
          </div>
          {mode === 'live' && <p className="dates"><b>{dayName(trip.date, nowIST())}</b>{oneWay ? 'One way' : overnight ? `Back ${dayName(trip.returnDate, nowIST())}` : 'Back the same day'}</p>}
          <div className="time">
            <div className="chart">
              <span>Leave <span className="far">{(oneWay ? route.from : route.to).split(',')[0]} </span>at <b>{trip[slide] ? clock(trip[slide]) : '…'}</b></span>
              <span role="group" aria-label="Show in the chart">
                <button type="button" aria-pressed={chart === 'snow'} onClick={() => setChart('snow')}>Snow</button>
                <button type="button" aria-pressed={chart === 'cold'} onClick={() => setChart('cold')}>Temperature</button>
              </span>
            </div>
            <Bars from={from} chart={chart} at={(h) => (trip.returnDate ? skyAt(h + (oneWay ? 0 : nights * 24)) : undefined)} />
            <input type="range" aria-label={`Leave ${oneWay ? route.from : route.to} at`} onPointerDown={hold} min={from} style={{ '--dusk': `${((17.2 - from) / (22 - from)) * 100}%` } as CSSProperties} max={22} step={0.5} value={hour || 14} aria-valuetext={trip[slide] && clock(trip[slide])}
              onChange={(e) => { const v = Number(e.target.value); hold(); up({ [slide]: `${String(Math.floor(v)).padStart(2, '0')}:${v % 1 ? '30' : '00'}` }); }} />
            <p className="sky small">{weather}</p>
          </div>
        </form>
      </div>

      <WelcomeCard open={asking} now={nowIST()} onClose={() => setAsking(false)} onPlan={start}
        start={mode === 'live' ? { ...tried, date: trip.date, car: trip.car, chains: !!trip.chains, hasRoom: trip.hasRoom, goAt: trip.leaveManali, backAt: trip.leaveSissu, backDate: trip.returnDate } : tried}
        onWatch={() => { setAsking(false); choose('dec4'); setPlaying(true); }} />

      {inputs && !lost && <Details party={party} r={r} trip={trip} inputs={inputs} set={setTrip} choose={choose} note={replay} found={replay ? null : found} route={route} />}
    </>
  );
}

const toHours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;

/** The forecast for each hour, lined up with the slider below it. Colour shows the level. */
function Bars({ at, from, chart }: { at: (hour: number) => ForecastHour | undefined; from: number; chart: 'snow' | 'cold' }) {
  const hours = Array.from({ length: 22 - from }, (_, i) => at(from + i));
  const known = hours.flatMap((h) => (h ? [h] : []));
  const temps = known.map((h) => h.tempC);
  const label = !known.length ? 'No forecast' : chart === 'cold' ? `Temperature from ${degrees(Math.min(...temps))} to ${degrees(Math.max(...temps))}`
    : known.some((h) => asSnow(h) >= SNOW_STEPS.light) ? `Snow forecast, ${SNOW_WORDS[snowLevel(Math.max(...known.map(asSnow)))].toLowerCase()} at its worst` : 'No snow forecast';
  return (
    <span className="bars" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }} role="img" aria-label={label}>
      {hours.map((h, i) => {
        if (!h) return <i key={i} style={{ height: 0 }} />;
        const mm = asSnow(h);
        return chart === 'snow'
          ? <i key={i} className={`snow-${snowLevel(mm)}`} title={SNOW_WORDS[snowLevel(mm)]} style={{ height: mm >= SNOW_STEPS.light ? `${Math.min(100, 20 + mm * 30)}%` : '0' }} />
          : <i key={i} className={`cold-${coldLevel(h.tempC)}`} title={degrees(h.tempC)} style={{ height: `${Math.max(10, Math.min(100, (h.tempC + 15) * 3.3))}%` }} />;
      })}
    </span>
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

function Box({ icon, title, wide, children }: { icon: IconName; title: string; wide?: boolean; children: ReactNode }) {
  return <section className={wide ? 'box wide' : 'box'} id={icon === 'rush' ? 'rush' : undefined}><h3><Icon name={icon} />{title}</h3>{children}</section>;
}

const RUSH: Record<RushLevel, string> = { quiet: 'Quieter', busy: 'Busy', very: 'Very busy' };
const placeFor = (route: Route) => (route.orders !== 'none' ? 'tunnel' as const : /shimla|kufri|narkanda/i.test(`${route.from} ${route.to}`) ? 'shimla' as const : null);

function RushBox({ trip, inputs, route, live, set }: { trip: Trip; inputs: Inputs; route: Route; live: boolean; set: (t: Trip) => void }) {
  const it = rush(trip.date, inputs.forecast);
  const today = inputs.now.slice(0, 10);
  const days = live ? Array.from({ length: 10 }, (_, i) => addDays(today, i)) : [];
  const { open, move } = tripDays(trip, inputs.now);
  const go = (d: string) => set(move(d));
  const better = live ? quieterDay(trip.date, days.filter(open), inputs.forecast) : null;
  const past = pastCount(placeFor(route), trip.date, inputs.now);
  return (
    <Box icon="rush" title={`Rush on ${niceDate(trip.date)}: ${RUSH[it.level]}`} wide>
      <p>{it.why.length ? `Because of ${it.why.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'A normal weekday with no fresh snow.'}{it.level === 'very' ? ' Long jams are likely. Start early and carry food and water.' : ''}</p>
      {days.length > 0 && (
        <ul className="days10">
          {days.map((d) => { const x = rush(d, inputs.forecast); return (
            <li key={d}><button className={x.level} aria-pressed={d === trip.date} disabled={!open(d)} onClick={() => go(d)} aria-label={`${niceDate(d)}, ${RUSH[x.level]}`}>
              <i>{Array.from({ length: { quiet: 1, busy: 2, very: 3 }[x.level] }, (_, n) => <Icon key={n} name="car" />)}</i><b>{niceDate(d).split(', ')[0]}</b><span>{niceDate(d).split(', ')[1]}</span></button></li>
          ); })}
        </ul>
      )}
      {better && <p><button className="plain" onClick={() => go(better)}>Try {niceDate(better)} instead</button> It looks {rush(better, inputs.forecast).level === 'quiet' ? 'quieter' : 'less crowded'}.</p>}
      {past && <p><b>Real count:</b> {past.text} (<a href={past.url} target="_blank" rel="noreferrer">{past.source}</a>).{past.place === 'tunnel' && <> {USUAL.text} (<a href={USUAL.url} target="_blank" rel="noreferrer">{USUAL.source}</a>).</>}</p>}
      <p className="soft">This is an estimate from the calendar and the snow forecast{past ? '' : '. We have no past vehicle counts for this road and time of year'}. It is not live traffic, and it does not change the answer above.</p>
    </Box>
  );
}

/** What the words and colours mean, and who set the numbers. */
function Levels() {
  const snow: [SnowLevel, string][] = [['light', `${SNOW_STEPS.light} to ${SNOW_STEPS.steady} mm an hour`], ['steady', `${SNOW_STEPS.steady} to ${SNOW_STEPS.heavy} mm an hour`], ['heavy', `${SNOW_STEPS.heavy} mm an hour or more`]];
  const cold: [ColdLevel, string][] = [['mild', `Above ${COLD_STEPS.near}°C`], ['near', `${COLD_STEPS.freezing} to ${COLD_STEPS.near}°C`], ['freezing', `Below ${COLD_STEPS.freezing}°C`]];
  return (
    <Box icon="cold" title="How much snow and cold is too much?" wide>
      <div className="levels">
        <ul>{snow.map(([k, t]) => <li key={k}><i className={`snow-${k}`} /><b>{SNOW_WORDS[k]}: {SNOW_MEANS[k].toLowerCase()}</b><span>{t}</span></li>)}</ul>
        <ul>{cold.map(([k, t]) => <li key={k}><i className={`cold-${k}`} /><b>{COLD_MEANS[k]}</b><span>{t}</span></li>)}</ul>
      </div>
      <p>The millimetres are melted snow. 1 mm is roughly 1 cm of fresh snow on the ground. Snow adds up, so light snow for many hours can still close a road.</p>
      <p className="soft">Snow steps from <a href="https://hjelp.yr.no/hc/en-us/articles/115003696813-What-does-light-and-heavy-rain-mean" target="_blank" rel="noreferrer">Yr</a>, Norway’s weather service. Frost range from the <a href="https://weather.metoffice.gov.uk/learn-about/weather/types-of-weather/frost-and-ice/forecasting-frost" target="_blank" rel="noreferrer">UK Met Office</a>. The words “go slow”, “risky” and “hazardous” are ours. They describe one hour and do not change the answer above.</p>
    </Box>
  );
}

function Details({ r, trip, inputs, set, choose, note, found, route, party }: {
  choose: (id: string) => void;
  party: Party;
  r: Result | null; trip: Trip; inputs: Inputs; set: (t: Trip) => void; note?: { now: string; note: string }; found: FoundRoute | null; route: Route;
}) {
  if (!r) return null;
  const tracked = route.orders !== 'none';
  const up = (o: Partial<Trip>) => set({ ...trip, ...o });
  const sources = [...new Map([...r.up.reasons, ...r.back.reasons].flatMap((x) => (x.source ? [[x.source.url, x.source] as const] : []))).values()];
  const gate = (g: Gate) => (
    <Box icon={g} title={`${g === 'up' ? 'Way up' : 'Way back'}: ${SHORT[r[g].status]}`}>
      {r[g].reasons.length ? <ul>{r[g].reasons.map((x) => <li key={x.code + x.text}>{plainSnow(x.text)}</li>)}</ul> : <p>We found nothing against this part.</p>}
      {g === 'up' && <label className="when">Leave {route.from} at <input type="time" value={trip.leaveManali} onChange={(e) => e.target.value && up({ leaveManali: e.target.value })} /></label>}
    </Box>
  );
  return (
    <div className="below">
      <h2>Your trip, in detail</h2>
      <div className="boxes">
        {gate('up')}
        {!trip.oneWay && gate('back')}
        <Box icon="police" title="What officials allow">
          {r.officials.map((o) => <p key={o}>{o}</p>)}
          {trip.car === 'small' && <label className="tick"><input type="checkbox" checked={!!trip.chains} onChange={(e) => up({ chains: e.target.checked })} />We have snow chains</label>}
          {tracked && <label className="tick"><input type="checkbox" checked={trip.hasRoom} onChange={(e) => up({ hasRoom: e.target.checked })} />Room booked in Lahaul</label>}
        </Box>
        <RushBox trip={trip} inputs={inputs} route={route} live={!note} set={set} />
        <Levels />
        <Box icon="snow" title="Our snow warning"><p>{plainSnow(r.snowWarning)}</p><p className="soft">This is ours, not a police order.</p></Box>
        <Box icon="phone" title="Who to call">
          {/* TODO: ring both numbers before making the site public. */}
          {tracked ? <><p><a href="tel:01902225630">01902-225630</a><br />Kullu emergency centre</p><p><a href="tel:8988092298">89880-92298</a><br />Lahaul-Spiti police</p></>
            : <p><a href={policeSearch(route)} target="_blank" rel="noreferrer">Find the police number for {route.to}</a></p>}
          <p><a href="tel:112">112</a><br />Emergency</p>
        </Box>
        <Box icon="pack" title="What to pack">
          <p>Food, water, warm clothes, medicines and a charged phone.{!trip.oneWay && ` Have a room in mind too, in case you are held at ${route.to}.`}</p>
          {party.kids && <p><b>For kids:</b> snacks, milk or formula, dry socks and gloves, a blanket, and any medicine they take.</p>}
          {party.elders && <p><b>For grandparents:</b> medicines for two days, warm layers and a blanket.</p>}
        </Box>
        <Box icon="lamp" title="Good to know">
          {r.advice.map((a) => <p key={a}>{plainSnow(a)}</p>)}
          <p>If snow starts while you are up there, stay sheltered and call the police before moving.</p>
        </Box>
        {!note && <Box icon="clock" title="Check us on past days" wide>
          <p>Replay Manali to Sissu in December 2026, using only what was known the evening before.</p>
          <p className="past">{REPLAYS.map((x) => <button key={x.id} className="plain" onClick={() => { choose(x.id); window.scrollTo({ top: 0 }); }}>{x.tab}</button>)}</p>
        </Box>}
        <Box icon="paper" title="Where this comes from" wide>
          {sources.map((x) => <p key={x.url}>{x.kind === 'news' ? 'News report' : 'Official order'}: <a href={x.url}>{x.name}</a></p>)}
          <p>{tracked ? `Orders checked ${stamp(inputs.ordersCheckedAt)}.` : 'Road orders are not tracked here yet.'} Forecast checked {stamp(inputs.forecastCheckedAt)}, from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).</p>
          <p>{found?.km ? <>Snow is checked at {found.spots.length} points along {found.km} km of road. The snowiest point counts each hour. We allow {route.hours} hours each way. Road from <a href="https://project-osrm.org/">OSRM</a>, place search by <a href="https://photon.komoot.io/">Photon</a>, map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.</>
            : <>Snow is checked at one point near the tunnel ({POINT.lat}° N, {POINT.lon}° E, 3,060 m).</>} The snow limits are ours, not official.</p>
          {note && <p><b>Replay:</b> the app knows only what was published by {stamp(note.now)}. {note.note}</p>}
          <p><b>An answer here is not a promise about the road.</b></p>
        </Box>
      </div>
    </div>
  );
}
