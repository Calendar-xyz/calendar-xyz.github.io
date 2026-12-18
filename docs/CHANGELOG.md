# Changelog

Record of shipped changes. Open work lives in `ROADMAP.md`.

## San Marino, Serbia check and portraits audit

- **San Marino captains regent fixed:** Alice Mina and Vladimiro Selva held the office from 2026-04-01 to 2026-09-30 (they were wrongly stored as open since October); Gerardo Giovagnoli and William Casali are the captains regent since 2026-10-01 (`Anexo`/article `Capitán regente`). `COLLECTIVE` in the fetch script now lists the current pair.
- **Serbia check fixed:** `fetch-world-leaders.mjs` replaces the stale roster row with the holder from the `Presidente de Serbia` article (`titular` + `inicio`: Aleksandar Čupić since 2026-11-19), so `--check` prints `check: up to date` with no notes and `KNOWN_CONFLICTS` is empty.
- **Portraits audited and cleaned:** 441 of 450 features have a portrait. Guillermo Alejandro now uses `King Willem-Alexander 2025.jpg` (the old file was a baseball pitcher with the same name); removed wrong or non-free images: Alice Mina (a 1900 family photo), Carlos da Mota Pinto (a street plaque), Maria Benvinda Levy (a Crystal Clear icon), Shaya al-Zindani (a UK minister), Haibatulá Ajundzadá (a calligraphic wordmark). Alfredo Nobre da Costa and Carlos da Mota Pinto only have non-free photos on pt.wikipedia, and Selva, Levy, Zindani and the two current San Marino regents have no free image, so they keep the role icon. `fetch-leader-portraits.mjs` no longer guesses with a Commons text search; a test checks that every linked portrait exists and carries credit, licence and source.

## Map bounds, refresh check and collective offices

