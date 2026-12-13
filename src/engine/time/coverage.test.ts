import { describe, expect, it } from 'vitest';
import type { GeoFeature } from './temporal-types';
import { coverageByYear } from './coverage';

function feature(range: { from?: string; to?: string } | undefined): GeoFeature {
  return {
    type: 'Feature',
    properties: range ? { temporal: { range } } : {},
    geometry: { type: 'Point', coordinates: [0, 0] },
  };
}

describe('coverageByYear', () => {
  it('returns one bucket per year of the range', () => {
    expect(coverageByYear([], '2024-01-01', '2026-12-31').map((bucket) => bucket.year)).toEqual([2024, 2025, 2026]);
  });

  it('counts a feature in every year its range touches, including short ones', () => {
    const short = feature({ from: '2024-03-01', to: '2024-04-15' });
    const buckets = coverageByYear([short], '2023-01-01', '2025-12-31');
    expect(buckets.map((bucket) => bucket.count)).toEqual([0, 1, 0]);
  });

  it('keeps open ranges and untimed features counted to the end', () => {
    const buckets = coverageByYear([feature({ from: '2025-06-01' }), feature(undefined)], '2024-01-01', '2026-12-31');
    expect(buckets.map((bucket) => bucket.count)).toEqual([1, 2, 2]);
  });

  it('ignores a range that starts after the bucket year and one that ended before it', () => {
    const future = feature({ from: '2026-01-01' });
    const past = feature({ from: '2000-01-01', to: '2001-12-31' });
    expect(coverageByYear([future, past], '2025-01-01', '2025-12-31')[0].count).toBe(0);
  });
});
