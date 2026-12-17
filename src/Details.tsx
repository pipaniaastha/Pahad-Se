import type { ReactNode } from 'react';
import { asSnow, COLD_MEANS, COLD_STEPS, degrees, plainSnow, SKY_WORDS, SNOW_MEANS, SNOW_STEPS, SNOW_WORDS, summary, type ColdLevel, type SnowLevel } from './engine/levels';
import { evaluate, tripProblem } from './engine/rules';
import { pastCount, rush, USUAL, type RushLevel } from './engine/rush';
import type { Answer, Inputs, Reason, Result, Route, Trip } from './engine/types';
import { POINT } from './data/forecast';
import { REPLAYS, type Replay } from './data/replays';
import type { FoundRoute } from './data/route';
import { canMove, clockAt, GATE, moveTo, niceDate, nightsOf, SHORT, stamp, toHours, town } from './format';
import type { PlaceWeather } from './DayStrip';
import { Icon, type IconName } from './Icon';
import type { Party } from './WelcomeCard';

export const policeSearch = (r: Route) => `https://www.google.com/search?q=${encodeURIComponent(`police control room number ${r.to}`)}`;

const CROWD: Record<RushLevel, string> = { quiet: 'Quieter', busy: 'Busy', very: 'Very busy' };
const placeFor = (route: Route) => (route.orders !== 'none' ? 'tunnel' as const : /shimla|kufri|narkanda/i.test(`${route.from} ${route.to}`) ? 'shimla' as const : null);
const RANK: Record<Answer, number> = { NO_CONFLICT: 0, CALL_FIRST: 1, DONT_GO: 2 };

function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="part"><h2>{title}</h2>{note && <p className="under">{note}</p>}{children}</section>;
}
function Box({ icon, title, tag, children }: { icon: IconName; title: string; tag?: Answer; children: ReactNode }) {
  return <div className="box"><h3><Icon name={icon} /><span>{title}</span>{tag && <em className={`tag ${tag}`}>{GATE[tag]}</em>}</h3>{children}</div>;
}

/** The page under the picture, in the order people need it: the trip, the reasons, other days, what to do, where it comes from. */
export function Details({ r, trip, inputs, set, choose, replay, found, route, party, places, days }: {
  r: Result; trip: Trip; inputs: Inputs; set: (t: Trip) => void; choose: (id: string) => void;
  replay?: Replay; found: FoundRoute; route: Route; party: Party; places: PlaceWeather[]; days: string[];
}) {
  const tracked = route.orders !== 'none';
  return (
    <div className="below">
      <Steps r={r} trip={trip} route={route} places={places} />
      <Why r={r} trip={trip} inputs={inputs} route={route} />
      {!replay && <Days trip={trip} inputs={inputs} route={route} days={days} set={set} r={r} />}

      <Part title="Before you leave">
        <div className="boxes">
          <Box icon="phone" title="Who to call">
            {/* TODO: ring both numbers before making the site public. */}
            {tracked ? <><p><a href="tel:01902225630">01902-225630</a> Kullu emergency centre</p><p><a href="tel:8988092298">89880-92298</a> Lahaul-Spiti police</p></>
              : <p><a href={policeSearch(route)} target="_blank" rel="noreferrer">Find the police number for {town(route.to)}</a></p>}
            <p><a href="tel:112">112</a> Any emergency</p>
          </Box>
          <Box icon="pack" title="What to pack">
            <p>Food, water, warm clothes, medicines and a charged phone.</p>
            {party.kids && <p>For kids: snacks, milk or formula, dry socks and gloves, and a blanket.</p>}
            {party.elders && <p>For grandparents: medicines for two days, warm layers and a blanket.</p>}
          </Box>
          <Box icon="lamp" title="If snow starts up there">
            <p>Stay sheltered. Call the police before you move.</p>
            {!trip.oneWay && <p>Know one place in {town(route.to)} where you could stay the night.</p>}
          </Box>
        </div>
      </Part>

      <Part title="How we know">
        <div className="boxes">
          <Sources r={r} inputs={inputs} route={route} found={found} replay={replay} />
          <Words />
          <Box icon="clock" title="Check us on past days">
            <p>See what we would have said the evening before, for Manali to Sissu in December 2026.</p>
            <p className="past">{REPLAYS.map((x) => <button key={x.id} aria-pressed={replay?.id === x.id} className="plain" onClick={() => { choose(x.id); window.scrollTo({ top: 0 }); }}>{x.tab}</button>)}</p>
          </Box>
        </div>
      </Part>
      <p className="promise">An answer here is not a promise about the road.</p>
    </div>
  );
}

