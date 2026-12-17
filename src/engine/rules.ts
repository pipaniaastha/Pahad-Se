// PahadSe rules. Pure functions: no clock, no network, no AI.
// The same file runs in the browser today and in Lambda later.
import type {
  Answer, Car, Change, ForecastHour, Gate, GateResult, Inputs, NewsReport, Order, Reason, Result, Route, Trip,
} from './types';

// Our own starting values, not official limits. Do not tune them to fit a day already seen.
export const LIMITS = {
  snowTempC: 4,
  heavyMm: 10,
  lightMm: 2,
  lightHourMm: 0.5,
  hoursSpare: 2, // added to the drive home
  iceDays: 3,
  staleHours: 24,
  staleHoursInWinter: 6, // when there is snow or an active order
  newsFreshHours: 6,
  orderDays: 3, // how long an order with no end date stays a firm yes or no. In December 2026, new ones came every 2 to 4 days.
} as const;

/** The one road where every order is tracked. Two hours is our estimate from Manali to the tunnel, and from Sissu home. */
export const MANALI_SISSU: Route = { from: 'Manali', to: 'Sissu', hours: 2, orders: 'full' };

export const CAR_NAME: Record<Car, string> = { small: 'normal car', '4x4': '4x4', bike: 'bike', bus: 'tempo or bus' };

const RANK: Record<Answer, number> = { NO_CONFLICT: 0, CALL_FIRST: 1, DONT_GO: 2 };
const worst = (list: Answer[]): Answer =>
  list.reduce<Answer>((a, b) => (RANK[b] > RANK[a] ? b : a), 'NO_CONFLICT');

// ---------- time ----------
const ms = (local: string) => Date.parse(`${local.length === 10 ? `${local}T00:00` : local}:00Z`);
const hoursBetween = (from: string, to: string) => (ms(to) - ms(from)) / 3_600_000;
const addHours = (local: string, h: number) => new Date(ms(local) + h * 3_600_000).toISOString().slice(0, 16);
export const addDays = (date: string, n: number) => addHours(date, n * 24).slice(0, 10);

