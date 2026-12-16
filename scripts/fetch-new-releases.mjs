#!/usr/bin/env node
/**
 * Automated author release fetcher executed by GitHub Actions
 * (.github/workflows/fetch-new-releases.yml).
 *
 * Reads:  data/folio-state.json (uses followedAuthors where isFollowing !== false)
 * Writes: public/data/releases.json
 *
 * Queries Google Books API (with optional GOOGLE_BOOKS_API_KEY) and
 * Open Library Search API to discover upcoming and recent books by
 * every followed author, normalizes release dates, deduplicates editions,
 * and outputs a clean JSON manifest consumed by the Folio PWA.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const STATE_PATH = path.resolve(process.cwd(), 'data/folio-state.json');
const OUTPUT_PATH = path.resolve(process.cwd(), 'public/data/releases.json');
const API_KEY = process.env.GOOGLE_BOOKS_API_KEY || '';
const CURRENT_YEAR = new Date().getUTCFullYear();
const MIN_YEAR = CURRENT_YEAR - 1;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const cleanTitle = title
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/:.*$/, '')
    .replace(/[^a-z0-9]+/g, '');
  const cleanAuthor = author.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `${cleanAuthor}::${cleanTitle}`;
}

async function fetchFromGoogleBooks(authorName) {
  const params = new URLSearchParams({
    q: `inauthor:"${authorName}"`,
    orderBy: 'newest',
    maxResults: '10',
    printType: 'books',
  });
  if (API_KEY) params.set('key', API_KEY);

  const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'FolioReleaseTracker/1.0 (GitHub Actions)' },
  });
  if (!res.ok) {
    console.warn(`Google Books returned ${res.status} for ${authorName}`);
    return [];
  }

  const data = await res.json();
  const lastName = authorName.toLowerCase().split(/\s+/).slice(-1)[0];
  const items = [];

  for (const vol of data.items || []) {
    const info = vol.volumeInfo;
    if (!info?.title || !info.publishedDate) continue;
    const authorMatch = (info.authors || []).some((a) =>
      a.toLowerCase().includes(lastName)
    );
    if (!authorMatch) continue;

    const norm = normalizeDate(info.publishedDate);
    if (!norm) continue;

    const year = Number.parseInt(norm.date.slice(0, 4), 10);
    if (year < MIN_YEAR) continue;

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

  return items;
}

async function fetchFromOpenLibrary(authorName) {
  const url = `https://openlibrary.org/search.json?author=${encodeURIComponent(
    authorName
  )}&sort=new&limit=8&fields=key,title,author_name,first_publish_year,publish_date,publisher,isbn,number_of_pages_median,cover_i`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'FolioReleaseTracker/1.0 (GitHub Actions)' },
  });
  if (!res.ok) {
    console.warn(`Open Library returned ${res.status} for ${authorName}`);
    return [];
  }

  const data = await res.json();
  const lastName = authorName.toLowerCase().split(/\s+/).slice(-1)[0];
  const items = [];

  for (const doc of data.docs || []) {
    if (!doc.title) continue;
    const authorMatch = (doc.author_name || []).some((a) =>
      a.toLowerCase().includes(lastName)
    );
    if (!authorMatch) continue;

    const candidateDates = Array.isArray(doc.publish_date) ? doc.publish_date : [];
    let bestDate = null;
    for (const raw of candidateDates) {
      const parsed = normalizeDate(raw);
      if (parsed) {
        const yr = Number.parseInt(parsed.date.slice(0, 4), 10);
        if (yr >= MIN_YEAR && (!bestDate || parsed.date > bestDate.date)) {
          bestDate = parsed;
        }
      }
    }

    if (!bestDate && doc.first_publish_year && doc.first_publish_year >= MIN_YEAR) {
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

  return items;
}

async function main() {
  const rawState = await fs.readFile(STATE_PATH, 'utf8');
  const parsed = JSON.parse(rawState);
  const rawAuthors = Array.isArray(parsed.followedAuthors) ? parsed.followedAuthors : [];
  const authors = rawAuthors.filter((entry) => {
    if (typeof entry === 'string') return entry.trim().length > 0;
    return entry && typeof entry.name === 'string' && entry.name.trim().length > 0 && entry.isFollowing !== false;
  });

  const deduped = new Map();

  for (const entry of authors) {
    const name = typeof entry === 'string' ? entry : entry.name;
    if (!name) continue;

    console.log(`Checking releases for: ${name}`);
    const [gbBooks, olBooks] = await Promise.all([
      fetchFromGoogleBooks(name).catch(() => []),
      fetchFromOpenLibrary(name).catch(() => []),
    ]);

    for (const book of [...gbBooks, ...olBooks]) {
      const key = normalizeTitleKey(book.author, book.title);
      const existing = deduped.get(key);
      if (!existing) {
        deduped.set(key, book);
      } else {
        // Prefer entries with more precise release dates and richer metadata
        const rank = { day: 3, month: 2, year: 1 };
        const existingRank = rank[existing.releaseDatePrecision] || 0;
        const incomingRank = rank[book.releaseDatePrecision] || 0;
        if (incomingRank > existingRank || (!existing.description && book.description)) {
          deduped.set(key, {
            ...existing,
            ...book,
            coverUrl: book.coverUrl || existing.coverUrl,
            description: book.description || existing.description,
          });
        }
      }
    }

    await sleep(350);
  }

  const releases = Array.from(deduped.values()).sort((a, b) =>
    b.releaseDate.localeCompare(a.releaseDate)
  );

  const manifest = {
    generatedAt: new Date().toISOString(),
    workflow: '.github/workflows/fetch-new-releases.yml',
    authorsChecked: authors.length,
    releases,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${releases.length} releases across ${authors.length} authors to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
