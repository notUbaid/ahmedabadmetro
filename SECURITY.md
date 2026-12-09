# Security Policy

Thank you for helping keep **AhmMetro** (`ahmedabadmetro.site`) and its users safe. Because this project operates public web, PWA, serverless proxy, and Google Play Trusted Web Activity (TWA) surfaces, we take security issues seriously and handle reports through coordinated disclosure.

---

## Supported Versions

| Target | Status | Notes |
| :--- | :--- | :--- |
| `main` branch & `https://www.ahmedabadmetro.site/` | ✅ Supported | Actively maintained and automatically deployed from `main`. |
| Latest Google Play TWA release (`ahmedabadmetro.site`) | ✅ Supported | Wraps the live production web app and verifies domain ownership via `public/.well-known/assetlinks.json`. |
| Older commits, custom forks, or unmaintained clones | ❌ Unsupported | Please reproduce against the latest `main` branch before reporting. |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

### Preferred Channel — GitHub Security Advisories
Submit a private report directly through GitHub:

- **[Open a private Security Advisory](https://github.com/notUbaid/ahmedabadmetro/security/advisories/new)** (Repository **Security** tab -> **Report a vulnerability**)

### Alternative Channel — Email
If you cannot use GitHub Security Advisories, email the maintainer at **`me.khanubaid@gmail.com`** with the subject prefix `[SECURITY] ahmedabadmetro`.

### What to Include
- Type of issue (e.g., XSS, SSRF, open redirect, CORS bypass, secret exposure, TWA misconfiguration)
- Exact file path, API endpoint (`/api/*`), or production route affected
- Step-by-step reproduction instructions or a minimal proof of concept
- Potential security impact and suggested remediation, if known

### Response & Disclosure Process
AhmMetro is an independent community-maintained project without a paid bug bounty program, but every valid report is reviewed carefully on a best-effort basis:

1. **Acknowledgment**: Target within **72 hours** of receiving a report.
2. **Triage & Assessment**: Target within **7 days** to confirm reproducibility and severity.
3. **Fix & Coordinated Disclosure**: Once a patch is verified and deployed to production (`www.ahmedabadmetro.site`), an advisory or release credit can be published if you wish to be credited.

---

## Security Architecture & Verified Controls

Security controls implemented in this repository include:

- **Server-Side API Key Isolation**: `ORS_API_KEY` (and optional `NOMINATIM_USER_AGENT`) are read exclusively server-side inside Vercel serverless functions (`api/geocode.ts`, `api/walking-route.ts`) and are never included in production client bundles. (`VITE_ORS_API_KEY` in `.env.example` is strictly for optional local development.)
- **Explicit CORS Origin Allowlist**: `api/geocode.ts` and `api/walking-route.ts` restrict `Access-Control-Allow-Origin` to `https://www.ahmedabadmetro.site`, `https://ahmedabadmetro.site`, `http://localhost:5173`, and `http://localhost:4173`, and permit only `GET` and `OPTIONS` methods.
- **Input & Geographic Bounding-Box Validation**:
  - `api/walking-route.ts` enforces strict numeric regex validation on coordinates (`/^-?\d+(\.\d+)?$/`) and restricts queries to the Ahmedabad–Gandhinagar bounding box (`72.40–72.78° E`, `22.90–23.30° N`) to mitigate upstream quota abuse.
  - `api/share.ts` validates station slugs against a 53-station allowlist, constrains `depMins` (`0–1439`) and `joinTrain` (`/^[a-zA-Z0-9_-]{1,32}$/`), and HTML-escapes dynamic OpenGraph/HTML fields (`escapeHtml`).
- **HTTP Security Headers (`vercel.json`)**: Production responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: geolocation=(self), camera=(), microphone=()`.
- **Data Minimization**: AhmMetro requires no user accounts and collects or stores no PII or server-side GPS location history (see `public/privacy.html`). Geolocation and offline caches stay on the user's device.

---

## Out of Scope

The following do not qualify as security vulnerabilities:

- Metro timetable, fare, gate, or station-data inaccuracies (please report these via our **Data / Timetable Correction** issue form)
- Rate limits, outages, or logging policies of third-party upstream services (OpenStreetMap tile servers, Nominatim, OpenRouteService)
- Production HTTP security headers when running local Vite development servers (`npm run dev` / `npm run preview`) rather than Vercel production hosting
- Theoretical issues without a working proof of concept (e.g., automated scanner noise or missing best-practice headers with no exploitable vector)
- Social engineering, denial-of-service volume floods against public endpoints, or issues on out-of-date forks
