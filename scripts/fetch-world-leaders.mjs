// Generates the world-leaders dataset for every country of the current
// leaders roster, filling in the offices the hand-curated data does not have.
//
// Sources: es.wikipedia roster (who holds each office and its role), the
// Wikipedia pageprops API (QIDs, following redirects), Wikidata (office start,
// capital coordinates, ISO, continent, English labels) and, only for people
// whose Wikidata statements have no start date, their article intro.
//
// Curated history is never replaced: if a country already has an open mandate
// for the same office group, the roster row is skipped.
//
// Usage:
//   node scripts/fetch-world-leaders.mjs --dry
//   node scripts/fetch-world-leaders.mjs --write
//   node scripts/fetch-world-leaders.mjs --html <saved-page.html>   (offline roster)
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const UA = 'universal-map-app-leaders-fetch/1.0 (https://github.com/; one-time data authoring)';
const ROOT = process.env.LEADERS_ROOT
  ? resolve(process.env.LEADERS_ROOT)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GEOJSON = resolve(ROOT, 'worlds/world-leaders/data/leaders.geojson');
const EN = resolve(ROOT, 'worlds/world-leaders/data/leaders.en.json');
const ROSTER_PAGE = 'Anexo:Jefes de Estado y de Gobierno actuales';
const ROSTER_URL = `https://es.wikipedia.org/wiki/${encodeURI(ROSTER_PAGE.replace(/ /g, '_'))}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const args = process.argv.slice(2);
const write = args.includes('--write');
const check = args.includes('--check');
const htmlPath = args.includes('--html') ? args[args.indexOf('--html') + 1] : null;

const strip = (s) =>
  s
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const ROLE_RE =
  /^(presidente|presidenta|primer|primera|canciller|rey|reina|monarca|jefe|jefa|copríncipe|coprincesa|sultán|sultana|emir|líder|taoiseach|gran|príncipe|princesa|ministro|ministra|consejo|presidencia|alto representante|jeque|jequesa|emperador|emperatriz|copresidente|copresidenta|papa|gobernador|gobernadora|capitanes|capitán|premier|o le ao|príncipe|princesa|gran duque|duque|archiduque)/i;

const COUNTRY_ALIASES = new Map([
  ['eau', 'emiratos arabes unidos'],
  ['arabia saudita', 'arabia saudi'],
]);

// Names differ between the roster and the data ("Abdelfatah el-Sisi" vs
// "Abdel Fattah el-Sisi", "Abdullah II" vs "Abdalá II"). For the staleness
// check, two names refer to the same person when their first significant
// token shares at least three letters: enough to spot a real change without
// flagging transliterations.
const nameKey = (value) =>
  norm(value)
    .replace(/\b(de|del|la|el|al|bin|ben|y|e|da|do|dos|das|jr)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const samePersonName = (a, b) => {
  const first = (value) => nameKey(value).split(' ').find(Boolean) ?? '';
  const [fa, fb] = [first(a), first(b)];
  return Boolean(fa && fb) && (fa === fb || fa.slice(0, 3) === fb.slice(0, 3));
};
// Parallel or alternative governments on the page, not states.
const EXCLUDED_COUNTRIES = new Set([
  'consejo politico supremo',
  'gobierno de unidad nacional de birmania',
  'gobierno de estabilidad nacional',
  'gobierno de paz y unidad',
  'consejo de coordinacion',
  'soberana orden militar de malta',
]);
const START_OVERRIDES = new Map([
  ['chad|allamaye halina', '2024-05-23'],
  ['vanuatu|jotham napat', '2025-02-11'],
  ['senegal|ousmane sonko', '2024-04-02'],
  ['mozambique|maria benvinda levy', '2025-01-15'],
  ['brunei|hassanal bolkiah', '1967-10-05'],
]);
// The roster page lags behind for some offices; these article infoboxes
// (`titular` and `inicio`) replace the roster's holder for that office.
const OFFICE_ARTICLE_OVERRIDES = new Map([['serbia|presidencia', 'Presidente de Serbia']]);

async function articleOfficeHolder(page) {
  const wikitext = (
    await fetchJson(
      `https://es.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=wikitext&page=${encodeURIComponent(page)}`,
    )
  ).parse.wikitext;
  const titular = /^\|\s*titular\s*=\s*(.+)$/m.exec(wikitext)?.[1] ?? '';
  const link = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/.exec(titular);
  if (!link) return null;
  const inicio = /^\|\s*inicio\s*=\s*(.+)$/m.exec(wikitext)?.[1] ?? '';
  const fecha = /\{\{Fecha\|(\d{1,2})\|(\d{1,2})\|(\d{4})\}\}/i.exec(inicio);
  const start = fecha ? `${fecha[3]}-${fecha[2].padStart(2, '0')}-${fecha[1].padStart(2, '0')}` : null;
  return {
    role: /interin/i.test(titular) ? 'Presidente interino' : 'Presidente',
    person: (link[2] ?? link[1]).trim(),
    article: link[1].trim().replace(/ /g, '_'),
    redlink: false,
    start,
  };
}

