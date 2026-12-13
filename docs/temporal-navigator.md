# Temporal navigator — interface design

Design for moving through historical dates (roadmap: _registro de calendario histórico_, 13 Dec 2026).
**Status: proposal.** Not implemented. Two decisions are open for the owner (end of this file).
Nothing here changes the engine's data model: storage stays Gregorian/ISO 8601.

## Goal

Answer "who governed in 1995?" in three or four deliberate actions, with the current
date always readable, instead of "step the calendar bar back a few months".

## What ships today (verified 13 Dec 2026, `pnpm dev`)

- Date group at the bottom centre: `‹ December 13, 2026 ›`. The arrows step **one month**
  (`stepMonth`), clamped to `calendar.min`/`calendar.max`.
- The chip opens a 320 × ~246 px popover, Windows-Calendar style, three levels:
  - month grid, title `Dec 2026`;
  - grid of the 12 months, title `2026`;
  - grid of 12 years, pages aligned to multiples of 12, title `2016–2027`.
- Keyboard: `Esc` closes; opening moves focus to the selected day. Nothing else.
- Picking a day selects it and closes the popover. The chip changes; the popover's
  browsing state survives across openings (close in the years view, reopen: still years).
- Out-of-range browsing is not prevented: in `events-canary-islands` (range 2026 only),
  picking **2016** opens the 2016 months view with no selection and the chip still says
  `December 13, 2026`. Picking a month there would silently clamp to 2026-01-01.
- `systems.time: false` hides every time control. That is the case in `world-leaders`
  (bounds 2010–2030, but its data has only `inOfficeSince`, one current leader per
  country) and in `paranormal-spain` (1500–2030, no dated features).
- Only two worlds actually have the date UI on, and their ranges are one month
  (`moon-map-photos`, July 2026) and one year (`events-canary-islands`, 2026). The
  calendar has never had to span decades, so its top level is a page of 12 years.

## Gaps

1. **No decade framing.** The top level pages 12 arbitrary years (`2016–2027`) instead
   of a decade or a century, and every further zoom-out is another page of 12. Reaching
   1995 from 2026 costs two page flips with no mental model of where you are.
2. **No keyboard model** beyond `Esc`.
3. **No direct jump** to a year, month or day.
4. **"Where am I" is ambiguous.** The title shows the _viewed_ span, the chip shows the
   _selected_ date, and browsing silently detaches them with no way back except picking
   a day or closing the popover.
5. **Out-of-range levels stay enabled** and clamp silently (see above).
6. **Levels ignore the range.** A one-month world still offers years; a 21-year world
   pages years in groups of 12.
7. **No history in the data.** `world-leaders` cannot answer 1995 at all: one current
   leader per country, no mandate ranges, no sources; the time UI is off for that reason.
8. **`Today` is implicit.** There is no way to return to it, and no statement of what
   happens when "today" is outside the range.

## Design

### One navigator, adaptive levels

A single shared component for every world. The world only declares
`calendar.min`/`calendar.max`; the levels that make sense come from that span, so a
one-month world never shows decades and a 530-year world never pages years in 12s.

| Range span | Levels, coarse → fine           | Top-level page                     | Cells     |
| ---------- | ------------------------------- | ---------------------------------- | --------- |
| ≤ 62 days  | days                            | one month                          | 7 columns |
| ≤ 2 years  | months → days                   | 12/13 months of the anchor year    | 4 × 3–4   |
| ≤ 30 years | years → months → days           | 10 years, aligned to the decade    | 5 × 2     |
| > 30 years | decades → years → months → days | 10 decades, aligned to the century | 5 × 2     |

Rationale for the cuts: below ~60 days a month grid is already the whole range; a
decade picker for 21 years would show three cells, so years lead there; above 30 years,
10-year pages land any date in ≤ 4 clicks (decade → year → month → day). Every level has
10–13 cells, so the popover keeps the same footprint.

Consequences per world:

- `moon-map-photos` (July 2026): days only — no zoom affordance.
- `events-canary-islands` (2026): months → days.
- `world-leaders` (2010–2030, once it has data): years → months → days.
- A future 1500–2030 world: decades → years → months → days.

### Anatomy

