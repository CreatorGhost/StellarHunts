# StellarHunts On-Chain Contracts

This directory contains the Rust / Soroban smart contracts for StellarHunts, plus
the tooling and runbooks for deploying, upgrading, and migrating them.

## Contracts

| Crate | Path | Purpose | Storage schema version |
| --- | --- | --- | --- |
| `stellar_hunts` | [`contracts/stellar_hunts`](contracts/stellar_hunts) | Questions, player progress, level completion, rewards, roles, pause | `CURRENT_SCHEMA_VERSION = 2` (V2 player-progress keys; legacy V1 records read lazily) |
| `stellar_hunts_nft` | [`contracts/stellar_hunts_nft`](contracts/stellar_hunts_nft) | Level badges and puzzle reward NFTs | `CURRENT_SCHEMA_VERSION = 1` |
| `stellar_hunts_types` | [`contracts/stellar_hunts_types`](contracts/stellar_hunts_types) | Shared types such as `Levels` | n/a |
| `stellar_hunts_receiver` | [`contracts/stellar_hunts_receiver`](contracts/stellar_hunts_receiver) | Stateless test helper mock | n/a |

## Storage versioning and migration status

The game contract is on **schema v2**:

- v0 = pre-versioning deployment (no `SchemaVersion` key; `get_schema_version()` returns `0`).
- v1 = legacy player-progress records stored under `PlayerProgress` / `PlayerLevelProgress` without a per-record version field.
- v2 = current schema: `SchemaVersion = 2` (persistent storage), `PlayerProgressV2` / `PlayerLevelProgressV2` keys with a `version` field.

Reads check the V2 key first and fall back to decoding V1 legacy records through
the legacy struct shapes (surfaced with `version = LEGACY_RECORD_VERSION = 1`).
Reads never rewrite state. On a player's next write, the record is stored under
the V2 key with `version = 2` and the legacy key is removed (lazy migration).
`migrate_schema` stamps the contract-level schema version only; it does not walk
player records.

The NFT contract is on **schema v1** (`SchemaVersion` in instance storage; a
missing key reports `0` for pre-versioning deployments). It has no migration
entry point yet.

**Read the full details, including migration flow, read/write behaviour, and
rollback limits, in [`docs/storage-versioning.md`](docs/storage-versioning.md).**

## Documentation

- [Storage Versioning & Migration](docs/storage-versioning.md) — v0/v1/v2 schema,
  read/write rules, lazy migration flow, `migrate_schema`, and rollback limits.
- [Contract Upgrade & Rollback Procedure](docs/contract-upgrade-and-rollback.md) —
  WASM upgrade workflow, pause circuit-breaker, and rollback runbook.
- [Pause & Recovery Runbook](docs/pause-and-recovery-runbook.md)
- [Error Codes](docs/error-codes.md)
- [Event Schema](docs/event-schema.md)
- [Storage Footprint Analysis](docs/storage-footprint-analysis.md)

## Build and test

From the repository root:

```bash
npm run test:onchain       # cargo test --manifest-path onchain/Cargo.toml --workspace
npm run build:onchain      # cargo build --release (WASM target needed for deployment)
npm run fmt:onchain        # cargo fmt --check
```

Or directly from `onchain/`:

```bash
cargo test --workspace
cargo build --target wasm32-unknown-unknown --release -p stellar-hunts
```

## Schema inspection and migration tooling

The migration driver lives at [`../scripts/contract-schema.sh`](../scripts/contract-schema.sh):

```bash
# Compare deployed get_schema_version() with CURRENT_SCHEMA_VERSION in source
STELLAR_HUNTS_CONTRACT_ID=<game-id> \
STELLAR_HUNTS_NFT_CONTRACT_ID=<nft-id> \
STELLAR_NETWORK=testnet \
scripts/contract-schema.sh inspect

# Stamp the game contract's schema version (admin identity required)
STELLAR_HUNTS_CONTRACT_ID=<game-id> \
STELLAR_NETWORK=testnet \
STELLAR_SOURCE=<admin-identity> \
scripts/contract-schema.sh migrate --from 0 --batch-size 25
```

Credentials are read only from the environment or the Stellar CLI's configured
identity. Never commit secrets. Deployment helpers live in
[`../scripts/deploy-contracts.sh`](../scripts/deploy-contracts.sh).
