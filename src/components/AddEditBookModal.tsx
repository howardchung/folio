import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookPlus, Check, Loader2, Pencil, Search, Star, X } from 'lucide-react';
import { Book, BookStatus } from '../types';
import { normalizeAuthorId } from '../data/initialData';
import { OpenLibrarySearchItem, searchBooksCatalog } from '../utils/bookApi';
import { BookCover } from './BookCover';

interface AddEditBookModalProps {
  initialBook?: Book;
  initialQuery?: string;
  existingBooks?: Book[];
  onClose: () => void;
  onSave: (book: Book, followAuthor: boolean) => void;
}

export const AddEditBookModal: React.FC<AddEditBookModalProps> = ({
  initialBook,
  initialQuery = '',
  existingBooks = [],
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialBook);
  const today = new Date().toISOString().slice(0, 10);

  const [mode, setMode] = useState<'search' | 'manual'>(isEditing ? 'manual' : 'search');
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<OpenLibrarySearchItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const [title, setTitle] = useState(initialBook?.title || '');
  const [author, setAuthor] = useState(initialBook?.author || '');
  const [status, setStatus] = useState<BookStatus>(initialBook?.status || 'read');
  const [rating, setRating] = useState<number>(initialBook?.rating || 0);
  const [dateRead, setDateRead] = useState(initialBook?.dateRead || (initialBook ? '' : today));
  const [yearPublished, setYearPublished] = useState(
    initialBook?.yearPublished ? String(initialBook.yearPublished) : ''
  );
  const [pages, setPages] = useState(initialBook?.pages ? String(initialBook.pages) : '');
  const [publisher, setPublisher] = useState(initialBook?.publisher || '');
  const [isbn13, setIsbn13] = useState(initialBook?.isbn13 || '');
  const [coverUrl, setCoverUrl] = useState(initialBook?.coverUrl || '');
  const [sourceUrl, setSourceUrl] = useState(initialBook?.sourceUrl || '');
  const [notes, setNotes] = useState(initialBook?.notes || '');
  const [followAuthor, setFollowAuthor] = useState(!isEditing);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isEditing && mode === 'search') {
      searchInputRef.current?.focus();
    }
  }, [isEditing, mode]);

  const existingKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const b of existingBooks) {
      if (b.isbn13) keys.add(`isbn:${b.isbn13}`);
      keys.add(`ta:${b.title.toLowerCase().trim()}::${normalizeAuthorId(b.author)}`);
    }
    return keys;
  }, [existingBooks]);

  const isAlreadyInLibrary = (item: OpenLibrarySearchItem) => {
    if (item.isbn13 && existingKeys.has(`isbn:${item.isbn13}`)) return true;
    return existingKeys.has(
      `ta:${item.title.toLowerCase().trim()}::${normalizeAuthorId(item.author)}`
    );
  };

  const runSearch = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setHasSearched(false);
      setSearchError(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchError(null);
    try {
      const items = await searchBooksCatalog(q, controller.signal);
      if (controller.signal.aborted) return;
      setSearchResults(items);
      setHasSearched(true);
    } catch (err) {
      if (controller.signal.aborted) return;
      setSearchError(err instanceof Error ? err.message : 'Catalog lookup failed.');
      setSearchResults([]);
      setHasSearched(true);
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  };

  // Debounced live search as user types
  useEffect(() => {
    if (isEditing || mode !== 'search') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      abortRef.current?.abort();
      setSearchResults([]);
      setHasSearched(false);
      setSearchError(null);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, mode, isEditing]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleCatalogSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchQuery);
  };

  const handleQuickAdd = (item: OpenLibrarySearchItem, quickStatus: BookStatus) => {
    const newBook: Book = {
      id: `bk-${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now().toString(36)}`,
      title: item.title,
      author: item.author,
      status: quickStatus,
      rating: 0,
      dateRead: quickStatus === 'read' ? today : undefined,
      dateAdded: today,
      yearPublished: item.yearPublished,
      pages: item.pages,
      publisher: item.publisher,
      isbn13: item.isbn13,
      shelves: [],
      notes: item.description,
      coverUrl: item.coverUrl,
      sourceUrl: item.sourceUrl,
      source: 'openlibrary',
    };

    onSave(newBook, followAuthor);
  };

  const customizeCatalogItem = (item: OpenLibrarySearchItem) => {
    setTitle(item.title);
    setAuthor(item.author);
    setYearPublished(item.yearPublished ? String(item.yearPublished) : '');
    setPages(item.pages ? String(item.pages) : '');
    setPublisher(item.publisher || '');
    setIsbn13(item.isbn13 || '');
    setCoverUrl(item.coverUrl || '');
    setSourceUrl(item.sourceUrl || '');
    setNotes(item.description || '');
    setMode('manual');
  };

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim()) return;

    const book: Book = {
      id:
        initialBook?.id ||
        `bk-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now().toString(36)}`,
      title: title.trim(),
      author: author.trim(),
      status,
      rating,
      dateRead: status === 'read' && dateRead ? dateRead : undefined,
      dateAdded: initialBook?.dateAdded || today,
      yearPublished: yearPublished ? Number.parseInt(yearPublished, 10) || undefined : undefined,
      pages: pages ? Number.parseInt(pages, 10) || undefined : undefined,
      publisher: publisher.trim() || undefined,
      isbn13: isbn13.trim() || undefined,
      shelves: initialBook?.shelves || [],
      notes: notes.trim() || undefined,
      coverUrl: coverUrl.trim() || undefined,
      sourceUrl: sourceUrl.trim() || undefined,
      source: initialBook?.source || (coverUrl ? 'openlibrary' : 'manual'),
    };

    onSave(book, followAuthor);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-book-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-[#E3E7EE] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#E8ECF2] space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2
              id="add-book-modal-title"
              className="font-serif text-2xl font-semibold text-[#11161F]"
            >
              {isEditing ? 'Edit Book Entry' : 'Search & Add Books'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F0F3F8] hover:text-[#11161F] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {!isEditing && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 rounded-lg bg-[#EAEFF5]">
                <button
                  type="button"
                  onClick={() => setMode('search')}
                  className={`min-h-[36px] px-3.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    mode === 'search'
                      ? 'bg-white text-[#11161F] shadow-xs'
                      : 'text-[#4B5565] hover:text-[#11161F]'
                  }`}
                >
                  Search Catalog
                </button>
                <button
                  type="button"
                  onClick={() => setMode('manual')}
                  className={`min-h-[36px] px-3.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    mode === 'manual'
                      ? 'bg-white text-[#11161F] shadow-xs'
                      : 'text-[#4B5565] hover:text-[#11161F]'
                  }`}
                >
                  Manual Entry
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#4B5565] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={followAuthor}
                  onChange={(e) => setFollowAuthor(e.target.checked)}
                  className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1D4E89]"
                />
                <span>Also follow author for new releases</span>
              </label>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {!isEditing && mode === 'search' ? (
            <div className="space-y-4">
              <form onSubmit={handleCatalogSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    id="book-catalog-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by book title, author, or ISBN..."
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-lg border border-[#D4DCE8] bg-[#F7F8FA] text-sm text-[#11161F] placeholder:text-[#6B7280] focus:bg-white focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || searchQuery.trim().length < 2}
                  className="min-h-[44px] px-4 rounded-lg bg-[#11161F] text-white text-sm font-medium hover:bg-[#232B3A] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
                >
                  {searching && <Loader2 className="w-4 h-4 animate-spin" />}
                  Search
                </button>
              </form>

              {searchError && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                  {searchError}
                </div>
              )}

              {searching && searchResults.length === 0 && (
                <div className="divide-y divide-[#EEF1F5] border border-[#E3E7EE] rounded-xl bg-white">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className="p-4 flex items-start gap-4 animate-pulse">
                      <div className="w-14 h-[84px] rounded-md bg-[#EAEFF5] shrink-0" />
                      <div className="flex-1 space-y-2.5 py-1">
                        <div className="h-4 w-2/3 rounded bg-[#EAEFF5]" />
                        <div className="h-3 w-1/3 rounded bg-[#F0F3F8]" />
                        <div className="h-3 w-1/2 rounded bg-[#F0F3F8]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!searching && !hasSearched && searchQuery.trim().length < 2 && (
                <div className="py-10 text-center space-y-3">
                  <BookPlus className="w-8 h-8 mx-auto text-[#6B7280]" />
                  <p className="text-sm font-medium text-[#11161F]">
                    Search Open Library &amp; Google Books
                  </p>
                  <p className="text-xs text-[#6B7280] max-w-sm mx-auto leading-relaxed">
                    Type any title, author name, or ISBN to add books directly as Read, Reading, or Want to Read—or switch to Manual Entry to log a custom edition.
                  </p>
                </div>
              )}

              {!searching && hasSearched && searchResults.length === 0 && !searchError && (
                <div className="py-10 text-center space-y-3 border border-[#E3E7EE] rounded-xl bg-[#F7F8FA]">
                  <p className="text-sm font-medium text-[#11161F]">
                    No catalog matches for &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTitle(searchQuery.trim());
                      setMode('manual');
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[#1D4E89] text-white text-xs font-medium hover:bg-[#163D6B] transition-colors cursor-pointer"
                  >
                    Enter &ldquo;{searchQuery.trim()}&rdquo; Manually
                  </button>
                </div>
              )}

              {searchResults.length > 0 && (
                <div className="border border-[#E3E7EE] rounded-xl divide-y divide-[#EEF1F5] bg-white">
                  {searchResults.map((item) => {
                    const alreadyAdded = isAlreadyInLibrary(item);
                    return (
                      <div
                        key={item.key}
                        className="p-4 flex flex-col sm:flex-row sm:items-start gap-4 justify-between hover:bg-[#FAFBFD] transition-colors"
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <BookCover
                            title={item.title}
                            author={item.author}
                            coverUrl={item.coverUrl}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-serif text-base font-semibold text-[#11161F] leading-snug">
                              {item.title}
                            </p>
                            <p className="text-xs sm:text-sm text-[#4B5565]">{item.author}</p>
                            <p className="mt-1 text-xs font-mono text-[#6B7280] tabular-nums">
                              {[
                                item.yearPublished,
                                item.pages ? `${item.pages} pp` : null,
                                item.publisher,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                            {item.description && (
                              <p className="mt-1.5 text-xs text-[#6B7280] line-clamp-2 leading-relaxed">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap sm:flex-col items-center sm:items-end gap-1.5 shrink-0 pl-[70px] sm:pl-0">
                          {alreadyAdded ? (
                            <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3 text-xs font-medium text-[#15803D]">
                              <Check className="w-4 h-4" />
                              In Library
                            </span>
                          ) : (
                            <>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleQuickAdd(item, 'read')}
                                  className="min-h-[36px] px-3 rounded-lg bg-[#1D4E89] text-white text-xs font-medium hover:bg-[#163D6B] transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  + Read
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickAdd(item, 'currently-reading')}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-[#D4DCE8] bg-white text-[#11161F] text-xs font-medium hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Reading
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickAdd(item, 'to-read')}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-[#D4DCE8] bg-white text-[#11161F] text-xs font-medium hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Want
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => customizeCatalogItem(item)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280] hover:text-[#11161F] py-1 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                Rate &amp; edit details
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Manual / Edit Form */
            <form id="book-details-form" onSubmit={handleSubmitManual} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bk-title" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                    Book Title *
                  </label>
                  <input
                    id="bk-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Piranesi"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4DCE8] text-sm text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="bk-author" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                    Author *
                  </label>
                  <input
                    id="bk-author"
                    type="text"
                    required
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="e.g., Susanna Clarke"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D4DCE8] text-sm text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-medium text-[#4B5565] mb-1.5">Reading Status</span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EEF1F5]">
                    {(
                      [
                        { value: 'read', label: 'Read' },
                        { value: 'currently-reading', label: 'Reading' },
                        { value: 'to-read', label: 'Want' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setStatus(opt.value)}
                        className={`min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          status === opt.value
                            ? 'bg-white text-[#11161F] shadow-xs'
                            : 'text-[#4B5565] hover:text-[#11161F]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#4B5565] mb-1.5">Your Rating</span>
                  <div className="flex items-center gap-1 min-h-[44px]">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Rate ${star} stars`}
                        onClick={() => setRating(rating === star ? 0 : star)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md hover:bg-[#F0F3F8] transition-colors cursor-pointer"
                      >
                        <Star
                          className={`w-5 h-5 ${
                            star <= rating
                              ? 'fill-[#B45309] text-[#B45309]'
                              : 'text-[#CBD5E1]'
                          }`}
                        />
                      </button>
                    ))}
                    {rating > 0 && (
                      <span className="ml-1 font-mono text-xs text-[#6B7280] tabular-nums">
                        {rating}/5
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="bk-date-read" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                    Date Read
                  </label>
                  <input
                    id="bk-date-read"
                    type="date"
                    value={dateRead}
                    disabled={status !== 'read'}
                    onChange={(e) => setDateRead(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 rounded-lg border border-[#D4DCE8] text-xs font-mono text-[#11161F] disabled:opacity-45 focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="bk-year" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                    Published Year
                  </label>
                  <input
                    id="bk-year"
                    type="number"
                    min={1400}
                    max={2035}
                    value={yearPublished}
                    onChange={(e) => setYearPublished(e.target.value)}
                    placeholder="2024"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="bk-pages" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                    Pages
                  </label>
                  <input
                    id="bk-pages"
                    type="number"
                    min={1}
                    max={5000}
                    value={pages}
                    onChange={(e) => setPages(e.target.value)}
                    placeholder="320"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="bk-isbn" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                    ISBN-13
                  </label>
                  <input
                    id="bk-isbn"
                    type="text"
                    value={isbn13}
                    onChange={(e) => setIsbn13(e.target.value)}
                    placeholder="978..."
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-xs font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="bk-notes" className="block text-xs font-medium text-[#4B5565] mb-1.5">
                  Notes or Review
                </label>
                <textarea
                  id="bk-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Key themes, favorite passages, or why you picked it up..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4DCE8] text-sm text-[#11161F] focus:border-[#1D4E89] focus:outline-none resize-none"
                />
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F7F8FA] border-t border-[#E8ECF2] flex items-center justify-end gap-3">
          {!isEditing && mode === 'search' ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-[#11161F] text-white text-sm font-medium hover:bg-[#232B3A] transition-colors cursor-pointer"
            >
              Done
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium text-[#4B5565] hover:text-[#11161F] hover:bg-[#EAEFF5] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="book-details-form"
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] transition-colors cursor-pointer"
              >
                {isEditing ? 'Save Changes' : 'Add to Library'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