async function fetchJson(url) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': UA } });
    if (response.status === 429) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response.json();
  }
  throw new Error(`429 persisted: ${url}`);
}

async function sparql(query) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/sparql-results+json',
      },
      body: new globalThis.URLSearchParams({ query, format: 'json' }).toString(),
    });
    if (response.status === 429 || response.status >= 500) {
      await sleep(4000 * (attempt + 1));
      continue;
    }
    if (!response.ok) throw new Error(`SPARQL ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return (await response.json()).results.bindings;
  }
  throw new Error('SPARQL rate limit persisted');
}

function links(html) {
  return [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map((m) => {
      let href = m[1].replace(/^https?:\/\/[^/]+/, '');
      let redlink = false;
      if (href.startsWith('/w/index.php')) {
        const title = /[?&]title=([^&]+)/.exec(href);
        href = title ? `/wiki/${title[1]}` : '';
        redlink = true;
      }
      const article = decodeURIComponent(href.replace(/^\/wiki\//, '').replace(/ /g, '_'));
      return { article, redlink, html: m[0], text: strip(m[2]) };
    })
    .filter((l) => l.article && !/^(Archivo|File|Categoría|Category):/.test(l.article));
}

function office(cellHtml) {
  if (!cellHtml) return null;
  const all = links(cellHtml);
  if (!all.length) return null;
  const index = all.findIndex(
    (l) => !l.article.startsWith('Anexo:') && !ROLE_RE.test(l.text) && !ROLE_RE.test(l.article.replace(/_/g, ' ')),
  );
  if (index === -1) return null;
  const person = all[index];
  const role = strip(cellHtml.slice(0, cellHtml.indexOf(person.html)))
    .replace(/\([^)]*$/, '')
    .trim();
  return { role, person: person.text, article: person.article, redlink: person.redlink };
}

const isMonarchy = (role) =>
  /^(rey|reina|emperador|emperatriz|monarca|sultán|sultana|emir|príncipe|princesa|copríncipe|coprincesa|gran duque)/i.test(
    role,
  );

const ROLE_EN = [
  [/presidente del (gobierno|consejo)/i, 'Prime Minister'],
  [/^presidente/i, 'President'],
  [/^presidenta/i, 'President'],
  [/^primer ministro|^primera ministra/i, 'Prime Minister'],
  [/^canciller/i, 'Chancellor'],
  [/^rey|^reina|^monarca/i, 'Monarch'],
  [/^copríncipe|^coprincesa/i, 'Co-Prince'],
  [/^sultán|^sultana/i, 'Sultan'],
  [/^emir/i, 'Emir'],
  [/^líder supremo/i, 'Supreme Leader'],
  [/^taoiseach/i, 'Taoiseach'],
  [/^jefe de estado/i, 'Head of State'],
  [/^jefe de gobierno/i, 'Head of Government'],
  [/^alto representante/i, 'High Representative'],
];
const roleEn = (role) => (ROLE_EN.find(([re]) => re.test(role)) ?? [null, role])[1];

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MONTH_NUMBER_ES = Object.fromEntries(MONTHS_ES.map((name, index) => [name, index + 1]));
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const CONTINENTS = [
  [/europa/i, 'Europa', 'Europe'],
  [/am[ée]rica/i, 'América', 'Americas'],
  [/asia/i, 'Asia', 'Asia'],
  [/[áa]frica/i, 'África', 'Africa'],
  [/ocean[íi]a/i, 'Oceanía', 'Oceania'],
];
const isoFlag = (iso) =>
  iso && iso.length === 2
    ? String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '';

function parseStart(text, months) {
  const dates = [];
  const source = text ?? '';
  // The latest "desde ..." in the intro is the safest guess: earlier ones often
  // describe previous jobs ("líder de la oposición desde 2001, primer ministro
  // desde 2025").
  for (const m of source.matchAll(/desde (?:el )?(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/gi)) {
    if (months[norm(m[2])])
      dates.push(`${m[3]}-${String(months[norm(m[2])]).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  for (const m of source.matchAll(/desde (?:el )?([a-záéíóú]+) de (\d{4})/gi)) {
    if (months[norm(m[1])]) dates.push(`${m[2]}-${String(months[norm(m[1])]).padStart(2, '0')}-01`);
  }
  for (const m of source.matchAll(/desde (?:el )?(\d{4})/gi)) dates.push(`${m[1]}-01-01`);
  return dates.sort().at(-1) ?? null;
}

async function resolveQids(titles) {
  const unique = [...new Set(titles.filter(Boolean).map((t) => t.replace(/_/g, ' ')))];
  const map = new Map();
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const url =
      'https://es.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1' +
      '&prop=pageprops&ppprop=wikibase_item' +
      `&titles=${batch.map(encodeURIComponent).join('|')}`;
    const data = await fetchJson(url);
    const redirects = new Map((data.query.redirects ?? []).map((r) => [norm(r.from), r.to]));
    const qidByTitle = new Map((data.query.pages ?? []).map((p) => [norm(p.title), p.pageprops?.wikibase_item]));
    for (const title of batch) {
      let current = title;
      for (let hop = 0; hop < 3; hop++) {
        const next = redirects.get(norm(current));
        if (!next) break;
        current = next;
      }
      const qid = qidByTitle.get(norm(current));
      if (qid) map.set(norm(title), qid);
    }
    await sleep(400);
  }
  return map;
}

