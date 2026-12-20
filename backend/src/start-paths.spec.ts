import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, sep } from 'path';

/**
 * Production start-path contract.
 *
 * The backend is started three ways: `nest start` (dev, via nest-cli.json),
 * `npm run start:prod`, and the Docker image's `CMD`. They used to disagree:
 * `config/` and `scripts/` sit beside `src/`, so tsc emits the entry point at
 * `dist/src/main.js`, yet `start:prod` and the Dockerfile ran `node dist/main`.
 * Nest CLI hid this in development by falling back to `dist/src/main` and by
 * rewriting bare `config/...` imports through its tsconfig-paths hook; plain
 * `node` does neither, so the production image could not boot.
 *
 * These assertions pin the three paths together and keep the compiled output
 * resolvable by plain `node`.
 */

const BACKEND_ROOT = join(__dirname, '..');
const REPO_ROOT = join(BACKEND_ROOT, '..');

/** The compiled entry, relative to the backend root, without extension. */
const EXPECTED_ENTRY = 'dist/src/main';

const read = (path: string) => readFileSync(path, 'utf8');

describe('production start paths', () => {
  it('nest-cli.json runs the entry tsc actually emits', () => {
    const nestCli = JSON.parse(read(join(BACKEND_ROOT, 'nest-cli.json')));
    expect(`dist/${nestCli.entryFile}`).toBe(EXPECTED_ENTRY);
  });

  it('start:prod runs the same entry with plain node', () => {
    const pkg = JSON.parse(read(join(BACKEND_ROOT, 'package.json')));
    expect(pkg.scripts['start:prod']).toBe(`node ${EXPECTED_ENTRY}`);
  });

  it('the Docker image runs the same entry with plain node', () => {
    const dockerfile = read(join(REPO_ROOT, 'Dockerfile.backend'));
    const cmd = dockerfile
      .split('\n')
      .filter((line) => line.startsWith('CMD '))
      .pop();

    expect(cmd).toBe(`CMD ["node", "${EXPECTED_ENTRY}"]`);
  });

  it('Docker healthchecks poll a route the app serves', () => {
    // `/readyz` is excluded from the `api/<version>` global prefix
    // (DOCS_ROUTE_EXCLUSIONS in src/api-prefix.ts).
    const healthcheckUrls = [
      read(join(REPO_ROOT, 'Dockerfile.backend')),
      read(join(REPO_ROOT, 'docker-compose.yml')),
    ].flatMap((source) =>
      [...source.matchAll(/http:\/\/localhost:3001(\/[^\s"']*)/g)].map((m) => m[1]),
    );

    expect(healthcheckUrls.length).toBeGreaterThan(0);
    for (const path of healthcheckUrls) {
      expect(path).toBe('/readyz');
    }
  });

  it('source uses no bare config/ or src/ imports that plain node cannot resolve', () => {
    const offenders: string[] = [];
    const bareImport = /(?:from\s+|require\()\s*['"](?:config|src)\//;

    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) {
          walk(full);
        } else if (full.endsWith('.ts') && bareImport.test(read(full))) {
          offenders.push(relative(BACKEND_ROOT, full).split(sep).join('/'));
        }
      }
    };
    walk(join(BACKEND_ROOT, 'src'));
    walk(join(BACKEND_ROOT, 'config'));

    expect(offenders).toEqual([]);
  });
});
