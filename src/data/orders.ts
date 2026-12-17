import type { Order } from '../engine/types';

// Every entry below comes from a news report, not the original order.
// TODO: open each link, correct the times, and replace it with the official order where you find one.
const base = { road: 'tunnel', openFrom: null, openUntil: null, leaveSissuBefore: null, roomNeeded: false, lifted: false, sourceKind: 'news' } as const;

export const ORDERS: Order[] = [
  { ...base, id: 'kullu-05', office: 'Kullu', issuedAt: '2026-12-05T12:00', starts: '2026-12-05', ends: null, access: 'closed',
    sourceName: 'Deep Arrival', url: 'https://deeparrival.com/news/atal-tunnel-manali-snow-tourist-closure-december-2026/' },
  { ...base, id: 'lahaul-06', office: 'Lahaul-Spiti', issuedAt: '2026-12-06T23:42', starts: '2026-12-06', ends: null, access: '4x4', leaveSissuBefore: '16:00',
    sourceName: 'Amar Ujala', url: 'https://www.amarujala.com/himachal-pradesh/kullu/risk-of-black-ice-in-lahaul-only-4x4-vehicles-permitted-kullu-news-c-89-1-klu1002-193776-2026-12-06' },
  { ...base, id: 'kullu-07', office: 'Kullu', issuedAt: '2026-12-07T20:28', starts: '2026-12-07', ends: null, access: '4x4', openFrom: '09:00', openUntil: '16:00',
    sourceName: 'India TV', url: 'https://www.indiatv.in/lifestyle/travel/if-you-are-planning-to-visit-the-atal-tunnel-in-manali-in-your-own-car-read-this-advisory-first-and-also-take-note-of-the-new-timings-2026-12-07-1258556' },
  { ...base, id: 'lahaul-09', office: 'Lahaul-Spiti', issuedAt: '2026-12-09T21:49', starts: '2026-12-09', ends: '2026-12-11', access: '4x4', leaveSissuBefore: '16:00', roomNeeded: true,
    sourceName: 'ThePrint', url: 'https://theprint.in/india/snow-forecast-lahaul-spiti-administration-issues-advisory-for-commuters/3122408/' },
  { ...base, id: 'kullu-10', office: 'Kullu', issuedAt: '2026-12-10T16:59', starts: '2026-12-10', ends: null, access: 'closed',
    sourceName: 'ETV Bharat', url: 'https://www.etvbharat.com/en/bharat/himachal-pradesh-and-uttarakhand-battle-rain-and-snow-enn26121004425' },
  // The exact publishing time of this one is not known, so 18:00 is a placeholder.
  { ...base, id: 'kullu-14', office: 'Kullu', issuedAt: '2026-12-14T18:00', starts: '2026-12-14', ends: null, access: '4x4', openFrom: '10:00', openUntil: '16:00',
    sourceName: 'ETV Bharat', url: 'https://www.etvbharat.com/hi/state/himachal-snowfall-gives-boost-to-manali-tourism-business-hps26121403444' },
];

// Change this each time you personally look for new orders. After 6 hours the app warns that it is old.
export const ORDERS_CHECKED_AT = '2026-12-17T10:30';