async function positionsFor(qids) {
  const positions = new Map();
  const HEAD_RE =
    /presidente|presidenta|primer ministro|primera ministra|canciller|rey|reina|monarca|sult[aá]n|emir|jefe de estado|jefe de gobierno|taoiseach|copr[ií]ncipe|l[ií]der supremo|pr[ií]ncipe|princesa|gran duque|duque|papa|prime minister|president|monarch|king|queen|chancellor|prince|sultan|emir|head of state|head of government|supreme leader/i;
  for (let i = 0; i < qids.length; i += 30) {
    const values = qids
      .slice(i, i + 30)
      .map((qid) => `wd:${qid}`)
      .join(' ');
    const rows = await sparql(`SELECT ?p ?pos ?posLabel ?start ?c ?cLabel WHERE {
      VALUES ?p { ${values} }
      ?p p:P39 ?st . ?st ps:P39 ?pos .
      FILTER NOT EXISTS { ?st pq:P582 ?end }
      OPTIONAL { ?st pq:P580 ?start }
      OPTIONAL { ?pos wdt:P1001 ?c }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
    }`);
    for (const row of rows) {
      const label = row.posLabel?.value ?? '';
      if (!HEAD_RE.test(label)) continue;
      const person = row.p.value.split('/').pop();
      if (!positions.has(person)) positions.set(person, []);
      positions.get(person).push({
        label,
        start: row.start?.value?.slice(0, 10) ?? null,
        country: row.c?.value.split('/').pop() ?? null,
      });
    }
    await sleep(700);
  }
  return positions;
}

