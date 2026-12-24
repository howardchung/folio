import { ReleaseBook, ReleaseFeedManifest } from '../types';

export interface OpenLibrarySearchItem {
  key: string;
  title: string;
  author: string;
  yearPublished?: number;
  pages?: number;
  isbn13?: string;
  publisher?: string;
  description?: string;
  coverUrl?: string;
  sourceUrl?: string;
  source: 'openlibrary' | 'google-books';
}

function normalizeBookKey(title: string, author: string): string {
  const t = title
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]+/g, '');
  const a = author
    .toLowerCase()
    .split(/\s+/)
    .slice(-1)[0]
    ?.replace(/[^a-z0-9]+/g, '') || '';
  return `${t}::${a}`;
}

export async function searchOpenLibraryBooks(
  query: string,
  signal?: AbortSignal
): Promise<OpenLibrarySearchItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(
    q
  )}&limit=10&fields=key,title,author_name,first_publish_year,number_of_pages_median,isbn,publisher,cover_i`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error('Could not reach Open Library catalog right now.');
  }
  const data = (await res.json()) as {
    docs?: Array<{
      key: string;
      title?: string;
      author_name?: string[];
      first_publish_year?: number;
      number_of_pages_median?: number;
      isbn?: string[];
      publisher?: string[];
      cover_i?: number;
    }>;
  };

  return (data.docs || [])
    .filter((d) => d.title && d.author_name && d.author_name.length > 0)
    .map((d) => {
      const isbn13 = d.isbn?.find((code) => /^\d{13}$/.test(code));
      return {
        key: `ol:${d.key}`,
        title: d.title!,
        author: d.author_name![0],
        yearPublished: d.first_publish_year,
        pages: d.number_of_pages_median,
        isbn13,
        publisher: d.publisher?.[0],
        coverUrl: d.cover_i
          ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`
          : isbn13
            ? `https://covers.openlibrary.org/b/isbn/${isbn13}-M.jpg?default=false`
            : undefined,
        sourceUrl: `https://openlibrary.org${d.key}`,
        source: 'openlibrary' as const,
      };
    });
}

