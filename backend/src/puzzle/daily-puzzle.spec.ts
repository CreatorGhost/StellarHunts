import {
  DAILY_BONUS_XP,
  DailyBonusLedger,
  pickDailyPuzzle,
  pickDailyPuzzleId,
  utcDayKey,
} from './daily-puzzle';

describe('daily puzzle', () => {
  const ids = ['b', 'c', 'a', 'd'];

  it('uses the UTC date as the day key', () => {
    expect(utcDayKey(new Date('2025-03-07T23:59:59Z'))).toBe('2025-03-07');
    expect(utcDayKey(new Date('2025-03-08T00:00:00Z'))).toBe('2025-03-08');
  });

  it('picks the same puzzle all day and independent of id order', () => {
    const morning = pickDailyPuzzleId(ids, new Date('2025-03-07T00:00:01Z'));
    const night = pickDailyPuzzleId(
      [...ids].reverse(),
      new Date('2025-03-07T23:59:59Z'),
    );
    expect(morning).toBe(night);
    expect(ids).toContain(morning);
  });

  it('can change at UTC midnight', () => {
    const picks = new Set(
      Array.from({ length: 30 }, (_, i) =>
        pickDailyPuzzleId(ids, new Date(Date.UTC(2025, 2, 1 + i))),
      ),
    );
    expect(picks.size).toBeGreaterThan(1);
  });

  it('returns null when there are no puzzles', () => {
    expect(pickDailyPuzzleId([], new Date())).toBeNull();
  });

  it('grants the bonus only once per user per day', () => {
    const ledger = new DailyBonusLedger();
    expect(DAILY_BONUS_XP).toBeGreaterThan(0);
    expect(ledger.claim('u1', '2025-03-07')).toBe(true);
    expect(ledger.claim('u1', '2025-03-07')).toBe(false);
    expect(ledger.claim('u2', '2025-03-07')).toBe(true);
    expect(ledger.claim('u1', '2025-03-08')).toBe(true);
  });

  describe('UTC midnight boundaries', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it.each([
      // [last millisecond of the day, first millisecond of the next day]
      [
        '2025-03-07T23:59:59.999Z',
        '2025-03-08T00:00:00.000Z',
        '2025-03-07',
        '2025-03-08',
      ],
      [
        '2024-02-28T23:59:59.999Z',
        '2024-02-29T00:00:00.000Z',
        '2024-02-28',
        '2024-02-29',
      ],
      [
        '2024-02-29T23:59:59.999Z',
        '2024-03-01T00:00:00.000Z',
        '2024-02-29',
        '2024-03-01',
      ],
      [
        '2025-02-28T23:59:59.999Z',
        '2025-03-01T00:00:00.000Z',
        '2025-02-28',
        '2025-03-01',
      ],
      [
        '2024-12-31T23:59:59.999Z',
        '2025-01-01T00:00:00.000Z',
        '2024-12-31',
        '2025-01-01',
      ],
    ])(
      'rolls the day key over exactly at midnight (%s -> %s)',
      (before, after, beforeKey, afterKey) => {
        expect(utcDayKey(new Date(before))).toBe(beforeKey);
        expect(utcDayKey(new Date(after))).toBe(afterKey);
      },
    );

    it('derives the day from the UTC instant, not the local offset', () => {
      // 19:30 in UTC-05:00 is already 00:30 the next day in UTC.
      expect(utcDayKey(new Date('2025-03-07T19:30:00-05:00'))).toBe(
        '2025-03-08',
      );
      // 09:00 in UTC+14:00 is still the previous day in UTC.
      expect(utcDayKey(new Date('2025-03-08T09:00:00+14:00'))).toBe(
        '2025-03-07',
      );
      // Same instant, different offsets -> same day and same puzzle.
      const utc = new Date('2025-03-08T02:00:00Z');
      const tokyo = new Date('2025-03-08T11:00:00+09:00');
      const losAngeles = new Date('2025-03-07T18:00:00-08:00');
      expect(utcDayKey(tokyo)).toBe(utcDayKey(utc));
      expect(utcDayKey(losAngeles)).toBe(utcDayKey(utc));
      expect(pickDailyPuzzleId(ids, tokyo)).toBe(pickDailyPuzzleId(ids, utc));
      expect(pickDailyPuzzleId(ids, losAngeles)).toBe(
        pickDailyPuzzleId(ids, utc),
      );
    });

    it('keeps the same pick for every hour of a UTC day', () => {
      const expected = pickDailyPuzzleId(ids, new Date('2025-03-07T00:00:00Z'));
      for (let hour = 0; hour < 24; hour += 1) {
        const at = new Date(Date.UTC(2025, 2, 7, hour, 59, 59, 999));
        expect(pickDailyPuzzleId(ids, at)).toBe(expected);
      }
    });

    it.each([
      // Known answers for ids a..d. Pinning them guards against accidental
      // changes to the rotation algorithm, which would reshuffle every day.
      ['2025-03-06T23:59:59.999Z', 'b'],
      ['2025-03-07T00:00:00.000Z', 'd'],
      ['2024-02-28T23:59:59.999Z', 'a'],
      ['2024-02-29T00:00:00.000Z', 'b'],
      ['2024-03-01T00:00:00.000Z', 'd'],
      ['2024-12-31T23:59:59.999Z', 'd'],
      ['2025-01-01T00:00:00.000Z', 'b'],
    ])('picks a deterministic puzzle at %s', (instant, expected) => {
      expect(pickDailyPuzzleId(ids, new Date(instant))).toBe(expected);
    });

    it('switches puzzles at the exact midnight instant', () => {
      const lastMs = new Date('2025-03-06T23:59:59.999Z');
      const firstMs = new Date('2025-03-07T00:00:00.000Z');
      expect(pickDailyPuzzleId(ids, lastMs)).not.toBe(
        pickDailyPuzzleId(ids, firstMs),
      );
    });

    it('defaults to the current clock time', () => {
      jest.useFakeTimers({ now: new Date('2025-03-06T23:59:59.999Z') });
      expect(utcDayKey()).toBe('2025-03-06');
      expect(pickDailyPuzzleId(ids)).toBe('b');

      jest.setSystemTime(new Date('2025-03-07T00:00:00.000Z'));
      expect(utcDayKey()).toBe('2025-03-07');
      expect(pickDailyPuzzleId(ids)).toBe('d');
    });
  });

  describe('empty and active puzzle sets', () => {
    const midnight = new Date('2025-03-07T00:00:00.000Z');
    const lastMs = new Date('2025-03-07T23:59:59.999Z');

    it('returns null for an empty set at either side of midnight', () => {
      expect(pickDailyPuzzleId([], midnight)).toBeNull();
      expect(pickDailyPuzzleId([], lastMs)).toBeNull();
      expect(pickDailyPuzzle([], midnight)).toBeNull();
      expect(pickDailyPuzzle([], lastMs)).toBeNull();
    });

    it('always features the only active puzzle', () => {
      for (let day = 0; day < 31; day += 1) {
        const date = new Date(Date.UTC(2025, 0, 1 + day));
        expect(pickDailyPuzzleId(['only'], date)).toBe('only');
      }
    });

    it('does not mutate the caller-provided ids', () => {
      const input = ['d', 'a', 'c', 'b'];
      pickDailyPuzzleId(input, midnight);
      expect(input).toEqual(['d', 'a', 'c', 'b']);
    });

    it('returns the matching puzzle object from the active set', () => {
      const active = ids.map((id) => ({ id, title: `Puzzle ${id}` }));
      const picked = pickDailyPuzzle(active, midnight);
      expect(picked).toEqual({ id: 'd', title: 'Puzzle d' });
      expect(picked).toBe(active.find((puzzle) => puzzle.id === 'd'));
      expect(pickDailyPuzzle([...active].reverse(), lastMs)).toBe(picked);
    });

    it('never features a puzzle that is not in the active set', () => {
      // On 2025-03-07 the full set a..d features "d"; once "d" is
      // deactivated the pick is recomputed over the remaining candidates.
      const active = ['a', 'b', 'c'];
      expect(pickDailyPuzzleId(['a', 'b', 'c', 'd'], midnight)).toBe('d');
      expect(pickDailyPuzzleId(active, midnight)).toBe('a');
      for (let day = 0; day < 60; day += 1) {
        const date = new Date(Date.UTC(2025, 0, 1 + day, 12));
        expect(active).toContain(pickDailyPuzzleId(active, date));
      }
    });

    it('re-rotates when the active set changes during the day', () => {
      // Documented trade-off of the stateless design: the pick is a function
      // of (day, active ids), so activating a puzzle mid-day can change it.
      const before = pickDailyPuzzleId(['a', 'b', 'c', 'd'], lastMs);
      const after = pickDailyPuzzleId(['a', 'b', 'c', 'd', 'e'], lastMs);
      expect(before).toBe('d');
      expect(after).toBe('a');
    });
  });
});