/** The trip as it happens, with the weather at each place and time. */
function Steps({ r, trip, route, places }: { r: Result; trip: Trip; route: Route; places: PlaceWeather[] }) {
  const nights = trip.oneWay ? 0 : nightsOf(trip);
  const go = toHours(trip.leaveManali); const back = toHours(trip.leaveSissu);
  const full = route.orders === 'full';
  const at = (name: string) => places.find((p) => p.name === name);
  const tunnel = at('Atal Tunnel');
  const start = at(town(route.from)); const end = at(town(route.to));
  const list: { time: number; day: string; text: string; icon: IconName; where?: PlaceWeather; gate: Answer }[] = [
    { time: go, day: trip.date, text: `Leave ${town(route.from)}`, icon: 'up', where: start, gate: r.up.status },
    { time: go + route.hours, day: trip.date, text: full ? 'Reach the Atal Tunnel, then Sissu' : `Reach ${town(route.to)}`, icon: 'flag', where: full ? tunnel : end, gate: r.up.status },
  ];
  if (!trip.oneWay) list.push(
    { time: back, day: trip.returnDate, text: `Start back from ${town(route.to)}`, icon: 'car', where: end ?? tunnel, gate: r.back.status },
    { time: back + route.hours, day: trip.returnDate, text: `Home in ${town(route.from)}`, icon: 'back', where: start, gate: r.back.status },
  );
  return (
    <Part title="Your trip, step by step" note={nights ? undefined : `${niceDate(trip.date)}. Arrival times are our estimate.`}>
      <ol className="steps">
        {list.map((s, i) => {
          const w = s.where && summary([s.where.at(s.day, s.time)]);
          return (
            <li key={s.text}>
              <p className="when"><Icon name={s.icon} /><b>{i % 2 ? 'About ' : ''}{clockAt(s.time)}</b></p>
              {nights > 0 && <p className="soft">{niceDate(s.day)}{s.time >= 24 ? ', past midnight' : ''}</p>}
              <h3>{s.text}</h3>
              {w && <p>{SKY_WORDS[w.sky]}, {degrees(w.tempC)}{s.where !== start && s.where !== end ? ' at the tunnel' : ''}</p>}
            </li>
          );
        })}
      </ol>
    </Part>
  );
}

/** Each reason once. If it is about one drive only, say which. */
function Reasons({ r, pick }: { r: Result; pick: (x: Reason) => boolean }) {
  const up = r.up.reasons.filter(pick); const back = r.back.reasons.filter(pick);
  const all = [...new Map([...up, ...back].sort((a, b) => RANK[b.level] - RANK[a.level]).map((x) => [x.text, x])).values()];
  return <ul>{all.map((x) => {
    const inUp = up.some((y) => y.text === x.text); const inBack = back.some((y) => y.text === x.text);
    return <li key={x.text}>{plainSnow(x.text)}{inUp !== inBack && back.length + up.length > 1 && <span className="soft"> ({inUp ? 'way up' : 'way back'})</span>}</li>;
  })}</ul>;
}

