# Daily puzzle rotation

`GET /puzzles/daily` (under the versioned API prefix, e.g. `/api/v1`) returns
one featured puzzle per day together with the bonus XP for solving it. The
selection is stateless: it is computed on every request from the current time
and the set of active puzzles, so every backend instance returns the same
puzzle without sharing any storage.

Implementation: [`backend/src/puzzle/daily-puzzle.ts`](../backend/src/puzzle/daily-puzzle.ts)
(`utcDayKey`, `pickDailyPuzzleId`, `pickDailyPuzzle`) and
`PuzzleService.getDailyPuzzle` in
[`backend/src/puzzle/puzzle.service.ts`](../backend/src/puzzle/puzzle.service.ts).
Tests: [`backend/src/puzzle/daily-puzzle.spec.ts`](../backend/src/puzzle/daily-puzzle.spec.ts).

## Rotation semantics

1. **The day is the UTC calendar day.** The day key is
   `date.toISOString().slice(0, 10)`, e.g. `2025-03-07`. The puzzle changes at
   exactly `00:00:00.000Z`: `23:59:59.999Z` still belongs to the old day and
   `00:00:00.000Z` belongs to the new one. The server's `TZ` and the player's
   local time zone have no effect; a player in UTC-08:00 sees the new puzzle at
   16:00 local time.
2. **Candidates are the active puzzles.** The service loads puzzles with
   `isActive = true`; soft-deleted puzzles (`deletedAt` set) are excluded by
   TypeORM. Inactive and deleted puzzles are never featured.
3. **Selection is a pure function of `(day key, candidate ids)`.** The ids are
   sorted (default JavaScript string order, so input order does not matter) and
   the featured index is the first four bytes of `SHA-256(dayKey)`, read as a
   big-endian unsigned integer, modulo the number of candidates.
4. **Empty set.** With no active puzzles the selector returns `null` and the
   endpoint responds `404 No puzzle is available today`.
5. **Response.** The puzzle is serialised through `DailyPuzzleDto` (no solution
   or hint) with `day` set to the UTC day key and `bonusXp` set to
   `DAILY_BONUS_XP` (50).

## Consequences to be aware of

- **Changing the active set changes the rotation.** Because the index is taken
  modulo the number of candidates, activating, deactivating or deleting a
  puzzle can change *today's* featured puzzle immediately, and reshuffles
  future days. Schedule catalogue changes close to UTC midnight if a stable
  featured puzzle matters for the current day.
- **It is not a shuffle.** Each day is an independent hash, so the same puzzle
  can be featured on consecutive days and there is no guarantee that every
  puzzle is featured within N days.
- **The algorithm is pinned by tests.** `daily-puzzle.spec.ts` contains
  known-answer cases (for example ids `a..d` feature `b` on 2025-03-06 and `d`
  on 2025-03-07). Changing the hash, the sort order or the day key format
  would reshuffle every day for every player, so such changes must update
  those cases deliberately.
- **Bonus bookkeeping uses the same day key.** `DailyBonusLedger` keys claims
  by `<dayKey>:<userId>`, so the "once per day" window matches the rotation
  window. The ledger is in-memory; persist claims with the reward ledger for
  multi-instance deployments.
