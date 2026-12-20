# Local Development: Redis, Caching, and Rate Limiting

This guide documents what Redis is used for in the backend, what still works
without it, and how to switch between a no-Redis and a Redis-enabled local
setup.

**Short version:** Redis is optional for booting and using the core API, but it
is required for response caching and for the `/readyz` readiness probe (and
therefore for the `docker compose` full-stack health check). HTTP/WebSocket
rate limiters are currently in-process, not Redis-backed.

## What uses Redis today

| Feature | Code path | Redis required? | Behaviour without Redis |
| --- | --- | --- | --- |
| Response cache | `backend/src/cache/cache.service.ts` (`CacheService`) | No (fails open) | Cache reads/writes fail, so requests fall through to PostgreSQL. In-process single-flight coalescing still works. |
| User profile cache | `UserService.getProfile` → `users:profile:<id>` (60 s TTL) | No (fails open) | Profile is recomputed from PostgreSQL on every request. |
| Streak leaderboard cache | `StreakService` → `streak:leaderboard:page:<page>:limit:<limit>` | No (fails open) | Leaderboard query runs against PostgreSQL on every request. |
| Cache invalidation | `CacheService.invalidate` / `invalidatePrefix` | No | Invalidation calls are logged and skipped; there is no shared cache entry to remove. |
| Readiness probe | `GET /readyz` / `GET /api/v1/health/ready` → `RedisHealthIndicator` | **Yes** | Returns `503 Service Unavailable` with a `redis` error. `GET /healthz` still returns `200`. |
| HTTP rate limiting | `backend/src/rate-limiter/` (`RateLimiterService`, `RateLimitGuard`) and `backend/src/common/guards/rate-limit.guard.ts` | No | Works in memory per backend process; counters reset on restart and are not shared across replicas. Redis does not change this today. |
| Puzzle submission limits | `backend/src/game-mechanic/services/rate-limit.service.ts` | No | Counts are stored in PostgreSQL (`PuzzleSubmission`): 5 attempts/minute per challenge and 50/day global. |
| WebSocket rate limiting | `backend/src/common/guards/ws-rate-limit.guard.ts` | No | Works in memory per process. |
| Socket.IO real-time gateways | `backend/src/multiplayer-queue`, `in-app-notifications`, `socket-io` | No | Uses the default in-process Socket.IO adapter (single instance). A Redis adapter is not configured in the current code. |

> **"No Redis" means no server reachable, not simply unset env vars.** When
> `REDIS_URL` and `REDIS_HOST` are unset, `CacheModule` still defaults to
> `localhost:6379`. A setup with no Redis server listening there (or at the
> configured address) gets the degraded behaviour above.

## Development matrix: no Redis vs Redis enabled

| Capability | No Redis reachable | Redis enabled (e.g. Compose) |
| --- | --- | --- |
| Backend process starts | Yes; Redis connection errors are logged and cache calls fail open | Yes |
| Core REST/game flows backed by PostgreSQL | Yes | Yes |
| `GET /healthz` | `200 OK` | `200 OK` |
| `GET /readyz` | `503` (`redis` down) | `200` when PostgreSQL (and Stellar RPC in live mode) are also up |
| Full `docker compose up` startup | Backend health check fails, so frontend never starts | All services become healthy |
| User profile read | Always queries PostgreSQL | Served from Redis for 60 s (with jitter) on repeat reads |
| Streak leaderboard read | Always queries PostgreSQL | Served from Redis cache; invalidated on streak writes |
| Shared cache across multiple backend replicas | No; each replica hits PostgreSQL | Yes; cached entries and invalidation are shared |
| Cache invalidation after writes | No cached entries; invalidation no-ops | Deletes keys in Redis |
| HTTP/WebSocket rate limiting | In-memory per process (works, resets on restart) | Same in-memory per process (Redis is not used by these guards) |
| Puzzle submission limits | PostgreSQL-backed | PostgreSQL-backed (same) |
| Socket.IO multi-instance scaling | Not configured (in-process only) | Not configured in current code (in-process only) |

## Configure Redis

Redis connection settings are validated as optional in
`backend/src/config/config.validation.ts`. The sample variables live in
`backend/.env.example`:

```env
# Preferred: single URL (overrides host/port/password)
REDIS_URL=redis://:redislocal@localhost:6379
# Or separate settings
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=redislocal
REDIS_DB=0
```

- `REDIS_URL` takes precedence over `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD`.
- The Compose Redis container requires the password `redislocal` by default
  (`--requirepass ${REDIS_PASSWORD:-redislocal}`), so either set
  `REDIS_PASSWORD=redislocal` or put the password in `REDIS_URL`.
- `REDIS_DB` is accepted by validation, but the current `CacheModule` wiring
  does not pass a separate `db` option. Use a database suffix in `REDIS_URL`
  (for example `redis://:redislocal@localhost:6379/2`) if you need a non-zero
  database.

## Compose commands

Run these from the repository root.

### Redis enabled: full stack

```bash
# Build and start postgres + redis + backend + frontend
docker compose up --build

# Or run detached
docker compose up -d --build

# Check container health (redis and backend should be healthy)
docker compose ps
```

The backend waits for Redis (`service_healthy`) before starting, and the
frontend waits for the backend health check at
`http://localhost:3001/api/v1/health/ready`, which requires a Redis `PONG`.

### Redis enabled: infrastructure only, backend native

```bash
# Start PostgreSQL and Redis from Compose
docker compose up -d postgres redis

# Point a native backend at the Compose Redis (default password: redislocal)
cd backend
REDIS_URL=redis://:redislocal@localhost:6379 npm run start:dev
```

Copy `backend/.env.example` to `backend/.env` if you prefer persistent settings:
`cp backend/.env.example backend/.env`, then set `REDIS_URL` or
`REDIS_PASSWORD=redislocal`.

### Redis enabled: only Redis, everything else native

```bash
docker compose up -d redis
```

Set `REDIS_URL=redis://:redislocal@localhost:6379` (or set
`REDIS_PASSWORD=redislocal` with `REDIS_HOST=localhost`, `REDIS_PORT=6379`)
for the native backend.

### No Redis: backend native

```bash
# Start only PostgreSQL if you are not using a local Postgres install
docker compose up -d postgres

# Make sure no Redis env points at a running server; the backend still boots
cd backend
REDIS_URL= npm run start:dev
```

The backend serves the core API from PostgreSQL. Expect Redis connection
warnings in the logs and a `503` from `GET http://localhost:3001/readyz` while
`GET http://localhost:3001/healthz` returns `200`.

### Toggle Redis between the two modes

```bash
# Stop Redis without deleting its data
docker compose stop redis

# Start it again
docker compose start redis

# Check it responds (default Compose password)
docker compose exec redis redis-cli -a redislocal ping
# → PONG
```

### Verify readiness

```bash
curl -i http://localhost:3001/healthz   # 200 even without Redis
curl -i http://localhost:3001/readyz    # 200 with Redis, 503 without
```

See [`docs/health-and-readiness.md`](health-and-readiness.md) for the full
readiness payloads and troubleshooting table, and
[`docs/docker.md`](docker.md) for the complete Docker workflow.

## Tests

- Backend unit tests (`npm test` in `backend/`) mock the Redis client and do
  not need a running Redis server.
- Backend E2E tests (`npm run test:e2e`) and the Compose stack expect a Redis
  instance. CI starts a `redis:7` service container before running them.
