import { execFileSync } from 'child_process';
import type { IncomingMessage, ServerResponse } from 'http';
import { join } from 'path';
import { pathToFileURL } from 'url';
import helmet from 'helmet';
import { securityHeadersConfig } from './security-headers';

/**
 * CSP ownership and alignment contract (issue #1147).
 *
 * The backend (Helmet, `src/security-headers.ts`) and the frontend (Next.js,
 * `frontend/next.config.mjs`) each own the policy for the documents they
 * serve. Every directive is classified below; shared ones must be identical
 * so the two policies cannot drift apart silently. See
 * docs/security/csp-ownership.md before changing a classification.
 */

/** Same value in both policies. */
const SHARED_DIRECTIVES = [
  'default-src',
  'script-src',
  'img-src',
  'object-src',
  'frame-ancestors',
  'base-uri',
  'form-action',
  'upgrade-insecure-requests',
];

/** Present in both policies with intentionally different values. */
const DIVERGENT_DIRECTIVES = ['style-src', 'font-src', 'connect-src'];

/** Only in the backend policy (Helmet default). */
const BACKEND_ONLY_DIRECTIVES = ['script-src-attr'];

/** Only in the frontend policy (Next.js pages need them; the API does not). */
const FRONTEND_ONLY_DIRECTIVES = [
  'worker-src',
  'manifest-src',
  'media-src',
  'frame-src',
];

/** Response headers that must be identical on both origins. */
const SHARED_HEADERS = [
  'strict-transport-security',
  'referrer-policy',
  'x-frame-options',
  'x-content-type-options',
];

type Directives = Record<string, string[]>;

const parseCsp = (policy: string): Directives =>
  Object.fromEntries(
    policy
      .split(';')
      .map((directive) => directive.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name.toLowerCase(), sources.sort()]),
  );

/** Headers the backend actually sends, produced by the real Helmet middleware. */
function backendHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const res = {
    setHeader: (name: string, value: unknown) => {
      headers[name.toLowerCase()] = String(value);
    },
    removeHeader: (name: string) => {
      delete headers[name.toLowerCase()];
    },
  };
  let nextCalled = false;
  helmet(securityHeadersConfig)(
    {} as IncomingMessage,
    res as unknown as ServerResponse,
    (err?: unknown) => {
      if (err) throw err;
      nextCalled = true;
    },
  );
  expect(nextCalled).toBe(true);
  return headers;
}

/**
 * Headers the frontend sends in production, read from the real
 * `frontend/next.config.mjs` in a child process (the config is an ES module
 * with no third-party imports, so plain `node` can load it).
 */
function frontendHeaders(): Record<string, string> {
  const configUrl = pathToFileURL(
    join(__dirname, '..', '..', 'frontend', 'next.config.mjs'),
  ).href;
  const script = `
    const mod = await import(${JSON.stringify(configUrl)});
    const headers = Object.fromEntries(
      mod.securityHeaders.map(({ key, value }) => [key.toLowerCase(), value]),
    );
    headers['content-security-policy'] = mod.buildCsp({
      nodeEnv: 'production',
      apiUrl: 'https://api.example.com',
    });
    process.stdout.write(JSON.stringify(headers));
  `;
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production' };
  delete env.NEXT_OUTPUT;
  const output = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', script],
    { env, encoding: 'utf8' },
  );
  return JSON.parse(output) as Record<string, string>;
}

describe('security headers (CSP ownership, issue #1147)', () => {
  const backend = backendHeaders();
  const frontend = frontendHeaders();
  const backendCsp = parseCsp(backend['content-security-policy']);
  const frontendCsp = parseCsp(frontend['content-security-policy']);

  it('keeps the API script policy strict (no unsafe-eval / unsafe-inline)', () => {
    expect(backendCsp['script-src']).toEqual(["'self'"]);
    expect(backendCsp['script-src-attr']).toEqual(["'none'"]);
  });

  it('only lets API-served documents connect back to the API itself', () => {
    expect(backendCsp['connect-src']).toEqual(["'self'"]);
  });

  it.each(SHARED_DIRECTIVES)('aligns %s with the frontend policy', (name) => {
    expect(backendCsp[name]).toBeDefined();
    expect(frontendCsp[name]).toBeDefined();
    expect(backendCsp[name]).toEqual(frontendCsp[name]);
  });

  it.each(SHARED_HEADERS)('aligns the %s header with the frontend', (name) => {
    expect(backend[name]).toBeDefined();
    expect(backend[name].toLowerCase()).toBe(frontend[name]?.toLowerCase());
  });

  it('classifies every directive of both policies', () => {
    const classified = new Set([
      ...SHARED_DIRECTIVES,
      ...DIVERGENT_DIRECTIVES,
      ...BACKEND_ONLY_DIRECTIVES,
      ...FRONTEND_ONLY_DIRECTIVES,
    ]);
    const unclassified = [
      ...Object.keys(backendCsp),
      ...Object.keys(frontendCsp),
    ].filter((name) => !classified.has(name));
    expect(unclassified).toEqual([]);

    for (const name of [...DIVERGENT_DIRECTIVES, ...BACKEND_ONLY_DIRECTIVES]) {
      expect(backendCsp[name]).toBeDefined();
    }
    for (const name of [...DIVERGENT_DIRECTIVES, ...FRONTEND_ONLY_DIRECTIVES]) {
      expect(frontendCsp[name]).toBeDefined();
    }
    for (const name of FRONTEND_ONLY_DIRECTIVES) {
      expect(backendCsp[name]).toBeUndefined();
    }
    for (const name of BACKEND_ONLY_DIRECTIVES) {
      expect(frontendCsp[name]).toBeUndefined();
    }
  });
});
