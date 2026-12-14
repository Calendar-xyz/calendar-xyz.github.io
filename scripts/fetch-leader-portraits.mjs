// Downloads each world-leaders portrait from Wikimedia and records the credit
// and licence that Commons requires. The image is resolved from the feature's
// `wikiTitle` (or its display name) through the Wikipedia pageimages API, then
// its file is looked up on Commons for the thumbnail, author and licence.
//
// - Features that already have `portrait` keep their file; the credit fields
//   are (re)filled for every feature.
// - Features with no image keep the role icon (no `portrait`).
//
// Run: node scripts/fetch-leader-portraits.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const geojsonPath = resolve(rootDir, 'worlds/world-leaders/data/leaders.geojson');
const outDir = resolve(rootDir, 'worlds/world-leaders/assets/portraits');

const WIDTH = 400;
const UA = 'universal-map-app-portrait-fetch/1.0 (https://github.com/; contact: repo maintainer)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url, { headers: { 'User-Agent': UA } });
    if (response.status === 429) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response.json();
  }
  throw new Error(`429 persisted: ${url}`);
}

const stripHtml = (value) =>
  value
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function localName(featureId, url) {
  const match = /\.([a-z0-9]+)(?:\?|$)/i.exec(new globalThis.URL(url).pathname);
  const ext = (match ? match[1] : 'jpg').toLowerCase();
  return `${featureId.replace(/^leader-/, '')}.${ext === 'jpeg' ? 'jpg' : ext}`;
}

async function pageimages(titles, lang = 'es') {
  const map = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const data = await fetchJson(
      `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1` +
        `&prop=pageimages&piprop=name|thumbnail&pithumbsize=${WIDTH}` +
        `&titles=${batch.map(encodeURIComponent).join('|')}`,
    );
    const normalized = new Map((data.query?.normalized ?? []).map((entry) => [entry.from, entry.to]));
    const redirects = new Map((data.query?.redirects ?? []).map((entry) => [entry.from, entry.to]));
    const imageByPage = new Map(
      (data.query?.pages ?? []).filter((page) => page.pageimage).map((page) => [page.title, page.pageimage]),
    );
    for (const requested of batch) {
      let title = requested;
      for (let hop = 0; hop < 3; hop++) {
        title = normalized.get(title) ?? title;
        title = redirects.get(title) ?? title;
      }
      const image = imageByPage.get(title);
      if (image) map.set(requested, image);
    }
    await sleep(500);
  }
  return map;
}

async function articleImage(title, lang) {
  const data = await fetchJson(
    `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1` +
      `&prop=images&imlimit=50&titles=${encodeURIComponent(title)}`,
  );
  const files = (data.query?.pages?.[0]?.images ?? []).map((image) => image.title.replace(/^(File|Ficheiro):/, ''));
  return (
    files.find(
      (file) =>
        /\.(jpe?g|png)$/i.test(file) &&
        !/logo|flag|icon|commons|wikidata|edit|question|ambox|symbol|vote|login/i.test(file),
    ) ?? null
  );
}

async function searchCommons(title) {
  const data = await fetchJson(
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&list=search` +
      `&srnamespace=6&srlimit=3&srsearch=${encodeURIComponent(title)}`,
  );
  for (const hit of data.query?.search ?? []) {
    const file = hit.title.replace(/^File:/, '');
    if (/\.(jpe?g|png)$/i.test(file)) return file;
  }
  return null;
}

async function imageinfo(files) {
  const map = new Map();
  for (let i = 0; i < files.length; i += 50) {
    const batch = files.slice(i, i + 50);
    const data = await fetchJson(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2` +
        `&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${WIDTH}` +
        `&titles=${batch.map((file) => encodeURIComponent(`File:${file}`)).join('|')}`,
    );
    for (const page of data.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const meta = info.extmetadata ?? {};
      map.set(page.title.replace(/^File:/, '').replace(/_/g, ' '), {
        thumb: info.thumburl,
        source: info.descriptionurl,
        credit: stripHtml(meta.Artist?.value ?? meta.Credit?.value ?? ''),
        license: stripHtml(meta.LicenseShortName?.value ?? ''),
        licenseUrl: meta.LicenseUrl?.value ?? info.descriptionurl,
      });
    }
    await sleep(500);
  }
  return map;
}

async function main() {
  const geojson = JSON.parse(await readFile(geojsonPath, 'utf8'));
  await mkdir(outDir, { recursive: true });

  const byTitle = new Map();
  for (const feature of geojson.features) {
    const title = String(feature.properties.wikiTitle ?? feature.properties.leader ?? feature.properties.name ?? '');
    if (!title) continue;
    const list = byTitle.get(title) ?? [];
    list.push(feature);
    byTitle.set(title, list);
  }

  const images = await pageimages([...byTitle.keys()], 'es');
  let missingTitles = [...byTitle.keys()].filter((title) => !images.has(title));
  for (const lang of ['en', 'pt', 'it']) {
    if (!missingTitles.length) break;
    const fallback = await pageimages(missingTitles, lang);
    for (const [title, image] of fallback) images.set(title, image);
    missingTitles = missingTitles.filter((title) => !images.has(title));
  }
  // People without a lead image: first bitmap in the article's own images.
  for (const title of [...byTitle.keys()].filter((entry) => !images.has(entry))) {
    for (const lang of ['es', 'en', 'pt', 'it']) {
      const file = await articleImage(title, lang);
      if (file) {
        images.set(title, file);
        break;
      }
      await sleep(250);
    }
  }
  // Last resort: the first bitmap result on Commons. The file page and its
  // credit are stored with the portrait, so a wrong hit is visible and easy
  // to correct.
  for (const title of [...byTitle.keys()].filter((entry) => !images.has(entry))) {
    const file = await searchCommons(title);
    if (file) images.set(title, file);
    await sleep(300);
  }
  console.log(`pageimages: ${images.size} of ${byTitle.size} titles`);

  const files = [...new Set([...images.values()])];
  const info = await imageinfo(files);
  console.log(`imageinfo: ${info.size} of ${files.length} files`);

  const failures = [];
  let downloaded = 0;
  let credited = 0;

  for (const [title, features] of byTitle) {
    const file = images.get(title);
    const meta = file ? info.get(file.replace(/_/g, ' ')) : undefined;
    if (!meta?.thumb) {
      for (const feature of features) failures.push(`${feature.id} (${title}): no image`);
      continue;
    }
    for (const feature of features) {
      const properties = feature.properties;
      if (!properties.portrait) {
        const name = localName(String(feature.id), meta.thumb);
        const response = await fetch(meta.thumb, { headers: { 'User-Agent': UA } });
        if (!response.ok) {
          failures.push(`${feature.id}: ${response.status} ${meta.thumb}`);
          continue;
        }
        await writeFile(resolve(outDir, name), Buffer.from(await response.arrayBuffer()));
        properties.portrait = `worlds/world-leaders/assets/portraits/${name}`;
        downloaded++;
        await sleep(350);
      }
      properties.portraitCredit = [meta.credit, meta.license].filter(Boolean).join(' · ');
      properties.portraitLicense = meta.license;
      properties.portraitLicenseUrl = meta.licenseUrl;
      properties.portraitSource = meta.source;
      credited++;
    }
  }

  await writeFile(geojsonPath, `${JSON.stringify(geojson, null, 2)}\n`);
  console.log(`Wrote ${geojsonPath}`);
  console.log(`portraits downloaded: ${downloaded} | credited: ${credited} | failures: ${failures.length}`);
  for (const failure of failures.slice(0, 30)) console.warn(`  - ${failure}`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
