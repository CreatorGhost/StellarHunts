# Frontend Content Security Policy & WebSocket Origins

The Next.js security headers (including the `Content-Security-Policy`) are
defined in [`frontend/next.config.mjs`](../../frontend/next.config.mjs) and
enforced by `frontend/scripts/check-security-headers.js`.

This policy covers the Next.js pages only. The backend API and Swagger UI have
their own Helmet policy; which directives are shared and which differ on
purpose is documented in [csp-ownership.md](csp-ownership.md).

## `connect-src` policy

Every environment allows:

- `'self'`
- Soroban RPC: `https://soroban-testnet.stellar.org`, `https://soroban.stellar.org`
- Stellar Horizon: `https://horizon-testnet.stellar.org`, `https://horizon.stellar.org`
- the backend API origin from `NEXT_PUBLIC_API_URL` (when set)

The remaining origins depend on `NODE_ENV`:

| Environment | WebSocket (`ws:` / `wss:`) policy |
| --- | --- |
| `development` | Allows `ws:` and `wss:` broad schemes for a local Socket.IO server and WalletConnect pairing. Also allows `http://localhost:3001` when `NEXT_PUBLIC_API_URL` is unset. |
| `production` | Allows **no** `ws:` / `wss:` wildcards. It lists explicit `wss://` origins only (see below). |

## Socket.IO requirements

The backend exposes Socket.IO gateways. The browser must be allowed to open a
WebSocket to the backend in production:

- **Hosted backend (`https://` API URL):** set `NEXT_PUBLIC_API_URL=https://api.example.com`.
  The policy automatically allows both `https://api.example.com` (REST) and
  `wss://api.example.com` (Socket.IO).
- **Separate WebSocket host / port:** set
  `NEXT_PUBLIC_SOCKET_URL=wss://ws.example.com`. In production only `wss://`
  (or an `https://` URL converted to `wss://`) is accepted; `ws://` and `http://`
  values are ignored.
- **Same-origin Socket.IO:** `'self'` covers the page origin. If a browser or
  deployment does not treat the WebSocket URL as same-origin, add the explicit
  `wss://` origin with `NEXT_PUBLIC_SOCKET_URL`.

Local development keeps `ws:` / `wss:` so `http://localhost:3001` Socket.IO
connections work without extra configuration.

## WalletConnect requirements

WalletConnect v2 (`@walletconnect/sign-client`) opens a relay WebSocket to
`wss://relay.walletconnect.com`. The production policy adds this origin
automatically when `NEXT_PUBLIC_WC_PROJECT_ID` is set. If QR pairing is
disabled (project id unset), the relay origin is omitted.

For a custom relay or an extra third-party connection, set a comma-separated
list in `NEXT_PUBLIC_CSP_CONNECT_SRC`, for example:

```env
NEXT_PUBLIC_CSP_CONNECT_SRC=https://extra.example.com,wss://relay.example.com
```

`http://` and `ws://` entries are dropped in production; use `https://` or
`wss://`.

## Verification

```bash
cd frontend
npm run check:security-headers
```

The check imports `buildCsp` from `next.config.mjs` and verifies both the active
environment headers and the explicit development/production policies. For
static exports, `docs/security/static-preview-headers.md` lists the production
CSP values that hosting platforms must apply.