- **The map no longer zooms out past the world.** The minimum zoom is computed from the viewport (`getBoundsZoom(world, inside)`), so the tiles always cover the screen and no empty margins appear around the map; it is recomputed on resize. `maxBounds` now uses ±85°, Web Mercator's real limit.
- **`pnpm fetch:leaders --check`** (or `node scripts/fetch-world-leaders.mjs --check`) compares the roster and Wikidata with the published open mandates: it reports a changed office holder, a changed start date on generated rows, a missing office and an office the roster no longer lists, and exits 1 on real differences. Known source conflicts (the roster still lists Serbia's interim Brnabić, and it models Iran's head of state as the Supreme Leader while the data's presidency group holds the president) are printed as notes, not failures.
- **Collective offices are complete:** Bosnia and Herzegovina's tripartite presidency (three members), San Marino's two captains regent and Andorra's second co-prince (Macron) are rows of their own. The world-leaders invariants allow several open mandates for those three countries.
- **Dates:** Ousmane Sonko 2024-04-02 and Maria Benvinda Levy 2025-01-15 (from their language editions), Hassanal Bolkiah 1967-10-05 (his reign, not 1984 independence); the duplicated “Arabia Saudita” rows are gone (the original “Arabia Saudí” stays). 448 features, 446 with portraits; two still lack one (Alfredo Nobre da Costa and Vladimiro Selva, no free image).
- **Iran:** the president is now the head of government and Mojtaba Khamenei the head of state (Supreme Leader since 2026-03-08), so `--check` no longer lists it as a conflict. Serbia remains a known note: the roster still shows interim Brnabić while the presidency list has Čupić since 2026-11-19.

## Portraits with credit and licence

- **446 of 448 features have a portrait**, downloaded locally to `worlds/world-leaders/assets/portraits/` (~39 MB). `scripts/fetch-leader-portraits.mjs` resolves the lead image through the Wikipedia pageimages API (Spanish first, English as fallback, redirects followed), falls back to a Commons search for people without a lead image, then asks Commons for the thumbnail and its metadata. Features without an image keep the role icon.
- **Attribution travels with the image:** every portrait carries `portraitCredit` (author · licence), `portraitLicense`, `portraitLicenseUrl` and `portraitSource` (the Commons file page). The detail panel shows **Crédito** and a **Licencia** link, so the attribution is visible wherever the photo is.
- Credits are whatever Commons declares, and are not re-checked: e.g. Commons attributes the current Steinmeier portrait to “The President's Office, Maldives”, and that is what the panel shows (upstream metadata, not inferred here).

## World Leaders covers every country

- **Generated from the API, not hand-written.** `scripts/fetch-world-leaders.mjs` (also `pnpm fetch:leaders`) reads the current-leaders roster through the Wikipedia API, resolves every country and person to a Wikidata QID (pageprops, following redirects) and takes the office start date, capital coordinates, ISO code, continent and English labels from Wikidata. People whose Wikidata statement has no date fall back to their article intro. One row per office: head of state and head of government when they are different people.
- **267 new mandates** (443 features; 340 open offices across ~205 states, including associated and partially recognised states). Parallel or alternative governments on the page (Libya, Sudan, Belarus opposition, Myanmar NUG, Sovereign Order of Malta…) are excluded by name. Hand-curated history for Spain, France, Germany, Italy and Portugal is untouched: a country that already has an open mandate for an office is skipped, never replaced.
- **Coverage guard:** the world-leaders test now also requires at least 190 countries with an open mandate, on top of unique ids, no overlaps, one open per country and role, and ranges inside the calendar.
- **Party** comes from Wikidata's current membership (no end date; 173 of 259 generated rows — blank when the person has none or only historical ones). Each generated feature also carries `wikidata` (QID) and `wikiTitle`, ready for portraits.
- Known gaps: 3 dates are year-precision by nature (Lula, Parmelin, De Gasperi; stored as January 1), and two people have no free portrait (Nobre da Costa, Vladimiro Selva).

## Data coverage strip

- **The calendar popover shows where the data is.** A thin strip under the day grid, one bar per Gregorian year of the world's range, shaded by how many features have data at some point in that year (`src/engine/time/coverage.ts`, tested). A labelled graphic for screen readers — “Data coverage 1948–2030; busiest year: 2026 (94)” — and hidden for worlds shorter than three years. An empty map on an old date now reads as “no data for this world yet” instead of “nobody governed”.

## Markers, language and focus

- **Markers that share a coordinate no longer stack.** Two active features on the same point (a country's king and its head of government, both mapped to the capital) are drawn with a small deterministic offset (~10 km) so both stay visible and clickable; `src/engine/space/marker-collision.ts` with tests. Layers that use `style.dedupeMarkers` are unaffected.
- **Dates follow the active language.** The day agenda and the temporal-status line of the detail panel were always formatted in English; they now use the loaded locale (`mountSearchOverlay(..., locale)` and `describeTemporalStatus(..., locale)`), so a Spanish session shows `15 de junio de 1995`.
- **The date dialog traps focus.** While open it sets `aria-modal="true"` and Tab/Shift+Tab cycle inside it instead of reaching the map controls behind; Escape still closes and returns focus to the chip.

## Shareable dates (`?date=`)

- **The selected date lives in the URL.** `?date=1995-06-15` opens the world on that day (validated against `calendar.min/max`; malformed or out-of-range values fall back to the manifest default), and the parameter is rewritten as the selection changes, so a date can be linked, reloaded or bookmarked. The helper is `src/engine/time/calendar-url.ts` with its own tests.
- Only written when the date changes: the bare world URL stays clean, and other query parameters (`?world=`) are preserved.

## Current leaders refreshed and locked down (13 Dec 2026)

- **All 81 current entries checked** against `Anexo:Jefes de Estado y de Gobierno actuales` and each leader's own article: **18 were out of date**. Replaced with the new office-holder, keeping the old one as a closed mandate (Biden→Trump, Trudeau→Carney, Starmer→Burnham, Ishiba→Takaichi, Boric→Kast, Yoon→Lee Jae-myung, Akhannouch→El Mansouri, Netanyahu→Eisenkot, Petro→de la Espriella, Harald V→Haakon VIII, Higgins→Connolly, Orbán→Magyar, Boluarte→Fujimori, Maduro→Delcy Rodríguez, Arce→Rodrigo Paz, Peña→Alliana, Radev→Yotova; Serbia also needed Vučić→Brnabić (interim)→Čupić).
- **Start dates come from each article**, not from today's date. Serbia keeps the one-day vacancy the source shows (Brnabić until 2026-11-17, Čupić from 2026-11-19).
- **New entries have no portrait** (the old portraits belong to the previous leader): the marker falls back to the role icon until a portrait is added with credit.
- **New invariant test** `src/engine/data/world-leaders.test.ts`: unique ids, `range.from` = `inOfficeSince`, every range inside `calendar.min`/`max`, no two mandates of one country and role overlapping, exactly one open mandate per country and role.
- `calendar.min` is 1948-01-01 (Italy's Constitution), the earliest mandate in the data.

## Historical temporal navigator

- **The date popover is now range-aware.** Levels come from the world's `calendar.min`/`calendar.max`: `days` alone up to ~2 months, `months → days` up to 2 years, `years → months → days` up to 30 years, and `decades → years → months → days` beyond that. Pages are one month, one year, ten years (aligned to the decade) or ten decades (aligned to the century), so 1995 is a handful of deliberate picks instead of page flips through 12-year blocks.
- **No more silent clamping.** Years, months and decades outside the declared range are disabled, paging stops at the edges, and the selection never changes while browsing (a `Selected: …` line with `↩` appears instead). Jump accepts `1995`, `1995-03`, `1995-03-14` or `today` in the displayed calendar system, previews the resolved date (both calendars in Islamic/Hebrew/Julian) and rejects out-of-range input with a message.
- **Keyboard:** arrows, `Home`/`End`, `PageUp`/`PageDown`, `-`/`+` to zoom, `j` for the field, `t` for today, `Enter` to pick or zoom in, `Esc` to close. The day grid and pick grids use a roving tabindex.
- Opening the popover always starts at the days view of the selection (the old level used to persist and reopen on a stale page), and the chip formats dates in the active language instead of always English.
- Engine logic lives in `src/engine/time/temporal-range.ts` with 18 tests; design and decisions in [temporal-navigator.md](temporal-navigator.md).

## World Leaders becomes historical (Spain, France, Germany, Italy, Portugal)

- **One feature per mandate.** Spain (presidents since the 1978 Constitution, plus the kings), France (presidents of the Fifth Republic, acting presidents included), Germany (federal chancellors since the 1949 Basic Law), Italy (presidents of the Council since the 1948 Constitution) and Portugal (prime ministers since the 1976 Constitution) now carry `properties.temporal.range { from, to }` plus a `source` link to the list they were taken from. 90 mandates in 165 features; `inOfficeSince` stays as the start date. Ranges are inclusive, so `to` is the day before the successor's first day.
- **Every other country gets an open range from its `inOfficeSince`.** The past now shows "no leader" there instead of today's leader; 1949–2030 is a real 81-year span for the navigator (decades → years → months → days).
- **Germany's current chancellor updated** from Olaf Scholz (2021-12-08 – 2025-05-05) to Friedrich Merz (since 2025-05-06).
- `calendar.min` is now 1948-01-01 (the Italian Constitution; Germany starts in 1949) and `systems.time` is on for this world. Portraits for the historical figures are still missing (the marker falls back to the role icon).
- Verified: 20 Sep 1949 shows only Adenauer; 1960, de Gaulle and Adenauer; 1985-06-01, González, Mitterrand, Kohl, Craxi, Soares and Juan Carlos I; 1995-06-15, González, Chirac, Kohl, Dini and Cavaco Silva; today, 165 features including Merz.

## Home at the root, `welcome` manifest field removed

- **The bare root always shows Home.** `/` mounts the shared Home view (`HomeView.ts`) and loads no world manifest, layer data, or map; every world's own URL (`/<id>/`, `?world=<id>`, or a standalone per-world build) opens that world directly. The old `welcome` boolean in `world.json` no longer did anything (all four worlds set it `true`, and it was ignored once the root became Home-first), so it was removed from the manifests, the schema, the runtime type, and the docs.
- **`resolveWorldId` has no default world.** It now returns `null` when the URL names no world (root, or the project-site root), instead of falling back to `world-leaders` — the Home page handles that case before any world is fetched.
- **A home button on every map.** A circular button under the search trigger navigates back to the app root (hidden in isolated per-world builds, which ship no other world to return to; Settings' world switcher is also hidden there for the same reason). `AppState.view` is now just `'map'` — the `'home'` state and the `.home-view__card.is-current` style were unreachable.

## Settings expand inside the filters panel

The settings (world, language, calendar system, projection, grid) used to open as a floating popover anchored to the gear button, which sits left of the panel's right edge on desktop — the popover started 47px outside the panel and the panel's `overflow: hidden` clipped it. They now open as a full-width section in the flow of the panel header (`.settings-control { display: contents }`, header wraps), edge to edge and sized from header padding variables, so it can never spill out; it stays open until the gear is pressed again and the gear shows its open state.

## Independent world URLs, new layout, no continent filter

- **A world's URL opens that world.** `/universal-map-app/world-leaders/` (or `?world=<id>`, or a standalone per-world build) now starts on the map; only the bare site root shows the shared Home (`isWorldExplicit`, `resolve-world-id.ts`). `welcome: true` therefore only affects the root.
- **Layout:** the world title moved to the top centre, above the filter pills; the date group (prev / date / next and its calendar popover, which now opens upward) moved to the bottom centre, centred in the visible map when the drawer is open and compact on mobile so it fits between the Layers button and the zoom control.
- **world-leaders:** the continent filter is gone (continent still colours the markers).

## Fix: deployments under a subpath (GitHub Pages) and CI

The site loaded `worlds/universal-map-app/world.json` (404) when served from `https://<user>.github.io/universal-map-app/`: `vite.config.ts` uses `base: './'`, so `import.meta.env.BASE_URL` is `'./'` in production and the deployment subpath was never stripped before reading the world id from the first path segment. `main.ts` now derives the base path from `document.baseURI` (`appBasePath`, `resolve-world-id.ts`), which the build keeps pointing at the app root (also on a world's nested page); `/universal-map-app` without a trailing slash is treated as the root too. CI/deploy workflows no longer pass `version:` to `pnpm/action-setup` (it conflicted with `packageManager: pnpm@12.6.0` and aborted the job), and nine files that failed `format:check` were formatted.

## Every world available in English

`paranormal-spain` (30 places: category, verification level, era, hours, danger, access, season, phenomena, directions, recommendations, full history, video titles, region layer), `events-canary-islands` (42 events: name, description, category, price, venue) and `moon-map-photos` (moon phase names and layer labels) now ship English overrides through the same `contentLanguage` / `translations` mechanism, with completeness tests for each world (`src/engine/data/world-translations.test.ts`). Left in their original language on purpose: place and municipality names, people's names, source citations (titles of Spanish articles) and the unused `description`/`tags` fields of the paranormal places.

## Translated world data (world-leaders in English), toolbar polish

World content can now be shown in the visitor's language without duplicating data: `world.json` gains `contentLanguage` (language of the world's own files, default `en`) and `translations` (languages that ship overrides). For a listed language, `layers/<name>.layer.<lang>.json` is merged over the layer manifest and `data/<file>.<lang>.json` over the features' properties (`src/engine/data/layer-override.ts`, `load-layer.ts`); a missing or invalid override falls back to the original language. `world-leaders` ships a complete English translation — all 81 leaders (title, role group, country, continent, bio; Spanish exonyms of people such as Carlos III → Charles III) plus layer labels, icons and colours — so the English UI no longer shows Spanish in filters, pills or info cards. Toolbar: the pill row keeps its scroll position and skips redundant rebuilds, the calendar popover moves focus into itself on open, and dimmed pills have more contrast.

## Shared site strings, language toggle, translated Home

Project-level text now lives once in `public/strings/site.{en,es}.json` (served at `strings/site.<lang>.json`, shipped in every build including isolated world builds) and is merged under each world's strings (`{ ...site, ...world }`, `src/ui/site-strings.ts`); 88 keys that were copied into all 8 world files moved there. World cards and the Settings world list read `worlds.<id>.label|description`, and the map's world title follows the language. The Home has an EN | ES toggle (top-right; stores the language and reloads), `<html lang>` follows the active language, and the legal pages exist in Spanish (`*.es.html`, a translation for owner review) with language-aware footer links. The Home no longer clips its top on short screens. World data content (bios, names, event text) is not translated.

## Tighter corners, smaller scale, one h1 per screen

The four corner controls sit 8px from the edges (was 15px), the footer strip is thinner (1.1rem) with a smaller scale (bar max 60px, 0.65rem text). `index.html` now has a static `<h1>` inside `#home-view` (replaced when the Home mounts) and `#world-title` is an `<h1>`, so each screen has exactly one visible h1.

## world-leaders: gender-neutral role groups

The role filter is now three generic, gender-neutral groups — **Presidencia** (Presidente/Presidenta), **Jefatura de Gobierno** (Presidente del Gobierno, Primer Ministro/Primera Ministra, Canciller) and **Monarquía** (Monarca, Emperador) — via a new `roleGroup` property on every leader. The exact title stays in `properties.role` and still shows in the info card.

## Home: how to add your own world

The Home page now has an "Add your own world" section under the world cards: the four basic steps (folder + `world.json`, layer + GeoJSON, register in `AVAILABLE_WORLDS`, run/build) with a link to `docs/json-reference.md`. The text lives in `home.addWorld.*` strings (en/es); backtick spans render as `<code>` through `renderInlineCode` (`src/ui/inline-code.ts`, unit-tested).

## Map toolbar: date and filters together

A single top-of-map bar (`MapToolbar.ts`) replaces the footer date text and the old `FilterPills.ts`: a date chip with prev/next (one month, day clamped to the month's length, stopped at the world's `calendar.min`/`max`) that opens the calendar as a popover, beside the filter pills. Pills now show in every world instead of only when there were ≤2 dimensions and ≤8 values: the first 8 (4 on mobile) are inline and the rest sit in a "More" menu with a badge counting hidden active filters. A value with no features on the selected date is dimmed rather than hidden; a dimension with nothing active that day is still omitted. The calendar moved out of the right drawer (which keeps the full filter list, settings and plugin slots); worlds with `systems.time: false` get no date chip. Pure logic lives in `toolbar-pills.ts` and `toolbar-date.ts` (unit-tested).

## Plugin lifecycle hooks wired to live app state

Registered plugins now receive `onDateChange`, `onFilterChange`, and `onFeatureSelect` callbacks when the corresponding app state changes. The shared plugin context is live and returns active features after date/filter checks and hidden-layer handling, rather than every loaded feature regardless of visibility.

## Home is about the project, not the loaded world

The Home page previously used the loaded world's `title` as its heading, which read as if the world were the site. It now uses a project-level `SITE_TITLE` (`'Universal Calendar Map'`, `src/ui/worlds.ts`) for the heading and the legal footer, with a "Worlds" section heading above the cards. A world's own title appears only as its card label — clicking a card is what enters that world. The document title follows the view too: `SITE_TITLE` on Home, the world's title on the map (`mountWorldTitle`, `app-chrome.ts`). The legal pages' brand and `index.html`'s default title were renamed to match.

## Demo world removed; Home cards centered

- **`worlds/demo/` is gone** (and its `build:demo-only` script). The default world is now `world-leaders`, exported as `DEFAULT_WORLD_ID` (`resolve-world-id.ts`) and kept in sync with the first entry of `AVAILABLE_WORLDS` (`src/ui/worlds.ts`). Tests and docs that used `demo` as a fixture/reference now use a neutral `example-world` fixture or `world-leaders`.
- **Home cards are centered**: the grid is now a centered `flex-wrap` layout, so a row with a single card (e.g. an odd number of worlds) centers that card instead of leaving it left-aligned.

## Path-based world URLs, richer Home page, shared header/footer with the legal pages

- **Worlds now live at real paths**: `/world-leaders/` instead of `/?world=world-leaders`. `resolveWorldId` reads the first path segment (after stripping Vite's `base`), with `?world=` still honored as an override. New `worldRoutesPlugin` (`vite.config.ts`) makes this work on a static host: it emits a nested `index.html` per world folder at build time, and rewrites a `/world-leaders/` request to `index.html` in dev. `index.html` gained a `<base href="./">` tag — the nested copies get it rewritten to `../`, which fixes the built asset refs, the runtime `worlds/...` fetches, and image paths in world data all at once.
- **Home page** is now a proper landing page: a tagline, an intro paragraph explaining the project, and one card per world with an emoji icon, title, and description — clicking a card opens that world directly (the current world's card switches in place; others navigate). `WorldEntry` gained an `icon` field.
- **Shared header/footer**: the legal pages (`privacy.html`, `cookies.html`, `terms.html`) now carry the same `.site-header`/`.site-footer` markup and styling as the app, with links between Home and the three legal pages, so the whole site reads as one.

## Filter pills aligned with the top icons, place-only search, moon-phase markers, softer future dates

- **Filter pills** now sit in the same top band as the search and panel-toggle circular buttons (same `--control-btn-offset`/`--control-btn-size`, inset past them on both sides, vertically centered) instead of a separate row below.
- **`panel.searchFields`** (new, optional): which feature properties a search query matches against. Defaults to `['name', 'title']`. `moon-map-photos` sets `["title", "tags"]`, so search matches places only — not camera/user/date metadata.
- **Search result dedupe** (`dedupeSearchResults`, `search.ts`): results that read as the same entry (e.g. many photos from one place) collapse to one row, keyed by the first searchable field with a value.
- **Moon-phase markers**: new `style.imageVariant: 'phase'` renders an image marker as a bare glyph (no white disc behind it, `object-fit: contain`, drop-shadow) — for a transparent shape like a moon phase SVG, where a filled circle would hide the shape. `moon-map-photos` uses `imageField: properties.moonPhaseIcon` with this variant, so each marker shows the actual lunar phase.
- **Future dates** (past `calendar.max`) get a `calendar-grid__cell--future` class: softer color, lower opacity, italic, and `disabled` — not selectable, since no data exists beyond that point.

## Home cards open the map, deduped markers, photo galleries, settings in the panel header

- **Home view**: the "Enter map" button is gone — clicking a world card opens it. The current world's card switches to the map in place; any other card is a real navigation.
- **Marker dedupe** (`style.dedupeMarkers: true`, opt-in): point features sharing the exact same coordinate collapse to a single marker, so several moon photos from one spot don't stack. Off by default (two distinct places can legitimately share a coordinate). Used by `moon-map-photos`.
- **Sibling photo gallery**: when several features share a coordinate and day, the info panel collects their image field into one square-thumbnail gallery (with the shared lightbox's prev/next arrows), instead of showing only the clicked feature's photo. The single-image info field is skipped when the gallery already covers it.
- **Square thumbnails**: `.search-info__image` and gallery thumbs are now square (`border-radius: var(--radius-md)` / `aspect-ratio: 1`) rather than circular.
- **Settings moved into the panel header**: the settings control is now a compact icon button next to the panel title, opening its popover over the panel (anchored to the header) instead of a full-width row at the bottom of the panel content.

## UI simplification: shared Home, top filter pills, calendar-only right panel, no header

A deliberate reduction of the interface to its essentials:

- **Top header removed.** The persistent `#app-header` (world title + Home/Map/Calendar/About nav) is gone. The world's title now sits **bottom-centered** (`#world-title`, `mountWorldTitle()` in `app-chrome.ts`) as the only always-visible branding.
- **One shared Home view.** The per-world `welcome` splash (`WelcomeView.ts`) and the `about` view (`AboutView.ts`) are removed. `welcome` is now a plain **boolean** in `world.json` meaning "start on the shared Home view"; the Home view itself (`HomeView.ts`) is shared across every world and lists all worlds in the build (`src/ui/worlds.ts` is the single source of truth, also used by the Settings world switcher). The `about` manifest field is removed entirely.
- **Calendar view removed; calendar lives in the right panel.** The full-screen `CalendarView.ts` is gone. The right panel's Time section (`CalendarBar.ts`) is now a **Windows-Calendar-style drill-down**: a month grid whose header shows "September 2026" with prev/next arrows. Clicking the header zooms out to a 12-month grid (header "2026"); clicking again zooms out to a decade of years (header "2020–2029"). Picking a month zooms back in to that month; picking a year zooms in to its months. Arrows step by whatever level is showing. `renderCalendarGrid` gained an `anchorIso` option so the grid can render a browsed month distinct from the selected date.
- **Filters are top pills — but only when few.** The right-hand filters drawer (`PanelRight.ts`) is restored as the full filter UI (every dimension, every value, counts, select-all). A top-of-map pill bar (`FilterPills.ts`) is now only a _shortcut_: it renders only when the whole filter set is small (≤2 dimensions and ≤8 values total), and stays empty otherwise — so a world with many filters (e.g. demo's 31 municipios) shows no top bar at all and relies on the panel. `CategoryNav.ts` remains removed (superseded by the pills/panel).

`AppState.view` is now `'home' | 'map'` (was `'welcome' | 'map' | 'calendar' | 'about'`). `systems.time: false` still hides the Time section and the date readout.

## Persistent header nav (Home/Map/Calendar/About), About Us view, and category chip bar

The floating Map/Calendar pill (`#view-switcher`) is now a full-width, always-visible header (`#app-header`, `mountHeader()` in `app-chrome.ts`) showing the world's title plus nav links — Home (only when `welcome` is declared; routes back to the splash, which is no longer strictly one-way), Map, Calendar, and a new About link (only when a new optional `about` manifest field is declared). `about: { title, body: string[], links?: {label,url}[] }` is validated the same way `welcome` is (`app-manifest.ts`, `schemas/world.schema.json`, `json-reference.md`) and rendered by a new `AboutView.ts`, mounted the same conditional way `WelcomeView.ts` is. A shared `renderLegalFooter()` (`src/ui/panels/legal-footer.ts`) factors out the privacy/cookies/terms row previously duplicated only in `WelcomeView.ts`, now reused by `AboutView.ts` too. `systems.time: false` now only hides the header's Calendar link specifically (`[data-view="calendar"]`), not the whole header — Home/Map/About stay reachable.

New always-visible category chip bar (`CategoryNav.ts`, shown under the header on Map view) surfaces each world's icon-bearing taxonomy dimension(s) (e.g. `events-canary-islands`' "category", `moon-map-photos`' "moonPhase") as clickable chips, toggling the exact same `activeFilters` state the filters drawer (`PanelRight.ts`) already owns — a faster path onto an existing dimension, not a new filtering concept. Boundary-region dimensions (`regionRole: "boundary"`) are excluded automatically since they're never given icons.

Piloted with a real `about` block on `events-canary-islands`; the other three worlds get the header/category-nav automatically (declarative, no engine changes) but have no `about` content yet.

## World Leaders Portraits World & Custom Image Markers

Implemented the roadmap item for a **World Leaders Portraits layer** as a dedicated world package (`worlds/world-leaders/`), featuring 81 heads of state, heads of government, and reigning monarchs across 74 countries and all five inhabited continents. The roster spans the G20 and major powers (Spain, France, Germany, UK, US, Canada, Italy, Japan, India, Brazil, Mexico, Australia, South Africa, Argentina, Portugal, Chile, Poland, South Korea, Sweden, Norway, Russia, China, Indonesia, Turkey, Saudi Arabia) plus a broad spread of European, Asian, American, African, and Oceanian states (e.g. Ireland, Austria, Finland, Czechia, Hungary, Serbia, Romania, Bulgaria, Croatia, Iceland, Belarus, Netherlands, Belgium, Denmark, Switzerland, Greece, Ukraine, Israel, Jordan, Qatar, UAE, Iran, Pakistan, Vietnam, Philippines, Malaysia, Singapore, North Korea, Thailand, El Salvador, Guatemala, Cuba, Peru, Venezuela, Ecuador, Bolivia, Paraguay, Uruguay, Colombia, Morocco, Algeria, Egypt, Nigeria, Kenya, Ethiopia, Senegal, New Zealand, Fiji, Papua New Guinea). Monarchs are distinguished by a `Monarca`/`Emperador` role with a 👑 icon, alongside the existing presidential/prime-ministerial roles.

Key additions:

- **Engine image marker support**: `resolveMarkerImage()` (`src/engine/space/style.ts`) and `data-layer-renderer.ts` render circular avatar portrait markers (`.category-marker-icon__image` in `src/styles.css`) driven by `style.imageField` or icon image URLs, with country flag badges (`style.badgeField`).
- **Rich info cards**: High-resolution official portraits, leadership positions, terms in office, biographies, and Wikipedia links.
- **Dedicated build target**: `pnpm run build:world-leaders` producing an isolated production bundle.

## Paranormal Spain Nationwide Expansion

Expanded `worlds/paranormal-spain/` beyond the initial Tenerife scope into a true national map of mysteries and historical legends across Spain:

- Added 15 iconic mainland locations: Pueblo Viejo de Belchite (Zaragoza), Cortijo Jurado (Málaga), Preventorio de Aguas de Busot (Alicante), Pueblo Maldito de Ochate (Burgos), Palacio de Linares (Madrid), Hospital del Tórax (Terrassa/Barcelona), Pueblo Fantasma de La Mussara (Tarragona), Cueva de Zugarramurdi (Navarra), Las Caras de Bélmez (Jaén), Castillo y Parador de Cardona (Barcelona), Sanatorio de la Alfaguara (Granada), Sanatorio de Santo Ángel de la Guarda (Navacerrada/Madrid), Dolmen de Guadalperal (Cáceres), Monasterio del Diablo (Carmona/Sevilla), and the legendary Isla de San Borondón (Canarias).
- Added regional boundary polygons for Autonomous Communities (Madrid, Cataluña, Andalucía, Aragón, Comunidad Valenciana, Castilla y León, Navarra, Extremadura, Canarias).
- Updated map center/zoom to show Spain at large (`[40.0, -3.7]`, zoom 6).

## Canary Islands Events Archipelago Expansion

Enriched `worlds/events-canary-islands/`:

- Added flagship cultural festivals, sports, and traditional celebrations across Gran Canaria, Lanzarote, Fuerteventura, and La Palma (Carnaval de Las Palmas, Fiesta del Pino, Festival Internacional Canarias Jazz & Más, Fiestas de Los Dolores, Ironman Lanzarote, Mercadillo de Teguise, Festival de Cometas de Corralejo, Romería de la Peña, Transvulcania Ultramarathon, Festival de Senderismo de La Palma).
- Adjusted initial camera framing to encompass the full Canary archipelago (`[28.35, -15.6]`, zoom 8).

## In-App World Switcher

Added an interactive **World Switcher** dropdown directly inside the Settings popover (`SettingsControl.ts`), allowing users on desktop and mobile to seamlessly jump between all installed worlds (`demo`, `world-leaders`, `paranormal-spain`, `events-canary-islands`, `moon-map-photos`) without manually modifying URL parameters. Also updated cross-world links on all welcome splash views.

## Fix: opening filters no longer buries an open search panel on mobile

The search overlay (`panels.left`) and filters drawer (`panels.right`) are both full-screen mobile drawers with the filters drawer stacked above search in z-index; nothing previously closed one when the other opened, so opening filters while search was open visually covered it with no indication it was still open underneath. New `openPanel()` (`src/engine/state/store.ts`) enforces mutual exclusion — every call site that opens a panel (filters toggle, search open, search result selection, map marker click) now goes through it or an equivalent single-patch `store.set()`.

## Isolated per-domain world builds, plus `favicon`

`vite build --mode <world-id>` now makes that mode name double as the default world (`resolveWorldId`, `src/engine/manifests/resolve-world-id.ts` — `?world=` still overrides it) and scopes `copyWorldsDirPlugin`'s output to only that world's folder, so a domain-specific build (e.g. `npm run build:demo-only`) ships none of another world's data. Plain `npm run dev`/`npm run build` (modes `development`/`production`) are unaffected — still default to `demo` with every world present. `world.json` gains an optional `favicon` field (validated alongside the existing `strings` field in `validateAppManifest`); a new `applyBranding()` (`src/ui/branding.ts`) sets `document.title` from the manifest's existing `title` field and swaps the favicon at bootstrap, both previously unused/hardcoded.

## Full-screen Calendar view (day/week/month/year), separate from Map view

The app now has two top-level, switchable views — Map (unchanged) and a new full-screen **Calendar view** (`src/ui/panels/CalendarView.ts`), toggled by a pill-shaped Map/Calendar control (`app-chrome.ts`, always visible). Calendar view has its own day/week/month/year granularity tabs: week/month reuse the existing `CalendarGrid.ts` grid, and year is new — all 12 months (13 for a Hebrew leap year) laid out at once, every day visible with event dots, via a new engine function `buildYearMonthCells` (`src/engine/time/calendar-grid.ts`). Picking any day switches to day view and shows an agenda of that day's events (new `getFeaturesOnDate`, `src/engine/time/day-agenda.ts`) with a "View on map" button per entry that selects the feature and switches back to Map view. `#map` isn't torn down when Calendar view is showing — `MapAdapter` gained `invalidateSize()` so Leaflet recalculates its container size correctly when the user switches back.

`CalendarBar.ts`'s embedded grid (added in "Visual calendar grid in the Time editor", below) is removed — it's superseded by the new full-screen Calendar view. `CalendarBar.ts` goes back to being a compact spinner-only date editor for quick nudges while on Map view. This also removed the old 12-button year grid (`buildYearCells`, `CalendarGridMonthCell`) as dead code, since Calendar view's year layout replaced its only caller.

## `apps/` renamed to `worlds/`, `app-manifest.json` to `world.json`

Pure rename, no behavior change — `worlds/<id>/` and `worlds/<id>/world.json` replaced `apps/<id>/` and `apps/<id>/app-manifest.json`, and the world identifier became the public routing term. This was the first shipped part of the World Definition Package System described in `../feature-request-world-def.md`. Internal TypeScript naming (`AppManifest`, `validateAppManifest()`) deliberately stayed as-is — external paths and filenames only. The app-manifest schema became `schemas/world.schema.json`; old `$schema` paths must be updated.

## Generic, manifest-driven plugin activation

Replaced the hardcoded `if (appManifest.plugins?.participate) registerParticipatePlugin(...)` in `src/main.ts` with generic plugin activation. `AppManifest.plugins` is an open `Record<string, unknown>` — `validateAppManifest` checks only that it is a plain object, while each plugin validates its own config. Every `plugins/<id>/index.ts` exports a default `register(config, strings)` and calls `registerPlugin`; `src/engine/plugins/activate.ts` resolves IDs with `import.meta.glob('/plugins/*/index.ts')`. Adding a plugin requires no edits to `main.ts` or the manifest validator.

## Visual calendar grid in the Time editor

`CalendarBar.ts` originally rendered week, month, and year grids beneath a granularity selector. The pure engine module `src/engine/time/calendar-grid.ts` computes calendar-aware cells and event indicators. The current UI has since replaced that interaction with a Windows-style month → months → years drill-down in the right panel; selecting a date still sets one `selectedDate` rather than a date range.

## Calendar-aware date editing (islamic/hebrew/julian, not just gregorian)

The year/month/day fields in `CalendarBar.ts` now edit in the _display_ calendar system, not always Gregorian — with `calendarSystem` set to islamic, typing into the fields means Hijri year/month/day, not Gregorian. Two new conversion functions in `calendar-conversion.ts` make this possible:

- `calendarPartsToIso(parts, system)` — the reverse of the existing `toCalendarParts()`: given year/month/day already expressed in the target system, returns the equivalent Gregorian ISO date for storage. Throws on an impossible combination (e.g. day 30 in a 29-day Hebrew month) via Temporal's `overflow: 'reject'` (its default, `'constrain'`, would have silently snapped to a different date than what was typed).
- `daysInCalendarMonth(year, month, system)` / `monthsInCalendarYear(year, system)` — bound the day/month fields to what's actually valid: islamic/hebrew months run 29-30 days depending on the year, and a Hebrew leap year has 13 months (Adar I), not 12.

The month/year spin buttons now step via `addCalendarUnit` (system-aware) instead of raw Gregorian arithmetic; the day spinner still steps the underlying ISO date directly since a day is a day regardless of display system. `julian-calendar.ts` exports `daysInJulianMonth` (previously private) for this. Removed `parseDateInputValue` (flexible dd-mm-yyyy/2-digit-year text parsing) — dead code once the numeric year/month/day fields it served became system-aware instead of accepting a single free-text string.

Not verified in a real browser this session (Playwright's MCP browser tool is pinned to a system Chrome install that isn't present and needs admin rights to add) — covered by type-check, an expanded test suite (round-trips for all four systems, leap-month/leap-year edge cases), and a production build instead.

## Runtime map projection switching, plus `L.CRS.Simple` support

`map.crs` now accepts `"Simple"` (Leaflet's flat pixel-space CRS, for indoor floor plans or game/fictional maps) alongside `EPSG:3857`/`EPSG:4326`/custom (`src/engine/space/map-crs.ts`, `src/engine/space/leaflet/map.ts`).

The Settings popover's read-only projection text is now a real `<select>` (`SettingsControl.ts`) that switches the live map. Leaflet has no supported way to change `map.options.crs` after construction, so `MapAdapter.setCrs()` (new method, `src/engine/space/map-adapter.ts`) tears down and recreates the underlying `L.Map` instance (`leaflet-map-adapter.ts`), replaying the active base layer, every previously rendered data layer, the coordinate grid, and view-change subscriptions (scale bar) onto the new instance — callers don't have to re-render anything themselves. The view resets to the manifest's original center/zoom on switch, since a coordinate from one CRS has no meaningful equivalent in an unrelated one. A custom proj4 config from the manifest is offered as a fixed, non-editable "Custom" option (no UI here to author a new proj4 string).

## JSON Schema files for app-manifest.json and layer.json

`schemas/world.schema.json` and `schemas/layer.schema.json` mirror the field-by-field shapes in `json-reference.md` and the runtime checks in `validateAppManifest`/`validateLayerManifest`. Add the appropriate relative `$schema` path to a manifest to get editor autocomplete and inline validation.

## Deep validation for optional manifest fields

`validateAppManifest`/`validateLayerManifest` (`src/engine/manifests/`) now check the shape of optional nested fields, not just required top-level ones: `plugins.participate` (channel/target/messageTemplate), `strings` (must be a string path), and, per layer, `regionRole`, `temporal.defaultVisibility`, each `taxonomy` entry (id/label/field), and `panel` (boolean flags, `infoFields` entries). A malformed config now throws a specific error naming the bad field instead of failing silently or surfacing a confusing runtime error later.

## "Clear all filters" control

`PanelRight.ts` shows a `filter-panel__clear-all` button above the taxonomy sections whenever any dimension has an active selection; clicking resets `activeFilters` to `{}` in one step instead of unchecking each dimension's select-all individually.

## Granularity step control in the Time editor

New row above the year/month/day fields in `CalendarBar.ts`: a day/week/month/year `<select>` plus prev/next buttons that step `selectedDate` by that unit (`nextSelectedDate`, `getVisibleGranularityOptions` — pure functions that already existed with test coverage but were never wired to a control until now). Year steps by whole years (`addCalendarUnit` for non-gregorian systems, native `setUTCFullYear` for gregorian) — no intercalary-day handling, matching the "12 months, no intercalary days" scope the original roadmap item called for.

## Taxonomy value counts in filter checkboxes

`PanelRight.ts` now renders each taxonomy value's match count (`computeTaxonomyDimensions` already computed it, per `{ value, count }`) next to its checkbox label, right-aligned via `.filter-options__count`. Boundary-region layers (`regionRole: 'boundary'`, e.g. `regions.layer.json`) are excluded from filter dimensions entirely: their taxonomy values are boundary names used for spatial joins, not useful filters, and filtering by them would only affect the boundary polygons themselves.

## Wider gap between the bottom-left Layers button and the docked search/info panel

At desktop width, `.bottom-left-controls` shifting right to clear the docked search/info panel only added `--control-btn-offset` (15px), which read flush against the panel edge. It now also adds `--controls-gap`, matching the spacing already used between controls in the same row.

## Time editor, calendar system, and map settings moved into the filters panel

The filters panel (`#panel-right`) now also hosts, below the Category/Region filters:

- **Time** (`src/ui/panels/CalendarBar.ts`, mounted at `#panel-right-time`): the year/month/day date editor and a range slider on its own full-width row so it always has real drag room, even in the panel's narrow column. `AppState.calendarSystem` is the single source of truth read by `CalendarBar.ts` and `SelectionCard.ts`.
- **Settings** (`src/ui/panels/SettingsControl.ts`, mounted at `#panel-right-map-settings`): a small button that opens a popover with a live calendar-system select (gregorian/julian/islamic/hebrew, independent of the manifest's default; switching to islamic/hebrew lazy-loads `@js-temporal/polyfill` on demand via `ensureCalendarSystemLoaded()`), the map projection (originally read-only display, later made selectable — see "Runtime map projection switching" below), and a "show coordinate grid" checkbox that draws a lat/lng graticule (`src/engine/space/coordinate-grid.ts` for the pure line-generation math, `coordinate-grid-layer.ts` for the Leaflet layer — split so the math stays unit-testable without a `window` global). The calendar-system select originally lived inline in the Time section; moved into Settings since it's map/app-level config, not a per-lookup date field.

No more full-width calendar bar or separate floating buttons for either — `#calendar-bar`/`#settings-control` are gone from `.bottom-left-controls`, which now holds only the Layers button. The footer legend gained a plain-text current-date reading (`#map-date-text`) as the one always-visible date indicator now that the full editor lives inside the (closed-by-default) filters panel.

## Layers popover: Map details + Map type only, stays open with an explicit close button

`LayerControl.ts`'s popover no longer auto-closes on click-outside (it behaves like the filters panel: toggle to open, an explicit header close button to dismiss). Now that Time and Settings moved into the filters panel, it only holds Map details and Map type.

## Ruler-style scale bar; footer legend fixed and moved to the bottom-right

Removed a dead, duplicate `.map-footer-legend` CSS rule block (leftover from an earlier layout, referencing an undefined `--calendar-bar-height` variable) that was overlapping and partially obscuring the calendar bar. The live rule is now anchored bottom-right instead of spanning the full width. The scale indicator (`mountScaleIndicator` in `src/ui/app-chrome.ts`) now renders as an actual ruler — a bar with side + bottom borders (no top border), sized to a "nice" round ground distance (1/2/3/5 × 10ⁿ, same table Leaflet's own scale control uses) instead of a plain number — plus a plain-text current-date reading (`#map-date-text`), the scale, and the attribution, all on one line.

## Single-world map — no more infinitely repeating tiles

`createMap()` (`src/engine/space/map.ts`) now sets `noWrap: true` on every tile layer and, for the two built-in geographic CRSs (default EPSG:3857 and EPSG:4326 — skipped for a custom CRS, whose units aren't known here), `maxBounds`/`maxBoundsViscosity` so panning stops at the edges of a single world instead of looping into repeated copies.

## Zoom control and footer legend shift with the filters panel, same as the toggle button

`.leaflet-control-zoom` and `.map-footer-legend` previously stayed pinned to the screen edge and ended up covered by the filters panel when it opened. On desktop they now slide left in sync with the panel (same `panel-right-open` pattern the filter toggle button already used); on mobile, where the panel covers the full screen, they simply hide instead.

## Search field/button visibility bug fixed on desktop

The desktop breakpoint (`≥64rem`) was missing the CSS that hides the circular mobile search-toggle button and forces the always-visible search field to override its `hidden` state — `SearchOverlay.ts`'s code already assumed this override existed. Both the button and the field could end up showing (or the field staying hidden) depending on `panels.left`. Fixed by adding the missing rules to that breakpoint.

## Filters panel no longer dims the map

Opening the right-side filters drawer used to darken the rest of the UI via a `rgba(0,0,0,0.5)` backdrop. `.panel-overlay` now stays fully transparent (still clickable, so click-outside still closes the panel) — opening filters no longer visually competes with the map underneath.

## Demo data: Tenerife (Fasnia) content

Added two real points of interest for Fasnia, Tenerife — Volcán de Fasnia (1705 eruption, IGME geological site IC4044) and Barranco de Herques (the lost Guanche necropolis Viera y Clavijo described in 1772) — under new `desastres`/`otros_planos` categories, plus `epoca`/`descripcion` `infoFields` on the `poi` layer to show them. Added three approximate municipality boundary polygons (Fasnia, Güímar, Arico) to `regions.geojson` so the new POIs resolve a containing region via the existing spatial join.

## Lazy-loaded Temporal polyfill and proj4leaflet

`@js-temporal/polyfill` (islamic/hebrew calendar display) and `proj4leaflet` (custom `map.crs` projections) are now dynamically `import()`ed only when an app manifest actually requests them, instead of shipping in every build. `ensureCalendarSystemLoaded()` (`src/engine/time/calendar-conversion.ts`) is awaited once at bootstrap, before the first calendar render; `createMap()` (`src/engine/space/map.ts`) awaits the proj4leaflet import only inside the custom-CRS branch. For the demo app (gregorian, default EPSG:3857) this drops the main bundle from ~157KB to ~67KB gzipped, with the rest split into on-demand chunks.

## `?app=` query-param app switcher

`src/main.ts` no longer hardcodes `apps/demo/`: `resolveAppId()` reads `?app=<id>` from the URL (restricted to `[a-zA-Z0-9_-]+`, falling back to `"demo"`), so any `apps/<id>/` instance can be loaded by URL without touching engine code. Still a single-app-per-page-load static lookup, not a router — see `README.md` ("Add a new app instance").

## Map scale indicator

The footer legend (`#map-scale` in `index.html`) shows an approximate ground distance ("X m" / "X km") for an 80px reference width at the map's current center and zoom, recomputed on every `zoomend`/`moveend` (`updateScale()` in `src/main.ts`).

## Multi-calendar and multi-projection

- Display-layer support for Gregorian, Julian, Islamic, and Hebrew calendars without touching the underlying temporal storage model.
- Configurable map CRS: `EPSG:3857`, `EPSG:4326`, and custom projections via `map.crs` in the manifest.
- UI improvements to the calendar bar, base-layer selection, and place-info display, aligned with the mobile-first redesign.

## Interface redesign (mobile-first, following a visual reference)

Rebuilt following a concrete visual reference (a screenshot plus the source of an existing Astro site, including its token/layout/control CSS). Real UI architecture changes, not just styling:

- **Full-screen map**, everything else floats on top (`position: fixed`/`absolute`) instead of the previous 4-column grid.
- **Search** (`src/ui/panels/SearchOverlay.ts`, replaces the old `PanelLeft.ts`): a circular button top-left on mobile (opens a modal with a dimmed backdrop); on desktop (`≥64rem`) the search field stays always visible, docked to that corner, no button.
- **Place selection** (`src/ui/panels/SelectionCard.ts`): an independent floating card (bottom sheet on mobile, a card anchored bottom-right on desktop), visible at any time regardless of whether search is open.
- **Filters** (`PanelRight.ts`): a slide-out drawer from the right, a circular open button top-right with a dimmed backdrop; each filter dimension is now a collapsible section with a chevron; the "select all" checkbox uses real `.indeterminate` for the "some selected" state.
- **Layer selector** (`src/ui/panels/LayerControl.ts`, new): replaces Leaflet's built-in layers control — a bottom-left button showing the active base layer's name, opening a popover with base-layer radios and "map details" checkboxes (opt-in layers, see below).
- **Zoom**: still Leaflet's real control, repositioned bottom-right and above the attribution strip.
- **Icons**: a minimal set of self-authored SVGs (`src/ui/icons.ts`), no CDN or external icon font.
- Mobile-first breakpoint in `src/styles.css`.

The reference site's logo/branding (another organization's) was not copied, nor was its "Report" view (charts/CSV/PDF) — that was already ruled out as non-core at the start of this project.

## Search results respect active filters

Typing in the search box filters by text among the currently filtered-in features (respecting `activeFilters`); clicking a result closes search and shows the selection card. An empty query shows nothing, matching `searchFeatures()`'s own pure-function contract ("empty query → `[]`"). Implementing `panel.showInSearch: false` (to exclude a layer from search) fixed a latent bug along the way: regions already had that flag in the original demo data, but it was never read, so they kept showing up in search results.

## Expanded selected-place info

`layer.json` accepts `panel.infoFields: [{ field, label }]` — each app decides which extra properties to show on the selection card, without hardcoding field names (reuses `readField()` from `compute-dimensions.ts`, now exported). See `json-reference.md`.

## Base layer selector: street / satellite

`apps/demo/app-manifest.json` declares two `baseLayers` (OpenStreetMap + Esri World Imagery as satellite, free tiles). The selector actually adds/removes the corresponding tile layer via `LayerControl.ts` and syncs `store.activeBaseLayerId` directly.

## Heatmap layer

`kind: "heatmap"` has a dedicated renderer in `src/engine/space/data-layer-renderer.ts` via `leaflet.heat` (new dependency, documented in the plan). Only uses `Point` features; respects `isActiveOn` and `activeFilters`. Example: `apps/demo/layers/heatmap.layer.json`.

## Isochrones (documented pattern, no engine code)

Documented in `README.md` ("Isochrone (travel-time) layers"): precomputed isochrone polygons shipped as a normal `kind: "polygon"` layer, exactly like `regions` — no new engine code needed.

## `calendar.default` wired up

`main.ts` no longer ignores the manifest: `selectedDate` is seeded from `appManifest.calendar.default` (`"today"` → current date, or a literal ISO date). `validateAppManifest()` rejects values that aren't `"today"` or `YYYY-MM-DD`.

## Selected-place info: coordinates, link, image

`SelectionCard.ts` now automatically shows `lat, lng` (5 decimals) for any feature with `Point` geometry, no configuration needed. `panel.infoFields` also accepts an optional `type` (`"text"` by default, `"link"`, `"image"`) — as with the rest of the engine, the field name still comes from the manifest, never hardcoded. For safety, `"link"`/`"image"` only render as `<a>`/`<img>` when the value is an `http(s):`/`mailto:` URL (`isAllowedUrl()` in `src/ui/panels/info-field-format.ts`); any other scheme (e.g. a `javascript:` value injected via feature data) falls back to plain text. Example in `apps/demo/layers/poi.layer.json` (`website`/`photo` in `poi.geojson`).

## Calendar bar: granularity + slider

`CalendarBar.ts` has a granularity selector (day/week/month/year, controls the step size of the ← → buttons) and a range slider (`<input type="range">`) bounded by `calendar.min`/`calendar.max`.

## Multi-system calendar display: Gregorian, Julian, Islamic, Hebrew

`app-manifest.json` accepts an optional `calendar.system` (`"gregorian"` by default, or `"julian" | "islamic" | "hebrew"`). Storage and all temporal computation (`isActiveOn`, RRULE, `calendar.min`/`max`/`default`) stay 100% Gregorian/ISO 8601 — conversion happens only in the display layer (`src/engine/time/calendar-conversion.ts`), never toward the store. `islamic`/`hebrew` use `@js-temporal/polyfill` (new dependency); `julian` isn't in the Unicode/ICU calendar registry that Temporal/Intl use, so it was implemented by hand (Fliegel & Van Flandern's Julian day number algorithm, `src/engine/time/julian-calendar.ts`). The native date picker (`<input type="date">`) is always Gregorian — there's no custom calendar widget (see "Known v1 deviations" in `README.md`).

## Multi-projection display: EPSG:3857, EPSG:4326, custom projections

`app-manifest.json` accepts an optional `map.crs` (`"EPSG:3857"` by default — Web Mercator, same as before — or `"EPSG:4326"`, or a custom object `{ proj4def, resolutions, origin, bounds? }`). GeoJSON data stays WGS84 lon/lat always; Leaflet reprojects at render time via the active CRS, so no other engine module changes (`data-layer-renderer.ts`, `spatial-join.ts`, clustering, heatmap — all were already projection-agnostic). `"EPSG:4326"` uses Leaflet's built-in CRS, no new dependency; any other projection uses `proj4leaflet` (new dependency, `L.Proj.CRS`). `baseLayers` is still required — the app author is responsible for making sure the chosen tiles are actually served in the configured projection. See `src/engine/space/map-crs.ts` and `src/engine/space/map.ts`.

## Real polygon styling (no more unstyled default outline)

`line`/`polygon`/`boundary` layers get an actual fill + border (`resolvePolygonStyle()` in `src/engine/space/style.ts`) instead of Leaflet's raw default (a plain blue outline, no fill). Every field (`color`, `weight`, `fillColor`, `fillOpacity`) is overridable per layer via the manifest's `style`.

## Any layer can be an opt-in "map detail"

`panel.showByDefault: false` (new `layer.json` field) makes a layer hidden until the user turns it on via the layer control's "Map details" checkbox group — the same mechanism `heatmap` layers already used, now generalized to any layer (e.g. `regions`, so a boundary overlay doesn't clutter the map by default).

## Demo content and docs in English

`apps/demo/*` (place names, category values, region names, property keys like `name`/`category`/`website`/`photo`) and the project docs (`ROADMAP.md`, `CHANGELOG.md`, `json-reference.md`) are now all in English.

## Compact date-editor calendar bar

`CalendarBar.ts` redesigned to a compact spinner-style editor (weekday label, month/day/year fields each with their own tiny up/down stepper, a pencil button that reveals a manual DD-MM-YYYY text field for typing a date directly) — this engine's temporal model is date-only, so there's no hour/minute/timezone field.
