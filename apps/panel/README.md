# Harbor panel

React panel for Harbor. Routes live at `/`. The API is proxied to `127.0.0.1:8787` in development.

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:5173. An empty data directory shows the owner setup form. See the repository README for the server, configuration, and screenshots.

```bash
npm test
npx playwright install chromium && npm run test:e2e
```

`npm test` runs Vitest. `npm run test:e2e` builds the panel and drives a local `harbor serve` unless `HARBOR_URL` is already set. The suite includes viewport checks at 360, 390, 768, 1024, 1280, and 1440 pixels.
