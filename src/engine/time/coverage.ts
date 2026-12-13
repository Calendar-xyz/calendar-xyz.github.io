import type { GeoFeature } from './temporal-types';

// How many features have any data on each year of a world's range. The
// navigator shows it as a thin strip so an empty map on an old date reads as
// "no data for this world yet" instead of "nobody governed". Counts are by
// Gregorian year (storage is always ISO), sampled as "active on any day of the
// year", so short mandates are not missed.
export interface CoverageYear {
  year: number;
  count: number;
}

function activeAnyDayInYear(feature: GeoFeature, year: number): boolean {
  const temporal = feature.properties.temporal;
  if (!temporal) return true;

  const start = `${year}-01-01`;
  const end = `${year}-12-31`;

  if (temporal.instant) return temporal.instant >= start && temporal.instant <= end;

  const from = temporal.range?.from;
  const to = temporal.range?.to;
  if (from && from > end) return false;
  if (to && to < start) return false;
  return true;
}

export function coverageByYear(features: GeoFeature[], minIso: string, maxIso: string): CoverageYear[] {
  const first = Number(minIso.slice(0, 4));
  const last = Number(maxIso.slice(0, 4));
  const buckets: CoverageYear[] = [];
  for (let year = first; year <= last; year++) {
    let count = 0;
    for (const feature of features) if (activeAnyDayInYear(feature, year)) count++;
    buckets.push({ year, count });
  }
  return buckets;
}
