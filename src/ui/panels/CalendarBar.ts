import type { Store, AppState } from '../../engine/state/store';
import { openPanel } from '../../engine/state/store';
import type { CalendarSystem } from '../../engine/time/calendar-systems';
import type { LoadedLayer } from '../../engine/taxonomy/compute-dimensions';
import {
  addCalendarUnit,
  calendarPartsToIso,
  daysInCalendarMonth,
  formatCalendarDate,
  monthsInCalendarYear,
  toCalendarParts,
} from '../../engine/time/calendar-conversion';
import {
  canStepPage,
  coarserLevel,
  finerLevel,
  intersectsRange,
  levelsForRange,
  pageBounds,
  pageContainsIso,
  parseJump,
  stepPage,
  type PageBounds,
  type RangeLevel,
} from '../../engine/time/temporal-range';
import { coverageByYear } from '../../engine/time/coverage';
import { renderCalendarGrid } from './CalendarGrid';
import { t } from '../strings';
import { escapeHtml } from '../escape-html';
import type { Language } from '../language';

export interface CalendarConfig {
  system?: CalendarSystem;
  default: string;
  min: string;
  max: string;
}

// 'day'/'week' stay part of the type (nextSelectedDate still steps by either)
// even though the navigator's levels are days/months/years/decades.
export type Granularity = 'day' | 'week' | 'month' | 'year' | 'list';

