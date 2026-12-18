import { Book, BookStatus } from '../types';

export interface GoodreadsParseResult {
  books: Book[];
  warnings: string[];
  totalRows: number;
  shelfCounts: Record<BookStatus, number>;
  uniqueAuthors: string[];
}

/**
 * RFC-4180 compliant CSV parser supporting quoted commas, escaped quotes (""),
 * and multi-line values commonly found in Goodreads review exports.
 */
function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  // Strip UTF-8 BOM if present
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function cleanGoodreadsIsbn(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  // Goodreads wraps ISBNs like ="9780593318171" or =""
  const cleaned = raw.replace(/^="?/, '').replace(/"?$/, '').replace(/[^0-9Xx]/g, '').trim();
  return cleaned.length >= 10 ? cleaned : undefined;
}

function normalizeGoodreadsDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Handle YYYY/MM/DD or YYYY-MM-DD
  const slashMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (slashMatch) {
    const [, y, m, d] = slashMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return undefined;
}

function mapExclusiveShelf(raw: string | undefined, dateRead?: string): BookStatus {
  const shelf = (raw || '').trim().toLowerCase();
  if (shelf === 'read') return 'read';
  if (shelf === 'currently-reading' || shelf === 'reading') return 'currently-reading';
  if (shelf === 'to-read' || shelf === 'want-to-read') return 'to-read';
  return dateRead ? 'read' : 'to-read';
}

function cleanAuthorWhitespace(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function parseGoodreadsCsv(csvText: string): GoodreadsParseResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return {
      books: [],
      warnings: ['The uploaded CSV file does not contain any book rows.'],
      totalRows: 0,
      shelfCounts: { read: 0, 'currently-reading': 0, 'to-read': 0 },
      uniqueAuthors: [],
    };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const colIndex = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headers.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iBookId = colIndex(['book id', 'id']);
  const iTitle = colIndex(['title']);
  const iAuthor = colIndex(['author']);
  const iAdditionalAuthors = colIndex(['additional authors']);
  const iIsbn = colIndex(['isbn']);
  const iIsbn13 = colIndex(['isbn13']);
  const iMyRating = colIndex(['my rating', 'rating']);
  const iPublisher = colIndex(['publisher']);
  const iPages = colIndex(['number of pages', 'pages']);
  const iYear = colIndex(['original publication year', 'year published']);
  const iYearFallback = colIndex(['year published']);
  const iDateRead = colIndex(['date read']);
  const iDateAdded = colIndex(['date added']);
  const iBookshelves = colIndex(['bookshelves']);
  const iExclusiveShelf = colIndex(['exclusive shelf', 'shelf']);
  const iReview = colIndex(['my review', 'review', 'private notes']);

  if (iTitle === -1 || iAuthor === -1) {
    return {
      books: [],
      warnings: [
        'Missing required "Title" or "Author" columns. Please upload a Goodreads library export CSV.',
      ],
      totalRows: rows.length - 1,
      shelfCounts: { read: 0, 'currently-reading': 0, 'to-read': 0 },
      uniqueAuthors: [],
    };
  }

  const books: Book[] = [];
  const warnings: string[] = [];
  const shelfCounts: Record<BookStatus, number> = {
    read: 0,
    'currently-reading': 0,
    'to-read': 0,
  };
  const authorSet = new Set<string>();
  const today = new Date().toISOString().slice(0, 10);

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const title = (cells[iTitle] || '').trim();
    const author = cleanAuthorWhitespace(cells[iAuthor] || '');

    if (!title || !author) {
      warnings.push(`Skipped row ${r + 1}: missing title or author.`);
      continue;
    }

    const isbn = cleanGoodreadsIsbn(iIsbn >= 0 ? cells[iIsbn] : undefined);
    const isbn13 = cleanGoodreadsIsbn(iIsbn13 >= 0 ? cells[iIsbn13] : undefined);
    const dateRead = normalizeGoodreadsDate(iDateRead >= 0 ? cells[iDateRead] : undefined);
    const dateAdded = normalizeGoodreadsDate(iDateAdded >= 0 ? cells[iDateAdded] : undefined) || today;
    const status = mapExclusiveShelf(iExclusiveShelf >= 0 ? cells[iExclusiveShelf] : undefined, dateRead);

    const ratingRaw = Number.parseInt(iMyRating >= 0 ? cells[iMyRating] || '0' : '0', 10);
    const rating = Number.isFinite(ratingRaw) ? Math.max(0, Math.min(5, ratingRaw)) : 0;

    const pagesRaw = Number.parseInt(iPages >= 0 ? cells[iPages] || '' : '', 10);
    const pages = Number.isFinite(pagesRaw) && pagesRaw > 0 ? pagesRaw : undefined;

    const yearRaw = Number.parseInt(
      (iYear >= 0 && cells[iYear]?.trim()) || (iYearFallback >= 0 && cells[iYearFallback]?.trim()) || '',
      10
    );
    const yearPublished = Number.isFinite(yearRaw) && yearRaw > 0 ? yearRaw : undefined;

    const rawShelves = iBookshelves >= 0 ? cells[iBookshelves] || '' : '';
    const shelves = rawShelves
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== 'read' && s !== 'to-read' && s !== 'currently-reading');

    const additionalAuthors = (iAdditionalAuthors >= 0 ? cells[iAdditionalAuthors] || '' : '')
      .split(',')
      .map((a) => cleanAuthorWhitespace(a))
      .filter(Boolean);

    const bookIdRaw = iBookId >= 0 ? (cells[iBookId] || '').trim() : '';
    const id = bookIdRaw
      ? `gr-${bookIdRaw}`
      : `gr-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${r}`;

    const coverIsbn = isbn13 || isbn;
    const coverUrl = coverIsbn
      ? `https://covers.openlibrary.org/b/isbn/${coverIsbn}-M.jpg?default=false`
      : undefined;

    books.push({
      id,
      title,
      author,
      additionalAuthors: additionalAuthors.length > 0 ? additionalAuthors : undefined,
      status,
      rating,
      dateRead,
      dateAdded,
      yearPublished,
      pages,
      isbn,
      isbn13,
      publisher: iPublisher >= 0 ? (cells[iPublisher] || '').trim() || undefined : undefined,
      shelves,
      notes: iReview >= 0 ? (cells[iReview] || '').trim() || undefined : undefined,
      coverUrl,
      sourceUrl: /^\d+$/.test(bookIdRaw)
        ? `https://www.goodreads.com/book/show/${bookIdRaw}`
        : undefined,
      source: 'goodreads',
    });

    shelfCounts[status]++;
    authorSet.add(author);
  }

  return {
    books,
    warnings,
    totalRows: rows.length - 1,
    shelfCounts,
    uniqueAuthors: Array.from(authorSet),
  };
}

