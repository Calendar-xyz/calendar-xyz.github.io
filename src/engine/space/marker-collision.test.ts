import { describe, expect, it } from 'vitest';
import { markerOffsets } from './marker-collision';

describe('markerOffsets', () => {
  it('leaves a lone marker where it is', () => {
    expect(markerOffsets(1)).toEqual([{ lng: 0, lat: 0 }]);
    expect(markerOffsets(0)).toEqual([{ lng: 0, lat: 0 }]);
  });

  it('splits a pair in opposite directions', () => {
    const [a, b] = markerOffsets(2);
    expect(a.lng).toBeCloseTo(-b.lng, 10);
    expect(a.lat).toBeCloseTo(-b.lat, 10);
    expect(Math.hypot(a.lng, a.lat)).toBeCloseTo(0.09, 5);
  });

  it('spreads three or more markers evenly at the same radius', () => {
    const offsets = markerOffsets(4);
    expect(new Set(offsets.map((offset) => `${offset.lng.toFixed(4)},${offset.lat.toFixed(4)}`)).size).toBe(4);
    for (const offset of offsets) expect(Math.hypot(offset.lng, offset.lat)).toBeCloseTo(0.09, 5);
  });
});