function Why({ r, trip, inputs, route }: { r: Result; trip: Trip; inputs: Inputs; route: Route }) {
  const all = [...r.up.reasons, ...r.back.reasons];
  const level = (pick: (x: Reason) => boolean) => all.filter(pick).reduce<Answer>((a, x) => (RANK[x.level] > RANK[a] ? x.level : a), 'NO_CONFLICT');
  const police = (x: Reason) => x.kind === 'order' || x.code === 'orders-unknown' || x.code === 'stale-orders';
  const snow = (x: Reason) => x.kind === 'snow' || x.code === 'stale-forecast';
  const other = (x: Reason) => !police(x) && !snow(x);
  const crowd = rush(trip.date, inputs.forecast);
  return (
    <Part title={r.answer === 'NO_CONFLICT' ? 'Why we found no conflict' : `Why we say “${SHORT[r.answer]}”`}>
      <div className="boxes">
        <Box icon="police" title="Police orders" tag={level(police)}>
          {all.some(police) ? <Reasons r={r} pick={police} /> : r.officials.map((o) => <p key={o}>{o}</p>)}
        </Box>
        <Box icon="snow" title="Snow and ice" tag={level(snow)}>
          {all.some(snow) ? <Reasons r={r} pick={snow} /> : <p>No snow or ice problem in the forecast for your times.</p>}
          <p className="soft">This part is our own warning, not a police order.</p>
        </Box>
        <Box icon="rush" title={`Crowd: ${CROWD[crowd.level].toLowerCase()}`}>
          <p>{crowd.why.length ? `Because of ${[crowd.why.slice(0, -1).join(', '), crowd.why[crowd.why.length - 1]].filter(Boolean).join(' and ')}.` : 'A normal weekday with no fresh snow.'}</p>
          {all.some(other) && <Reasons r={r} pick={other} />}
          <p className="soft">Our estimate. It does not change the answer.</p>
        </Box>
      </div>
      {r.advice.length > 0 && <div className="also"><Icon name="lamp" /><div><b>Good to know</b>{r.advice.map((a) => <p key={a}>{plainSnow(a)}</p>)}</div></div>}
    </Part>
  );
}

