import { toApiLocalDateTime, toIsoDateTime } from './date.utils';

describe('date utilities', () => {
  it('adds seconds to datetime-local values without applying timezone conversion', () => {
    expect(toApiLocalDateTime('2026-12-30T20:00')).toBe('2026-12-30T20:00:00');
    expect(toApiLocalDateTime('2026-12-30T00:00')).toBe('2026-12-30T00:00:00');
  });
  it('leaves preformatted, timezone-qualified and non-date strings unchanged', () => {
    for (const value of ['', 'not-a-date', '2026-12-30', '20:30',
      '2026-12-30T20:00:00', '2026-12-30T20:00:00Z', '2026-12-30T20:00-03:00']) {
      expect(toApiLocalDateTime(value)).toBe(value);
    }
  });
  it('preserves ISO rendering in UTC', () => {
    expect(toIsoDateTime(new Date('2026-12-30T20:00:00.000-03:00'))).toBe('2026-12-30T23:00:00');
  });
});
