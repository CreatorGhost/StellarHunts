#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: Docker is required to run the full-stack smoke test." >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Error: Docker Compose v2 is required to run the full-stack smoke test." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: curl is required to run the full-stack smoke test." >&2
  exit 1
fi

echo "Building and starting the full stack; waiting for Compose health checks..."
docker compose up --build --detach --wait --wait-timeout 180

# Probe the unprefixed root aliases served by HealthController; see
# docs/health-and-readiness.md. `/api/health/*` does not exist (the versioned
# aliases live under `/api/<version>/health/*`).
echo "Checking API liveness..."
curl --fail --silent --show-error --output /dev/null \
  --retry 5 --retry-connrefused --retry-delay 2 --max-time 10 \
  http://localhost:3001/healthz

echo "Checking API readiness..."
curl --fail --silent --show-error --output /dev/null \
  --retry 5 --retry-connrefused --retry-delay 2 --max-time 10 \
  http://localhost:3001/readyz

echo "Checking frontend..."
curl --fail --silent --show-error --output /dev/null \
  --retry 5 --retry-connrefused --retry-delay 2 --max-time 10 \
  http://localhost:3000/

echo "Full-stack smoke test passed. Services are still running."
