import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALLOWED_IMAGE_HOSTS } from './lib/images.js';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Security Headers (Issue #783)
// ---------------------------------------------------------------------------
//
// Applied to every route via the `headers()` export.  The Content-Security-
// Policy is the most complex entry — see the inline comments for the
// rationale behind each allowed origin.
//
// IMPORTANT: Next.js static-export mode (`output: 'export'`) does not execute
// `headers()`. Static preview/export builds MUST run through
// `frontend/scripts/build-preview.mjs` (setting `STATIC_PREVIEW_HEADERS_ACK=1`),
// which generates hosting-side `_headers` and `vercel.json` rules and injects
// browser-enforced `<meta http-equiv>` CSP/referrer headers into exported HTML.
// See `docs/security/static-preview-headers.md` for required CDN/hosting rules.
//
// Scope (issue #1147): this CSP covers the Next.js pages only. The backend
// API / Swagger UI policy lives in `backend/src/security-headers.ts`. The
// shared baseline (default-src, script-src, img-src, object-src,
// frame-ancestors, base-uri, form-action, upgrade-insecure-requests, HSTS,
// Referrer-Policy, X-Frame-Options, X-Content-Type-Options) must stay
// identical in both files; `backend/src/security-headers.spec.ts` fails when
// they drift. See `docs/security/csp-ownership.md`.

const STELLAR_CONNECT_SRC = [
  "https://soroban-testnet.stellar.org",
  "https://soroban.stellar.org",
  "https://horizon-testnet.stellar.org",
  "https://horizon.stellar.org",
];

// WalletConnect v2's default relay; only needed when QR pairing is enabled.
const WALLETCONNECT_RELAY_ORIGIN = "wss://relay.walletconnect.com";

function parseHttpOrigin(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function toWebSocketSource(value, { production = false } = {}) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "wss:") return `wss://${url.host}`;
    if (url.protocol === "ws:") return production ? null : `ws://${url.host}`;
    if (url.protocol === "https:") return `wss://${url.host}`;
    if (url.protocol === "http:") return production ? null : `ws://${url.host}`;
    return null;
  } catch {
    return null;
  }
}