async function searchGoogleBooks(
  query: string,
  signal?: AbortSignal
): Promise<OpenLibrarySearchItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    q
  )}&maxResults=10&printType=books`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error('Could not reach Google Books catalog right now.');
  }
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      volumeInfo?: {
        title?: string;
        authors?: string[];
        publishedDate?: string;
        publisher?: string;
        pageCount?: number;
        description?: string;
        infoLink?: string;
        imageLinks?: { thumbnail?: string; smallThumbnail?: string };
        industryIdentifiers?: Array<{ type: string; identifier: string }>;
      };
    }>;
  };

  return (data.items || [])
    .filter((item) => item.volumeInfo?.title && item.volumeInfo.authors?.length)
    .map((item) => {
      const info = item.volumeInfo!;
      const isbn13 = info.industryIdentifiers?.find((id) => id.type === 'ISBN_13')?.identifier;
      const yearMatch = info.publishedDate?.match(/^(\d{4})/);
      const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail;
      return {
        key: `gb:${item.id}`,
        title: info.title!,
        author: info.authors![0],
        yearPublished: yearMatch ? Number.parseInt(yearMatch[1], 10) : undefined,
        pages: info.pageCount,
        isbn13,
        publisher: info.publisher,
        description: info.description
          ? info.description.slice(0, 180).trim() + (info.description.length > 180 ? '…' : '')
          : undefined,
        coverUrl: rawThumb ? rawThumb.replace(/^http:\/\//, 'https://') : undefined,
        sourceUrl: info.infoLink,
        source: 'google-books' as const,
      };
    });
}

/**
 * Searches Open Library and Google Books in parallel, merging and deduplicating
 * results so book covers, page counts, ISBNs, and descriptions resolve reliably.
 */
export async function searchBooksCatalog(
  query: string,
  signal?: AbortSignal
): Promise<OpenLibrarySearchItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const [olRes, gbRes] = await Promise.allSettled([
    searchOpenLibraryBooks(q, signal),
    searchGoogleBooks(q, signal),
  ]);

  const olItems = olRes.status === 'fulfilled' ? olRes.value : [];
  const gbItems = gbRes.status === 'fulfilled' ? gbRes.value : [];

  if (olItems.length === 0 && gbItems.length === 0) {
    if (signal?.aborted) return [];
    if (olRes.status === 'rejected' && gbRes.status === 'rejected') {
      throw new Error('Could not reach book catalogs right now. You can still add the book manually.');
    }
    return [];
  }

  const merged = new Map<string, OpenLibrarySearchItem>();

  // Prefer Google Books first for richer thumbnails/descriptions, then enrich from Open Library
  for (const item of [...gbItems, ...olItems]) {
    const dedupeKey = item.isbn13
      ? `isbn:${item.isbn13}`
      : normalizeBookKey(item.title, item.author);
    const existing = merged.get(dedupeKey);
    if (!existing) {
      merged.set(dedupeKey, item);
    } else {
      merged.set(dedupeKey, {
        ...existing,
        yearPublished: existing.yearPublished || item.yearPublished,
        pages: existing.pages || item.pages,
        isbn13: existing.isbn13 || item.isbn13,
        publisher: existing.publisher || item.publisher,
        description: existing.description || item.description,
        coverUrl: existing.coverUrl || item.coverUrl,
        sourceUrl: existing.sourceUrl || item.sourceUrl,
      });
    }
  }

  return Array.from(merged.values()).slice(0, 12);
}

function normalizePublishedDate(raw?: string): {
  date: string;
  precision: 'day' | 'month' | 'year';
} | null {
  if (!raw) return null;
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

/**
 * Loads the release feed JSON generated by GitHub Actions (either local /data/releases.json
 * or a configured raw.githubusercontent.com URL).
 */
export async function fetchGitHubActionsFeed(customUrl?: string): Promise<ReleaseFeedManifest> {
  const targetUrl = customUrl?.trim() ? customUrl.trim() : '/data/releases.json';
  const cacheBust = targetUrl.includes('?') ? `&_t=${Date.now()}` : `?_t=${Date.now()}`;
  const res = await fetch(`${targetUrl}${cacheBust}`);
  if (!res.ok) {
    throw new Error(`Unable to load release feed (${res.status})`);
  }
  return (await res.json()) as ReleaseFeedManifest;
}

function normalizeAuthorTokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function matchesAuthorName(candidate: string, targetAuthor: string): boolean {
  const targetTokens = normalizeAuthorTokens(targetAuthor);
  const candTokens = normalizeAuthorTokens(candidate);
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

/**
 * Live browser fallback that queries Google Books & Open Library for recent/upcoming
 * titles by the user's followed authors on demand.
 */
export async function fetchLiveAuthorReleases(authorNames: string[]): Promise<ReleaseBook[]> {
  const uniqueAuthors = Array.from(new Set(authorNames.map((a) => a.trim()).filter(Boolean))).slice(0, 12);
  const now = new Date();
  const targetYear = now.getUTCFullYear();
  const targetMonth = now.getUTCMonth() - 3;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const cutoff = new Date(Date.UTC(targetYear, targetMonth, Math.min(now.getUTCDate(), lastDay)));
  const cutoffDate = cutoff.toISOString().slice(0, 10);
  const cutoffMonth = cutoff.toISOString().slice(0, 7);
  const cutoffYear = cutoff.getUTCFullYear();
  const fetchedAt = now.toISOString();
  const results: ReleaseBook[] = [];
  const seenKeys = new Set<string>();

  await Promise.all(
    uniqueAuthors.map(async (author) => {
      try {
        const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=inauthor:${encodeURIComponent(author)}&orderBy=newest&maxResults=40&printType=books&langRestrict=en`;
        const res = await fetch(gbUrl);
        if (!res.ok) return;
        const json = (await res.json()) as {
          items?: Array<{
            id: string;
            volumeInfo?: {
              title?: string;
              authors?: string[];
              language?: string;
              publishedDate?: string;
              publisher?: string;
              pageCount?: number;
              description?: string;
              infoLink?: string;
              imageLinks?: { thumbnail?: string; smallThumbnail?: string };
              industryIdentifiers?: Array<{ type: string; identifier: string }>;
            };
          }>;
        };

        for (const item of json.items || []) {
          const info = item.volumeInfo;
          if (!info?.title || !info.publishedDate) continue;
          if (info.language && !info.language.toLowerCase().startsWith('en')) continue;

          // Ensure author matches reasonably closely
          const matchedAuthor = (info.authors || []).some((a) =>
            matchesAuthorName(a, author)
          );
          if (!matchedAuthor) continue;

          const normDate = normalizePublishedDate(info.publishedDate);
          if (!normDate) continue;

          const isWithinCutoff =
            normDate.precision === 'day'
              ? normDate.date >= cutoffDate
              : normDate.precision === 'month'
                ? normDate.date >= cutoffMonth
                : Number.parseInt(normDate.date.slice(0, 4), 10) >= cutoffYear;
          if (!isWithinCutoff) continue;

          const normalizedTitle = info.title
            .toLowerCase()
            .replace(/\([^)]*\)/g, '')
            .replace(/:.*$/, '')
            .trim()
            .replace(/^(?:the|an?)\s+/, '')
            .replace(/[^a-z0-9]+/g, '');
          const dedupeKey = `${author.toLowerCase()}::${normalizedTitle}`;
          if (seenKeys.has(dedupeKey)) continue;
          seenKeys.add(dedupeKey);

          const isbn13 = info.industryIdentifiers?.find((id) => id.type === 'ISBN_13')?.identifier;
          const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail;
          const coverUrl = rawThumb ? rawThumb.replace(/^http:\/\//, 'https://') : undefined;

          results.push({
            id: `live-${item.id}`,
            title: info.title,
            author,
            releaseDate: normDate.date,
            releaseDatePrecision: normDate.precision,
            publisher: info.publisher,
            format: 'Hardcover / Edition',
            pages: info.pageCount,
            isbn13,
            description: info.description
              ? info.description.slice(0, 220).trim() + (info.description.length > 220 ? '…' : '')
              : undefined,
            coverUrl,
            sourceUrl: info.infoLink,
            source: 'live-fetch',
            fetchedAt,
          });
        }
      } catch {
        // Ignore individual author lookup errors so other authors still resolve
      }
    })
  );

  return results.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
}
