import React, { useState } from 'react';
import { Loader2, Search, Star, X } from 'lucide-react';
import { Book, BookStatus } from '../types';
import { OpenLibrarySearchItem, searchOpenLibraryBooks } from '../utils/bookApi';
import { BookCover } from './BookCover';

interface AddEditBookModalProps {
  initialBook?: Book;
  onClose: () => void;
  onSave: (book: Book, followAuthor: boolean) => void;
}

export const AddEditBookModal: React.FC<AddEditBookModalProps> = ({
  initialBook,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialBook);
  const today = new Date().toISOString().slice(0, 10);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<OpenLibrarySearchItem[]>([]);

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
  const [notes, setNotes] = useState(initialBook?.notes || '');
  const [followAuthor, setFollowAuthor] = useState(!isEditing);

  const handleCatalogSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const items = await searchOpenLibraryBooks(searchQuery);
      setSearchResults(items);
      if (items.length === 0) {
        setSearchError('No matching titles found on Open Library. You can enter the details below.');
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Catalog lookup failed.');
    } finally {
      setSearching(false);
    }
  };

  const applyCatalogItem = (item: OpenLibrarySearchItem) => {
    setTitle(item.title);
    setAuthor(item.author);
    if (item.yearPublished) setYearPublished(String(item.yearPublished));
    if (item.pages) setPages(String(item.pages));
    if (item.publisher) setPublisher(item.publisher);
    if (item.isbn13) setIsbn13(item.isbn13);
    if (item.coverUrl) setCoverUrl(item.coverUrl);
    setSearchResults([]);
  };

  const handleSubmit = (e: React.FormEvent) => {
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
      source: initialBook?.source || (searchResults.length > 0 ? 'openlibrary' : 'manual'),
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
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#E8ECF2]">
          <h2 id="add-book-modal-title" className="font-serif text-2xl font-semibold text-[#11161F]">
            {isEditing ? 'Edit Book Entry' : 'Add a Book'}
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

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Open Library Search (only when adding) */}
          {!isEditing && (
            <div className="space-y-3">
              <label htmlFor="ol-search" className="block text-sm font-medium text-[#11161F]">
                Search Open Library catalog
              </label>
              <form onSubmit={handleCatalogSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="ol-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Title, author, or ISBN..."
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

              {searchError && <p className="text-xs text-[#B45309]">{searchError}</p>}

              {searchResults.length > 0 && (
                <div className="border border-[#E3E7EE] rounded-xl divide-y divide-[#EEF1F5] max-h-60 overflow-y-auto bg-white">
                  {searchResults.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => applyCatalogItem(item)}
                      className="w-full flex items-center gap-3 p-3 text-left hover:bg-[#F7F8FA] transition-colors cursor-pointer"
                    >
                      <BookCover
                        title={item.title}
                        author={item.author}
                        coverUrl={item.coverUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#11161F] truncate">{item.title}</p>
                        <p className="text-xs text-[#6B7280] truncate">
                          {item.author}
                          {item.yearPublished ? ` · ${item.yearPublished}` : ''}
                          {item.pages ? ` · ${item.pages} pp` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#1D4E89] shrink-0">Select</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Manual / Prefilled Details Form */}
          <form id="book-details-form" onSubmit={handleSubmit} className="space-y-4">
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

            {!isEditing && (
              <label className="flex items-center gap-2.5 text-sm text-[#11161F] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={followAuthor}
                  onChange={(e) => setFollowAuthor(e.target.checked)}
                  className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1D4E89]"
                />
                <span>Follow this author for upcoming book releases</span>
              </label>
            )}
          </form>
        </div>

        <div className="px-6 py-4 bg-[#F7F8FA] border-t border-[#E8ECF2] flex items-center justify-end gap-3">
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
        </div>
      </div>
    </div>
  );
};
