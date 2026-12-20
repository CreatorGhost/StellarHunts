export type TrustProxyValue = boolean | number | string | string[];

/**
 * Parses the `TRUST_PROXY` setting for Express' `trust proxy` option.
 *
 * Accepted values:
 * - unset / `false` / `0` -> `false` (do not trust proxy headers)
 * - `true` -> `true` (trust every hop; only use on a fully controlled network)
 * - a positive integer -> trust that many proxy hops
 * - a comma-separated list -> trust those proxy addresses/subnets, e.g.
 *   `loopback` or `10.0.0.0/8,192.168.0.0/16`
 *
 * Express uses this setting to decide whether `X-Forwarded-For` is trusted
 * when it computes `request.ip`, so rate limiting and audit logging cannot be
 * spoofed by clients when it is left off.
 */
export function resolveTrustProxy(
  value?: string | number | boolean | null,
): TrustProxyValue {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;

  const raw = String(value ?? '').trim();
  if (!raw || raw.toLowerCase() === 'false' || raw === '0') {
    return false;
  }
  if (raw.toLowerCase() === 'true') {
    return true;
  }
  if (/^\d+$/.test(raw)) {
    return Number.parseInt(raw, 10);
  }

  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length === 1 ? entries[0] : entries;
}

export function configureTrustProxy(
  app: { set: (setting: string, value: TrustProxyValue) => unknown },
  value?: string | number | boolean | null,
): TrustProxyValue {
  const resolved = resolveTrustProxy(value);
  app.set('trust proxy', resolved);
  return resolved;
}