```
        chip (unchanged, always the selection)
                 │
        ┌────────▼──────────────────────────────────┐
        │ ‹            December 2026             › │  header: page title + paging
        │ Selected: 13 Dec 2026        ↩  Today   │  context line (↩ only while browsing)
        ├───────────────────────────────────────────┤
        │ Su  Mo  Tu  We  Th  Fr  Sa               │
        │             1   2   3   4   5            │  body: the current level
        │  6   7   8   9  10  11  12               │
        │  …                                       │
        ├───────────────────────────────────────────┤
        │ Jump  [ 1995-03-14        ] →             │  footer: jump (collapsed on mobile)
        └───────────────────────────────────────────┘
```

- **Header title** is the page span at the current level: `December 2026`,
  `2026`, `1990–1999`, `1900–1999`. Clicking it zooms out one level (today's
  behaviour); at the top level it does nothing, and the title is not a button.
- **Header arrows** page by the current level: one month (days), one year (months),
  10 years (years), 100 years (decades). Disabled at the range ends.
- **Context line** exists in the markup only when the viewed span differs from the
  selected date's span: `Selected: 13 Dec 2026   ↩  Today`. `↩` recentres on the
  selection without changing it; `Today` goes to today, or to the nearest bound when
  today is out of range (with a one-line note, never silence).
- **Body**: the day grid is the existing `CalendarGrid` untouched. Month, year and
  decade levels are a single parametric pick grid (buttons, 4 or 5 columns).
  Out-of-range cells are disabled (`aria-disabled`, muted); whole pages outside the
  range are unreachable because paging is clamped, so a 2010–2030 world shows
  `2010–2019`, `2020–2029`, `2030–2039` with 2030-only enabled in the last one.
- **Footer jump** (see below). On mobile it collapses behind a `⌕` toggle; the input
  then sits on its own row and takes focus.
- The chip keeps showing the selected date at all times (`December 13, 2026`), and
  gains `aria-haspopup="dialog"`/`aria-expanded` (already present) plus a label that
  names the selection, not just "Choose date".

### Behaviour rules

1. **Browsing never changes the selection.** Only a day click does (`store.set`), and
   it still closes the popover as today.
2. **Opening resets to the days level, anchored on the selection.** (Today the level
   persists between openings; that is a bug for this use case.)
3. **Zoom is explicit**: title click and `+`/`-`. Picking a cell always goes _down_ one
   level (decade → years, year → months, month → days), never up.
4. **Range is a boundary, not a clamp.** Out-of-range cells and pages are disabled with
   a visible reason (`Before 2010` / `After 2030` tooltips via `title` + `aria-label`),
   never silently mapped to the nearest date.
5. **The selected date is always visible**: on the chip; in the context line while
   browsing away; the grid's selected cell when in view.
6. **Calendar system is the display lens.** Grid months use
   `monthsInCalendarYear` (13 months in Hebrew leap years, so the pick grid must lay out
   13 cleanly). Year stepping keeps `addCalendarUnit` semantics. Day stepping stays
   system-independent, as today.
7. **No new dependencies, no data changes.** Everything is derived from
   `calendar.min`/`max` and the existing store.

### Keyboard

Focus lives on the grid with a roving `tabindex` (only the active cell is tabbable).
Arrows move by cell; the map below applies at every level:

| Key                   | Action                                                  |
| --------------------- | ------------------------------------------------------- |
| `←` `→`               | previous / next cell                                    |
| `↑` `↓`               | previous / next row (7 or 5 columns, per level)         |
| `Home` / `End`        | first / last cell of the current page                   |
| `PageUp` / `PageDown` | previous / next page (month, year, 10 years, 100 years) |
| `Enter` / `Space`     | activate the focused cell (pick or zoom in)             |
| `+` / `-` (`=` / `_`) | zoom out / in                                           |
| `j` or `/`            | focus the jump field                                    |
| `t`                   | today (or the nearest bound, with a note)               |
| `Esc`                 | close and return focus to the chip                      |

The dialog announces level and page changes (`aria-live="polite"`): "1990–1999,
selection unchanged: 13 Dec 2026". `Tab` walks header → jump → grid → footer; `Esc`
always closes; focus returns to the chip (already the pattern in `MapToolbar`).

### Jump to date

