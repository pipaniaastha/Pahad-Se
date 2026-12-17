import type { ReactNode } from 'react';
import { degrees, plainSnow, SKY_WORDS, summary } from './engine/levels';
import type { Answer, Car, ForecastHour, Route, Trip } from './engine/types';
import { clockAt, niceDate, nightsOf, setTime, SHORT, toHours, town } from './format';
import { Icon, type IconName } from './Icon';
import { CAR_LABEL, CAR_LIST, CarPic } from './WelcomeCard';

export interface PlaceWeather { name: string; at: (date: string, hour: number) => ForecastHour | undefined }

export function Part({ title, note, children, id }: { title: string; note?: string; children: ReactNode; id?: string }) {
  return <section className="part" id={id}><h2>{title}</h2>{note && <p className="under">{note}</p>}{children}</section>;
}

/** The trip in the order it happens. The two start times are menus, so people can try another time right here. */
export function TripSteps({ trip, set, route, now, places, answer, text }: {
  trip: Trip; set: (t: Trip) => void; route: Route; now: string; places: PlaceWeather[]; answer: Answer | null; text: string;
}) {
  const nights = trip.oneWay ? 0 : nightsOf(trip);
  const go = toHours(trip.leaveManali); const back = toHours(trip.leaveSissu);
  const from = town(route.from); const to = town(route.to);
  const at = (name: string) => places.find((p) => p.name === name);
  const tunnel = at('Atal Tunnel');
  // Only offer times that work, and always the one already chosen.
  const times = (which: 'up' | 'back', chosen: number) => Array.from({ length: 48 }, (_, i) => i / 2).filter((h) => {
    if (h === chosen) return true;
    const t = setTime(trip, which, h, route, now);
    return toHours(which === 'up' ? t.leaveManali : t.leaveSissu) === h;
  });
  const steps: { time: number; day: string; text: string; icon: IconName; where?: PlaceWeather; pick?: 'up' | 'back' }[] = [
    { time: go, day: trip.date, text: `Leave ${from}`, icon: 'up', where: at(from), pick: 'up' },
    { time: go + route.hours, day: trip.date, text: `Reach ${to}`, icon: 'flag', where: at(to) ?? tunnel },
  ];
  if (!trip.oneWay) steps.push(
    { time: back, day: trip.returnDate, text: `Start back from ${to}`, icon: 'car', where: at(to) ?? tunnel, pick: 'back' },
    { time: back + route.hours, day: trip.returnDate, text: `Home in ${from}`, icon: 'back', where: at(from) },
  );
  return (
    <Part title="Your trip" note="Change a time or your ride, and the answer updates." id="trip">
      <div className="ride">
        <b>Going by</b>
        <div className="cars" role="group" aria-label="Your ride">
          {CAR_LIST.map((c: Car) => <button type="button" key={c} aria-pressed={trip.car === c} onClick={() => set({ ...trip, car: c })}><CarPic car={c} />{CAR_LABEL[c]}</button>)}
        </div>
      </div>
      <ol className="steps">
        {steps.map((s) => {
          const w = s.where && summary([s.where.at(s.day, s.time)]);
          return (
            <li key={s.text}>
              <h3><Icon name={s.icon} />{s.text}</h3>
              {s.pick ? (
                <select aria-label={`${s.text} at`} value={s.time} onChange={(e) => set(setTime(trip, s.pick!, Number(e.target.value), route, now))}>
                  {times(s.pick, s.time).map((h) => <option key={h} value={h}>{clockAt(h)}</option>)}
                </select>
              ) : <p className="about">About {clockAt(s.time)}</p>}
              <p>{nights > 0 || s.time >= 24 ? `${niceDate(s.day)}${s.time >= 24 ? ', past midnight' : ''}. ` : ''}{w ? `${SKY_WORDS[w.sky]}, ${degrees(w.tempC)}${s.where === tunnel ? ' at the tunnel' : ''}` : ''}</p>
            </li>
          );
        })}
      </ol>
      <p className="verdict" aria-live="polite">{answer && <em className={`tag ${answer}`}>{SHORT[answer]}</em>}<span>{plainSnow(text)}</span></p>
    </Part>
  );
}

/** The whole day in eight boxes, like a weather app. The boxes with driving in them say so. */
export function DayWeather({ trip, route, places, place, setPlace, loading }: {
  trip: Trip; route: Route; places: PlaceWeather[]; place: number; setPlace: (n: number) => void; loading: boolean;
}) {
  const nights = trip.oneWay ? 0 : nightsOf(trip);
  const here = places[Math.min(place, places.length - 1)];
  const go = toHours(trip.leaveManali); const back = toHours(trip.leaveSissu);
  const touches = (start: number, h: number) => start < h + 3 && start + route.hours > h;
  const rows = nights ? [{ day: trip.date, up: true, home: false }, { day: trip.returnDate, up: false, home: true }] : [{ day: trip.date, up: true, home: !trip.oneWay }];
  return (
    <Part title="Weather through the day">
      <div className="box">
        <div className="pick">
          <span>Weather at</span>
          {places.length > 1 ? <span className="tabs" role="group" aria-label="Weather at">{places.map((p, i) => <button type="button" key={p.name} aria-pressed={p === here} onClick={() => setPlace(i)}>{p.name}</button>)}</span> : <b>{here?.name}</b>}
        </div>
        {rows.map((r) => (
          <div key={r.day}>
            <h3>{niceDate(r.day)}</h3>
            <ol className="hours">
              {Array.from({ length: 8 }, (_, i) => i * 3).map((h) => {
                const w = here && summary([0, 1, 2].map((n) => here.at(r.day, h + n)));
                const dark = h < 6 || h >= 18;
                const up = r.up && touches(go, h); const home = r.home && touches(back, h);
                return (
                  <li key={h} className={`${w?.sky ?? ''} ${dark ? 'dark' : ''}`}>
                    <span>{clockAt(h)}</span>
                    {w ? <><Icon name={w.sky === 'dry' && dark ? 'night' : w.sky} /><b>{degrees(w.tempC)}</b><em>{SKY_WORDS[w.sky]}</em></> : <em>{loading ? '…' : 'No data'}</em>}
                    {(up || home) && <small>{up && home ? 'On the road' : up ? 'Going up' : 'Going home'}</small>}
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        <p className="soft">Each box is three hours. It shows the worst weather and the coldest hour in them.</p>
      </div>
    </Part>
  );
}
