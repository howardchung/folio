#!/usr/bin/env node
/**
 * Automated staggered author release fetcher executed by GitHub Actions
 * (.github/workflows/fetch-new-releases.yml).
 *
 * Reads:  data/folio-state.json (followedAuthors where isFollowing !== false)
 *         public/data/releases.json (existing feed + per-author last-checked timestamps)
 * Writes: public/data/releases.json (merged incremental release feed)
 *
 * Each hourly run checks 1 of 24 staggered batches of followed authors—prioritizing
 * never-checked authors first, then the oldest-checked authors—and automatically
 * scales up (up to MAX_AUTHORS_PER_RUN) to catch up on any authors overdue past
 * REFRESH_INTERVAL_HOURS if GitHub Actions drops scheduled runs.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const STATE_PATH = path.resolve(process.cwd(), 'data/folio-state.json');
const OUTPUT_PATH = path.resolve(process.cwd(), 'public/data/releases.json');
const API_KEY = process.env.GOOGLE_BOOKS_API_KEY || '';
const LOOKBACK_MONTHS = Math.max(
  1,
  Number.parseInt(process.env.LOOKBACK_MONTHS || '3', 10) || 3
);
const GOOGLE_BOOKS_MAX_RESULTS = 40;
const OPEN_LIBRARY_LIMIT = 40;

function getLookbackCutoff(months) {
  const now = new Date();
  const targetYear = now.getUTCFullYear();
  const targetMonth = now.getUTCMonth() - months;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(now.getUTCDate(), lastDayOfTargetMonth);
  const cutoff = new Date(Date.UTC(targetYear, targetMonth, clampedDay));
  return {
    isoDate: cutoff.toISOString().slice(0, 10),
    isoMonth: cutoff.toISOString().slice(0, 7),
    year: cutoff.getUTCFullYear(),
  };
}

const LOOKBACK_CUTOFF = getLookbackCutoff(LOOKBACK_MONTHS);

function isWithinLookback(dateStr, precision) {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  const resolvedPrecision =
    precision ||
    (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? 'day'
      : /^\d{4}-\d{2}$/.test(trimmed)
        ? 'month'
        : 'year');
  if (resolvedPrecision === 'day') {
    return trimmed.slice(0, 10) >= LOOKBACK_CUTOFF.isoDate;
  }
  if (resolvedPrecision === 'month') {
    return trimmed.slice(0, 7) >= LOOKBACK_CUTOFF.isoMonth;
  }
  const year = Number.parseInt(trimmed.slice(0, 4), 10);
  return !Number.isNaN(year) && year >= LOOKBACK_CUTOFF.year;
}

const BATCH_COUNT = Math.max(
  1,
  Number.parseInt(process.env.BATCH_COUNT || '24', 10) || 24
);
const MAX_AUTHORS_PER_RUN = Math.max(
  1,
  Number.parseInt(process.env.MAX_AUTHORS_PER_RUN || '20', 10) || 20
);
const REFRESH_INTERVAL_HOURS = Math.max(
  1,
  Number.parseInt(process.env.REFRESH_INTERVAL_HOURS || '24', 10) || 24
);
const EXPLICIT_BATCH_SIZE = Number.parseInt(process.env.BATCH_SIZE || '', 10);

let googleBooksRateLimited = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeAuthorId(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeDate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { date: trimmed, precision: 'day' };
  }
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return { date: trimmed, precision: 'month' };
  }
  if (/^\d{4}$/.test(trimmed)) {
    return { date: trimmed, precision: 'year' };
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return { date: parsed.toISOString().slice(0, 10), precision: 'day' };
  }
  return null;
}

function normalizeTitleKey(author, title) {
  const cleanTitle = String(title || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/:.*$/, '')
    .trim()
    .replace(/^(?:the|an?)\s+/, '')
    .replace(/[^a-z0-9]+/g, '');
  const cleanAuthor = normalizeAuthorId(author);
  return `${cleanAuthor}::${cleanTitle}`;
}

function normalizeNameTokens(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function matchesAuthorName(candidate, targetAuthor) {
  const targetTokens = normalizeNameTokens(targetAuthor);
  const candTokens = normalizeNameTokens(candidate);
  if (targetTokens.length === 0 || candTokens.length === 0) return false;

  const targetLast = targetTokens[targetTokens.length - 1];
  if (!candTokens.includes(targetLast)) return false;

  if (targetTokens.length === 1) return true;

  const targetFirst = targetTokens[0];
  const otherCandTokens = candTokens.filter((t) => t !== targetLast);
  if (otherCandTokens.length === 0) return false;

  return otherCandTokens.some((t) =>
    targetFirst.length === 1
      ? t.startsWith(targetFirst)
      : t === targetFirst || (t.length === 1 && targetFirst.startsWith(t))
  );
}

async function fetchFromGoogleBooks(authorName) {
  if (googleBooksRateLimited) {
    return { ok: false, items: [] };
  }

  // Note: Google Books breaks `orderBy=newest` when `inauthor:` is quoted, returning
  // 0 or ancient unrelated volumes. Keep it unquoted and verify the author client-side.
  const params = new URLSearchParams({
    q: `inauthor:${authorName}`,
    orderBy: 'newest',
    maxResults: String(GOOGLE_BOOKS_MAX_RESULTS),
    printType: 'books',
    langRestrict: 'en',
  });
  if (API_KEY) params.set('key', API_KEY);

  const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'FolioReleaseTracker/1.0 (GitHub Actions)' },
  });
  if (res.status === 429) {
    googleBooksRateLimited = true;
    console.warn('Google Books rate limit (429) reached; continuing remaining authors with Open Library only.');
    return { ok: false, items: [] };
  }
  if (!res.ok) {
    console.warn(`Google Books returned ${res.status} for ${authorName}`);
    return { ok: false, items: [] };
  }

  const data = await res.json();
  const items = [];

  for (const vol of data.items || []) {
    const info = vol.volumeInfo;
    if (!info?.title || !info.publishedDate) continue;
    if (info.language && !String(info.language).toLowerCase().startsWith('en')) {
      continue;
    }
    const authorMatch = (info.authors || []).some((a) =>
      matchesAuthorName(a, authorName)
    );
    if (!authorMatch) continue;

    const norm = normalizeDate(info.publishedDate);
    if (!norm) continue;

    if (!isWithinLookback(norm.date, norm.precision)) continue;

    const isbn13 = info.industryIdentifiers?.find((i) => i.type === 'ISBN_13')?.identifier;
    const rawCover = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail;

    items.push({
      id: `gha-gb-${vol.id}`,
      title: info.title.trim(),
      author: authorName,
      releaseDate: norm.date,
      releaseDatePrecision: norm.precision,
      publisher: info.publisher || undefined,
      format: 'Hardcover / Edition',
      pages: info.pageCount || undefined,
      isbn13,
      description: info.description
        ? info.description.slice(0, 240).trim() + (info.description.length > 240 ? '…' : '')
        : undefined,
      coverUrl: rawCover ? rawCover.replace(/^http:\/\//, 'https://') : undefined,
      sourceUrl: info.infoLink || undefined,
      source: 'github-actions',
      fetchedAt: new Date().toISOString(),
    });
  }

  return { ok: true, items };
}

async function fetchFromOpenLibrary(authorName) {
  // Omit `language=eng` from the query because upcoming/pre-release Open Library works
  // often have an empty `language` array; filter out explicitly non-English docs below.
  const url = `https://openlibrary.org/search.json?author=${encodeURIComponent(
    authorName
  )}&sort=new&limit=${OPEN_LIBRARY_LIMIT}&fields=key,title,author_name,first_publish_year,publish_date,publisher,isbn,number_of_pages_median,cover_i,language`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'FolioReleaseTracker/1.0 (GitHub Actions)' },
  });
  if (!res.ok) {
    console.warn(`Open Library returned ${res.status} for ${authorName}`);
    return { ok: false, items: [] };
  }

  const data = await res.json();
  const items = [];

  for (const doc of data.docs || []) {
    if (!doc.title) continue;
    const languages = Array.isArray(doc.language) ? doc.language : [];
    if (
      languages.length > 0 &&
      !languages.some((l) => String(l).toLowerCase() === 'eng')
    ) {
      continue;
    }
    const authorMatch = (doc.author_name || []).some((a) =>
      matchesAuthorName(a, authorName)
    );
    if (!authorMatch) continue;

    const candidateDates = Array.isArray(doc.publish_date) ? doc.publish_date : [];
    let bestDate = null;
    for (const raw of candidateDates) {
      const parsed = normalizeDate(raw);
      if (parsed && isWithinLookback(parsed.date, parsed.precision)) {
        if (!bestDate || parsed.date > bestDate.date) {
          bestDate = parsed;
        }
      }
    }

    if (
      !bestDate &&
      doc.first_publish_year &&
      isWithinLookback(String(doc.first_publish_year), 'year')
    ) {
      bestDate = { date: String(doc.first_publish_year), precision: 'year' };
    }
    if (!bestDate) continue;

    const isbn13 = (doc.isbn || []).find((c) => /^\d{13}$/.test(c));
    items.push({
      id: `gha-ol-${doc.key.replace(/[^a-zA-Z0-9]/g, '')}`,
      title: doc.title.trim(),
      author: authorName,
      releaseDate: bestDate.date,
      releaseDatePrecision: bestDate.precision,
      publisher: doc.publisher?.[0] || undefined,
      format: 'Print / Edition',
      pages: doc.number_of_pages_median || undefined,
      isbn13,
      coverUrl: doc.cover_i
        ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
        : undefined,
      sourceUrl: `https://openlibrary.org${doc.key}`,
      source: 'github-actions',
      fetchedAt: new Date().toISOString(),
    });
  }

  return { ok: true, items };
}

function mergeReleaseEntry(map, book) {
  const key = normalizeTitleKey(book.author, book.title);
  const existing = map.get(key);
  if (!existing) {
    map.set(key, book);
    return;
  }

  const rank = { day: 3, month: 2, year: 1 };
  const existingRank = rank[existing.releaseDatePrecision] || 0;
  const incomingRank = rank[book.releaseDatePrecision] || 0;
  const hasLeadingArticle = (t) => /^(?:the|an?)\s+/i.test(String(t || '').trim());
  const preferIncoming =
    incomingRank > existingRank ||
    (incomingRank === existingRank &&
      ((!existing.description && Boolean(book.description)) ||
        (!existing.coverUrl && Boolean(book.coverUrl)) ||
        (!hasLeadingArticle(existing.title) && hasLeadingArticle(book.title))));

  if (preferIncoming) {
    map.set(key, {
      ...existing,
      ...book,
      coverUrl: book.coverUrl || existing.coverUrl,
      description: book.description || existing.description,
    });
  } else {
    map.set(key, {
      ...existing,
      coverUrl: existing.coverUrl || book.coverUrl,
      description: existing.description || book.description,
    });
  }
}

async function loadExistingManifest() {
  try {
    const raw = await fs.readFile(OUTPUT_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      releases: Array.isArray(parsed.releases) ? parsed.releases : [],
      authorLastChecked:
        parsed.authorLastChecked && typeof parsed.authorLastChecked === 'object'
          ? parsed.authorLastChecked
          : {},
    };
  } catch {
    return { releases: [], authorLastChecked: {} };
  }
}

async function main() {
  const rawState = await fs.readFile(STATE_PATH, 'utf8');
  const parsed = JSON.parse(rawState);
  const rawAuthors = Array.isArray(parsed.followedAuthors) ? parsed.followedAuthors : [];

  // Deduplicate active followed authors by normalized ID
  const activeAuthorsMap = new Map();
  for (const entry of rawAuthors) {
    if (typeof entry === 'string') {
      const name = entry.trim();
      const id = normalizeAuthorId(name);
      if (id && !activeAuthorsMap.has(id)) {
        activeAuthorsMap.set(id, { id, name });
      }
      continue;
    }
    if (
      entry &&
      typeof entry.name === 'string' &&
      entry.name.trim().length > 0 &&
      entry.isFollowing !== false
    ) {
      const name = entry.name.trim();
      const id = normalizeAuthorId(entry.id || name);
      if (id && !activeAuthorsMap.has(id)) {
        activeAuthorsMap.set(id, { id, name });
      }
    }
  }

  const activeAuthors = Array.from(activeAuthorsMap.values());
  const activeAuthorIds = new Set(activeAuthors.map((a) => a.id));

  const existing = await loadExistingManifest();

  // Prune last-checked timestamps for authors no longer followed
  const nextAuthorLastChecked = {};
  for (const [id, ts] of Object.entries(existing.authorLastChecked)) {
    if (activeAuthorIds.has(id) && typeof ts === 'string') {
      nextAuthorLastChecked[id] = ts;
    }
  }

  // Pick the next staggered batch: never-checked first, then least-recently checked
  const sortedAuthors = [...activeAuthors].sort((a, b) => {
    const tsA = nextAuthorLastChecked[a.id] || '';
    const tsB = nextAuthorLastChecked[b.id] || '';
    if (tsA !== tsB) return tsA.localeCompare(tsB);
    return a.id.localeCompare(b.id);
  });

  const staleCutoffMs = Date.now() - REFRESH_INTERVAL_HOURS * 60 * 60 * 1000;
  const overdueCount = sortedAuthors.reduce((count, author) => {
    const ts = nextAuthorLastChecked[author.id];
    if (!ts) return count + 1;
    const parsedMs = Date.parse(ts);
    if (Number.isNaN(parsedMs) || parsedMs <= staleCutoffMs) return count + 1;
    return count;
  }, 0);

  const minBatchSize =
    activeAuthors.length === 0
      ? 0
      : Math.max(1, Math.ceil(activeAuthors.length / BATCH_COUNT));
  const autoBatchSize =
    activeAuthors.length === 0
      ? 0
      : Math.min(MAX_AUTHORS_PER_RUN, Math.max(minBatchSize, overdueCount));
  const batchSize =
    Number.isFinite(EXPLICIT_BATCH_SIZE) && EXPLICIT_BATCH_SIZE > 0
      ? Math.min(activeAuthors.length, EXPLICIT_BATCH_SIZE)
      : Math.min(activeAuthors.length, autoBatchSize);

  const batch = sortedAuthors.slice(0, batchSize);
  console.log(
    `Selected staggered batch of ${batch.length} / ${activeAuthors.length} followed authors (overdue=${overdueCount}, refreshIntervalHours=${REFRESH_INTERVAL_HOURS}, batches=${BATCH_COUNT}, cap=${MAX_AUTHORS_PER_RUN}).`
  );

  // Track which checked authors fetched cleanly so we only replace their prior releases on success
  const successfullyCheckedIds = new Set();
  const freshlyFetched = [];

  for (const author of batch) {
    console.log(`Checking releases for: ${author.name}`);
    const [gbRes, olRes] = await Promise.all([
      fetchFromGoogleBooks(author.name).catch(() => ({ ok: false, items: [] })),
      fetchFromOpenLibrary(author.name).catch(() => ({ ok: false, items: [] })),
    ]);

    if (gbRes.ok || olRes.ok) {
      successfullyCheckedIds.add(author.id);
      freshlyFetched.push(...gbRes.items, ...olRes.items);
      nextAuthorLastChecked[author.id] = new Date().toISOString();
    }

    await sleep(450);
  }

  // Merge: keep valid existing releases for active authors NOT replaced in this run,
  // drop releases from unfollowed authors or older than LOOKBACK_MONTHS, then add fresh batch results.
  const deduped = new Map();

  for (const rel of existing.releases) {
    if (!rel?.author || !rel?.title || !rel?.releaseDate) continue;
    const relAuthorId = normalizeAuthorId(rel.author);
    if (!activeAuthorIds.has(relAuthorId)) continue;
    if (successfullyCheckedIds.has(relAuthorId)) continue;
    if (!isWithinLookback(String(rel.releaseDate), rel.releaseDatePrecision)) continue;
    mergeReleaseEntry(deduped, rel);
  }

  for (const book of freshlyFetched) {
    mergeReleaseEntry(deduped, book);
  }

  const releases = Array.from(deduped.values()).sort((a, b) =>
    b.releaseDate.localeCompare(a.releaseDate)
  );

  const manifest = {
    generatedAt: new Date().toISOString(),
    workflow: '.github/workflows/fetch-new-releases.yml',
    authorsChecked: successfullyCheckedIds.size,
    totalFollowedAuthors: activeAuthors.length,
    authorLastChecked: nextAuthorLastChecked,
    releases,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(
    `Wrote ${releases.length} total releases (refreshed ${successfullyCheckedIds.size}/${activeAuthors.length} authors) to ${OUTPUT_PATH}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
