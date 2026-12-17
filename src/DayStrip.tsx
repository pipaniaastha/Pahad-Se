import type { CSSProperties } from 'react';
import { degrees, SKY_WORDS, summary } from './engine/levels';
import type { Car, ForecastHour, Route, Trip } from './engine/types';
import { clockAt, niceDate, nightsOf, setTime, toHours, town } from './format';
import { Icon } from './Icon';
import { CAR_LABEL, CAR_LIST, CarPic } from './WelcomeCard';

export interface PlaceWeather { name: string; at: (date: string, hour: number) => ForecastHour | undefined }

/** The whole day at a glance: weather like a weather app, and the two drives under it. */
export function DayStrip({ trip, set, route, now, show, setShow, places, place, setPlace, loading }: {
  trip: Trip; set: (t: Trip) => void; route: Route; now: string; loading: boolean;
  show: 'up' | 'back'; setShow: (s: 'up' | 'back') => void;
  places: PlaceWeather[]; place: number; setPlace: (n: number) => void;
}) {
  const nights = trip.oneWay ? 0 : nightsOf(trip);
  const day = show === 'back' && nights ? trip.returnDate : trip.date;
  const go = toHours(trip.leaveManali); const back = toHours(trip.leaveSissu);
  const here = places[Math.min(place, places.length - 1)];
  const ends = [
    { key: 'up' as const, on: !nights || show === 'up', at: go, text: 'Go', from: route.from },
    { key: 'back' as const, on: !trip.oneWay && (!nights || show === 'back'), at: back, text: 'Start back', from: route.to },
  ].filter((e) => e.on);
  const slide = (key: 'up' | 'back', v: number) => { setShow(key); set(setTime(trip, key, v, route, now)); };

  return (
    <section className="strip" aria-label="Your day">
      <div className="ride">
        <p>Going by</p>
        <div className="cars" role="group" aria-label="Your ride">
          {CAR_LIST.map((c: Car) => <button type="button" key={c} aria-pressed={trip.car === c} onClick={() => set({ ...trip, car: c })}><CarPic car={c} />{CAR_LABEL[c]}</button>)}
        </div>
      </div>
      <div className="day">
        <div className="pick">
          {nights > 0 ? (
            <span className="tabs" role="group" aria-label="Which day">
              <button type="button" aria-pressed={show === 'up'} onClick={() => setShow('up')}>Going, {niceDate(trip.date)}</button>
              <button type="button" aria-pressed={show === 'back'} onClick={() => setShow('back')}>Back, {niceDate(trip.returnDate)}</button>
            </span>
          ) : <b>{niceDate(day)}</b>}
          <span>weather at</span>
          {places.length > 1 ? (
            <span className="tabs" role="group" aria-label="Weather at">
              {places.map((p, i) => <button type="button" key={p.name} aria-pressed={p === here} onClick={() => setPlace(i)}>{p.name}</button>)}
            </span>
          ) : <b>{here?.name}</b>}
          <span className="hint">Drag a car below to change the time</span>
        </div>
        <ol className="hours">
          {Array.from({ length: 8 }, (_, i) => i * 3).map((h) => {
            const w = here && summary([0, 1, 2].map((n) => here.at(day, h + n)));
            const dark = h < 6 || h >= 18;
            return (
              <li key={h} className={`${w?.sky ?? ''} ${dark ? 'dark' : ''}`}>
                <span>{clockAt(h)}</span>
                {w ? <><Icon name={w.sky === 'dry' && dark ? 'night' : w.sky} /><b>{degrees(w.tempC)}</b><em>{SKY_WORDS[w.sky]}</em></> : <em>{loading ? '…' : 'No data'}</em>}
              </li>
            );
          })}
        </ol>
        <div className="track">
          {ends.map((e) => <i key={e.key} className={e.key} style={{ left: `${(e.at / 24) * 100}%`, width: `${(Math.min(route.hours, 24 - e.at) / 24) * 100}%` }} />)}
          {ends.map((e) => (
            <input key={e.key} className={e.key} type="range" min={0} max={24} step={0.5} value={e.at} style={{ zIndex: show === e.key ? 3 : 2 } as CSSProperties}
              aria-label={`${e.text} from ${e.from} at`} aria-valuetext={clockAt(e.at)} onPointerDown={() => setShow(e.key)} onFocus={() => setShow(e.key)} onChange={(x) => slide(e.key, Number(x.target.value))} />
          ))}
        </div>
        <p className="drives">
          {ends.map((e) => <span key={e.key}><i className={e.key} />{e.text === 'Go' ? `Leave ${town(e.from)}` : `Start back from ${town(e.from)}`} at <b>{clockAt(e.at)}</b>, {e.key === 'up' ? 'reach' : 'home'} about {clockAt(e.at + route.hours)}</span>)}
        </p>
      </div>
    </section>
  );
}
