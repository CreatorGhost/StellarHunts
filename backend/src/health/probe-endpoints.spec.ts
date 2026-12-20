import { readFileSync } from 'fs';
import { join } from 'path';
import { DOCS_ROUTE_EXCLUSIONS } from '../api-prefix';

/**
 * Probe endpoint contract (issue #1197).
 *
 * Infrastructure probes must target the unprefixed root aliases served by
 * HealthController: `/healthz` (liveness) and `/readyz` (readiness). Any
 * other path (`/health`, `/api/health/ready`, ...) returns 404 and silently
 * breaks container health checks, so every manifest, script and documented
 * example is pinned to these two routes.
 */

const BACKEND_ROOT = join(__dirname, '..', '..');
const REPO_ROOT = join(BACKEND_ROOT, '..');

const LIVENESS = '/healthz';
const READINESS = '/readyz';
const PROBE_PATHS = [LIVENESS, READINESS];

const read = (relativePath: string) =>
  readFileSync(join(REPO_ROOT, relativePath), 'utf8');

/** Paths of every URL pointing at the backend port (3001) in `source`. */
const backendUrlPaths = (source: string): string[] =>
  [
    ...source.matchAll(
      /https?:\/\/(?:localhost|127\.0\.0\.1):3001(\/[^\s"'`)]*)/g,
    ),
  ].map((match) => match[1]);

/** The `path:` configured under a Kubernetes probe key in a YAML snippet. */
const k8sProbePath = (yaml: string, probe: string): string | undefined =>
  new RegExp(`${probe}:\\s*\\n\\s+httpGet:\\s*\\n\\s+path:\\s*(\\S+)`).exec(
    yaml,
  )?.[1];

describe('probe endpoints', () => {
  it('serves the probe aliases from HealthController', () => {
    const controller = read('backend/src/health/health.controller.ts');
    expect(controller).toContain("@Get('healthz')");
    expect(controller).toContain("@Get('readyz')");
  });

  it('keeps the probe aliases outside the api/<version> prefix', () => {
    expect(DOCS_ROUTE_EXCLUSIONS).toEqual(
      expect.arrayContaining(['healthz', 'readyz']),
    );
  });

  it.each([
    'Dockerfile.backend',
    'docker-compose.yml',
    'scripts/smoke-test.sh',
    '.github/workflows/build.yml',
  ])('%s only probes /healthz or /readyz', (file) => {
    const paths = backendUrlPaths(read(file));
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      expect(PROBE_PATHS).toContain(path);
    }
  });

  it('smoke tests check both liveness and readiness', () => {
    for (const file of [
      'scripts/smoke-test.sh',
      '.github/workflows/build.yml',
    ]) {
      expect(backendUrlPaths(read(file))).toEqual(
        expect.arrayContaining(PROBE_PATHS),
      );
    }
  });

  it('documents probes with liveness on /healthz and readiness on /readyz', () => {
    const doc = read('docs/health-and-readiness.md');
    expect(k8sProbePath(doc, 'startupProbe')).toBe(LIVENESS);
    expect(k8sProbePath(doc, 'livenessProbe')).toBe(LIVENESS);
    expect(k8sProbePath(doc, 'readinessProbe')).toBe(READINESS);
    for (const path of backendUrlPaths(doc)) {
      expect(PROBE_PATHS).toContain(path);
    }
  });
});
