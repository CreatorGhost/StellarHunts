import type { HelmetOptions } from 'helmet';

/**
 * Centralised Helmet configuration shared between `bootstrap()` in
 * `main.ts` and the security-headers regression test
 * (`backend/test/security-headers.e2e-spec.ts`).
 *
 * Keeping the config here (rather than inline in `main.ts`) lets the e2e
 * suite lock the exact production header contract so a future change to
 * CSP/HSTS/frame/referrer policy cannot silently regress. See issue #303.
 *
 * Scope (issue #1147): this policy only governs documents served by the
 * backend origin — JSON API responses and the Swagger UI at `/docs`. The
 * Next.js pages have their own policy in `frontend/next.config.mjs`
 * (`buildCsp`). The two are not duplicates: a browser applies a CSP only to
 * the document that received it, so neither policy can cover the other's
 * pages. Directives that express the same security baseline must stay
 * identical in both files; see docs/security/csp-ownership.md and
 * `src/security-headers.spec.ts`, which fails when they drift.
 */
export const securityHeadersConfig: HelmetOptions = {
  contentSecurityPolicy: {
    directives: {
      // --- Shared baseline: must match frontend/next.config.mjs ----------
      defaultSrc: ["'self'"],
      // Swagger UI loads only same-origin script files (no inline scripts,
      // no eval), so the API keeps the same strict policy as the frontend.
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: [],

      // --- Backend-specific (intentionally different) --------------------
      // Swagger UI injects inline styles; it uses no web fonts.
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      // Documents served by the API (Swagger UI "Try it out") only call the
      // API itself. Server-side calls to Soroban/Horizon are not subject to
      // CSP; browser access to Stellar is governed by the frontend policy.
      connectSrc: ["'self'"],
    },
  },
  // Same as the frontend: X-Frame-Options mirrors frame-ancestors 'none'.
  frameguard: { action: 'deny' },
  hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
};
