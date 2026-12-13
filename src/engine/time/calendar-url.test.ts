import { describe, expect, it } from 'vitest';
import { isIsoDate, pickInitialDate, withDateParam } from './calendar-url';

describe('isIsoDate', () => {
  it('accepts real calendar days only', () => {
    expect(isIsoDate('2026-12-13')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('13/12/2026')).toBe(false);
    expect(isIsoDate('1995')).toBe(false);
  });
});

describe('pickInitialDate', () => {
  const min = '1948-01-01';
  const max = '2030-12-31';

  it('uses a valid date inside the range', () => {
    expect(pickInitialDate('1995-06-15', min, max, '2026-12-13')).toBe('1995-06-15');
  });

  it('falls back for a missing, malformed or out-of-range parameter', () => {
    expect(pickInitialDate(null, min, max, '2026-12-13')).toBe('2026-12-13');
    expect(pickInitialDate('1995-02-30', min, max, '2026-12-13')).toBe('2026-12-13');
    expect(pickInitialDate('1947-12-31', min, max, '2026-12-13')).toBe('2026-12-13');
    expect(pickInitialDate('2031-01-01', min, max, '2026-12-13')).toBe('2026-12-13');
  });
});

describe('withDateParam', () => {
  it('sets the date and keeps the other parameters', () => {
    expect(withDateParam('https://example.test/world-leaders/?world=world-leaders', '1995-06-15')).toBe(
      'https://example.test/world-leaders/?world=world-leaders&date=1995-06-15',
    );
  });

  it('replaces an existing date', () => {
    expect(withDateParam('https://example.test/world-leaders/?date=2000-01-01', '1995-06-15')).toBe(
      'https://example.test/world-leaders/?date=1995-06-15',
    );
  });
});
