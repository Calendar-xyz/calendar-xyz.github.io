import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Invariants for the world-leaders mandates. The dates are hand-maintained data;
// a typo (a range that overlaps its successor, a missing open mandate, a date
// outside the world's calendar) breaks the whole timeline without any visual
// cue, so it is checked here instead of by eye.

interface LeadershipFeature {
  id?: string;
  properties: {
    country: string;
    roleGroup: string;
    leader: string;
    inOfficeSince?: string;
    temporal?: { range?: { from?: string; to?: string } };
    portrait?: string;
    portraitCredit?: string;
    portraitLicense?: string;
    portraitSource?: string;
  };
}

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const world = read('worlds/world-leaders/world.json') as { calendar: { min: string; max: string } };
const geojson = read('worlds/world-leaders/data/leaders.geojson') as { features: LeadershipFeature[] };
const time = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();

// Bosnia's tripartite presidency, San Marino's two captains regent and
// Andorra's two co-princes are collective offices: several people hold the same
// role at once, so the one-open and no-overlap rules do not apply to them.
const COLLECTIVE = new Set(['bosnia y herzegovina', 'san marino', 'andorra']);
const isCollective = (group: string) =>
  COLLECTIVE.has(
    group
      .split(' / ')[0]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase(),
  );

function rangeOf(feature: LeadershipFeature): { from: string; to?: string } {
  const range = feature.properties.temporal?.range;
  expect(range, `missing temporal.range on ${feature.id}`).toBeDefined();
  expect(range?.from, `missing range.from on ${feature.id}`).toBeTruthy();
  return { from: range!.from!, to: range!.to };
}

// country + role ("España / Jefatura de Gobierno"): one person per group holds
// the office at a time, but kings and heads of government are different groups.
const groups = new Map<string, LeadershipFeature[]>();
for (const feature of geojson.features) {
  const key = `${feature.properties.country} / ${feature.properties.roleGroup}`;
  groups.set(key, [...(groups.get(key) ?? []), feature]);
}

describe('world-leaders temporal data', () => {
  it('has unique feature ids', () => {
    const ids = geojson.features.map((feature) => String(feature.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every feature a range that starts at its inOfficeSince and ends after it', () => {
    for (const feature of geojson.features) {
      const { from, to } = rangeOf(feature);
      expect(feature.properties.inOfficeSince, `inOfficeSince on ${feature.id}`).toBe(from);
      if (to) expect(time(to), `range end before start on ${feature.id}`).toBeGreaterThanOrEqual(time(from));
    }
  });

  it('keeps every range inside calendar.min/max', () => {
    for (const feature of geojson.features) {
      const { from, to } = rangeOf(feature);
      expect(time(from), `range start outside the calendar on ${feature.id}`).toBeGreaterThanOrEqual(
        time(world.calendar.min),
      );
      expect(time(to ?? from), `range end outside the calendar on ${feature.id}`).toBeLessThanOrEqual(
        time(world.calendar.max),
      );
    }
  });

  it('never overlaps two mandates of the same country and role', () => {
    for (const [group, features] of groups) {
      if (isCollective(group)) continue;
      const sorted = [...features].sort((a, b) => time(rangeOf(a).from) - time(rangeOf(b).from));
      for (let i = 1; i < sorted.length; i++) {
        const previous = rangeOf(sorted[i - 1]);
        const current = rangeOf(sorted[i]);
        expect(
          previous.to && time(current.from) <= time(previous.to),
          `${group}: ${sorted[i - 1].properties.leader} (until ${previous.to}) overlaps ${sorted[i].properties.leader} (from ${current.from})`,
        ).toBeFalsy();
      }
    }
  });

  it('has exactly one open mandate per country and role', () => {
    for (const [group, features] of groups) {
      if (isCollective(group)) continue;
      const open = features.filter((feature) => !rangeOf(feature).to);
      expect(open.length, `${group}: ${open.map((feature) => feature.properties.leader).join(', ')}`).toBe(1);
    }
  });

  it('covers at least the UN member states (generated from the roster)', () => {
    const countries = new Set(
      geojson.features.filter((feature) => !rangeOf(feature).to).map((feature) => feature.properties.country),
    );
    // 193 UN members; the roster also lists associated and partially
    // recognised states, so a floor is enough to catch a collapsed dataset.
    expect(countries.size).toBeGreaterThanOrEqual(190);
  });

  it('keeps historical mandates to the current constitutional order (from 1948)', () => {
    expect(world.calendar.min).toBe('1948-01-01');
  });

  it('only links portraits that exist and carry their credit and source', () => {
    for (const feature of geojson.features) {
      const { portrait, portraitCredit, portraitLicense, portraitSource } = feature.properties;
      if (!portrait) continue;
      expect(existsSync(portrait), `missing portrait file for ${feature.id}: ${portrait}`).toBe(true);
      expect(portraitCredit, `missing portraitCredit on ${feature.id}`).toBeTruthy();
      expect(portraitLicense, `missing portraitLicense on ${feature.id}`).toBeTruthy();
      expect(portraitSource, `missing portraitSource on ${feature.id}`).toBeTruthy();
    }
  });
});
