# PahadSe (पहाड़ से)

**If we go up, will we get home tonight?**

Type where you start and where you are going. PahadSe checks the way up and the way back, for your car and your timings.

- **Manali to Sissu:** snow forecast and road orders.
- **Any other road in India:** snow forecast only. We do not track road orders there yet, so the answer is never better than "Call first".

## Run it

```
npm install
npm test
npm run dev
```

## How it decides

Fixed rules decide. They are in `src/engine/rules.ts`, with tests beside them. No AI is used in the decision.

- **What officials allow** and **our snow warning** are always shown separately.
- The snow limits are our own starting values, not official ones.
- The December orders come from news reports, and the page says so.
- The replays use day-ahead forecasts and only the orders published by that moment.

## Trips

- **Places** must be chosen from the suggestions, because names repeat. There is a Manali in Chennai too.
- **Same day, later days or one way.** One way checks only the way there.
- **The forecast covers 10 days,** so both dates must fall inside it.
- **Low roads with no snow** get a plain message instead of an answer.

## Vehicles

Police orders depend on the type of vehicle, not its size, so there are four choices: normal car (with or without snow chains), 4x4, bike, and tempo or bus.

- "Only 4x4s" stops everything else, even a car with chains.
- "4x4s or chains" lets a car with chains through.
- **Our own rule:** if snow or ice is likely, a bike always gets "Don't go".

## Snow and cold levels

`src/engine/levels.ts` turns the forecast into plain words. It describes one hour and never changes the answer.

| Snow in one hour (melted) | Words |
| --- | --- |
| 0.1 to 0.5 mm | Light snow: go slow |
| 0.5 to 1 mm | Steady snow: risky |
| 1 mm or more | Heavy snow: hazardous |

The snow steps come from [Yr](https://hjelp.yr.no/hc/en-us/articles/115003696813-What-does-light-and-heavy-rain-mean). The 0 to 4 °C frost range comes from the [UK Met Office](https://weather.metoffice.gov.uk/learn-about/weather/types-of-weather/frost-and-ice/forecasting-frost). The words are ours.

## Rush estimate

`src/engine/rush.ts` gives each day a level: quieter, busy or very busy. It uses the calendar and the snow forecast.

- It is an estimate, not live traffic, and it never changes the answer.
- The rules were set using reported busy days, so they fit those days. They have not been tested on new ones.
- Every vehicle count shown on the page has a link to its source.

## Known limits

- For Manali to Sissu, it checks snow at Manali, the Atal Tunnel and Sissu. Past days have saved forecasts for the tunnel only. On other roads, it checks 5 to 15 points. The snowiest point counts each hour.
- Driving times on other roads are map times plus 30%, which is our own estimate. The map does not know about winter closures.
- It does not have a live police feed. A person adds each order.
- An order with no end date is a firm yes or no for 3 days. After that it becomes "Call first", because new orders came every 2 to 4 days in December 2026.
- Each saved forecast hour was predicted about 24 hours earlier, so hours after 9 PM come from a forecast made slightly after the replay's "now". This changes no replay answer.

## Built with

React, Vite, TypeScript and Vitest. Forecast by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Place suggestions by [Photon](https://photon.komoot.io/). Roads by [OSRM](https://project-osrm.org/), map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Fonts: Jersey 15 and Mukta (SIL Open Font License). The pixel scene is original and drawn in code (`src/PixelScene.tsx`).

**AI tools used:** Claude (planning, rules, tests, page design and pixel scene). Add any others here.
