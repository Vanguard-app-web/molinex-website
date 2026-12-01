# Local integration findings

## Scope

The repository was compared with the supplied final landing reference without replacing the existing work of other contributors. The reference was used to identify the verification and documentation work assigned to the final integration feature.

The landing keeps the deployed application and backend URLs in `src/config/runtime-config.js`. Public navigation opens the application plans and sign-in routes, while each catalog card carries the selected plan code to `/purchase?plan=<id>`.

## Public services and routes

- Web application: `https://red-sand-0da76971e.1.azurestaticapps.net`
- Backend: `https://molinex-backend-appweb-vanguard-bkeyccezegcbc4ga.canadacentral-01.azurewebsites.net`
- OpenAPI: backend `/openapi/v1.json`
- Scalar: backend `/scalar/v1`
- Plans: application `/plans`
- Sign in: application `/sign-in`
- Purchase: application `/purchase?plan=<id>`

Application links are built with `URL` and `URLSearchParams`. The landing transfers only the selected plan code and does not implement checkout, payment, account registration or authentication.

## Public contracts

The landing reads the catalog from `GET /api/v1/commercial/plans` and renders the prices and feature availability returned by the backend. The JSON files in `docs/evidence/` are test fixtures and never replace the live catalog at runtime.

The commercial contact route is `POST /api/v1/commercial-inquiries`. Its request contains `fullName`, `companyName`, `email` and `message`. Automated browser tests intercept this route, so they cannot create production inquiries. The live diagnostics use only `GET`, `HEAD` and `OPTIONS`.

## Local execution and CORS

Run `npm run dev` and use the address printed by the server. The default is `http://127.0.0.1:5500`, but an existing `PORT` environment variable can select another port. Set `LANDING_URL` to that printed address before `npm run verify:public` when the port differs.

The local server exposes only the fixed public proxy routes `/api/public/plans` and `/api/public/inquiries`. It rejects unknown routes, unsupported methods, foreign origins, invalid content types, oversized bodies and access to source or generated tooling paths.

The browser diagnostic confirmed that direct catalog access from the local origin is blocked because the deployed backend does not return an allowed CORS origin. The fixed local proxy remains necessary for local integration. A future GitHub Pages origin must be explicitly allowed by the backend or supported by a similarly restricted server integration.

## Verification results

| Verification | Result |
| --- | --- |
| JavaScript syntax and local asset references | Passed |
| Unit tests | 19 passed, 0 failed, 0 skipped |
| Browser tests with intercepted services | 21 passed, 0 failed, 0 skipped |
| Read-only deployed HTTP checks | 7 passed, 0 failed |
| Real browser catalog and CORS diagnostics | 2 passed, 0 failed |
| Production contact submissions | 0 |

Responsive browser coverage includes widths of 360, 768 and 1440 pixels in Spanish and English. It checks horizontal overflow, images, anchors, accessible form labels, 16:9 video frames, the five team members and browser console errors.

## Reference comparison decisions

The runtime configuration, application modules, shared HTTP client, feature modules and styles match the supplied reference after normalizing line endings. The integrated repository intentionally preserves these valid remote improvements:

- Static application links in `index.html` already point to the deployed plans and sign-in routes. They remain usable before JavaScript enhances elements marked with `data-app-page`; the reference used `#plans` placeholders.
- The privacy section keeps its existing `aria-labelledby` relationship for accessibility.
- English and Spanish locale files contain matching key/value coverage even though their key order differs from the reference.
- Existing contributor implementations were retained instead of replacing shared files to force byte-for-byte equality.

The external `LEEME-EQUIPO.txt` and `MANIFEST-SHA256.json` files are reference-package material and are not application source. Editor metadata, Graphify output, live diagnostics and browser screenshots remain local generated artifacts. The two sanitized contract fixtures stay versioned.

## Publication

Release `v4.0.0` publishes automatically from the repository `main` branch to `https://vanguard-app-web.github.io/molinex-website/`. GitHub Pages is static and does not run the local Node proxy. The deployed backend must continue allowing the `https://vanguard-app-web.github.io` origin for catalog and contact requests.

The repository base path `/molinex-website/` was verified locally before release. After each publication, verify the live catalog, plan links, languages, media fallbacks and contact preflight without creating a production inquiry.
