import type { CalendarSystem } from './calendar-systems';
import {
  addCalendarUnit,
  calendarPartsToIso,
  daysInCalendarMonth,
  monthsInCalendarYear,
  toCalendarParts,
} from './calendar-conversion';

// Range-aware levels for the temporal navigator (ui/panels/CalendarBar.ts).
// The UI only paints what this module decides: which levels make sense for a
// world's calendar.max - calendar.min, what a "page" is at each level, and
// what a typed jump resolves to. Kept in engine/ (no DOM) so it is testable
// like the rest of the time subsystem.
//
// Coarse -> fine, as listed. `days` is always present; a one-month world stops
// there, a 21-year world starts at `years`, a 1500-2030 world at `decades`.
export type RangeLevel = 'days' | 'months' | 'years' | 'decades';

export interface PageBounds {
  level: RangeLevel;
  start: string; // ISO, inclusive
  end: string; // ISO, inclusive
  firstYear: number; // display-system year of `start`
  lastYear: number; // display-system year of `end`
}

const DAY_MS = 86_400_000;

// Cut-offs for the coarse levels. Days, not years, so leap years and
// calendar systems do not need special cases:
// <= 62 days: a month grid already is the whole range.
// <= 2 years: months of a year, then days.
// <= 30 years: a decade picker would show only three cells, so years lead.
// Anything longer: decades lead, and any date is <= 4 picks away.
const MONTHS_ONLY_MAX_DAYS = 62;
const YEARS_MAX_DAYS = 731;
const DECADES_ABOVE_DAYS = 10_958; // ~30 years

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`);
  const to = new Date(`${toIso}T00:00:00Z`);
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

export function levelsForRange(minIso: string, maxIso: string): RangeLevel[] {
  const span = daysBetweenIso(minIso, maxIso);
  if (span <= MONTHS_ONLY_MAX_DAYS) return ['days'];
  if (span <= YEARS_MAX_DAYS) return ['months', 'days'];
  if (span <= DECADES_ABOVE_DAYS) return ['years', 'months', 'days'];
  return ['decades', 'years', 'months', 'days'];
}

export function coarserLevel(level: RangeLevel, levels: RangeLevel[]): RangeLevel | null {
  const index = levels.indexOf(level);
  if (index <= 0) return null;
  return levels[index - 1];
}

export function finerLevel(level: RangeLevel, levels: RangeLevel[]): RangeLevel | null {
  const index = levels.indexOf(level);
  if (index < 0 || index >= levels.length - 1) return null;
  return levels[index + 1];
}

function lastDayOfYearIso(year: number, system: CalendarSystem): string {
  const month = monthsInCalendarYear(year, system);
  return calendarPartsToIso({ year, month, day: daysInCalendarMonth(year, month, system) }, system);
}

// The page an anchor date falls in, at a given level. Pages are aligned in
// the *display* system (decades end in 9, centuries in 99), because that is
// what the user reads; range checks elsewhere always compare ISO dates.
export function pageBounds(level: RangeLevel, anchorIso: string, system: CalendarSystem): PageBounds {
  const parts = toCalendarParts(anchorIso, system);

  if (level === 'days') {
    const start = calendarPartsToIso({ year: parts.year, month: parts.month, day: 1 }, system);
    const end = calendarPartsToIso(
      { year: parts.year, month: parts.month, day: daysInCalendarMonth(parts.year, parts.month, system) },
      system,
    );
    return { level, start, end, firstYear: parts.year, lastYear: parts.year };
  }

  if (level === 'months') {
    return {
      level,
      start: calendarPartsToIso({ year: parts.year, month: 1, day: 1 }, system),
      end: lastDayOfYearIso(parts.year, system),
      firstYear: parts.year,
      lastYear: parts.year,
    };
  }

  const span = level === 'years' ? 10 : 100;
  const firstYear = Math.floor(parts.year / span) * span;
  const lastYear = firstYear + span - 1;
  return {
    level,
    start: calendarPartsToIso({ year: firstYear, month: 1, day: 1 }, system),
    end: lastDayOfYearIso(lastYear, system),
    firstYear,
    lastYear,
  };
}

// Moves to the previous/next page and returns its first day as the new
// anchor. One calendar month (days), one year (months), ten years (years) or
// one hundred years (decades), expressed in the display system.
export function stepPage(level: RangeLevel, anchorIso: string, direction: 1 | -1, system: CalendarSystem): string {
  if (level === 'days') return addCalendarUnit(pageBounds(level, anchorIso, system).start, system, 'month', direction);
  const years = level === 'months' ? 1 : level === 'years' ? 10 : 100;
  return addCalendarUnit(pageBounds(level, anchorIso, system).start, system, 'year', years * direction);
}

export function intersectsRange(startIso: string, endIso: string, minIso: string, maxIso: string): boolean {
  return endIso >= minIso && startIso <= maxIso;
}

export function pageContainsIso(page: PageBounds, iso: string): boolean {
  return iso >= page.start && iso <= page.end;
}

// Whether paging at `level` in `direction` still lands on something the
// world covers. Used to disable the arrows instead of letting the user walk
// into empty centuries (the old behaviour silently clamped the selection).
export function canStepPage(
  level: RangeLevel,
  anchorIso: string,
  direction: 1 | -1,
  system: CalendarSystem,
  minIso: string,
  maxIso: string,
): boolean {
  const next = pageBounds(level, stepPage(level, anchorIso, direction, system), system);
  return intersectsRange(next.start, next.end, minIso, maxIso);
}

export type JumpResult = { ok: true; iso: string } | { ok: false; reason: 'invalid' | 'outOfRange'; iso?: string };

// Accepts, in the *display* calendar system:
//   today | YYYY | YYYY-MM | YYYY-MM-DD
// The month/day parts default to the first of the month/year, so "1995" means
// the first day of 1995 as the user reads it (1995 CE in Gregorian, 1995 AH
// in Islamic, which is 2556 CE - the preview in the UI shows the Gregorian
// equivalent before committing). Out-of-range input is an error, never a
// silent clamp.
export function parseJump(
  text: string,
  system: CalendarSystem,
  minIso: string,
  maxIso: string,
  todayIso: string = new Date().toISOString().slice(0, 10),
): JumpResult {
  const value = text.trim();
  if (value === '') return { ok: false, reason: 'invalid' };
  if (/^(today|hoy)$/i.test(value)) {
    return todayIso >= minIso && todayIso <= maxIso
      ? { ok: true, iso: todayIso }
      : { ok: false, reason: 'outOfRange', iso: todayIso };
  }

  const match = /^(\d{1,4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(value);
  if (!match) return { ok: false, reason: 'invalid' };

  const year = Number(match[1]);
  const month = match[2] === undefined ? 1 : Number(match[2]);
  const day = match[3] === undefined ? 1 : Number(match[3]);
  if (year < 1 || month < 1 || day < 1) return { ok: false, reason: 'invalid' };
  if (month > monthsInCalendarYear(year, system)) return { ok: false, reason: 'invalid' };
  if (day > daysInCalendarMonth(year, month, system)) return { ok: false, reason: 'invalid' };

  let iso: string;
  try {
    iso = calendarPartsToIso({ year, month, day }, system);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (iso < minIso || iso > maxIso) return { ok: false, reason: 'outOfRange', iso };
  return { ok: true, iso };
}