async function countryInfo(qids) {
  const info = new Map();
  for (let i = 0; i < qids.length; i += 40) {
    const values = qids
      .slice(i, i + 40)
      .map((qid) => `wd:${qid}`)
      .join(' ');
    const rows = await sparql(`SELECT ?c ?coord ?iso ?contEs ?contEn ?en WHERE {
      VALUES ?c { ${values} }
      OPTIONAL { ?c wdt:P36 ?cap . ?cap wdt:P625 ?capCoord }
      OPTIONAL { ?c wdt:P625 ?countryCoord }
      OPTIONAL { ?c wdt:P297 ?iso }
      OPTIONAL { ?c wdt:P30 ?cont . ?cont rdfs:label ?contEs FILTER(lang(?contEs)="es") }
      OPTIONAL { ?c wdt:P30 ?cont . ?cont rdfs:label ?contEn FILTER(lang(?contEn)="en") }
      OPTIONAL { ?c rdfs:label ?en FILTER(lang(?en)="en") }
      BIND(COALESCE(?capCoord, ?countryCoord) AS ?coord)
    }`);
    for (const row of rows) {
      const qid = row.c.value.split('/').pop();
      if (!info.has(qid))
        info.set(qid, { coord: null, iso: null, continent: null, continentEn: null, countryEn: null });
      const entry = info.get(qid);
      if (!entry.coord && row.coord) {
        const match = /Point\(([-\d.]+) ([-\d.]+)\)/i.exec(row.coord.value);
        if (match) entry.coord = [Number(match[1]), Number(match[2])];
      }
      if (!entry.iso && row.iso) entry.iso = row.iso.value;
      if (!entry.continent && row.contEs) {
        const match = CONTINENTS.find(([re]) => re.test(row.contEs.value));
        if (match) {
          entry.continent = match[1];
          entry.continentEn = match[2];
        }
      }
      if (!entry.countryEn && row.en) entry.countryEn = row.en.value;
    }
    await sleep(800);
  }
  return info;
}

async function countryStatements(qids) {
  const map = new Map();
  for (let i = 0; i < qids.length; i += 40) {
    const values = qids
      .slice(i, i + 40)
      .map((qid) => `wd:${qid}`)
      .join(' ');
    const rows = await sparql(`SELECT ?c ?prop ?p ?start WHERE {
      VALUES ?c { ${values} }
      { ?c p:P35 ?st . ?st ps:P35 ?p . BIND(wd:P35 AS ?prop) }
      UNION
      { ?c p:P6 ?st . ?st ps:P6 ?p . BIND(wd:P6 AS ?prop) }
      FILTER NOT EXISTS { ?st pq:P582 ?end }
      OPTIONAL { ?st pq:P580 ?start }
    }`);
    for (const row of rows) {
      const country = row.c.value.split('/').pop();
      if (!map.has(country)) map.set(country, []);
      map.get(country).push({
        prop: row.prop.value.split('/').pop(),
        person: row.p.value.split('/').pop(),
        start: row.start?.value?.slice(0, 10) ?? null,
      });
    }
    await sleep(800);
  }
  return map;
}

async function partiesFor(qids) {
  const candidates = new Map();
  for (let i = 0; i < qids.length; i += 60) {
    const values = qids
      .slice(i, i + 60)
      .map((qid) => `wd:${qid}`)
      .join(' ');
    const rows = await sparql(`SELECT ?p ?partyLabel ?start ?end WHERE {
      VALUES ?p { ${values} }
      ?p p:P102 ?st . ?st ps:P102 ?party .
      OPTIONAL { ?st pq:P580 ?start }
      OPTIONAL { ?st pq:P582 ?end }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
    }`);
    for (const row of rows) {
      const person = row.p.value.split('/').pop();
      if (!row.partyLabel?.value) continue;
      if (!candidates.has(person)) candidates.set(person, []);
      candidates.get(person).push({
        label: row.partyLabel.value,
        start: row.start?.value?.slice(0, 10) ?? '',
        end: row.end?.value?.slice(0, 10) ?? null,
      });
    }
    await sleep(700);
  }
  // Only a current membership is trustworthy: no end date, latest start first.
  const map = new Map();
  for (const [person, list] of candidates) {
    const current = list.filter((party) => !party.end).sort((a, b) => (a.start < b.start ? 1 : -1));
    if (current.length) map.set(person, current[0].label);
  }
  return map;
}