/** The planned day beside the next few, so a better day is easy to see. */
function Days({ r, trip, inputs, route, days, set }: { r: Result; trip: Trip; inputs: Inputs; route: Route; days: string[]; set: (t: Trip) => void }) {
  const nights = trip.oneWay ? 0 : nightsOf(trip);
  const past = pastCount(placeFor(route), trip.date, inputs.now);
  const answers = days.filter((d) => canMove(trip, d, inputs.now)).map((d) => evaluate(moveTo(trip, d), inputs, route).answer);
  const held = answers.length > 1 && answers.every((a) => a === 'DONT_GO') && r.up.reasons.some((x) => x.code === 'no-end') && r.up.reasons.some((x) => x.kind === 'order' && x.level === 'DONT_GO');
  const fall = (d: string) => inputs.forecast.filter((h) => h.time.startsWith(d));
  return (
    <Part title="Is another day better?" note="Same trip and same times, on other days.">
      <div className="box">
        <table>
          <thead><tr><th scope="col">Day</th><th scope="col">Can we go?</th><th scope="col">Snow{nights ? ' (both days)' : ''}</th><th scope="col">Crowd</th></tr></thead>
          <tbody>
            {days.map((d) => {
              const t = moveTo(trip, d); const open = canMove(trip, d, inputs.now) && !tripProblem(t, inputs.now, route);
              const a = open ? evaluate(t, inputs, route).answer : null;
              const hours = [...fall(d), ...(nights ? fall(t.returnDate) : [])];
              const cm = hours.reduce((n, h) => n + asSnow(h), 0);
              return (
                <tr key={d} aria-current={d === trip.date ? 'date' : undefined}>
                  <th scope="row"><button disabled={!open} onClick={() => set(t)}>{niceDate(d)}</button></th>
                  <td>{a ? <em className={`tag ${a}`}>{SHORT[a]}</em> : 'Too late'}</td>
                  <td>{hours.length < (nights ? 48 : 24) ? 'No data' : cm < 0.1 ? 'None' : cm < 1 ? 'Under 1 cm' : `About ${Math.round(cm)} cm`}</td>
                  <td>{CROWD[rush(d, inputs.forecast).level]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {held && <p><b>Why every day says “Don’t go”:</b> the police order has no end date, so we use it until a new one comes.</p>}
        {past && <p>Past count: {past.text} (<a href={past.url} target="_blank" rel="noreferrer">{past.source}</a>).{past.place === 'tunnel' && <> {USUAL.text} (<a href={USUAL.url} target="_blank" rel="noreferrer">{USUAL.source}</a>).</>}</p>}
        <p className="soft">Crowd is our estimate from holidays, weekends and snow. It is not live traffic. Tap a day to switch to it.</p>
      </div>
    </Part>
  );
}

function Sources({ r, inputs, route, found, replay }: { r: Result; inputs: Inputs; route: Route; found: FoundRoute; replay?: Replay }) {
  const sources = [...new Map([...r.up.reasons, ...r.back.reasons].flatMap((x) => (x.source ? [[x.source.url, x.source] as const] : []))).values()];
  return (
    <Box icon="paper" title="Where this comes from">
      {sources.map((x) => <p key={x.url}>{x.kind === 'news' ? 'News report' : 'Official order'}: <a href={x.url} target="_blank" rel="noreferrer">{x.name}</a></p>)}
      <p>{route.orders !== 'none' ? `Orders checked ${stamp(inputs.ordersCheckedAt)}.` : 'Road orders are not tracked here yet.'}</p>
      <p>Forecast checked {stamp(inputs.forecastCheckedAt)}, from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0).</p>
      <p>{replay ? `Snow is checked at one point near the tunnel (${POINT.lat}° N, ${POINT.lon}° E, 3,060 m).`
        : found.km ? `Snow is checked at ${found.spots.length} points along ${found.km} km of road. The snowiest one counts each hour.`
          : 'Snow is checked at Manali, the Atal Tunnel and Sissu. The snowiest one counts each hour.'}</p>
      {!replay && found.km && <p>Road from <a href="https://project-osrm.org/">OSRM</a>, place search by <a href="https://photon.komoot.io/">Photon</a>, map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.</p>}
      {replay && <p><b>Past day:</b> the app knows only what was published by {stamp(replay.now)}. {replay.note}</p>}
    </Box>
  );
}

function Words() {
  const snow: [SnowLevel, string][] = [['light', `${SNOW_STEPS.light} to ${SNOW_STEPS.steady} mm`], ['steady', `${SNOW_STEPS.steady} to ${SNOW_STEPS.heavy} mm`], ['heavy', `${SNOW_STEPS.heavy} mm or more`]];
  const cold: [ColdLevel, string][] = [['mild', `above ${COLD_STEPS.near}°C`], ['near', `${COLD_STEPS.freezing} to ${COLD_STEPS.near}°C`], ['freezing', `below ${COLD_STEPS.freezing}°C`]];
  return (
    <Box icon="cold" title="What the weather words mean">
      <dl>
        {snow.map(([k, t]) => <div key={k}><dt>{SNOW_WORDS[k]}</dt><dd>{SNOW_MEANS[k]} ({t} an hour)</dd></div>)}
        {cold.map(([k, t]) => <div key={k}><dt>{t[0].toUpperCase() + t.slice(1)}</dt><dd>{COLD_MEANS[k]}</dd></div>)}
      </dl>
      <p className="soft">1 mm of melted snow is roughly 1 cm on the ground. Snow steps from <a href="https://hjelp.yr.no/hc/en-us/articles/115003696813-What-does-light-and-heavy-rain-mean" target="_blank" rel="noreferrer">Yr</a>, frost range from the <a href="https://weather.metoffice.gov.uk/learn-about/weather/types-of-weather/frost-and-ice/forecasting-frost" target="_blank" rel="noreferrer">UK Met Office</a>. The advice words and the snow limits are ours.</p>
    </Box>
  );
}
