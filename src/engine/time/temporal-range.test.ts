import { beforeAll, describe, expect, it } from 'vitest';
import { ensureCalendarSystemLoaded, toCalendarParts } from './calendar-conversion';
import {
  canStepPage,
  coarserLevel,
  daysBetweenIso,
  finerLevel,
  levelsForRange,
  pageBounds,
  pageContainsIso,
  parseJump,
  stepPage,
} from './temporal-range';

beforeAll(async () => {
  await ensureCalendarSystemLoaded('islamic');
});

describe('daysBetweenIso', () => {
  it('counts whole days', () => {
    expect(daysBetweenIso('2026-01-01', '2026-12-31')).toBe(364);
    expect(daysBetweenIso('2026-03-01', '2026-03-01')).toBe(0);
  });
});

describe('levelsForRange', () => {
  it('keeps a one-month world at days only', () => {
    expect(levelsForRange('2026-07-01', '2026-07-31')).toEqual(['days']);
  });

  it('offers months for a one-year world', () => {
    expect(levelsForRange('2026-01-01', '2026-12-31')).toEqual(['months', 'days']);
  });

  it('offers years for a 21-year world', () => {
    expect(levelsForRange('2010-01-01', '2030-12-31')).toEqual(['years', 'months', 'days']);
  });

  it('offers decades above thirty years', () => {
    expect(levelsForRange('1500-01-01', '2030-12-31')).toEqual(['decades', 'years', 'months', 'days']);
  });

  it('chains levels without leaving the list', () => {
    const levels = levelsForRange('1500-01-01', '2030-12-31');
    expect(coarserLevel('years', levels)).toBe('decades');
    expect(finerLevel('years', levels)).toBe('months');
    expect(coarserLevel('decades', levels)).toBeNull();
    expect(finerLevel('days', levels)).toBeNull();
  });
});

describe('pageBounds', () => {
  it('days: one calendar month', () => {
    const page = pageBounds('days', '2026-02-14', 'gregorian');
    expect(page.start).toBe('2026-02-01');
    expect(page.end).toBe('2026-02-28');
    expect(page.firstYear).toBe(2026);
  });

  it('months: one calendar year', () => {
    const page = pageBounds('months', '2026-07-29', 'gregorian');
    expect(page.start).toBe('2026-01-01');
    expect(page.end).toBe('2026-12-31');
  });

  it('years: ten years aligned to the decade', () => {
    const page = pageBounds('years', '2016-07-29', 'gregorian');
    expect(page.firstYear).toBe(2010);
    expect(page.lastYear).toBe(2019);
    expect(page.start).toBe('2010-01-01');
    expect(page.end).toBe('2019-12-31');
  });

  it('decades: ten decades aligned to the century', () => {
    const page = pageBounds('decades', '1995-06-01', 'gregorian');
    expect(page.firstYear).toBe(1900);
    expect(page.lastYear).toBe(1999);
  });

  it('contains its anchor in another calendar system', () => {
    const anchor = '2026-07-29';
    const parts = toCalendarParts(anchor, 'islamic');
    for (const level of ['days', 'months', 'years', 'decades'] as const) {
      const page = pageBounds(level, anchor, 'islamic');
      expect(page.start <= anchor).toBe(true);
      expect(page.end >= anchor).toBe(true);
      expect(page.firstYear).toBeLessThanOrEqual(parts.year);
      expect(page.lastYear).toBeGreaterThanOrEqual(parts.year);
      expect(pageContainsIso(page, anchor)).toBe(true);
    }
  });
});

describe('stepPage', () => {
  it('steps one month, one year, ten years and a century by level', () => {
    expect(stepPage('days', '2026-03-15', 1, 'gregorian')).toBe('2026-04-01');
    expect(stepPage('months', '2026-03-15', -1, 'gregorian')).toBe('2025-01-01');
    expect(stepPage('years', '2026-03-15', 1, 'gregorian')).toBe('2030-01-01');
    expect(stepPage('decades', '1995-03-15', 1, 'gregorian')).toBe('2000-01-01');
  });

  it('stops at the range ends instead of walking into empty pages', () => {
    const min = '2010-01-01';
    const max = '2030-12-31';
    expect(canStepPage('years', '2010-06-01', 1, 'gregorian', min, max)).toBe(true);
    expect(canStepPage('years', '2030-06-01', 1, 'gregorian', min, max)).toBe(false);
    expect(canStepPage('years', '2010-06-01', -1, 'gregorian', min, max)).toBe(false);
    expect(canStepPage('decades', '2031-06-01', 1, 'gregorian', min, max)).toBe(false);
  });
});

describe('parseJump', () => {
  const min = '1900-01-01';
  const max = '2030-12-31';

  it('accepts a bare year, a year-month and a full date', () => {
    expect(parseJump('1995', 'gregorian', min, max)).toEqual({ ok: true, iso: '1995-01-01' });
    expect(parseJump('1995-3', 'gregorian', min, max)).toEqual({ ok: true, iso: '1995-03-01' });
    expect(parseJump(' 1995-03-14 ', 'gregorian', min, max)).toEqual({ ok: true, iso: '1995-03-14' });
  });

  it('rejects impossible dates instead of snapping them', () => {
    expect(parseJump('1995-02-30', 'gregorian', min, max)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseJump('1995-13', 'gregorian', min, max)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseJump('next year', 'gregorian', min, max)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('reports out-of-range input with the resolved date', () => {
    expect(parseJump('1899', 'gregorian', min, max)).toEqual({
      ok: false,
      reason: 'outOfRange',
      iso: '1899-01-01',
    });
    expect(parseJump('2031-06-01', 'gregorian', min, max)).toEqual({
      ok: false,
      reason: 'outOfRange',
      iso: '2031-06-01',
    });
  });

  it('resolves today', () => {
    expect(parseJump('today', 'gregorian', min, max, '2026-12-13')).toEqual({ ok: true, iso: '2026-12-13' });
    expect(parseJump('today', 'gregorian', '2027-01-01', max, '2026-12-13')).toEqual({
      ok: false,
      reason: 'outOfRange',
      iso: '2026-12-13',
    });
  });

  it('interprets years in the display system', () => {
    const parts = toCalendarParts('2026-07-29', 'islamic');
    const typed = `${parts.year}-${parts.month}-${parts.day}`;
    expect(parseJump(typed, 'islamic', min, max)).toEqual({ ok: true, iso: '2026-07-29' });
  });
});
