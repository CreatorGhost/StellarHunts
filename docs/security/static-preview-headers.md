# Static Export & Preview Security Headers

Next.js custom HTTP response headers defined via `headers()` in [`frontend/next.config.mjs`](../../frontend/next.config.mjs) only run when the application is served by the Next.js Node server (`next start` or `output: 'standalone'`). When building in static-export mode (`NEXT_OUTPUT=export` / `output: 'export'`), Next.js does **not** execute `headers()`.

To prevent preview or static deployments from silently losing security headers (issue #1150), StellarHunts enforces a deploy-time guard and generates hosting-level header artifacts automatically.

> **Inline scripts:** the policy below keeps `script-src 'self'`. Do not add inline `<script>` blocks to pages or layouts — see [`csp-inline-scripts.md`](./csp-inline-scripts.md) for the theme bootstrap change and the supported alternatives (issue #1151).

---

## Deploy-Time Enforcement

1. **`next.config.mjs` Build Guard**
   - Running `NEXT_OUTPUT=export next build` directly throws an error unless `STATIC_PREVIEW_HEADERS_ACK=1` is set.
   - Static preview builds must run through `node frontend/scripts/build-preview.mjs`, which sets `STATIC_PREVIEW_HEADERS_ACK=1` and emits the required static security artifacts after `next build` finishes.

2. **Generated Hosting & Browser Artifacts (`frontend/out/`)**
   - `out/_headers` — Native header rules consumed automatically by **Cloudflare Pages** and **Netlify**.
   - `out/vercel.json` — Route header rules consumed by **Vercel** static deployments.
   - `<meta http-equiv="Content-Security-Policy">` & `<meta name="referrer">` — Injected into every exported `.html` file so static file hosts that do not support custom HTTP response headers (such as **GitHub Pages**) still enforce Content-Security-Policy and Referrer-Policy in the browser.
     > **Note:** Per the W3C CSP specification, `frame-ancestors` cannot be enforced via `<meta>` tags. Full clickjacking (`frame-ancestors 'none'` / `X-Frame-Options: DENY`), HSTS, `Permissions-Policy`, and `X-Content-Type-Options` enforcement requires CDN/hosting HTTP response headers as documented below.

3. **CI Gate (`.github/workflows/preview.yml`)**
   - Every PR preview build runs:
     ```bash
     node scripts/check-security-headers.js --static-dir out
     ```
   - The deployment fails if `out/_headers`, `out/vercel.json`, or the injected HTML `<meta>` security tags are missing or drift from the canonical policy in `frontend/next.config.mjs`.

---

## Required CDN / Hosting Header Rules

Any CDN, reverse proxy, or static hosting platform serving an exported StellarHunts frontend (`/*`) **must** attach the following HTTP response headers (kept in sync with `securityHeaders` in `frontend/next.config.mjs`):

| Header | Required Value |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://soroban-testnet.stellar.org https://soroban.stellar.org https://horizon-testnet.stellar.org https://horizon.stellar.org; worker-src 'self' blob:; manifest-src 'self'; media-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests`. Production builds add configured API/Socket.IO/WalletConnect origins; see [frontend-csp.md](frontend-csp.md). |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |
| `X-DNS-Prefetch-Control` | `on` |

### Platform Configuration Examples

#### Cloudflare Pages / Netlify (`_headers`)

Generated automatically at `out/_headers` by `scripts/build-preview.mjs`:

```text
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://soroban-testnet.stellar.org https://soroban.stellar.org https://horizon-testnet.stellar.org https://horizon.stellar.org; worker-src 'self' blob:; manifest-src 'self'; media-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  X-DNS-Prefetch-Control: on
```

#### Vercel (`vercel.json`)

Generated automatically at `out/vercel.json` by `scripts/build-preview.mjs`.

#### Nginx / Reverse Proxy

```nginx
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://soroban-testnet.stellar.org https://soroban.stellar.org https://horizon-testnet.stellar.org https://horizon.stellar.org; worker-src 'self' blob:; manifest-src 'self'; media-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests" always;
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()" always;
add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
add_header X-DNS-Prefetch-Control "on" always;
```

#### AWS CloudFront

Attach a CloudFront **Response Headers Policy** to the distribution behavior with the custom/security headers table values above (`Override: true`).
