import type { Inputs, Trip } from '../engine/types';
import { ORDERS } from './orders';
import { SAVED_FORECAST } from './forecast';

export interface Replay { id: string; tab: string; now: string; note: string; trip: Trip }

const trip = (date: string, over: Partial<Trip> = {}): Trip => ({
  car: 'small', date, returnDate: date, leaveManali: '09:00', leaveSissu: '14:00', hasRoom: false, ...over,
});

export const REPLAYS: Replay[] = [
  { id: 'dec2', tab: '2 Dec', now: '2026-12-01T21:00', trip: trip('2026-12-02'), note: 'A dry day with no orders found.' },
  { id: 'dec3', tab: '3 Dec', now: '2026-12-02T21:00', trip: trip('2026-12-03', { leaveSissu: '18:00' }), note: 'Most of the snow was forecast for the evening, so the return time matters.' },
  { id: 'dec4', tab: '4 Dec', now: '2026-12-03T21:00', trip: trip('2026-12-04'), note: 'That afternoon and night, hundreds of vehicles were stuck near the tunnel.' },
  { id: 'dec9', tab: '9 Dec', now: '2026-12-08T21:00', trip: trip('2026-12-09'), note: 'Both districts had said only 4x4s could go.' },
];

/** Replays only see what was known at that moment: evaluate() ignores orders issued after `now`. */
export const replayInputs = (now: string): Inputs => ({
  now, orders: ORDERS, ordersCheckedAt: now, forecast: SAVED_FORECAST, forecastCheckedAt: now, news: [],
});