export const SAMPLE_GOODREADS_CSV = `Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies
58784475,"Tomorrow, and Tomorrow, and Tomorrow",Gabrielle Zevin,"Zevin, Gabrielle",,="0593321200",="9780593321201",5,4.17,Knopf,Hardcover,416,2022,2022,2026/08/19,2026/07/22,"favorites, literary-fiction",,read,"A deeply moving portrait of creative partnership across three decades.",,,,1,1
52578297,The Midnight Library,Matt Haig,"Haig, Matt",,="0525559477",="9780525559474",4,3.99,Viking,Hardcover,304,2020,2020,2026/05/03,2026/04/12,"speculative",,read,"Warm meditation on regret and alternate lives.",,,,1,0
54493401,Project Hail Mary,Andy Weir,"Weir, Andy",,="0593135202",="9780593135204",5,4.51,Ballantine Books,Hardcover,476,2021,2021,2026/09/28,2026/09/02,"sci-fi, favorites",,read,"Relentlessly inventive problem-solving and an unforgettable friendship.",,,,1,1
17347389,The Martian,Andy Weir,"Weir, Andy",,="0804139024",="9780804139021",5,4.41,Crown,Hardcover,369,2014,2011,2025/11/14,2025/10/20,"sci-fi, favorites",,read,"Crisp technical survival story with genuine humor.",,,,1,1
60654349,Babel: Or the Necessity of Violence,R.F. Kuang,"Kuang, R.F.",,="0063021420",="9780063021426",5,4.24,Harper Voyager,Hardcover,545,2022,2022,2026/10/11,2026/08/30,"historical-fantasy, favorites",,read,"Ambitious linguistic magic system grounded in sharp historical critique.",,,,1,1
62047984,Yellowface,R.F. Kuang,"Kuang, R.F.",,="0063250837",="9780063250833",4,3.80,William Morrow,Hardcover,336,2023,2023,2026/11/04,2026/10/15,"satire, publishing",,read,"Razor-sharp publishing satire that never lets up.",,,,1,0
195790889,James,Percival Everett,"Everett, Percival",,="0385550367",="9780385550369",5,4.50,Doubleday,Hardcover,303,2024,2024,2026/11/28,2026/11/10,"literary-fiction, favorites",,read,"A stunning reimagining told with wit, urgency, and moral clarity.",,,,1,1
61273342,The Trees,Percival Everett,"Everett, Percival",,="164445064X",="9781644450642",4,4.08,Graywolf Press,Paperback,309,2021,2021,,2026/12/01,"literary-fiction",,currently-reading,"Just started—incisive dark satire.",,,,0,1
50623864,The Ministry for the Future,Kim Stanley Robinson,"Robinson, Kim Stanley",,="0316300136",="9780316300131",0,3.88,Orbit,Hardcover,563,2020,2020,,2026/12/05,"cli-fi, sci-fi",,to-read,"",,,,0,0
58065033,Lessons in Chemistry,Bonnie Garmus,"Garmus, Bonnie",,="038554734X",="9780385547345",4,4.31,Doubleday,Hardcover,400,2022,2022,2026/06/18,2026/05/29,"historical-fiction",,read,"Sharp, spirited protagonist and brisk pacing.",,,,1,0
`;