A single text field plus `Go`, accepting, in the **displayed calendar system**:

- `1995` → first day of that year;
- `1995-03` → first day of that month;
- `1995-03-14` → that day;
- `today` / `hoy` → today.

While typing, a preview line shows the resolved date in both systems and the range
check: `→ 14 Mar 1995 (Jumada al-Ula 1415)`. `Enter` commits, `Esc` clears focus.
Out of range is an inline error with a one-click `go to 2010-01-01`; unparseable input
is an error, never a silent clamp. A bare year is padded/validated against the system's
year length (Hebrew and Islamic years are four digits but different meanings, which is
exactly why the field follows the display lens and shows the Gregorian equivalent).

### Mobile (≤ 48 rem)

Same component: popover anchored above the chip, `max-height: 60vh` with internal
scroll, 44 px touch targets, 5-column pickers, jump collapsed to `⌕`. No hover-only
affordance: every action has a visible button or a key.

### Strings

New keys in `public/strings/site.en.json` and `site.es.json` (with the existing
fallback behaviour): `calendar.jump.label`, `calendar.jump.placeholder`,
`calendar.jump.error.outOfRange`, `calendar.jump.error.invalid`, `calendar.today`,
`calendar.backToSelection`, `calendar.level.days/months/years/decades`,
`calendar.pagePrev/pageNext`, `calendar.range.before/after`, `calendar.announce.page`.

## Data (separate work, but the navigator is pointless without it)

- **`world-leaders` must become temporal**: one feature per mandate with
  `properties.temporal.range {from, to}` and a source, replacing the single current
  leader per country. "Who governed in 1995" needs mandates that span 1995, not a
  `inOfficeSince` date.
- `calendar.min` = earliest `range.from` shipped; `calendar.max` = latest end (open
  mandates: no `to`, and the world's `max` stays a real date, today or 2030).
- Turn `systems.time: true` for that world once its data is temporal; until then the
  navigator is correctly hidden.
- No per-world code: the navigator reads the declared range.

## Implementation plan (after sign-off)

Engine (`src/engine/time/temporal-range.ts`, with tests — the repo's tests are pure
functions, no DOM library):

- `spanDays(min, max)`, `levelsFor(min, max)` → the level list above;
- `pageBounds(level, anchor, system)` → first/last date of the page and its cells;
- `stepPage(level, anchor, direction, system)` and `clampPageToRange`;
- `parseJump(text, system)` → `{ iso } | { error }`.

UI:

- `CalendarBar.ts` → the navigator (keep the file and `nextSelectedDate` exports to
  limit churn; the drill-down functions move to a parametric pick grid).
- `CalendarGrid.ts` unchanged for days.
- `MapToolbar.ts`: reset level on open, chip label, focus return, close on day pick.

Tests: engine functions above; `parseJump`; the pure keyboard-target helper. The DOM
and keyboard map are verified by hand in Chromium at 1280 px and 390 px, plus the
existing `pnpm test`/`typecheck`/`lint`/`format:check`.

## Acceptance criteria

1. In a 2010–2030 world, 1995 is unreachable by design (disabled, explained); in a
   1900–2030 world it takes decade → year → month at most, in ≤ 4 clicks.
2. Every page shows its span and the selected date is readable at all times.
3. No click or key ever silently clamps to a different date; out-of-range is disabled
   or rejected with a message.
4. Keyboard-only user can open, browse, jump, pick and close without a mouse.
5. A one-month world exposes no zoom; a >30-year world exposes decades.
6. `pnpm test`, `typecheck`, `lint`, `format:check` green; 390 px layout fits.

## Open decisions (owner)

1. **How far back the data goes.** Recommendation: from each state's current
   constitutional order (Spain 1978, France 1958, …), not 1900 or the state's founding.
   Sources are traceable and the definition is defensible; the UI is range-driven and
   does not change either way.
2. **Shared vs per-world navigator.** Recommendation: one shared component whose range
   comes from `world.json`. A per-world navigator would fork code for no benefit; the
   only world-specific thing is `calendar.min`/`max` and, later, how far the data goes.

## Out of scope

- Range sliders, timelines, playback, histograms of events per year.
- Per-world navigator variants.
- Changing storage away from ISO Gregorian.