const dayMonth = (local: string) => new Date(ms(local)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function clock(time: string): string {
  const [h, m] = time.slice(-5).split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

// ---------- snow ----------
const round1 = (n: number) => Math.round(n * 10) / 10;

function snowOn(forecast: ForecastHour[], date: string) {
  const hours = forecast.filter((h) => h.time.startsWith(date));
  const amount = (h: ForecastHour) => (h.tempC <= LIMITS.snowTempC ? h.mm : 0);
  return {
    complete: hours.length === 24,
    total: round1(hours.reduce((s, h) => s + amount(h), 0)),
  };
}

/** Snow from midnight on `date` until `end`, which can be on a later day. */
function snowUntil(forecast: ForecastHour[], date: string, end: string) {
  const hours = forecast.filter((h) => h.time >= `${date}T00:00` && h.time <= end);
  const part = hours.map((h) => (h.tempC <= LIMITS.snowTempC ? h.mm : 0));
  return {
    complete: hours.length === Math.floor(hoursBetween(`${date}T00:00`, end)) + 1,
    mm: round1(part.reduce((s, x) => s + x, 0)),
    peak: Math.max(0, ...part),
  };
}

const isLight = (s: { mm: number; peak: number }) => s.mm >= LIMITS.lightMm || s.peak >= LIMITS.lightHourMm;

// ---------- orders ----------
/** The order in force for each office on a date. A newer order replaces that office's older one for the same road. */
export function activeOrders(orders: Order[], now: string, date: string): Order[] {
  const newest = new Map<string, Order>();
  for (const o of orders) {
    if (o.road !== 'tunnel' || o.issuedAt > now || o.starts > date) continue;
    const seen = newest.get(o.office);
    if (!seen || o.issuedAt > seen.issuedAt) newest.set(o.office, o);
  }
  // Check the end date last, so an expired order never brings an older one back.
  return [...newest.values()].filter((o) => !o.lifted && (o.ends === null || o.ends >= date));
}

function describe(o: Order): string {
  const by = o.sourceKind === 'news' ? `reported by ${o.sourceName}` : o.sourceName;
  const rule =
    o.access === 'closed' ? 'closed to tourist vehicles' : o.access === '4x4' ? 'only 4x4s allowed' : o.access === '4x4-or-chains' ? 'only 4x4s or cars with snow chains allowed' : 'all cars allowed';
  const extra = [
    o.openFrom && o.openUntil && `tunnel entry ${clock(o.openFrom)} to ${clock(o.openUntil)}`,
    o.leaveSissuBefore && `leave Sissu before ${clock(o.leaveSissuBefore)}`,
    o.roomNeeded && 'room booking needed',
  ].filter(Boolean);
  return `${o.office}: ${[rule, ...extra].join(', ')} (${by}).`;
}

// ---------- news ----------
export function newsEffect(n: NewsReport, now: string, tripDate: string): 'ignore' | 'watch' | 'warn' {
  if (!n.reportedAt) return 'ignore';
  const age = hoursBetween(n.reportedAt, now);
  if (age < 0 || age > LIMITS.newsFreshHours) return 'ignore';
  return tripDate === now.slice(0, 10) ? 'warn' : 'watch';
}

// ---------- the trip form ----------
export function tripProblem(t: Trip, now: string, route: Route = MANALI_SISSU): string | null {
  if (!t.date || !t.leaveManali || !t.leaveSissu || !t.returnDate) return 'Fill in the date and both times.';
  if (`${t.date}T${t.leaveManali}` < now) return 'That start time has already passed. Choose a later one.';
  if (t.oneWay) return null;
  if (t.returnDate < t.date) return 'The return date is before the trip.';
  if (hoursBetween(`${t.date}T${t.leaveManali}`, `${t.returnDate}T${t.leaveSissu}`) < route.hours)
    return `Allow at least ${route.hours} hours between leaving ${route.from} and leaving ${route.to}. Start back later or stay a night.`;
  return null;
}

// ---------- the decision ----------
export function evaluate(trip: Trip, input: Inputs, route: Route = MANALI_SISSU): Result {
  const reasons: Reason[] = [];
  const advice: string[] = [];
  const add = (gate: Gate | 'both', r: Omit<Reason, 'gate'>) =>
    (gate === 'both' ? (['up', 'back'] as Gate[]) : [gate]).forEach((g) => reasons.push({ ...r, gate: g }));

  const full = route.orders === 'full';
  const there = full ? 'the tunnel' : route.to;
  const atTunnel = addHours(`${trip.date}T${trip.leaveManali}`, route.hours);
  const there2 = addHours(atTunnel, trip.oneWay ? LIMITS.hoursSpare : 0); // a one-way trip gets its spare time here
  const homeBy = trip.oneWay ? there2 : addHours(`${trip.returnDate}T${trip.leaveSissu}`, route.hours + LIMITS.hoursSpare);

  // 1. Orders
  const known = route.orders === 'none' ? [] : input.orders;
  const upOrders = activeOrders(known, input.now, trip.date);
  const backOrders = trip.oneWay ? [] : activeOrders(known, input.now, trip.returnDate);
  if (!full)
    add('both', {
      code: 'orders-unknown', level: 'CALL_FIRST', kind: 'data',
      text: route.orders === 'passes' ? 'We track orders only for the Atal Tunnel part of this road.' : 'We do not track road orders here yet, so ask the local police.',
    });
  for (const [gate, list, date] of [['up', upOrders, trip.date], ['back', backOrders, trip.returnDate]] as [Gate, Order[], string][]) {
    for (const o of list) {
      const source = { name: o.sourceName, url: o.url, kind: o.sourceKind };
      const say = (code: string, level: Answer, text: string) => add(gate, { code, level, text, kind: 'order', source });
      // An old order with no end date may have been replaced, so it can only ask people to call.
      if (o.ends === null && hoursBetween(o.issuedAt.slice(0, 10), date) > LIMITS.orderDays * 24) {
        const was = o.access === 'closed' ? 'closed this road to tourists' : o.access === '4x4' ? 'allowed only 4x4s' : o.access === '4x4-or-chains' ? 'allowed only 4x4s or cars with snow chains' : 'set rules for this road';
        say('old-order', 'CALL_FIRST', `On ${dayMonth(o.issuedAt)}, ${o.office} police ${was}. That may have changed, so call before you go.`);
        continue;
      }
      if (o.access === 'closed') {
        say('closed', 'DONT_GO', `${o.office}: the tunnel road is closed to tourist vehicles.`);
        continue;
      }
      if (o.access === '4x4' && trip.car !== '4x4')
        say('car', 'DONT_GO', `${o.office}: only 4x4s are allowed. ${trip.car === 'small' && trip.chains ? 'Snow chains do not change this.' : `Yours is a ${CAR_NAME[trip.car]}.`}`);
      if (o.access === '4x4-or-chains' && trip.car !== '4x4' && !(trip.car === 'small' && trip.chains))
        say('car', 'DONT_GO', `${o.office}: only 4x4s or cars with snow chains are allowed.`);
      if (gate === 'up' && o.roomNeeded && !trip.hasRoom) say('room', 'DONT_GO', `${o.office}: you need a confirmed room booking in Lahaul.`);
      if (!full) {
        // We do not know when this car reaches the tunnel, so show the hours instead of judging them.
        if (o.openFrom || o.openUntil || o.leaveSissuBefore) say('tunnel-hours', 'CALL_FIRST', `The Atal Tunnel has set hours. ${describe(o)}`);
      } else if (gate === 'up') {
        const t = atTunnel.slice(11);
        if (o.openFrom && t < o.openFrom) say('early', 'DONT_GO', `You would reach the tunnel about ${clock(t)}. It opens for tourists at ${clock(o.openFrom)}.`);
        if (o.openUntil && t >= o.openUntil) say('late', 'DONT_GO', `You would reach the tunnel about ${clock(t)}. Entry ends at ${clock(o.openUntil)}.`);
      } else if (o.leaveSissuBefore && trip.leaveSissu >= o.leaveSissuBefore) {
        say('return', 'DONT_GO', `${o.office}: leave Sissu before ${clock(o.leaveSissuBefore)}. You plan to leave at ${clock(trip.leaveSissu)}.`);
      }
      if (o.ends === null) say('no-end', 'CALL_FIRST', `${o.office}’s order has no end date, so it may have changed.`);
    }
  }

  // 2. Snow
  const overnight = !trip.oneWay && trip.returnDate !== trip.date;
  const upDay = snowOn(input.forecast, trip.date);
  const backDay = snowOn(input.forecast, trip.oneWay ? trip.date : trip.returnDate);
  const snow = (gate: Gate | 'both', code: string, level: Answer, text: string) => add(gate, { code, level, text, kind: 'snow' });
  const snowLines: string[] = [];
  const snowBoth = (gate: Gate, code: string, level: Answer, text: string) => {
    snow(gate, code, level, text);
    snowLines.push(text);
  };

  const before = snowUntil(input.forecast, trip.date, there2);
  const window = snowUntil(input.forecast, trip.oneWay ? trip.date : trip.returnDate, homeBy);
  const complete = upDay.complete && backDay.complete && before.complete && window.complete;

  if (upDay.complete && before.complete) {
    if (before.mm >= LIMITS.heavyMm) snowBoth('up', 'heavy-up', 'DONT_GO', `Heavy snow is forecast before you reach ${there} (${before.mm} mm).`);
    else if (isLight(before)) snow('up', 'light-up', 'CALL_FIRST', `Some snow is forecast before you reach ${there} (${before.mm} mm).`);
    if ((overnight || trip.oneWay) && before.mm < LIMITS.heavyMm && upDay.total >= LIMITS.heavyMm)
      snowBoth('up', 'heavy-arrival-day', 'CALL_FIRST', `Heavy snow is forecast later on the day you drive up (${upDay.total} mm).`);
  }
  if (!trip.oneWay && backDay.complete && window.complete) {
    const label = homeBy === `${addDays(trip.returnDate, 1)}T00:00` ? 'by midnight' : `by ${clock(homeBy)}${homeBy.slice(0, 10) === trip.returnDate ? '' : ' the next day'}`;
    if (window.mm >= LIMITS.heavyMm) snowBoth('back', 'heavy-back', 'DONT_GO', `Heavy snow is forecast ${label}, too close to your drive home (${window.mm} mm).`);
    else if (backDay.total >= LIMITS.heavyMm) snowBoth('back', 'heavy-later', 'CALL_FIRST', `Heavy snow is forecast later that day (${backDay.total} mm by midnight). Do not stay late.`);
    else if (isLight(window)) snowBoth('back', 'light-back', 'CALL_FIRST', `Some snow is forecast ${label} (${window.mm} mm).`);
  }
  if (!complete) snow('both', 'no-forecast', 'CALL_FIRST', 'We do not have the full snow forecast for this trip.');

  for (const [gate, date] of [['up', trip.date], ['back', trip.returnDate]] as [Gate, string][]) {
    const past = Array.from({ length: LIMITS.iceDays }, (_, i) => snowOn(input.forecast, addDays(date, -1 - i)));
    if (past.some((d) => d.total >= LIMITS.heavyMm)) snow(gate, 'ice', 'CALL_FIRST', 'Ice is likely. Heavy snow was forecast in the past 3 days.');
    else if (past.some((d) => !d.complete)) snow(gate, 'past-unknown', 'CALL_FIRST', 'We do not have snow data for all of the past 3 days, so there may be ice.');
  }

  // Our own rule: two wheels and snow or ice do not mix.
  if (trip.car === 'bike')
    for (const g of ['up', 'back'] as Gate[])
      if (reasons.some((x) => x.gate === g && x.kind === 'snow' && !x.code.endsWith('forecast') && x.code !== 'past-unknown')) snowBoth(g, 'bike', 'DONT_GO', 'Snow or ice is likely. Do not ride a bike on this road.');

  const anySnow = [upDay, backDay].some((d) => d.total > 0);
  if (anySnow) advice.push(full ? 'Snow is in the forecast, so cars may be held at Solang on the way up or at Sissu on the way back.' : 'Snow is in the forecast, so police may stop cars on this road.');

  if (trip.car === 'bus' && anySnow) advice.push('Police often stop tempos and buses first when it snows. Ask before you book one.');

  // 3. News
  for (const n of input.news) {
    const effect = newsEffect(n, input.now, trip.date);
    if (effect === 'warn')
      add('both', {
        code: 'news', level: 'CALL_FIRST', kind: 'news',
        text: `Don’t leave yet. Reported at ${clock(n.reportedAt!)}: ${n.summary}`,
        source: { name: n.sourceName, url: n.url, kind: 'news' },
      });
    if (effect === 'watch') advice.push(`Reported at ${clock(n.reportedAt!)}: ${n.summary} Check again before your trip.`);
  }

  // 4. Is our information old?
  const limit = anySnow || upOrders.length || backOrders.length ? LIMITS.staleHoursInWinter : LIMITS.staleHours;
  const checks: [string, string | null][] = [['forecast', input.forecastCheckedAt]];
  if (route.orders !== 'none') checks.unshift(['orders', input.ordersCheckedAt]);
  for (const [what, at] of checks) {
    const age = at ? hoursBetween(at, input.now) : Infinity;
    if (age > limit)
      add('both', {
        code: `stale-${what}`, level: 'CALL_FIRST', kind: 'data',
        text: at ? `We last checked the ${what} ${Math.floor(age)} hours ago. Do not rely on this answer.` : `We could not check the ${what}. Do not rely on this answer.`,
      });
  }

  // 5. Advice that never changes the answer
  const arrive = trip.oneWay ? atTunnel : addHours(`${trip.returnDate}T${trip.leaveSissu}`, route.hours);
  if (arrive.slice(11) >= '17:30' || arrive.slice(11) < '07:00') advice.push(`You would still be driving after dark, around ${clock(arrive)}. Wet roads can freeze then.`);
  if (overnight && !trip.hasRoom && !trip.oneWay) advice.push(`You are staying the night, so book a room in ${route.to} before you leave.`);

  const gate = (g: Gate): GateResult => {
    const mine = reasons.filter((r) => r.gate === g && !(g === 'back' && trip.oneWay)).sort((a, b) => RANK[b.level] - RANK[a.level]);
    return { status: worst(mine.map((r) => r.level)), reasons: mine };
  };
  const up = gate('up');
  const back = gate('back');
  const inForce = [...new Map([...upOrders, ...backOrders].map((o) => [o.id, o])).values()];

  return {
    answer: worst([up.status, back.status]),
    up,
    back,
    officials: inForce.length ? inForce.map(describe) : [route.orders === 'none' ? 'Not checked. We do not track orders for this road yet.' : 'No restriction found in the sources we checked.'],
    snowWarning: snowLines.length
      ? [...new Set(snowLines)].join(' ')
      : complete ? 'No heavy or light snow warning for your timings.' : 'Forecast missing for this trip.',
    advice,
  };
}

// ---------- what would change this answer? ----------
export function whatWouldChange(trip: Trip, input: Inputs, route: Route = MANALI_SISSU): Change[] {
  const now = evaluate(trip, input, route).answer;
  if (now === 'NO_CONFLICT') return [];

  const single: { label: string; trip: Trip }[] = [];
  const with4x4: Car = '4x4';
  if (trip.car !== '4x4') single.push({ label: 'Go in a 4x4', trip: { ...trip, car: with4x4 } });
  if (trip.car === 'small' && !trip.chains) single.push({ label: 'Fit snow chains', trip: { ...trip, chains: true } });
  if (!trip.oneWay && trip.leaveSissu > '14:00') single.push({ label: `Leave ${route.to} by 2 PM`, trip: { ...trip, leaveSissu: '14:00' } });
  if (!trip.hasRoom && route.orders !== 'none') single.push({ label: 'Book a room in Lahaul', trip: { ...trip, hasRoom: true } });
  const opens = activeOrders(input.orders, input.now, trip.date).map((o) => o.openFrom).filter((x): x is string => !!x).sort().pop();
  if (opens && route.orders === 'full') {
    const start = addHours(`${trip.date}T${opens}`, -route.hours).slice(11);
    if (trip.leaveManali < start) single.push({ label: `Leave Manali at ${clock(start)}`, trip: { ...trip, leaveManali: start } });
  }

  const better = (list: typeof single): Change[] =>
    list
      .filter((c) => !tripProblem(c.trip, input.now, route))
      .map((c) => ({ label: c.label, answer: evaluate(c.trip, input, route).answer }))
      .filter((c) => RANK[c.answer] < RANK[now]);

  const one = better(single);
  if (one.length) return one;
  // Nothing helps alone, so try two changes together.
  return better(
    single.flatMap((a, i) =>
      single.slice(i + 1).map((b) => {
        const merged = { ...trip } as Trip;
        for (const c of [a, b]) for (const k of Object.keys(c.trip) as (keyof Trip)[]) if (c.trip[k] !== trip[k]) Object.assign(merged, { [k]: c.trip[k] });
        return { label: `${a.label} and ${b.label[0].toLowerCase()}${b.label.slice(1)}`, trip: merged };
      }),
    ),
  );
}