async function main() {
  const html = htmlPath
    ? await readFile(htmlPath, 'utf8')
    : (
        await fetchJson(
          `https://es.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&page=${encodeURIComponent(ROSTER_PAGE)}`,
        )
      ).parse.text;

  const rows = [];
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/g;
  let m;
  while ((m = trRe.exec(html))) {
    const cells = [];
    const tdRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g;
    let c;
    while ((c = tdRe.exec(m[1]))) cells.push(c[1]);
    if (cells.length < 3) continue;
    const countryLinks = links(cells[0]);
    if (!countryLinks.length) continue;
    const state = office(cells[2]);
    const gov = cells[3] ? office(cells[3]) : null;
    if (!state && !gov) continue;
    rows.push({ country: countryLinks[0].text, countryArticle: countryLinks[0].article, state, gov });
  }

  for (const row of rows) {
    const countryKey = COUNTRY_ALIASES.get(norm(row.country)) ?? norm(row.country);
    const page = OFFICE_ARTICLE_OVERRIDES.get(`${countryKey}|presidencia`);
    if (!page) continue;
    const holder = await articleOfficeHolder(page);
    if (!holder) continue;
    row.state = { role: holder.role, person: holder.person, article: holder.article, redlink: false };
    if (holder.start) START_OVERRIDES.set(`${countryKey}|${norm(holder.person)}`, holder.start);
  }

  const countryQids = await resolveQids(rows.map((r) => r.countryArticle));
  const personQids = await resolveQids(rows.flatMap((r) => [r.state?.article, r.gov?.article]));
  const personQidFor = (article) => (article ? personQids.get(norm(article.replace(/_/g, ' '))) : undefined);

  const uniquePersonQids = [
    ...new Set(rows.flatMap((r) => [personQidFor(r.state?.article), personQidFor(r.gov?.article)]).filter(Boolean)),
  ];
  const positions = await positionsFor(uniquePersonQids);

  const cQids = [
    ...new Set(rows.map((r) => countryQids.get(norm(r.countryArticle.replace(/_/g, ' ')))).filter(Boolean)),
  ];
  const info = await countryInfo(cQids);
  const statements = await countryStatements(cQids);
  const parties = await partiesFor(uniquePersonQids);

  const geo = JSON.parse(await readFile(GEOJSON, 'utf8'));
  const en = JSON.parse(await readFile(EN, 'utf8'));

  const openGroups = new Set();
  const openByGroup = new Map();
  const existingCountryLabel = new Map();
  const coordsByCountry = new Map();
  const continentByCountry = new Map();
  const enCountryByCountry = new Map();
  for (const feature of geo.features) {
    const key = norm(feature.properties.country);
    existingCountryLabel.set(key, feature.properties.country);
    if (feature.properties.temporal?.range && !feature.properties.temporal.range.to) {
      const groupKey = `${key}|${feature.properties.roleGroup}`;
      openGroups.add(groupKey);
      openByGroup.set(groupKey, feature);
    }
    if (!coordsByCountry.has(key) && feature.geometry?.type === 'Point')
      coordsByCountry.set(key, feature.geometry.coordinates);
    if (!continentByCountry.has(key) && feature.properties.continent)
      continentByCountry.set(key, feature.properties.continent);
    if (!enCountryByCountry.has(key) && en[feature.id]?.country) enCountryByCountry.set(key, en[feature.id].country);
  }

  const added = [];
  const pending = [];
  const skipped = [];
  const changes = [];
  const notes = [];
  // Several people hold the same role at once: there is no single leader to
  // compare against the roster.
  const COLLECTIVE_KEYS = new Set(['bosnia y herzegovina', 'san marino', 'andorra']);
  // Known source conflicts, reported but not counted as failures. None today:
  // Serbia's roster row is replaced from its presidency article (see
  // OFFICE_ARTICLE_OVERRIDES) and Iran's head of state is the Supreme Leader in
  // both the roster and the data.
  const KNOWN_CONFLICTS = new Set();
  const seenGroups = new Set();
  for (const row of rows) {
    const rawKey = norm(row.country);
    const countryKey = COUNTRY_ALIASES.get(rawKey) ?? rawKey;
    if (EXCLUDED_COUNTRIES.has(countryKey)) continue;
    const countryQid = countryQids.get(norm(row.countryArticle.replace(/_/g, ' ')));
    const country = existingCountryLabel.get(countryKey) ?? row.country;
    const existingCoords = coordsByCountry.get(countryKey);
    const cInfo = countryQid ? info.get(countryQid) : null;

    for (const [officeRow, group, prop] of [
      [row.state, isMonarchy(row.state?.role ?? '') ? 'Monarquía' : 'Presidencia', 'P35'],
      [row.gov, 'Jefatura de Gobierno', 'P6'],
    ]) {
      if (!officeRow) continue;
      const groupKey = `${countryKey}|${group}`;
      seenGroups.add(groupKey);
      const personQid = personQidFor(officeRow.article);
      const candidates = personQid ? (positions.get(personQid) ?? []) : [];
      const forCountry = candidates.filter((p) => p.country === countryQid);
      const withStart = (forCountry.length ? forCountry : candidates).filter((p) => p.start);
      const best = withStart.sort((a, b) => (a.start < b.start ? 1 : -1))[0];
      let start = START_OVERRIDES.get(`${countryKey}|${norm(officeRow.person)}`) ?? best?.start ?? null;
      if (!start && countryQid) {
        const countryRows = statements.get(countryQid) ?? [];
        start = countryRows.find((s) => s.prop === prop && s.person === personQid && s.start)?.start ?? null;
      }
      const coords = existingCoords ?? cInfo?.coord;
      const base = {
        row,
        officeRow,
        group,
        country,
        countryKey,
        countryQid,
        personQid,
        cInfo,
        coords,
        start,
        prop,
      };
      if (openGroups.has(groupKey)) {
        skipped.push(`${country} / ${group}`);
        if (check) {
          if (COLLECTIVE_KEYS.has(countryKey)) {
            // Collective office: no single leader to compare.
          } else if (KNOWN_CONFLICTS.has(groupKey.toLowerCase())) {
            notes.push(
              `${country} / ${group}: ${openByGroup.get(groupKey)?.properties.leader} -> ${officeRow.person} (known source conflict)`,
            );
          } else {
            const existing = openByGroup.get(groupKey);
            if (!samePersonName(existing.properties.leader, officeRow.person)) {
              changes.push(`${country} / ${group}: ${existing.properties.leader} -> ${officeRow.person}`);
            } else if (
              start &&
              existing.properties.source === ROSTER_URL &&
              start !== existing.properties.inOfficeSince
            ) {
              changes.push(
                `${country} / ${group}: ${officeRow.person} start ${existing.properties.inOfficeSince} -> ${start}`,
              );
            }
          }
        }
        continue;
      }
      if (!coords) {
        pending.push({ ...base, reason: 'no coordinates' });
        continue;
      }
      if (!start) {
        pending.push({ ...base, reason: 'no start' });
        continue;
      }
      // A January 1 start usually means the statement only carries a year;
      // try the article intro for a day-precision date before accepting it.
      if (start.endsWith('-01-01') && !officeRow.redlink) {
        pending.push({ ...base, reason: 'year precision' });
        continue;
      }
      addRow(base);
    }
  }

  // Collective offices the roster cannot express (one person per cell) and, for
  // Bosnia, does not list: their own articles are the source.
  const COLLECTIVE = [
    {
      country: 'Bosnia y Herzegovina',
      countryEn: 'Bosnia and Herzegovina',
      iso: 'ba',
      flag: '🇧🇦',
      coords: [18.4131, 43.8563],
      group: 'Presidencia',
      groupEn: 'Presidency',
      role: 'Presidencia tripartita',
      roleEn: 'Tripartite Presidency',
      person: 'Željka Cvijanović',
      from: '2022-11-16',
      source: 'https://es.wikipedia.org/wiki/Presidencia_de_Bosnia_y_Herzegovina',
      bio: 'Es miembro de la Presidencia tripartita de Bosnia y Herzegovina desde noviembre de 2022.',
      bioEn: 'Member of the tripartite Presidency of Bosnia and Herzegovina since November 2022.',
    },
    {
      country: 'Bosnia y Herzegovina',
      countryEn: 'Bosnia and Herzegovina',
      iso: 'ba',
      flag: '🇧🇦',
      coords: [18.4131, 43.8563],
      group: 'Presidencia',
      groupEn: 'Presidency',
      role: 'Presidencia tripartita',
      roleEn: 'Tripartite Presidency',
      person: 'Denis Bećirović',
      from: '2022-11-16',
      source: 'https://es.wikipedia.org/wiki/Presidencia_de_Bosnia_y_Herzegovina',
      bio: 'Es miembro de la Presidencia tripartita de Bosnia y Herzegovina desde noviembre de 2022.',
      bioEn: 'Member of the tripartite Presidency of Bosnia and Herzegovina since November 2022.',
    },
    {
      country: 'Bosnia y Herzegovina',
      countryEn: 'Bosnia and Herzegovina',
      iso: 'ba',
      flag: '🇧🇦',
      coords: [18.4131, 43.8563],
      group: 'Presidencia',
      groupEn: 'Presidency',
      role: 'Presidencia tripartita',
      roleEn: 'Tripartite Presidency',
      person: 'Željko Komšić',
      from: '2022-11-16',
      source: 'https://es.wikipedia.org/wiki/Presidencia_de_Bosnia_y_Herzegovina',
      bio: 'Es miembro de la Presidencia tripartita de Bosnia y Herzegovina desde noviembre de 2022.',
      bioEn: 'Member of the tripartite Presidency of Bosnia and Herzegovina since November 2022.',
    },
    {
      country: 'San Marino',
      countryEn: 'San Marino',
      iso: 'sm',
      flag: '🇸🇲',
      coords: [12.4578, 43.9424],
      group: 'Presidencia',
      groupEn: 'Presidency',
      role: 'Capitán regente',
      roleEn: 'Captain Regent',
      person: 'Gerardo Giovagnoli',
      from: '2026-10-01',
      source: 'https://es.wikipedia.org/wiki/Capitanes_Regentes_de_San_Marino',
      bio: 'Es capitán regente de San Marino desde octubre de 2026.',
      bioEn: 'Captain Regent of San Marino since October 2026.',
    },
    {
      country: 'San Marino',
      countryEn: 'San Marino',
      iso: 'sm',
      flag: '🇸🇲',
      coords: [12.4578, 43.9424],
      group: 'Presidencia',
      groupEn: 'Presidency',
      role: 'Capitán regente',
      roleEn: 'Captain Regent',
      person: 'William Casali',
      from: '2026-10-01',
      source: 'https://es.wikipedia.org/wiki/Capitanes_Regentes_de_San_Marino',
      bio: 'Es capitán regente de San Marino desde octubre de 2026.',
      bioEn: 'Captain Regent of San Marino since October 2026.',
    },
    {
      country: 'Andorra',
      countryEn: 'Andorra',
      iso: 'ad',
      flag: '🇦🇩',
      coords: [1.5218, 42.5063],
      group: 'Monarquía',
      groupEn: 'Monarchy',
      role: 'Copríncipe',
      roleEn: 'Co-Prince',
      person: 'Emmanuel Macron',
      from: '2017-05-14',
      source: 'https://es.wikipedia.org/wiki/Copríncipes_de_Andorra',
      bio: 'Es copríncipe de Andorra desde mayo de 2017, como presidente de Francia.',
      bioEn: 'Co-Prince of Andorra since May 2017, as President of France.',
    },
  ];
  for (const office of COLLECTIVE) {
    const groupKey = `${norm(office.country)}|${office.group}`;
    seenGroups.add(groupKey);
    const exists = geo.features.some(
      (feature) =>
        norm(feature.properties.country) === norm(office.country) &&
        norm(feature.properties.leader) === norm(office.person),
    );
    if (exists) continue;
    if (check) {
      changes.push(`missing collective office ${office.country} / ${office.person}`);
      continue;
    }
    const id = `leader-${office.iso}-${norm(office.person).replace(/\s+/g, '-')}`;
    geo.features.push({
      type: 'Feature',
      id,
      properties: {
        name: office.person,
        leader: office.person,
        country: office.country,
        role: office.role,
        roleGroup: office.group,
        continent: 'Europa',
        flag: office.flag,
        inOfficeSince: office.from,
        temporal: { range: { from: office.from } },
        bio: office.bio,
        wikiUrl: `https://es.wikipedia.org/wiki/${encodeURI(office.person.replace(/ /g, '_'))}`,
        wikiTitle: office.person,
        source: office.source,
      },
      geometry: { type: 'Point', coordinates: office.coords },
    });
    en[id] = {
      role: office.roleEn,
      roleGroup: office.groupEn,
      country: office.countryEn,
      continent: 'Europe',
      bio: office.bioEn,
    };
    added.push(`${office.country} / ${office.group} / ${office.person} (${office.from})`);
    openGroups.add(groupKey);
  }

  if (check) {
    for (const [groupKey, feature] of openByGroup) {
      if (!seenGroups.has(groupKey)) {
        changes.push(
          `no roster office for ${feature.properties.country} / ${feature.properties.roleGroup} (${feature.properties.leader})`,
        );
      }
    }
    console.log(changes.length ? `check: ${changes.length} difference(s)` : 'check: up to date');
    for (const change of changes) console.log('  !', change);
    for (const note of notes) console.log('  ~', note);
    process.exitCode = changes.length ? 1 : 0;
    return;
  }

  function addRow(base) {
    const { officeRow, group, country, countryKey, cInfo, coords, start } = base;
    const duplicate = geo.features.some(
      (feature) =>
        norm(feature.properties.country) === countryKey && norm(feature.properties.leader) === norm(officeRow.person),
    );
    if (duplicate) return;
    const continent = continentByCountry.get(countryKey) ?? cInfo?.continent ?? 'Europa';
    const continentEn = CONTINENTS.find(([, es]) => es === continent)?.[2] ?? 'Europe';
    const countryEn = enCountryByCountry.get(countryKey) ?? cInfo?.countryEn ?? country;
    const role = officeRow.role.charAt(0).toUpperCase() + officeRow.role.slice(1);
    const monthEs = MONTHS_ES[Number(start.slice(5, 7)) - 1];
    const year = start.slice(0, 4);
    const monthEn = MONTHS_EN[Number(start.slice(5, 7)) - 1];
    const iso = cInfo?.iso ?? countryKey.replace(/\s+/g, '').slice(0, 2);
    const id = `leader-${iso.toLowerCase()}-${norm(officeRow.person).replace(/\s+/g, '-')}`;
    geo.features.push({
      type: 'Feature',
      id,
      properties: {
        name: officeRow.person,
        leader: officeRow.person,
        country,
        role,
        roleGroup: group,
        continent,
        flag: isoFlag(cInfo?.iso),
        inOfficeSince: start,
        temporal: { range: { from: start } },
        bio: `Es ${role.charAt(0).toLowerCase()}${role.slice(1)} de ${country} desde ${monthEs} de ${year}.`,
        wikiUrl: `https://es.wikipedia.org/wiki/${encodeURI(officeRow.article.replace(/ /g, '_'))}`,
        wikiTitle: officeRow.article.replace(/_/g, ' '),
        ...(base.personQid ? { wikidata: base.personQid } : {}),
        ...(parties.get(base.personQid) ? { party: parties.get(base.personQid) } : {}),
        source: `https://es.wikipedia.org/wiki/${encodeURI(ROSTER_PAGE.replace(/ /g, '_'))}`,
      },
      geometry: { type: 'Point', coordinates: coords },
    });
    en[id] = {
      role: roleEn(role),
      roleGroup: group === 'Monarquía' ? 'Monarchy' : group === 'Presidencia' ? 'Presidency' : 'Head of Government',
      country: countryEn,
      continent: continentEn,
      bio: `${roleEn(role)} of ${countryEn} since ${monthEn} ${year}.`,
    };
    openGroups.add(`${countryKey}|${group}`);
    added.push(`${country} / ${group} / ${officeRow.person} (${start})`);
  }

  // Last resort for people with no dated statement (or only a year): the
  // article intro.
  const needDate = pending.filter(
    (item) => (item.reason === 'no start' || item.reason === 'year precision') && !item.officeRow.redlink,
  );
  const titles = [...new Set(needDate.map((item) => item.officeRow.article.replace(/_/g, ' ')))];
  const extracts = new Map();
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const data = await fetchJson(
      `https://es.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=extracts&exintro=1&explaintext=1&titles=${batch.map(encodeURIComponent).join('|')}`,
    );
    for (const page of data.query.pages ?? []) if (page.extract) extracts.set(norm(page.title), page.extract);
    await sleep(900);
  }

  const unresolved = [];
  for (const item of pending) {
    if (item.reason === 'no coordinates') {
      unresolved.push(`${item.country} / ${item.officeRow.person}: no coordinates`);
      continue;
    }
    const text = extracts.get(norm(item.officeRow.article.replace(/_/g, ' '))) ?? '';
    const parsed = parseStart(text, MONTH_NUMBER_ES);
    const start = parsed ?? item.start ?? null;
    if (start) addRow({ ...item, start });
    else unresolved.push(`${item.country} / ${item.officeRow.person} (${item.officeRow.article}): no start`);
  }

  console.log(
    `rows ${rows.length} | added ${added.length} | skipped ${skipped.length} | unresolved ${unresolved.length}`,
  );
  for (const line of added.slice(0, 10)) console.log('  +', line);
  for (const line of unresolved) console.log('  ?', line);

  if (write) {
    await writeFile(GEOJSON, `${JSON.stringify(geo, null, 2)}\n`);
    await writeFile(EN, `${JSON.stringify(en, null, 2)}\n`);
    console.log(`Wrote ${GEOJSON} (${geo.features.length} features, ${Object.keys(en).length} English entries)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
