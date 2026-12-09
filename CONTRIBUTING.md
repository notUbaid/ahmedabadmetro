# Contributing to AhmMetro

Thank you for your interest in improving **AhmMetro** (`ahmedabadmetro.site`), an independent, open-source route planner, interactive map, timetable explorer, and live timetable-simulated tracker for the Ahmedabad–Gandhinagar Metro.

All contributors and maintainers are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md). If you believe you have found a security vulnerability, **do not open a public issue** — follow [SECURITY.md](SECURITY.md) instead.

---

## Ways to Contribute

- **Bug fixes & UI/UX polish**: Responsive layout fixes, routing edge cases, map interaction improvements, accessibility, and PWA behavior.
- **Data & timetable accuracy**: Official GMRC fare updates, schedule revisions, station gate numbers, interchange times, parking details, and nearby landmarks.
- **Translations (`src/lib/i18n.ts`)**: Natural phrasing and completeness across English (`en`), Gujarati (`gu`), and Hindi (`hi`).
- **Tests & documentation**: Expanding Vitest coverage, improving inline docs, or keeping setup/deployment guides up to date.

---

## Prerequisites

- **Node.js 22+** (CI runs Node 22; required for `--experimental-strip-types` used by build/SEO scripts)
- **npm** (use `npm ci` for clean installs matching `package-lock.json`)
- **Timezone note**: Metro timetable and schedule tests assume **IST (`Asia/Kolkata`)**. CI exports `TZ=Asia/Kolkata`; set it locally if testing outside India (`$env:TZ="Asia/Kolkata"` in PowerShell or `TZ=Asia/Kolkata` in bash).

---

## Local Development Setup

1. **Fork and clone the repository:**

   ```bash
   git clone https://github.com/<your-username>/ahmedabadmetro.git
   cd ahmedabadmetro
   npm ci
   ```

2. **Optional environment configuration:**

   The core metro app, route planner, fare matrix, and local landmark index work without external API keys. To test OpenRouteService walking routes or Pelias geocoding locally, copy `.env.example`:

   ```bash
   cp .env.example .env
   ```

   Never commit `.env` or real API keys. Production secrets (`ORS_API_KEY`) are configured server-side in Vercel (`DEPLOYMENT.md`).

3. **Start the development server:**

   ```bash
   npm run dev
   ```

   Vite serves the app on port `5000` (`http://localhost:5000`).

---

## Project Layout & Areas of Interest

| Path | Purpose |
| :--- | :--- |
| `src/components/` | UI components (`MetroMap`, `RoutePlanner`, `FriendsJourneyViewer`, `SearchBar`, modals) |
| `src/data/` | Source-of-truth station registry (`metroData.ts`), `fareData.ts`, `timetable.ts`, `segmentTimings.ts`, `localPlaces.ts` |
| `src/lib/` | Routing engine (`routePlanner.ts`), translations (`i18n.ts`), crowding model, geolocation helpers |
| `api/` | Vercel serverless proxies (`geocode.ts`, `walking-route.ts`, `share.ts`) |
| `scripts/` | Timetable parser, GeoJSON segment builder, SEO (`llms*.txt`, `sitemap.xml`), and static page generators |
| `public/` | GeoJSON line shapes, PWA icons, static SEO pages, `privacy.html`, `.well-known/assetlinks.json` |

---

## Domain-Specific Guidelines

### 1. Station, Timetable & Fare Updates
- AhmMetro is an independent community project not affiliated with Gujarat Metro Rail Corporation (GMRC). Live train tracking uses official timetable projections rather than live GPS.
- When changing fares, first/last train timings, frequencies, or station lists, **cite the official GMRC timetable/notice or effective date** in your PR description so reviewers can verify the change.
- Update or add corresponding data-integrity tests in `src/data/__tests__/` or `src/lib/__tests__/`.

### 2. Translations (`src/lib/i18n.ts`)
- All three supported locales — `en`, `gu`, and `hi` — should include keys added for new UI features.
- Keep Gujarati and Hindi copy concise so chips, cards, and mobile bottom-sheet controls do not clip on narrow screens (~360px wide).

### 3. Build & Static SEO Artifacts (`public/`)
- `npm run build` runs `npm run seo:generate` and `scripts/generateStaticPages.js`.
- If your PR does not intentionally change station/network facts or SEO metadata, avoid committing unrelated diffs under `public/` unless needed by CI or build verification.

### 4. API & Security Hygiene
- Preserve origin allowlists, method restrictions, numeric/slug validation, and the Ahmedabad–Gandhinagar bounding-box guard in `api/*.ts`.
- Never place private tokens in `VITE_*` variables (which are bundled into browser JavaScript).

---

## Verification & CI Gates

Every push and pull request targeting `main` or `master` runs [`.github/workflows/test.yml`](.github/workflows/test.yml) with `TZ=Asia/Kolkata`. Run these locally before opening a PR:

| Script | What it runs | When to run |
| :--- | :--- | :--- |
| `npm run typecheck` | `tsc --noEmit` across `tsconfig.app.json`, `tsconfig.api.json`, `tsconfig.node.json` | Always (root `tsconfig.json` only holds project references, so bare `tsc --noEmit` checks zero files) |
| `npm run lint` | `eslint .` | Always before pushing |
| `npm test` / `npx vitest run --coverage` | Vitest suite (`--coverage` matches CI) | After any logic, UI, or data change |
| `npm run ci` | `npm run typecheck && eslint . && vitest run` | Quick pre-PR gate |
| `npm run build` | `typecheck` + `seo:generate` + `vite build` + `generateStaticPages.js` | When touching routing, data, SEO scripts, or build config |
| `npm run preview` | `vite preview` | To verify the compiled `dist/` bundle in a browser |

---

## Pull Request Process

1. Branch off `main` using a clear prefix such as `fix/`, `feat/`, `data/`, or `docs/`.
2. Keep pull requests focused on one coherent change; avoid unrelated formatting churn.
3. Add or update unit/component tests for bug fixes and new behaviors.
4. Confirm `npm run ci` (and `npm run build` if applicable) passes locally with zero errors.
5. Open a pull request against `main`, complete every item in [the PR template](.github/PULL_REQUEST_TEMPLATE.md), and link any related issue.
