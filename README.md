# PahadSe (पहाड़ से)

**If we go up, will we get home tonight?**

PahadSe checks a Manali to Sissu trip in winter, both the way up and the way back, for your car and your timings.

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

## Known limits

- It checks snow at one point near the tunnel.
- It does not have a live police feed. A person adds each order.
- The forecast for 7 to 9 December is not saved yet, so the 9 December replay says so.
- Each saved forecast hour was predicted about 24 hours earlier, so hours after 9 PM come from a forecast made slightly after the replay's "now". This changes no replay answer.

## Built with

React, Vite, TypeScript and Vitest. Forecast by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Fonts: Jersey 15 and Mukta (SIL Open Font License). The pixel scene is original and drawn in code (`src/PixelScene.tsx`).

**AI tools used:** Claude (planning, rules, tests, page design and pixel scene). Add any others here.