function parseExtraConnectSrc(value, { production = false } = {}) {
  if (!value) return [];
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .filter((entry) => {
      if (!/^(https?|wss?):\/\//i.test(entry)) return false;
      if (production && /^(http|ws):\/\//i.test(entry)) return false;
      return true;
    });
}

/**
 * Build the CSP string.
 *
 * Kept as a function so it can be imported and tested in
 * `frontend/scripts/check-security-headers.js` without executing the full
 * Next.js config.
 *
 * WebSocket policy is environment-specific (issue #1148):
 *  - development: `ws:` / `wss:` are allowed for local Socket.IO and
 *    WalletConnect pairing.
 *  - production: only explicit `wss://` origins are allowed — the backend
 *    WebSocket origin derived from an `https://` `NEXT_PUBLIC_API_URL`, an
 *    optional `NEXT_PUBLIC_SOCKET_URL`, the WalletConnect relay when
 *    `NEXT_PUBLIC_WC_PROJECT_ID` is configured, and extra origins listed in
 *    `NEXT_PUBLIC_CSP_CONNECT_SRC`. See docs/security/frontend-csp.md.
 */
export function buildCsp({
  nodeEnv = process.env.NODE_ENV,
  apiUrl = process.env.NEXT_PUBLIC_API_URL,
  socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL,
  walletConnectProjectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID,
  extraConnectSrc = process.env.NEXT_PUBLIC_CSP_CONNECT_SRC,
} = {}) {
  const isProduction = nodeEnv === "production";
  const connectSources = ["'self'", ...STELLAR_CONNECT_SRC];

  // Backend API origin (REST calls). Dev falls back to the local backend.
  if (apiUrl) {
    const apiOrigin = parseHttpOrigin(apiUrl);
    if (apiOrigin) connectSources.push(apiOrigin);
  } else if (!isProduction) {
    connectSources.push("http://localhost:3001");
  }

  if (socketUrl) {
    const socketSource = toWebSocketSource(socketUrl, { production: isProduction });
    if (socketSource) connectSources.push(socketSource);
  }

  if (isProduction) {
    // Secure Socket.IO origin for a hosted backend (https://host → wss://host).
    const apiWsSource = toWebSocketSource(apiUrl, { production: true });
    if (apiWsSource) connectSources.push(apiWsSource);

    if (walletConnectProjectId) connectSources.push(WALLETCONNECT_RELAY_ORIGIN);

    for (const source of parseExtraConnectSrc(extraConnectSrc, { production: true })) {
      connectSources.push(source);
    }
  } else {
    // Local development only: broad WebSocket schemes support a local
    // Socket.IO server and WalletConnect pairing. Production uses explicit
    // wss:// origins instead of these wildcards.
    connectSources.push("ws:", "wss:");

    for (const source of parseExtraConnectSrc(extraConnectSrc, { production: false })) {
      connectSources.push(source);
    }
  }

  const connectSrc = [...new Set(connectSources)].join(" ");

  const directives = [
    // Restrict everything not explicitly listed to same-origin.
    "default-src 'self'",

    // Scripts: same-origin only.  Next.js production builds do not need
    // unsafe-eval; if a third-party library reintroduces it that should be
    // an explicit, reviewed addition.  The theme bootstrap runs from the
    // same-origin /theme-init.js file rather than an inline script so this
    // directive can stay strict (issue #1151; see
    // docs/security/csp-inline-scripts.md before adding an inline script).
    "script-src 'self'",

    // Styles: same-origin + inline.  Next.js injects critical CSS inline;
    // removing 'unsafe-inline' here requires a nonce-based approach that is
    // not yet wired up in this project (tracked separately).
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",

    // Fonts: same-origin + Google Fonts CDN used for UI typefaces.
    "font-src 'self' https://fonts.gstatic.com",

    // Images: same-origin + data URIs (favicons / base64 thumbnails) +
    // blob (canvas exports) + HTTPS (badge images from trusted remotes,
    // controlled by ALLOWED_IMAGE_HOSTS in lib/images.js).
    "img-src 'self' data: blob: https:",

    // XHR / fetch / WebSocket connections allowed to:
    //   • same-origin
    //   • Soroban testnet/public RPC and Stellar Horizon
    //   • configured backend API / Socket.IO origin(s) (see buildCsp above)
    //   • dev only: ws:/wss: wildcards; production: explicit wss:// origins
    `connect-src ${connectSrc}`,

    // Workers: same-origin + blob (some bundlers create blob-worker URLs).
    "worker-src 'self' blob:",

    // Manifests, media, objects — locked down.
    "manifest-src 'self'",
    "media-src 'self'",
    "object-src 'none'",

    // Frames — deny embedding entirely (clickjacking defence).
    "frame-src 'none'",
    "frame-ancestors 'none'",

    // Prevent base-tag injection.
    "base-uri 'self'",

    // Restrict where forms can submit.
    "form-action 'self'",

    // Force mixed-content upgrades in supporting browsers.
    "upgrade-insecure-requests",
  ];

  return directives.join('; ');
}

/**
 * The full set of security headers returned for every route.
 *
 * References:
 *   https://nextjs.org/docs/app/api-reference/next-config-js/headers
 *   https://securityheaders.com
 *   https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP
 */
export const securityHeaders = [
  // -------------------------------------------------------------------------
  // Content-Security-Policy
  // -------------------------------------------------------------------------
  {
    key: 'Content-Security-Policy',
    value: buildCsp(),
  },

  // -------------------------------------------------------------------------
  // X-Frame-Options
  // -------------------------------------------------------------------------
  // Belt-and-suspenders with frame-ancestors above; older browsers honour
  // X-Frame-Options but not the CSP directive.
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },

  // -------------------------------------------------------------------------
  // X-Content-Type-Options
  // -------------------------------------------------------------------------
  // Prevents MIME-type sniffing — browsers must respect the declared
  // Content-Type header instead of guessing.
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },

  // -------------------------------------------------------------------------
  // Referrer-Policy
  // -------------------------------------------------------------------------
  // Sends the full URL as the Referer header only to same-origin requests;
  // cross-origin requests receive only the origin (no path/query leakage).
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },

  // -------------------------------------------------------------------------
  // Permissions-Policy
  // -------------------------------------------------------------------------
  // Opts out of browser features the application does not use.
  // camera/microphone/geolocation are unnecessary for a puzzle game.
  {
    key: 'Permissions-Policy',
    value: [
      'camera=()',
      'microphone=()',
      'geolocation=()',
      'payment=()',
      'usb=()',
      'accelerometer=()',
      'gyroscope=()',
      'magnetometer=()',
      'interest-cohort=()',
    ].join(', '),
  },

  // -------------------------------------------------------------------------
  // Strict-Transport-Security (HSTS)
  // -------------------------------------------------------------------------
  // Instructs browsers to only contact this site over HTTPS for the next
  // two years.  preload enables inclusion in browser HSTS preload lists.
  // NOTE: Only effective over HTTPS — the header is ignored over HTTP.
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },

  // -------------------------------------------------------------------------
  // X-DNS-Prefetch-Control
  // -------------------------------------------------------------------------
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
];

