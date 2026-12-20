# Backend Health & Readiness Probes

This runbook documents the NestJS health and readiness endpoints (`backend/src/health/health.controller.ts`), their external dependency conditions (PostgreSQL, Redis, and Stellar / Soroban RPC), `STELLAR_MODE` (`mock` vs `live`) behavior, and operator troubleshooting for `503 Service Unavailable` responses.

---

## 1. Probe Endpoints

Both unprefixed root probe aliases (for Kubernetes / Docker / ALB) and versioned API routes are served by `HealthController`:

| Probe Type | Root Alias | Versioned API Path | Touches Dependencies? | HTTP Codes |
| :--- | :--- | :--- | :--- | :--- |
| **Liveness** | `GET /healthz` | `GET /api/v1/health/live` | **No** — process-only check (`uptime`, `timestamp`) | `200 OK` |
| **Readiness** | `GET /readyz` | `GET /api/v1/health/ready` | **Yes** — PostgreSQL, Redis, and conditional Stellar RPC | `200 OK` / `503 Service Unavailable` |

> **Orchestrator guidance**: Bind container/pod restart policies (**liveness**) exclusively to `/healthz` so transient database, Redis, or Soroban RPC outages do not trigger cascading pod restart loops. Bind load-balancer / service traffic routing (**readiness**) to `/readyz` so degraded replicas stop receiving traffic until required dependencies recover.

---

## 2. Readiness Dependency Conditions

`GET /readyz` (and `GET /api/v1/health/ready`) executes `@nestjs/terminus` health indicators and returns `200 OK` **only** when every active indicator passes:

