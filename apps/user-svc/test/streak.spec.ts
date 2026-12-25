import { calculateStreak } from '../src/progress/streak';
import { dayOf } from '../src/progress/vietnam-day';

describe('calculateStreak (FB-14)', () => {
  it('returns 0 when there is no practice', () => {
    expect(calculateStreak([], new Date('2026-12-17T10:00:00.000Z'))).toBe(0);
  });

  it('preserves yesterday’s streak when today has no practice yet', () => {
    const now = new Date('2026-12-17T03:00:00.000Z'); // 10:00 ICT on 2026-12-17
    expect(calculateStreak(['2026-12-14', '2026-12-15', '2026-12-16'], now)).toBe(3);
  });

  it('resets to 0 when neither today nor yesterday was practised', () => {
    const now = new Date('2026-12-17T03:00:00.000Z'); // 10:00 ICT on 2026-12-17
    expect(calculateStreak(['2026-12-14', '2026-12-15'], now)).toBe(0);
  });

  it('ignores duplicate practice on the same day and breaks on any gap', () => {
    const now = '2026-12-17';
    expect(calculateStreak(['2026-12-17', '2026-12-17', '2026-12-16', '2026-12-14'], now)).toBe(2);
  });

  it('respects Vietnam 23:59 and 00:00 day boundaries (16:59Z vs 17:00Z)', () => {
    const items = [
      new Date('2026-12-15T16:59:59.000Z'), // 23:59:59 ICT on 2026-12-15
      new Date('2026-12-15T17:00:00.000Z'), // 00:00:00 ICT on 2026-12-16
    ];
    // At 16:59:59Z (still 23:59:59 ICT on Dec 15 -> actually Dec 16 hasn't started; if queried on Dec 16 12:00 ICT):
    expect(calculateStreak(items.map(dayOf), new Date('2026-12-16T05:00:00.000Z'))).toBe(2);
    // At 00:01 ICT on Dec 17, Dec 16 counts as yesterday so the 2-day streak is preserved:
    expect(calculateStreak(items.map(dayOf), new Date('2026-12-16T17:01:00.000Z'))).toBe(2);
    // Two sessions both on Dec 15 ICT (01:00 ICT = Dec 14 18:00Z and 23:59 ICT = Dec 15 16:59Z) = 1 day:
    const sameVietnamDay = [
      new Date('2026-12-14T18:00:00.000Z'), // 01:00 ICT Dec 15
      new Date('2026-12-15T16:59:59.000Z'), // 23:59:59 ICT Dec 15
    ];
    expect(calculateStreak(sameVietnamDay.map(dayOf), new Date('2026-12-15T16:59:59.000Z'))).toBe(
      1,
    );
  });

  it('crosses month boundaries cleanly (regular Feb, leap Feb, 30/31-day months)', () => {
    expect(calculateStreak(['2026-02-27', '2026-02-28', '2026-03-01'], '2026-03-01')).toBe(3);
    expect(calculateStreak(['2024-02-28', '2024-02-29', '2024-03-01'], '2024-03-01')).toBe(3);
    expect(calculateStreak(['2026-04-29', '2026-04-30', '2026-05-01'], '2026-05-01')).toBe(3);
  });

  it('crosses year boundaries cleanly (Dec 31 -> Jan 1)', () => {
    // At 2027-01-01 00:05 ICT (= 2026-12-31T17:05:00Z)
    const afterMidnightNewYear = new Date('2026-12-31T17:05:00.000Z');
    expect(calculateStreak(['2026-12-30', '2026-12-31', '2027-01-01'], afterMidnightNewYear)).toBe(
      3,
    );
    // Today (Jan 1) not practised yet, yesterday (Dec 31) preserved:
    expect(calculateStreak(['2026-12-30', '2026-12-31'], afterMidnightNewYear)).toBe(2);
  });
});
