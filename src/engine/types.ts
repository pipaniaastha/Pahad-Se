// All times are Indian local time, written as "YYYY-MM-DDTHH:mm". No UTC anywhere in the rules.

/** small: any car that is not a 4x4, whatever its size. bus: a tempo, van or bus with more than 10 seats. */
export type Car = 'small' | '4x4' | 'bike' | 'bus';
export type Answer = 'NO_CONFLICT' | 'CALL_FIRST' | 'DONT_GO';
export type Gate = 'up' | 'back';

export interface Trip {
  car: Car;
  date: string; // YYYY-MM-DD, the day they drive up
  leaveManali: string; // HH:mm
  leaveSissu: string; // HH:mm, on returnDate
  returnDate: string; // same as date for a day trip
  hasRoom: boolean;
  chains?: boolean; // snow chains
  oneWay?: boolean; // not coming back, so only the way there is checked
}

export interface Route {
  from: string;
  to: string;
  hours: number; // driving time one way
  /** full: every order for this road is tracked. passes: only the tunnel part is. none: no orders are tracked. */
  orders: 'full' | 'passes' | 'none';
}

export interface Order {
  id: string;
  office: 'Kullu' | 'Lahaul-Spiti';
  road: 'tunnel' | 'rohtang';
  issuedAt: string;
  starts: string; // YYYY-MM-DD
  ends: string | null; // the end date is included. null = not stated
  access: 'closed' | '4x4' | '4x4-or-chains' | 'all';
  openFrom: string | null; // tunnel entry hours, going up
  openUntil: string | null;
  leaveSissuBefore: string | null;
  roomNeeded: boolean;
  lifted: boolean;
  sourceKind: 'official' | 'news';
  sourceName: string;
  url: string;
}

export interface NewsReport {
  id: string;
  reportedAt: string | null; // null = no clear date, so it is ignored
  summary: string; // our own words, never the article's
  sourceName: string;
  url: string;
}

export interface ForecastHour {
  time: string; // the amount covers the hour ending at this time
  tempC: number;
  mm: number;
}

export interface Inputs {
  now: string;
  orders: Order[];
  ordersCheckedAt: string | null;
  forecast: ForecastHour[];
  forecastCheckedAt: string | null;
  news: NewsReport[];
}

export interface Reason {
  code: string;
  gate: Gate;
  level: Answer;
  kind: 'order' | 'snow' | 'news' | 'data';
  text: string;
  source?: { name: string; url: string; kind: 'official' | 'news' };
}

export interface GateResult {
  status: Answer;
  reasons: Reason[];
}

export interface Result {
  answer: Answer;
  up: GateResult;
  back: GateResult;
  officials: string[]; // what the offices allow
  snowWarning: string; // our own warning, never mixed with the line above
  advice: string[]; // never changes the answer
}

export interface Change {
  label: string;
  answer: Answer;
}
