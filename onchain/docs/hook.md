# Contract Storage Versioning

This document defines the migration strategy, read/write behaviour, and
rollback limits for on-chain storage used by the StellarHunts Soroban contracts
(`stellar_hunts`, `stellar_hunts_nft`, `stellar_hunts_receiver`).

It is the canonical reference for the game contract's v1/v2 player-progress
storage transition and the NFT contract's v1 schema.

## Principles

1. **Stable keys.** All persistent/instance storage is addressed through a
   `#[contracttype]` key enum (`DataKey` / `NftDataKey`). The variant name and
   its payloads are part of the serialized key, so renaming a variant creates
   a *new* key and orphans the old data.

2. **Versioned state.** Each contract records its schema version in storage
   under `SchemaVersion` (set at `init`) and exposes it via
   `get_schema_version()`. The game contract stores `DataKey::SchemaVersion` in
   **persistent** storage; the NFT contract stores `NftDataKey::SchemaVersion`
   in **instance** storage. A missing key means version `0` (pre-versioning
   legacy deployment).

3. **Never reuse a key for different meaning.** If the meaning of a stored
   value changes, introduce a new key (or a versioned struct) instead of
   overwriting an existing key with a different shape.

4. **Backward compatibility is the default.** Reads must keep working for
   state written by older contract versions; migrations upgrade data lazily
   (on the next write) or eagerly via an admin entry point, never by silently
   dropping or corrupting old state.