| Indicator Key | Implementation | Required When | Timeout | Healthy Condition | Failure Condition (`503`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `postgres` | `TypeOrmHealthIndicator.pingCheck` | **Always** | `1500 ms` | Active TypeORM connection executes ping query within timeout. | Connection refused, invalid credentials, pool exhaustion, or query > `1500 ms`. |
| `redis` | `RedisHealthIndicator.pingCheck` | **Always** | `1500 ms` | Shared `ioredis` client (`CacheModule`) responds with exact `PONG` within timeout. | Redis unreachable (`localhost:6379` default if `REDIS_URL`/`REDIS_HOST` unset), `NOAUTH` / `WRONGPASS`, non-`PONG` reply, or ping > `1500 ms`. |
| `stellar-rpc` | `StellarRpcHealthIndicator.pingCheck` | **Conditional**: `STELLAR_MODE !== 'mock'` (i.e. `live` mode) | `2000 ms` | HTTP `GET` to `SOROBAN_RPC_URL` completes with status `< 500` (2xx/3xx/4xx all prove endpoint reachability, as JSON-RPC endpoints commonly return `404`/`405` on bare `GET`). | Network error, DNS/TLS failure, timeout > `2000 ms`, HTTP `5xx` from upstream RPC node, or missing `SOROBAN_RPC_URL` in live mode. |

> **Important note on Redis**: Although `CacheService` allows the NestJS process to boot when `REDIS_URL` / `REDIS_HOST` are omitted (falling back to `localhost:6379` with degraded caching), **readiness still requires a live Redis `PONG`**. A deployment without a reachable Redis instance will pass `/healthz` (`200`) but fail `/readyz` (`503`). See [`redis-dev-setup.md`](redis-dev-setup.md) for the no-Redis vs Redis-enabled development matrix and Compose commands.

---

## 3. `STELLAR_MODE` (`mock` vs `live`) Behavior

Startup configuration validation (`backend/src/config/config.validation.ts`) defaults `STELLAR_MODE` to **`live`** (fail-closed):

| Setting | Startup Validation | `/readyz` `stellar-rpc` Behavior | Intended Environment |
| :--- | :--- | :--- | :--- |
| `STELLAR_MODE=mock` | `SOROBAN_RPC_URL` and `*_CONTRACT_ID` variables are optional. Rejected if `NODE_ENV=production`. | `stellar.isRequired` is `false`; `stellar-rpc` indicator is **omitted** from readiness checks (or reports `{ mode: "mock" }` if invoked directly). Only `postgres` and `redis` gate `/readyz`. | Local development, CI (`backend-e2e`), offline previews. |
| `STELLAR_MODE=live` *(default)* | **Fails startup** unless `SOROBAN_RPC_URL`, `SOROBAN_NFT_CONTRACT_ID`, `STELLAR_HUNTS_CONTRACT_ID`, and `STELLAR_HUNTS_NFT_CONTRACT_ID` are all valid and non-empty. | `stellar.isRequired` is `true`; `/readyz` actively probes `SOROBAN_RPC_URL` with a `2000 ms` timeout on every readiness check and returns `503` on HTTP `5xx` or network/timeout errors. | Testnet staging and Pubnet production. |

### Example Readiness Payloads

**Healthy (`200 OK` in `live` mode):**
```json
{
  "status": "ok",
  "info": {
    "postgres": { "status": "up" },
    "redis": { "status": "up" },
    "stellar-rpc": { "status": "up", "statusCode": 405 }
  },
  "error": {},
  "details": {
    "postgres": { "status": "up" },
    "redis": { "status": "up" },
    "stellar-rpc": { "status": "up", "statusCode": 405 }
  }
}
```

**Degraded (`503 Service Unavailable`):**
```json
{
  "status": "error",
  "info": {
    "postgres": { "status": "up" }
  },
  "error": {
    "redis": {
      "status": "down",
      "message": "Redis ping timed out"
    }
  },
  "details": {
    "postgres": { "status": "up" },
    "redis": {
      "status": "down",
      "message": "Redis ping timed out"
    }
  }
}
```

---

## 4. Operator Troubleshooting Table (`503` on `/readyz`)

Inspect the `error` object in the JSON body returned by `curl -i http://<host>:3001/readyz` to identify the failing indicator:

| Failing Key | Error Message / Symptom | Common Root Cause | Resolution |
| :--- | :--- | :--- | :--- |
| `postgres` | `timeout of 1500ms exceeded` or `connect ECONNREFUSED` | PostgreSQL container/instance is down, unreachable over network/security group, or overloaded. | Verify `DATABASE_HOST` / `DATABASE_PORT`, check `pg_isready`, inspect DB CPU/connection pool saturation, and verify firewall/VPC rules. |
| `postgres` | `password authentication failed` / `database does not exist` | `DATABASE_USER`, `DATABASE_PASSWORD`, or `DATABASE_NAME` mismatch. | Reconcile credentials against secret store and confirm the target database is created and migrated (`npm run db:migrate`). |
| `redis` | `Redis ping timed out` or `connect ECONNREFUSED 127.0.0.1:6379` | Redis is down, `REDIS_URL` / `REDIS_HOST` was left unset in a non-local environment (defaulting to `localhost:6379`), or TLS mismatch (`redis://` vs `rediss://`). | Configure `REDIS_URL` (use `rediss://` when TLS is required) or `REDIS_HOST`/`REDIS_PORT`, and confirm `redis-cli ping` returns `PONG`. |
| `redis` | `NOAUTH Authentication required` or `WRONGPASS invalid username-password pair` | Redis requires `--requirepass` / ACL auth, but `REDIS_PASSWORD` (or password in `REDIS_URL`) is missing or stale. | Set matching `REDIS_PASSWORD` or embed credentials in `REDIS_URL`. |
| `redis` | `LOADING Redis is loading the dataset in memory` | Redis instance recently restarted and is replaying AOF/RDB snapshot. | Wait for dataset load to finish; keep liveness on `/healthz` so the backend pod is not restarted while waiting. |
| `stellar-rpc` | `Stellar RPC responded with HTTP 502` / `503` / `504` | Upstream Soroban RPC provider is experiencing an outage or rate-limiting with `5xx`. | Check upstream Stellar RPC status, fail over `SOROBAN_RPC_URL` to a backup RPC provider, or verify RPC API key / quota. |
| `stellar-rpc` | `timeout of 2000ms exceeded` / `ENOTFOUND` / `ECONNREFUSED` | Outbound egress blocked, DNS resolution failure, or high latency to `SOROBAN_RPC_URL`. | Verify outbound HTTPS egress from the backend subnet/container to `SOROBAN_RPC_URL`. If running locally without internet/testnet, set `STELLAR_MODE=mock`. |
| `stellar-rpc` | `SOROBAN_RPC_URL is required outside mock mode` | `STELLAR_MODE` defaulted to `live` without `SOROBAN_RPC_URL` configured. | Set `SOROBAN_RPC_URL` + contract IDs for live environments, or explicitly set `STELLAR_MODE=mock` in local/dev environments. |
| *(Startup crash)* | Boot fails before `/healthz` or `/readyz` binds | Missing required Joi env vars (`JWT_SECRET`, `DATABASE_*`, or Soroban keys when `STELLAR_MODE=live`), or `STELLAR_MODE=mock` / `DATABASE_SYNC=true` set with `NODE_ENV=production`. | Check container startup logs; Joi `abortEarly: false` prints every invalid or missing environment variable in one pass. |
