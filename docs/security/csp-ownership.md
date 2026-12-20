# Content Security Policy ownership

StellarHunts serves HTML from two origins, so it has two Content Security
Policies. They are **not duplicates**: a browser applies a CSP only to the
document whose response carried it, so the backend policy can never protect a
Next.js page and the frontend policy can never protect the Swagger UI. Each
workspace owns the policy for what it serves, and the directives that express
the shared security baseline are kept identical on purpose.

## Who owns what

| | Frontend policy | Backend policy |
| --- | --- | --- |
| Source of truth | `buildCsp()` and `securityHeaders` in [`frontend/next.config.mjs`](../../frontend/next.config.mjs) | `securityHeadersConfig` in [`backend/src/security-headers.ts`](../../backend/src/security-headers.ts) |
| Applied by | Next.js `headers()` on every route; static previews via `frontend/scripts/build-preview.mjs` (see [static-preview-headers.md](static-preview-headers.md)) | `helmet(securityHeadersConfig)` in `backend/src/main.ts` |
| Protects | Next.js pages (port 3000): the game UI, wallet flows | Everything on the API origin (port 3001): JSON responses and the Swagger UI at `/docs` |
| Needs to reach | Same origin, the backend API and Socket.IO, Soroban RPC, Horizon, WalletConnect relay, Google Fonts | Same origin only (Swagger UI "Try it out" calls the API itself) |
| Details | [frontend-csp.md](frontend-csp.md), [csp-inline-scripts.md](csp-inline-scripts.md) | This document |

The frontend's `connect-src` decides which APIs the game UI may call. The
backend's CSP has no say in that, and it does not restrict the backend's own
server-side calls to Soroban/Horizon. CSP only applies inside browsers.

## Shared baseline (must be identical)

| Directive / header | Value |
| --- | --- |
| `default-src` | `'self'` |
| `script-src` | `'self'` (no `'unsafe-inline'`, no `'unsafe-eval'`) |
| `img-src` | `'self' data: blob: https:` |
| `object-src` | `'none'` |
| `frame-ancestors` | `'none'` |
| `base-uri` | `'self'` |
| `form-action` | `'self'` |
| `upgrade-insecure-requests` | set |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |

## Intentional differences

| Directive | Frontend | Backend | Why |
| --- | --- | --- | --- |
| `connect-src` | `'self'`, Soroban RPC and Horizon (testnet and public), the API origin, explicit `wss://` origins in production | `'self'` | The UI talks to Stellar and the API; API-served documents only talk to the API. |
| `style-src` | `'self' 'unsafe-inline' https://fonts.googleapis.com` | `'self' 'unsafe-inline'` | Both need inline styles (Next.js critical CSS, Swagger UI); only the UI loads Google Fonts. |
| `font-src` | `'self' https://fonts.gstatic.com` | `'self'` | Only the UI uses web fonts. |
| `worker-src`, `manifest-src`, `media-src`, `frame-src` | set | not set (falls back to `default-src 'self'`) | Page features the API does not serve. |
| `script-src-attr` | not set (`script-src 'self'` already blocks inline handlers) | `'none'` (Helmet default) | Same effect. |
| `Permissions-Policy` | set | not set | Feature policy only matters for the interactive UI. |

## Changing a policy

1. Change the owning file only: `frontend/next.config.mjs` for pages,
   `backend/src/security-headers.ts` for the API and Swagger UI.
2. If you change a shared-baseline directive or header, change it in **both**
   files in the same PR and update the table above.
3. A new directive must be classified in
   [`backend/src/security-headers.spec.ts`](../../backend/src/security-headers.spec.ts)
   (shared, divergent, backend-only or frontend-only) and documented here.

`backend/src/security-headers.spec.ts` runs the real Helmet middleware, loads
the production frontend policy from `frontend/next.config.mjs`, and fails when
a shared directive or header differs or a directive is unclassified.
`backend/test/security-headers.e2e-spec.ts` and
`npm run check:security-headers` (frontend) keep checking each policy on its
own.

```bash
cd backend && npx jest src/security-headers.spec.ts
cd backend && npm run test:e2e -- security-headers
cd frontend && npm run check:security-headers
```