// ---------------------------------------------------------------------------
// PR preview builds (issue #769)
// ---------------------------------------------------------------------------
//
// CI publishes per-PR previews to GitHub Pages (see
// `.github/workflows/preview.yml`). Pages only serves static files, so the
// preview build opts into `output: 'export'` via `NEXT_OUTPUT=export`, a
// sub-path base via `NEXT_PUBLIC_BASE_PATH` (e.g. `/previews/pr-123`), and
// unoptimised images (the optimiser needs a Node server). Server-only
// features (`headers()`, the `app/api` route handlers) do not run on Pages —
// `headers()` is already documented above as a server-only export, and the
// preview build script relocates `app/api` for the duration of the build.
// These settings are inert for normal `next build` / `next dev` runs.
const isStaticPreviewExport = process.env.NEXT_OUTPUT === 'export';
const previewBasePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

// Deploy-time guard (issue #1150): prevent silent disabling of `headers()` when
// running a static export outside the enforced preview pipeline.
if (isStaticPreviewExport && process.env.STATIC_PREVIEW_HEADERS_ACK !== '1') {
  throw new Error(
    '[security-headers] Static export (NEXT_OUTPUT=export) disables Next.js headers(). ' +
      'Run `node scripts/build-preview.mjs` to emit and validate static hosting security headers, ' +
      'or set STATIC_PREVIEW_HEADERS_ACK=1 only when external CDN/hosting headers are enforced ' +
      '(see docs/security/static-preview-headers.md).',
  );
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static-export mode only for PR preview builds (issue #769).
  ...(isStaticPreviewExport ? { output: 'export', trailingSlash: true } : {}),

  // Previews live under https://<owner>.github.io/<repo>/previews/pr-<n>/,
  // so every asset path must be prefixed with the sub-path.
  ...(previewBasePath ? { basePath: previewBasePath } : {}),
  // Remote badge images are only optimised for hosts we explicitly trust.
  // The allow-list lives in `lib/images.js` so the runtime check in components
  // and this build-time configuration can never drift apart. Wildcards are
  // deliberately not used — they would let any host reach the optimiser.
  images: {
    remotePatterns: ALLOWED_IMAGE_HOSTS.map((hostname) => ({
      protocol: 'https',
      hostname,
    })),
    // The export build has no image-optimisation server available.
    unoptimized: isStaticPreviewExport,
  },

  // ---------------------------------------------------------------------------
  // Security Headers
  // ---------------------------------------------------------------------------
  // Next.js ignores/warns on `headers()` when `output: 'export'` is set; omit
  // it in export mode where hosting/meta artifacts enforce the policy instead.
  ...(isStaticPreviewExport
    ? {}
    : {
        async headers() {
          return [
            {
              // Apply security headers to every route.
              source: '/(.*)',
              headers: securityHeaders,
            },
          ];
        },
      }),

  webpack: (config) => {
    // Module bundler alias resolution: maps '@' and '@/' to rootDir during 'next build' and 'next dev'.
    // Complements IDE/compiler path definitions in tsconfig.json and jsconfig.json.
    config.resolve.alias['@'] = rootDir;
    config.resolve.alias['@/'] = `${rootDir}/`;
    config.resolve.extensions = ['.js', '.jsx', '.ts', '.tsx', '.json'];
    return config;
  },
};

export default nextConfig;
