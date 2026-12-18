import React, { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus, Search, Star, Trash2, Upload } from 'lucide-react';
import { Book, BookStatus } from '../types';
import { formatReleaseDate } from '../data/initialData';
import { BookCover } from './BookCover';

interface LibraryViewProps {
  books: Book[];
  onAddBook: (initialQuery?: string) => void;
  onEditBook: (book: Book) => void;
  onDeleteBook: (bookId: string) => void;
  onUpdateStatus: (bookId: string, status: BookStatus) => void;
  onUpdateRating: (bookId: string, rating: number) => void;
  onOpenGoodreadsImport: () => void;
}

const STATUS_LABELS: Record<BookStatus, string> = {
  read: 'Read',
  'currently-reading': 'Reading',
  'to-read': 'Want to Read',
};

function getBookDetailsUrl(book: Book): string {
  if (book.sourceUrl) return book.sourceUrl;
  const goodreadsMatch = book.source === 'goodreads' ? book.id.match(/^gr-(\d+)$/) : null;
  if (goodreadsMatch) {
    return `https://www.goodreads.com/book/show/${goodreadsMatch[1]}`;
  }
  const isbn = book.isbn13 || book.isbn;
  if (isbn) {
    return `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}`;
  }
  return `https://openlibrary.org/search?q=${encodeURIComponent(`${book.title} ${book.author}`)}`;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  onAddBook,
  onEditBook,
  onDeleteBook,
  onUpdateStatus,
  onUpdateRating,
  onOpenGoodreadsImport,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | BookStatus>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'rating' | 'title' | 'author' | 'year'>('recent');

  const counts = useMemo(() => {
    return {
      all: books.length,
      read: books.filter((b) => b.status === 'read').length,
      'currently-reading': books.filter((b) => b.status === 'currently-reading').length,
      'to-read': books.filter((b) => b.status === 'to-read').length,
    };
  }, [books]);

  const totalPagesRead = useMemo(
    () =>
      books
        .filter((b) => b.status === 'read' && b.pages)
        .reduce((sum, b) => sum + (b.pages || 0), 0),
    [books]
  );

  const avgRating = useMemo(() => {
    const rated = books.filter((b) => b.rating > 0);
    if (rated.length === 0) return null;
    const sum = rated.reduce((acc, b) => acc + b.rating, 0);
    return (sum / rated.length).toFixed(1);
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = books.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.shelves.some((s) => s.toLowerCase().includes(q)) ||
        (b.notes || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'rating':
          return b.rating - a.rating || a.title.localeCompare(b.title);
        case 'title':
          return a.title.localeCompare(b.title);
        case 'author':
          return a.author.localeCompare(b.author) || a.title.localeCompare(b.title);
        case 'year':
          return (b.yearPublished || 0) - (a.yearPublished || 0);
        case 'recent':
        default: {
          const dateA = a.dateRead || a.dateAdded || '';
          const dateB = b.dateRead || b.dateAdded || '';
          return dateB.localeCompare(dateA);
        }
      }
    });
  }, [books, statusFilter, search, sortBy]);

  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#11161F]">
            Reading Library
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#4B5565] font-mono tabular-nums">
            <span>{counts.read} books read</span>
            <span aria-hidden="true">·</span>
            <span>{totalPagesRead.toLocaleString()} pages</span>
            {avgRating && (
              <>
                <span aria-hidden="true">·</span>
                <span>{avgRating} avg rating</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onAddBook(search.trim() || undefined)}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Search &amp; Add Book
          </button>
        </div>
      </section>

      {/* Controls */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-lg bg-[#EAEFF5] overflow-x-auto max-w-full">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'read', label: `Read (${counts.read})` },
              { id: 'currently-reading', label: `Reading (${counts['currently-reading']})` },
              { id: 'to-read', label: `Want (${counts['to-read']})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-[#11161F] shadow-xs'
                  : 'text-[#4B5565] hover:text-[#11161F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter title, author, shelf..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[#D4DCE8] bg-white text-sm text-[#11161F] placeholder:text-[#6B7280] focus:border-[#1D4E89] focus:outline-none"
            />
          </div>

          <select
            aria-label="Sort books"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'recent' | 'rating' | 'title' | 'author' | 'year')
            }
            className="min-h-[40px] px-3 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] focus:border-[#1D4E89] focus:outline-none shrink-0"
          >
            <option value="recent">Sort: Recent</option>
            <option value="rating">Sort: Rating</option>
            <option value="author">Sort: Author</option>
            <option value="title">Sort: Title</option>
            <option value="year">Sort: Year</option>
          </select>
        </div>
      </section>

      {/* Book List */}
      {filteredBooks.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E3E7EE] p-10 text-center max-w-lg mx-auto">
          <p className="font-serif text-xl font-semibold text-[#11161F]">
            {books.length === 0 ? 'Your library is empty' : 'No matching books in your library'}
          </p>
          <p className="mt-2 text-sm text-[#4B5565]">
            {books.length === 0
              ? 'Search Open Library and Google Books to add books, enter them manually, or import your Goodreads CSV export.'
              : search.trim()
                ? `Search the online book catalog to add "${search.trim()}" to your library.`
                : 'Try adjusting your status filter or add a new book.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onAddBook(search.trim() || undefined)}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {search.trim() ? `Search Catalog for "${search.trim()}"` : 'Search & Add Book'}
            </button>
            <button
              type="button"
              onClick={onOpenGoodreadsImport}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#D4DCE8] bg-white text-sm font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Import Goodreads CSV
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#E3E7EE] divide-y divide-[#EEF1F5]">
          {filteredBooks.map((book) => (
            <article
              key={book.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 justify-between hover:bg-[#FAFBFD] transition-colors"
            >
              <div className="flex items-start gap-4 min-w-0 flex-1">
                <BookCover
                  title={book.title}
                  author={book.author}
                  coverUrl={book.coverUrl}
                  size="sm"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span
                      className={`font-medium ${
                        book.status === 'read'
                          ? 'text-[#15803D]'
                          : book.status === 'currently-reading'
                            ? 'text-[#B45309]'
                            : 'text-[#475569]'
                      }`}
                    >
                      {STATUS_LABELS[book.status]}
                    </span>
                    {book.dateRead && book.status === 'read' && (
                      <>
                        <span className="text-[#94A3B8]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-[#6B7280] tabular-nums">
                          Finished {formatReleaseDate(book.dateRead, 'day')}
                        </span>
                      </>
                    )}
                    {book.yearPublished && (
                      <>
                        <span className="text-[#94A3B8]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-[#6B7280] tabular-nums">
                          {book.yearPublished}
                        </span>
                      </>
                    )}
                    {book.pages && (
                      <>
                        <span className="text-[#94A3B8]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-[#6B7280] tabular-nums">
                          {book.pages} pp
                        </span>
                      </>
                    )}
                    {book.source === 'goodreads' && (
                      <>
                        <span className="text-[#94A3B8]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#6B7280]">Goodreads import</span>
                      </>
                    )}
                  </div>

                  <h3 className="mt-1 font-serif text-lg font-semibold text-[#11161F] leading-snug">
                    {book.title}
                  </h3>
                  <p className="text-sm text-[#4B5565]">{book.author}</p>

                  {book.notes && (
                    <p className="mt-1.5 text-xs text-[#6B7280] line-clamp-2 max-w-2xl leading-relaxed">
                      {book.notes}
                    </p>
                  )}

                  {book.shelves.length > 0 && (
                    <p className="mt-1.5 text-xs text-[#6B7280]">
                      Shelves: {book.shelves.slice(0, 4).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Right controls: rating, status selector, edit/delete */}
              <div className="flex flex-wrap sm:flex-col items-center sm:items-end justify-between gap-2.5 shrink-0 pl-[72px] sm:pl-0">
                <div className="flex items-center gap-0.5" aria-label={`Rating for ${book.title}`}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => onUpdateRating(book.id, book.rating === star ? 0 : star)}
                      aria-label={`Set rating to ${star} stars`}
                      className="min-h-[32px] min-w-[28px] flex items-center justify-center rounded hover:bg-[#EEF1F5] transition-colors cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= book.rating
                            ? 'fill-[#B45309] text-[#B45309]'
                            : 'text-[#CBD5E1]'
                        }`}
                      />
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Reading status for ${book.title}`}
                    value={book.status}
                    onChange={(e) => onUpdateStatus(book.id, e.target.value as BookStatus)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  >
                    <option value="read">Read</option>
                    <option value="currently-reading">Reading</option>
                    <option value="to-read">Want to Read</option>
                  </select>

                  <a
                    href={getBookDetailsUrl(book)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View details for ${book.title}`}
                    className="inline-flex items-center gap-1 min-h-[36px] px-2 rounded-lg text-xs text-[#6B7280] hover:bg-[#EEF1F5] hover:text-[#11161F] transition-colors whitespace-nowrap"
                  >
                    Details
                    <ExternalLink className="w-3 h-3" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onEditBook(book)}
                    aria-label={`Edit ${book.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#EEF1F5] hover:text-[#11161F] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteBook(book.id)}
                    aria-label={`Remove ${book.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