function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`);
  const to = new Date(`${toIso}T00:00:00Z`);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function nextSelectedDate(
  currentIso: string,
  granularity: Granularity,
  direction: 1 | -1,
  system: CalendarSystem,
): string {
  if (system !== 'gregorian' && (granularity === 'month' || granularity === 'year')) {
    return addCalendarUnit(currentIso, system, granularity, direction);
  }
  const date = new Date(`${currentIso}T00:00:00Z`);
  switch (granularity) {
    case 'day':
      date.setUTCDate(date.getUTCDate() + direction);
      break;
    case 'week':
      date.setUTCDate(date.getUTCDate() + direction * 7);
      break;
    case 'month':
      date.setUTCMonth(date.getUTCMonth() + direction);
      break;
    case 'year':
      date.setUTCFullYear(date.getUTCFullYear() + direction);
      break;
  }
  return date.toISOString().slice(0, 10);
}

export function clampDateToRange(iso: string, min: string, max: string): string {
  const startOffset = daysBetween(min, iso);
  const endOffset = daysBetween(iso, max);
  if (startOffset < 0) return min;
  if (endOffset < 0) return max;
  return iso;
}

interface CellSpec {
  key: string;
  label: string;
  title: string;
  disabled: boolean;
  selected: boolean;
}

interface CalendarBarApi {
  // Back to the days level, anchored on the selection. Called when the
  // toolbar opens the popover: today's stale level (close in the years view,
  // reopen still in the years view) is a dead end for a historical jump.
  reset(): void;
}

// Range-aware temporal navigator (see docs/temporal-navigator.md).
//
// Levels come from the world's calendar.min/max: a one-month world only gets
// days, a 21-year world starts at years, a 500-year world at decades, so a
// date like 1995 is a handful of deliberate picks instead of page flips
// through 12-year blocks. The body at a level is a page: one month (days),
// one year (months), ten years (years) or ten decades (decades, aligned to
// the century). Cells outside the declared range are disabled and paging
// stops at the edges - never a silent clamp.
//
// Browsing never changes the selection; only a day pick, a jump or "today"
// does. While the viewed page does not contain the selection, a context line
// shows it with a one-click way back.
export function mountCalendarBar(
  container: HTMLElement,
  store: Store<AppState>,
  config: CalendarConfig,
  strings: Record<string, string>,
  layers: LoadedLayer[],
  onDayPicked?: () => void,
  locale: Language = 'en',
): CalendarBarApi {
  const minIso = config.min;
  const maxIso = config.max;
  const levels = levelsForRange(minIso, maxIso);

  container.innerHTML = `
    <p class="settings-control-group__title">${t('layerControl.time', strings)}</p>
    <div class="calendar-bar__controls">
      <div class="calendar-bar__header">
        <button type="button" class="calendar-bar__nav-btn" data-action="prev" aria-label="${escapeHtml(t('calendar.prevLabel', strings))}">‹</button>
        <button type="button" class="calendar-bar__title-btn" data-action="zoom-out" aria-live="polite"></button>
        <button type="button" class="calendar-bar__nav-btn" data-action="next" aria-label="${escapeHtml(t('calendar.nextLabel', strings))}">›</button>
      </div>
      <div class="calendar-bar__context" data-role="context" hidden>
        <span data-role="context-text"></span>
        <button type="button" class="calendar-bar__back" data-action="back" aria-label="${escapeHtml(t('calendar.backToSelection', strings))}" title="${escapeHtml(t('calendar.backToSelection', strings))}">↩</button>
      </div>
      <div class="calendar-bar__grid" data-role="grid"></div>
      <div class="calendar-bar__coverage" data-role="coverage" hidden></div>
      <form class="calendar-bar__footer" data-role="jump-form" novalidate>
        <input type="text" class="calendar-bar__jump" data-role="jump-input" inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="${escapeHtml(t('calendar.jump.label', strings))}" placeholder="${escapeHtml(t('calendar.jump.placeholder', strings))}">
        <button type="submit" class="calendar-bar__action">${escapeHtml(t('calendar.jump.go', strings))}</button>
        <button type="button" class="calendar-bar__action calendar-bar__today" data-action="today" title="${escapeHtml(t('calendar.today', strings))}">${escapeHtml(t('calendar.today', strings))}</button>
      </form>
      <p class="calendar-bar__status" data-role="status" role="status" hidden></p>
    </div>
  `;

  const gridEl = container.querySelector<HTMLElement>('[data-role="grid"]')!;
  const titleBtn = container.querySelector<HTMLButtonElement>('[data-action="zoom-out"]')!;
  const prevBtn = container.querySelector<HTMLButtonElement>('[data-action="prev"]')!;
  const nextBtn = container.querySelector<HTMLButtonElement>('[data-action="next"]')!;
  const contextEl = container.querySelector<HTMLElement>('[data-role="context"]')!;
  const contextText = container.querySelector<HTMLElement>('[data-role="context-text"]')!;
  const statusEl = container.querySelector<HTMLElement>('[data-role="status"]')!;
  const coverageEl = container.querySelector<HTMLElement>('[data-role="coverage"]')!;
  const jumpForm = container.querySelector<HTMLFormElement>('[data-role="jump-form"]')!;
  const jumpInput = container.querySelector<HTMLInputElement>('[data-role="jump-input"]')!;

  // Where the world has data at all: one bar per Gregorian year, shaded by how
  // many features are active at some point in it. Computed once — layers are
  // loaded before the toolbar mounts and do not change.
  const coverage = coverageByYear(
    layers.flatMap((layer) => layer.features),
    minIso,
    maxIso,
  );

  // UI-only state, kept in this closure like PanelRight's open sections.
  let level: RangeLevel = 'days';
  // A date inside the page being browsed. The page at a level is derived
  // from it, so paging and zooms only ever move this anchor.
  let anchorIso = store.get().selectedDate;
  // Keyboard cursor: the cell key (iso, month, year or decade start) that
  // should have tabindex 0 and receive focus after a re-render.
  let focusKey: string | null = store.get().selectedDate;

  function selectedParts(): ReturnType<typeof toCalendarParts> {
    const state = store.get();
    return toCalendarParts(state.selectedDate, state.calendarSystem, locale);
  }

  function keyForIso(iso: string, atLevel: RangeLevel, system: CalendarSystem): string {
    const parts = toCalendarParts(iso, system, locale);
    if (atLevel === 'days') return iso;
    if (atLevel === 'months') return String(parts.month);
    if (atLevel === 'years') return String(parts.year);
    return String(Math.floor(parts.year / 10) * 10);
  }

  function monthName(year: number, month: number, system: CalendarSystem): string {
    if (system === 'gregorian') {
      const keys = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      return t(`calendar.month.${keys[month - 1]}`, strings);
    }
    return toCalendarParts(calendarPartsToIso({ year, month, day: 1 }, system), system, locale).monthName;
  }

  function pageLabel(page: PageBounds, system: CalendarSystem): string {
    if (level === 'days') {
      const parts = toCalendarParts(page.start, system, locale);
      return `${monthName(parts.year, parts.month, system)} ${parts.year}`;
    }
    return page.firstYear === page.lastYear ? String(page.firstYear) : `${page.firstYear}–${page.lastYear}`;
  }

  function setStatus(message: string, tone: 'info' | 'error'): void {
    statusEl.textContent = message;
    statusEl.dataset.tone = tone;
    statusEl.hidden = false;
  }

  function clearStatus(): void {
    statusEl.hidden = true;
    statusEl.textContent = '';
  }

  function renderCoverage(): void {
    const max = coverage.reduce((best, bucket) => Math.max(best, bucket.count), 0);
    // A strip of one or two bars says nothing; only show it for real spans.
    if (coverage.length < 3 || max === 0) return;
    const peak = coverage.reduce((best, bucket) => (bucket.count > best.count ? bucket : best));
    coverageEl.hidden = false;
    coverageEl.setAttribute('role', 'img');
    coverageEl.setAttribute(
      'aria-label',
      t('calendar.coverage', strings, {
        from: String(coverage[0].year),
        to: String(coverage[coverage.length - 1].year),
        year: String(peak.year),
        count: String(peak.count),
      }),
    );
    coverageEl.innerHTML = coverage
      .map(
        (bucket) =>
          `<span aria-hidden="true" title="${bucket.year}: ${bucket.count}" style="opacity:${(0.12 + (0.88 * bucket.count) / max).toFixed(2)}"></span>`,
      )
      .join('');
  }

  function renderDays(page: PageBounds, system: CalendarSystem): void {
    const state = store.get();
    const visibleLayers = layers.filter((layer) => !state.hiddenLayerIds.has(layer.manifest.id));
    renderCalendarGrid(gridEl, {
      granularity: 'month',
      selectedIso: state.selectedDate,
      system,
      layers: visibleLayers,
      activeFilters: state.activeFilters,
      strings,
      min: minIso,
      max: maxIso,
      onSelectDay: selectDay,
      // The grid renders the viewed month, not the selected date's month.
      anchorIso: page.start,
      focusedIso: focusKey ?? undefined,
    });
  }

  function pickCells(page: PageBounds, system: CalendarSystem): CellSpec[] {
    const sel = selectedParts();
    const cells: CellSpec[] = [];

    if (level === 'months') {
      const monthCount = monthsInCalendarYear(page.firstYear, system);
      for (let month = 1; month <= monthCount; month++) {
        const start = calendarPartsToIso({ year: page.firstYear, month, day: 1 }, system);
        const end = calendarPartsToIso(
          { year: page.firstYear, month, day: daysInCalendarMonth(page.firstYear, month, system) },
          system,
        );
        cells.push({
          key: String(month),
          label: monthName(page.firstYear, month, system),
          title: monthName(page.firstYear, month, system),
          disabled: !intersectsRange(start, end, minIso, maxIso),
          selected: sel.year === page.firstYear && sel.month === month,
        });
      }
      return cells;
    }

    if (level === 'years') {
      for (let year = page.firstYear; year <= page.lastYear; year++) {
        const start = calendarPartsToIso({ year, month: 1, day: 1 }, system);
        const month = monthsInCalendarYear(year, system);
        const end = calendarPartsToIso({ year, month, day: daysInCalendarMonth(year, month, system) }, system);
        cells.push({
          key: String(year),
          label: String(year),
          title: String(year),
          disabled: !intersectsRange(start, end, minIso, maxIso),
          selected: sel.year === year,
        });
      }
      return cells;
    }

    // decades: ten cells of ten years each, aligned to the century.
    for (let decade = page.firstYear; decade <= page.lastYear; decade += 10) {
      const start = calendarPartsToIso({ year: decade, month: 1, day: 1 }, system);
      const endYear = decade + 9;
      const month = monthsInCalendarYear(endYear, system);
      const end = calendarPartsToIso(
        { year: endYear, month, day: daysInCalendarMonth(endYear, month, system) },
        system,
      );
      cells.push({
        key: String(decade),
        label: String(decade),
        title: `${decade}–${endYear}`,
        disabled: !intersectsRange(start, end, minIso, maxIso),
        selected: sel.year >= decade && sel.year <= endYear,
      });
    }
    return cells;
  }

  function renderPicks(page: PageBounds, system: CalendarSystem): void {
    const cells = pickCells(page, system);
    gridEl.className = `calendar-bar__grid calendar-bar__picks calendar-bar__picks--${level}`;
    gridEl.innerHTML = cells
      .map((cell) => {
        const classes = ['calendar-bar__pick'];
        if (cell.selected) classes.push('is-selected');
        const tabindex = cell.key === focusKey && !cell.disabled ? 0 : -1;
        return `<button type="button" class="${classes.join(' ')}" data-cell="${escapeHtml(cell.key)}" title="${escapeHtml(cell.title)}" tabindex="${tabindex}" ${cell.disabled ? 'disabled' : ''}>${escapeHtml(cell.label)}</button>`;
      })
      .join('');
  }

  function renderContext(page: PageBounds): void {
    const state = store.get();
    const browsingAway = !pageContainsIso(page, state.selectedDate);
    contextEl.hidden = !browsingAway;
    if (browsingAway) {
      contextText.textContent = t('calendar.selected', strings, {
        date: formatCalendarDate(state.selectedDate, state.calendarSystem, locale),
      });
    }
  }

  function render(): void {
    const state = store.get();
    const system = state.calendarSystem;
    const page = pageBounds(level, anchorIso, system);

    titleBtn.textContent = pageLabel(page, system);
    const coarser = coarserLevel(level, levels);
    titleBtn.disabled = coarser === null;
    titleBtn.setAttribute('aria-label', t('calendar.zoomOut', strings));
    prevBtn.disabled = !canStepPage(level, anchorIso, -1, system, minIso, maxIso);
    nextBtn.disabled = !canStepPage(level, anchorIso, 1, system, minIso, maxIso);

    renderContext(page);
    if (level === 'days') renderDays(page, system);
    else renderPicks(page, system);

    // Always leave exactly one tabbable cell, even when the cursor is on a
    // page that no longer contains its key.
    if (!gridEl.querySelector<HTMLButtonElement>('button[tabindex="0"]:not([disabled])')) {
      const first = cellButtons()[0];
      if (first) first.tabIndex = 0;
    }

    jumpInput.placeholder = t('calendar.jump.placeholder', strings);
  }

  function cellButtons(): HTMLButtonElement[] {
    return Array.from(gridEl.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
  }

  function focusCell(key: string): boolean {
    const button = gridEl.querySelector<HTMLButtonElement>(`[data-cell="${CSS.escape(key)}"]`);
    if (!button || button.disabled) return false;
    cellButtons().forEach((other) => (other.tabIndex = -1));
    button.tabIndex = 0;
    button.focus();
    focusKey = key;
    return true;
  }

  function focusEdge(direction: 1 | -1): void {
    const buttons = cellButtons();
    if (buttons.length === 0) return;
    const button = direction === 1 ? buttons[0] : buttons[buttons.length - 1];
    focusKey = button.dataset.cell ?? focusKey;
    button.tabIndex = 0;
    button.focus();
  }

  function selectDay(iso: string): void {
    store.set({ selectedDate: clampDateToRange(iso, minIso, maxIso) });
    // Picking a day surfaces its agenda, not just a panel the user may not
    // have open - the day agenda is the only place a day's events render.
    openPanel(store, 'left');
    onDayPicked?.();
  }

  function selectIso(iso: string): void {
    level = 'days';
    store.set({ selectedDate: iso });
    anchorIso = iso;
    focusKey = iso;
    render();
    focusCell(iso);
  }

  function step(direction: 1 | -1): void {
    const state = store.get();
    if (!canStepPage(level, anchorIso, direction, state.calendarSystem, minIso, maxIso)) return;
    anchorIso = stepPage(level, anchorIso, direction, state.calendarSystem);
    focusKey = null;
    render();
    focusEdge(direction);
  }

  function zoomOut(): void {
    const coarser = coarserLevel(level, levels);
    if (!coarser) return;
    const state = store.get();
    level = coarser;
    focusKey = keyForIso(state.selectedDate, level, state.calendarSystem);
    render();
    if (!focusCell(focusKey)) focusEdge(1);
  }

  // Down one level into the focused cell's own span (decade -> its years,
  // year -> its months, month -> its days).
  function zoomIn(): void {
    const finer = finerLevel(level, levels);
    if (!finer || focusKey === null) return;
    const state = store.get();
    const system = state.calendarSystem;

    if (level === 'decades') {
      anchorIso = calendarPartsToIso({ year: Number(focusKey), month: 1, day: 1 }, system);
    } else if (level === 'years') {
      anchorIso = calendarPartsToIso({ year: Number(focusKey), month: 1, day: 1 }, system);
    } else if (level === 'months') {
      const year = pageBounds(level, anchorIso, system).firstYear;
      anchorIso = calendarPartsToIso({ year, month: Number(focusKey), day: 1 }, system);
    }

    level = finer;
    const sel = state.selectedDate;
    focusKey = pageContainsIso(pageBounds(level, anchorIso, system), sel)
      ? keyForIso(sel, level, system)
      : level === 'days'
        ? anchorIso
        : keyForIso(anchorIso, level, system);
    render();
    if (!focusCell(focusKey)) focusEdge(1);
  }

  function goToday(): void {
    const state = store.get();
    const todayIso = new Date().toISOString().slice(0, 10);
    if (todayIso < minIso || todayIso > maxIso) {
      const nearest = clampDateToRange(todayIso, minIso, maxIso);
      selectIso(nearest);
      setStatus(
        t('calendar.today.outOfRange', strings, {
          date: formatCalendarDate(nearest, state.calendarSystem, locale),
          min: formatCalendarDate(minIso, state.calendarSystem, locale),
          max: formatCalendarDate(maxIso, state.calendarSystem, locale),
        }),
        'info',
      );
      return;
    }
    clearStatus();
    selectIso(todayIso);
  }

  function submitJump(): void {
    const state = store.get();
    const result = parseJump(jumpInput.value, state.calendarSystem, minIso, maxIso);
    if (result.ok) {
      jumpInput.removeAttribute('aria-invalid');
      clearStatus();
      selectIso(result.iso);
      return;
    }
    jumpInput.setAttribute('aria-invalid', 'true');
    if (result.reason === 'outOfRange') {
      setStatus(
        t('calendar.jump.outOfRange', strings, {
          min: formatCalendarDate(minIso, state.calendarSystem, locale),
          max: formatCalendarDate(maxIso, state.calendarSystem, locale),
        }),
        'error',
      );
    } else {
      setStatus(t('calendar.jump.invalid', strings), 'error');
    }
  }

  function moveFocus(delta: number): void {
    const buttons = cellButtons();
    if (buttons.length === 0) return;
    const current = buttons.findIndex((button) => button.dataset.cell === focusKey);
    const index = current === -1 ? 0 : current;
    const target = index + delta;
    if (target >= 0 && target < buttons.length) {
      const button = buttons[target];
      focusKey = button.dataset.cell ?? focusKey;
      buttons.forEach((other) => (other.tabIndex = -1));
      button.tabIndex = 0;
      button.focus();
      return;
    }
    // A horizontal move past the edge of the page steps it; a vertical one
    // stays inside the page (there is no "next row" to land on).
    if (Math.abs(delta) !== 1) return;
    const state = store.get();
    const direction = delta > 0 ? 1 : -1;
    if (!canStepPage(level, anchorIso, direction, state.calendarSystem, minIso, maxIso)) return;
    anchorIso = stepPage(level, anchorIso, direction, state.calendarSystem);
    focusKey = null;
    render();
    focusEdge(direction);
  }

  function focusJump(): void {
    jumpInput.focus();
    jumpInput.select();
  }

  // ---- events -----------------------------------------------------------

  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  titleBtn.addEventListener('click', () => zoomOut());
  container.querySelector('[data-action="back"]')!.addEventListener('click', () => {
    const state = store.get();
    level = 'days';
    anchorIso = state.selectedDate;
    focusKey = state.selectedDate;
    clearStatus();
    render();
    focusCell(state.selectedDate);
  });
  container.querySelector('[data-action="today"]')!.addEventListener('click', () => goToday());

  jumpForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitJump();
  });
  jumpInput.addEventListener('input', () => {
    jumpInput.removeAttribute('aria-invalid');
    if (statusEl.dataset.tone === 'error') clearStatus();
    const state = store.get();
    const text = jumpInput.value.trim();
    if (text === '') return;
    // Preview while typing; stay quiet on obviously incomplete input.
    const preview = parseJump(text, state.calendarSystem, minIso, maxIso);
    if (preview.ok) {
      setStatus(
        state.calendarSystem === 'gregorian'
          ? t('calendar.jump.preview', strings, {
              date: formatCalendarDate(preview.iso, state.calendarSystem, locale),
            })
          : t('calendar.jump.previewBoth', strings, {
              local: formatCalendarDate(preview.iso, state.calendarSystem, locale),
              gregorian: formatCalendarDate(preview.iso, 'gregorian', locale),
            }),
        'info',
      );
    } else if (preview.reason === 'outOfRange' && preview.iso) {
      setStatus(
        t('calendar.jump.previewOut', strings, {
          date: formatCalendarDate(preview.iso, 'gregorian', locale),
        }),
        'info',
      );
    }
  });

  // Picks are re-rendered wholesale; one delegated listener covers them.
  gridEl.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.calendar-bar__pick');
    if (!button || button.disabled) return;
    const key = Number(button.dataset.cell);
    const state = store.get();
    const system = state.calendarSystem;
    clearStatus();

    if (level === 'decades') {
      anchorIso = calendarPartsToIso({ year: key, month: 1, day: 1 }, system);
      level = 'years';
    } else if (level === 'years') {
      anchorIso = calendarPartsToIso({ year: key, month: 1, day: 1 }, system);
      level = 'months';
    } else if (level === 'months') {
      const year = pageBounds(level, anchorIso, system).firstYear;
      anchorIso = calendarPartsToIso({ year, month: key, day: 1 }, system);
      level = 'days';
    }
    focusKey = pageContainsIso(pageBounds(level, anchorIso, system), state.selectedDate)
      ? keyForIso(state.selectedDate, level, system)
      : level === 'days'
        ? anchorIso
        : keyForIso(anchorIso, level, system);
    render();
    if (!focusCell(focusKey)) focusEdge(1);
  });

  container.addEventListener('keydown', (event) => {
    // Let the jump field take every key except the browser's own actions.
    if (event.target === jumpInput) {
      if (event.key === 'Escape') jumpInput.blur();
      return;
    }
    const columns = level === 'days' ? 7 : level === 'months' ? 4 : 5;

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        moveFocus(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        moveFocus(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveFocus(-columns);
        break;
      case 'ArrowDown':
        event.preventDefault();
        moveFocus(columns);
        break;
      case 'Home': {
        event.preventDefault();
        const buttons = cellButtons();
        if (buttons[0]) {
          focusKey = buttons[0].dataset.cell ?? focusKey;
          buttons.forEach((other) => (other.tabIndex = -1));
          buttons[0].tabIndex = 0;
          buttons[0].focus();
        }
        break;
      }
      case 'End': {
        event.preventDefault();
        const buttons = cellButtons();
        const last = buttons[buttons.length - 1];
        if (last) {
          focusKey = last.dataset.cell ?? focusKey;
          buttons.forEach((other) => (other.tabIndex = -1));
          last.tabIndex = 0;
          last.focus();
        }
        break;
      }
      case 'PageUp':
        event.preventDefault();
        step(-1);
        break;
      case 'PageDown':
        event.preventDefault();
        step(1);
        break;
      case '+':
      case '=':
        event.preventDefault();
        zoomIn();
        break;
      case '-':
      case '_':
        event.preventDefault();
        zoomOut();
        break;
      case 't':
      case 'T':
        event.preventDefault();
        goToday();
        break;
      case 'j':
      case 'J':
      case '/':
        event.preventDefault();
        focusJump();
        break;
      default:
        break;
    }
  });

  // ---- lifecycle --------------------------------------------------------

  const initial = store.get().selectedDate;
  anchorIso = initial;
  focusKey = initial;
  renderCoverage();
  render();

  store.subscribe(() => {
    const state = store.get();
    // Re-anchor the viewed page when the selection changes elsewhere (e.g.
    // the left panel's day agenda), but never while the user is browsing a
    // different page: the context line is what tells them apart.
    if (level === 'days' && !pageContainsIso(pageBounds(level, anchorIso, state.calendarSystem), state.selectedDate)) {
      anchorIso = state.selectedDate;
      focusKey = state.selectedDate;
    }
    render();
  });

  return {
    reset() {
      const state = store.get();
      level = 'days';
      anchorIso = state.selectedDate;
      focusKey = state.selectedDate;
      jumpInput.value = '';
      jumpInput.removeAttribute('aria-invalid');
      clearStatus();
      render();
      // The toolbar focuses the selected cell right after this.
    },
  };
}