5. **Schema migration is forward-only.** There is no contract entry point to
   lower the schema version or undo a lazy record migration. See
   [Rollback limits](#rollback-limits).

## Schema versions at a glance

| Version | Game contract (`stellar_hunts`) | NFT contract (`stellar_hunts_nft`) |
| --- | --- | --- |
| **v0** (pre-versioning) | No `SchemaVersion` key; `get_schema_version()` returns `0`. Legacy `PlayerProgress` / `PlayerLevelProgress` keys hold records without a per-record `version` field. | No `SchemaVersion` key; `get_schema_version()` returns `0`. Legacy `Badge` / `BadgeData` data as written by pre-versioning code. |
| **v1** (legacy versioned) | Older versioned layout: `PlayerProgress` / `PlayerLevelProgress` keys were the active player-progress storage; legacy records are read with `LEGACY_RECORD_VERSION = 1`. `Question` rows may carry older `version` values. | **Current NFT schema**: `SchemaVersion = 1` in instance storage. Badge, badge-data, and puzzle-reward keys are version-1 records. |
| **v2** (current game schema) | **Current game schema**: `CURRENT_SCHEMA_VERSION = 2`. `PlayerProgressV2` / `PlayerLevelProgressV2` keys with a `version` field; legacy keys are read-only fallback and are removed on the next write. | Not defined yet. |

## Migration strategy for storage keys

- A key is derived from the enum variant plus its payloads, e.g.
  `Question(u64)` → `Question(question_id)`. The pair
  (variant name, payload types) must stay stable for as long as any deployed
  state may reference it.
- **Renaming a variant** = new key. To migrate: read under the old key, write
  under the new key, then remove the old key (eager migration), or keep both
  and migrate on first write (lazy migration).
- Keep the well-known keys referenced by off-chain integrations and emitted
  events stable:
  - `Question(u64)`, `QuestionCount`, `QuestionPerLevel`,
    `QuestionsByLevel(Levels, u32)`
  - `PlayerProgress(Address)`, `PlayerLevelProgress(Address, Levels)` —
    legacy v1 records still live here; no longer written
  - `PlayerProgressV2(Address)`, `PlayerLevelProgressV2(Address, Levels)` —
    versioned successors introduced with `CURRENT_SCHEMA_VERSION = 2`
  - `Badge(Address, Levels)`, `BadgeData(Address, Levels)`,
    `PuzzleReward(Address, u64)`, `PuzzleMetadata(Address, u64)`

## Evolving serialized types

Soroban `#[contracttype]` structs are XDR-serialized: the field layout is
part of the serialization. Two safe ways to evolve a stored struct:

1. **Per-record version field (preferred).** Keep an explicit `version`
   field on the struct itself, e.g. `Question.version`. Writers stamp the
   current version; readers that encounter an older `version` can run the
   appropriate upgrade.
2. **Versioned key suffixes.** When a struct changes incompatibly, store the
   new shape under a new key (e.g. `PlayerProgressV2(Address)`) while the
   reader falls back to the legacy key. Old keys are removed by the lazy
   migration on the player's next write.

### Changing enums

- `Levels` uses **explicit discriminants** (`Easy = 1` … `Master = 4`). The
  numeric value is what is persisted, so discriminants must never be
  reordered or renumbered — append new variants only.
- Changing an enum's *meaning* is a breaking change: bump the schema version
  and migrate any stored state that references the old variant.

### Compatibility checklist

| Change | Allowed? | Requirement |
| --- | --- | --- |
| Add a field to a stored struct | Yes (with care) | Bump `CURRENT_SCHEMA_VERSION`; readers tolerate the previous layout; add a new versioned key/struct if old records cannot be decoded |
| Append a new enum variant | Yes | Never reorder or renumber existing discriminants |
| Reorder/renumber enum variants | No | Breaks existing state |
| Remove a struct field | No | Breaking; migrate stored data first |
| Reuse a key for different data | No | Use a new/versioned key instead |
| Rename a key variant | No | New key; migrate old data explicitly |

## Contract-specific notes

### `stellar_hunts`

- `CURRENT_SCHEMA_VERSION = 2` (bumped from 1 by issue #463), stored in
  persistent storage under `DataKey::SchemaVersion` at `init` and readable via
  `get_schema_version()`. `LEGACY_RECORD_VERSION = 1` is the version label
  surfaced for pre-versioning player-progress records.
- `Question` carries a per-record `version` field. `add_question` and
  `add_question_with_hash` stamp `CURRENT_SCHEMA_VERSION`; `update_question`
  preserves the existing record's `version` value. Readers accept older
  version values (for example a legacy `Question` with `version: 0`) and never
  rewrite a question on read.
- `PlayerProgress` and `LevelProgress` are the frozen legacy v1 struct shapes.
  They are decoded by the fallback readers and never written by the current
  contract. Do not add fields to them.
- `PlayerProgressV2` and `LevelProgressV2` are the current v2 shapes with an
  explicit `version` field, stored under `PlayerProgressV2(Address)` and
  `PlayerLevelProgressV2(Address, Levels)`.
- `get_player_level_progress` is the legacy ABI view (no `version` field); it
  serves the V2 record or legacy record fields. `get_player_level_progress_v2`
  and `get_player_progress_v2` return the `version` field: `2` for current
  records, `1` (`LEGACY_RECORD_VERSION`) for legacy records, and `0` for a
  synthesized default when no record exists.
- `QuestionCapByLevel(Levels)` (added in issue #467) stores the per-level
  question cap for a `Levels` variant. Absence means the global
  `QuestionPerLevel` value (default 5) governs that level. The key is stored in
  instance storage alongside `QuestionPerLevel` and is not schema-versioned.

### `stellar_hunts_nft`

- `CURRENT_SCHEMA_VERSION = 1`, written to instance storage under
  `NftDataKey::SchemaVersion` at `init` and readable via
  `get_schema_version()`. A missing key means `0` (a deployment that predates
  versioning), so an operator can detect pre-versioning state without
  re-running `init` (which would otherwise fail with `AlreadyInitialized`) —
  see issue #453.
- `Badge(Address, Levels)` is a presence flag; `BadgeData(Address, Levels)`
  stores `minted_at` + `minter`. `PuzzleReward(Address, u64)` is a presence flag
  and `PuzzleMetadata(Address, u64)` stores puzzle reward details. Badges and
  reward records are append-only in practice, so adding fields is backward
  compatible only if old rows still deserialize; otherwise introduce a new
  versioned key and bump the schema version.
- There is **no** `migrate_schema` entry point in the NFT contract yet. A
  v0 → v1 deployment must be upgraded with a new WASM that adds a migration
  entry point (or explicitly accepted lazy handling); do not call `init` on an
  existing instance.

### `stellar_hunts_receiver`

- Stateless mock (no storage). Nothing to version.

## Migration flow

### Game contract: v0/v1 → v2

1. **Inspect both contracts.** Compare deployed `get_schema_version()` with
   `CURRENT_SCHEMA_VERSION` parsed from source:

   ```bash
   scripts/contract-schema.sh inspect
   ```

   `stellar_hunts` is expected to report version `2` and
   `stellar_hunts_nft` version `1`. A `MISMATCH` line means the deployment and
   the source disagree; stop and investigate before migrating.

2. **Plan the start version.** Confirm `--from` equals the version currently
   deployed (`0` for a pre-versioning game contract, `1` for the older
   versioned layout, `2` for an already-current contract). Choose a
   `--batch-size` (default `25`, must be non-zero) and confirm `STELLAR_SOURCE`
   is the contract **admin** (`migrate_schema` calls `require_admin`, not the
   upgrader role).

3. **Run the driver.**

   ```bash
   scripts/contract-schema.sh migrate --from <deployed> --batch-size 25
   ```

   The driver refuses when deployed != `--from`:

   ```text
   error: refusing to migrate: deployed version 2 != expected starting version 0
   ```

   On success it calls `migrate_schema(from_version, batch_size)` and prints
   each batch result:

   ```text
   Migrating C... from 0 to 2 in batches of 25 via migrate_schema
   batch 1: 2
   migration complete: deployed schema version is now 2
   ```

4. **What `migrate_schema` does.** The contract-side entry point
   `migrate_schema(from_version: u32, batch_size: u32) -> u32` is
   admin-gated. It rejects `batch_size == 0` (`EmptyField`) and a
   `from_version` that does not match the deployed version
   (`SchemaVersionMismatch`). When the deployed version differs from
   `CURRENT_SCHEMA_VERSION`, it writes `DataKey::SchemaVersion = 2` and emits
   `schema_migrated(previous_version, 2)`; it then returns `CURRENT_SCHEMA_VERSION`.
   Re-running it after completion is an idempotent no-op (with `from_version`
   equal to the now-current version).

   **Current limitation:** `migrate_schema` stamps the contract-level version
   only. It does **not** walk or rewrite player-progress records; `batch_size`
   is bounded/non-zero for future batched data migrations. Player records
   migrate lazily on their next write (below).

5. **Lazy player-progress migration.** On read,
   `read_player_progress` / `read_level_progress` check the `*V2` key first
   and fall back to decoding the legacy key through the frozen v1 structs.
   Legacy records are surfaced with `version = LEGACY_RECORD_VERSION (1)`.
   Reads never rewrite state. On the player's next write
   (`write_player_progress` / `write_level_progress`), the record is stamped
   with `CURRENT_SCHEMA_VERSION (2)`, stored under the `*V2` key, and the
   legacy key is removed. A record that is never written again stays readable
   through the fallback indefinitely.

6. **Verify.**

   ```bash
   scripts/contract-schema.sh inspect
   ```

   Expect `deployed=2 expected=2 OK` for `stellar_hunts` and, when configured,
   `deployed=1 expected=1 OK` for `stellar_hunts_nft`. Check that the
   `schema_migrated` event carries the old and new versions in the transaction
   result.

### NFT contract

There is no migration driver for the NFT contract because it is already at
schema version 1 and has no migration entry point. Use
`get_schema_version` to verify the deployed instance (`0` = pre-versioning,
`1` = current). Introducing NFT v2 requires a new WASM with an admin migration
entry point and an updated `scripts/contract-schema.sh` inspection.

## Read/write behaviour

| Key / surface | Read behaviour | Write behaviour |
| --- | --- | --- |
| `DataKey::SchemaVersion` (game, persistent) | `get_schema_version()` returns the stored value or `0` if missing (pre-versioning). | `init` writes `2`; `migrate_schema` stamps `2` once. No read-time writes. |
| `PlayerProgress(Address)` (game, legacy v1) | Fallback read only when no `PlayerProgressV2` key exists; mapped to `PlayerProgressV2` with `version = 1`. | Never written by current code. Removed when `write_player_progress` runs for that player. |
| `PlayerLevelProgress(Address, Levels)` (game, legacy v1) | Fallback read only when no `PlayerLevelProgressV2` key exists; mapped with `version = 1`. | Never written by current code. Removed on the next `write_level_progress` for that player/level. |
| `PlayerProgressV2(Address)` (game, v2) | Preferred read; returns stored record including `version`. | `write_player_progress` stamps `version = 2` and stores here, then removes the legacy key. |
| `PlayerLevelProgressV2(Address, Levels)` (game, v2) | Preferred read; returns stored record including `version`. | `write_level_progress` stamps `version = 2` and stores here, then removes the legacy key. |
| View getters (`get_player_level_progress`, `get_player_level_progress_v2`, `get_player_progress_v2`) | Legacy getter omits `version`; v2 getters return stored/legacy version (`2`/`1`) or `0` default for unknown players. | Read-only; never migrate. |
| `Question(u64)` (game) | Returns stored record including its `version`; older versions (e.g. `0`) are accepted. | New questions stamp `2`; `update_question` preserves existing `version`; reads never rewrite. |
| `QuestionCapByLevel(Levels)`, `QuestionPerLevel`, indexes, roles, pause/event/reward keys | Read as regular instance/persistent keys; no per-key version field. | Written under their own keys; schema changes require a version bump/plan. |
| `NftDataKey::SchemaVersion` (NFT, instance) | `get_schema_version()` returns stored value or `0` if missing. | Written to `1` at `init`; no migration writer exists yet. |
| `Badge`, `BadgeData`, `PuzzleReward`, `PuzzleMetadata` (NFT, persistent) | Read by exact key; presence flags / stored structs. | Written on mint; no v2 migration path. |

## Rollback limits

- **A WASM rollback restores code, not storage.** `upgrade(new_wasm_hash)`
  (or rolling back to a previous WASM hash) replaces code only. All storage
  keys and values written by the newer code remain on-chain.
- **`migrate_schema` is forward-only.** It only stamps
  `CURRENT_SCHEMA_VERSION` and cannot lower `SchemaVersion`; there is no
  downgrade entry point. Calling it with a `from_version` that does not match
  the deployed version fails with `SchemaVersionMismatch`.
- **Rolling back below schema v2 after V2 writes is unsafe.** Lazy migration
  removes the legacy `PlayerProgress` / `PlayerLevelProgress` key on each
  player's next write and stores the record under the `*V2` key. A pre-v2 WASM
  only reads the legacy keys, so those players can appear uninitialized and may
  be re-initialized, while newer records remain orphaned under `*V2` keys.
  Treat rollback across the v1 → v2 boundary as a data-affecting operation,
  not a schema downgrade.
- **There is no automatic rollback for a completed migration.** The legacy key
  removed by a lazy write cannot be reconstructed from the contract alone. To
  recover you need one of:
  1. **Fix forward** with a new V2-aware WASM (preferred).
  2. **Restore from a ledger snapshot/backup** taken before the migration or
     before the affected writes.
  3. **Pause**, then run a purpose-written compensating migration that copies
     V2 records back to the legacy keys and resets `SchemaVersion` before
     running old code. No such downgrade entry point is provided today; it must
     be written, audited, and tested on testnet first.
- **Pausing stops mutations, not history.** `pause` / `unpause` is the
  circuit-breaker from [`contract-upgrade-and-rollback.md`](contract-upgrade-and-rollback.md);
  it prevents player writes while you investigate, but it does not revert
  storage or migrate schema state.
- **NFT rollback limits.** The NFT contract has no `migrate_schema` entry
  point and stores `SchemaVersion` in instance storage. Rolling back to a
  pre-versioning WASM leaves `NftDataKey::SchemaVersion = 1` and any newer keys
  (`PuzzleReward`, `PuzzleMetadata`, etc.) in storage; older code may ignore
  unknown keys or fail to interpret new field layouts. Restore a snapshot or
  keep the newer code unless a tested compatibility path exists.
- **Before every upgrade or migration:** take a ledger/storage snapshot, rehearse
  on testnet, run `scripts/contract-schema.sh inspect` before and after, and
  keep the previous WASM hash recorded (see the upgrade runbook).

## Operational procedure

The migration tooling lives in `scripts/contract-schema.sh`. Credentials are
read **only** from the environment (or the Stellar CLI's configured identity);
no secret is ever committed to the repository.

| Variable | Purpose |
| --- | --- |
| `STELLAR_NETWORK` | `testnet` (default), `futurenet`, or `pubnet`. |
| `STELLAR_SOURCE` / `STELLAR_ACCOUNT` | Stellar CLI identity name used to sign (`--source`). Leave unset to use the CLI default identity. |
| `STELLAR_HUNTS_CONTRACT_ID` | Game contract id. |
| `STELLAR_HUNTS_NFT_CONTRACT_ID` | NFT contract id (inspected against `CURRENT_SCHEMA_VERSION = 1` from the NFT source). |
| `MIGRATE_FUNCTION` | Game-contract entry point to call (default `migrate_schema`). |
| `MIGRATE_BATCH_SIZE` | Records per invocation (default `25`, must be non-zero). |

### 1. Inspect

```bash
scripts/contract-schema.sh inspect
```

This prints the deployed `get_schema_version()` next to the expected versions
parsed from each contract's source, for example:

```text
Expected schema version (from source): 2

stellar_hunts          deployed=2 expected=2 OK
stellar_hunts_nft      deployed=1 expected=1 OK
```

If a contract id is not configured, the line reports that instead
(`not configured (set the matching *_CONTRACT_ID env var)`).

### 2. Plan

- Confirm the **starting version** (`--from`) is the version currently deployed.
- Choose a `--batch-size` that fits the per-ledger resource budget (start small,
  e.g. `10`–`25`). It is validated as a positive integer.
- Confirm the admin identity in `STELLAR_SOURCE` is the contract admin.
- Take a backup/snapshot and review [Rollback limits](#rollback-limits).

### 3. Migrate

```bash
# from the currently deployed version, in bounded batches
scripts/contract-schema.sh migrate --from 0 --batch-size 25
```

The driver **refuses to run** when the deployed version is not the expected
starting version:

```text
error: refusing to migrate: deployed version 2 != expected starting version 0
```

Each invocation of the admin entry point is reported per batch:

```text
Migrating C... from 0 to 2 in batches of 25 via migrate_schema
batch 1: 2
migration complete: deployed schema version is now 2
```

### 4. Verify

```bash
scripts/contract-schema.sh inspect
```

Expect `deployed=2 expected=2 OK` for `stellar_hunts` and
`deployed=1 expected=1 OK` for `stellar_hunts_nft` (when configured). The game
contract emits `schema_migrated(previous_version, 2)` when it stamps a new
version; check it in the transaction result.

## Test expectations

The compatibility suite in `stellar_hunts/src/test.rs` locks in these
guarantees:

- `test_schema_version` / `test_schema_version_zero_before_init` —
  `get_schema_version()` returns `2` after `init` and `0` for a legacy
  deployment that never wrote the key.
- `test_legacy_question_readable` — a `Question` written with `version: 0` is
  still returned by `get_question`, proving reads are backward compatible.
- `test_level_progress_roundtrip_compat` — a `LevelProgress` written in the
  pre-versioning shape under the original key round-trips through
  `get_player_level_progress` field-for-field and is surfaced by
  `get_player_level_progress_v2` with `version = LEGACY_RECORD_VERSION`.
- `test_level_progress_v2_roundtrip` — a `LevelProgressV2` written under the
  versioned key round-trips through `get_player_level_progress_v2`
  field-for-field, so appending a field in the future must preserve all
  existing fields.
- `test_lazy_migration_upgrades_legacy_record_on_write` — a pre-versioning
  record is readable, then after the player's next write it is stamped with
  `CURRENT_SCHEMA_VERSION` under the `*V2` key and the legacy entry is removed.
- `test_player_progress_v2_default_for_unknown_player` — the versioned views
  report `version = 0` and zeroed fields for a player with no record.
- `test_default_level_progress_uses_queried_player` — the synthesized default
  returned for an unknown player carries the queried `player`, never the
  contract address (issue #449).
- `test_levels_discriminants_stable` — `Levels` numeric discriminants
  (Easy=1, Medium=2, Hard=3, Master=4) never change, protecting both stored
  state and event payloads.
- `stellar_hunts_nft/src/test.rs`: `test_schema_version`,
  `test_schema_version_zero_before_init`, and
  `test_legacy_instance_without_version_key_reports_zero` lock the NFT
  contract's version surface: `CURRENT_SCHEMA_VERSION` (`1`) after `init`, `0`
  before, and `0` for a legacy instance whose key was never written.
