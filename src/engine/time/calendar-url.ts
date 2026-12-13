// `?date=YYYY-MM-DD` makes the selected date shareable. The world decides the
// valid range; anything malformed or outside it falls back to the manifest
// default instead of being silently clamped (same rule as the navigator's
// jump field).
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function pickInitialDate(param: string | null, min: string, max: string, fallback: string): string {
  if (!param || !isIsoDate(param)) return fallback;
  if (param < min || param > max) return fallback;
  return param;
}

export function withDateParam(href: string, iso: string): string {
  const url = new URL(href);
  url.searchParams.set('date', iso);
  return url.toString();
}
