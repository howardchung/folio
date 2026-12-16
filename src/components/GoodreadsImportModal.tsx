import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload, X, Check } from 'lucide-react';
import { Book } from '../types';
import {
  GoodreadsParseResult,
  parseGoodreadsCsv,
  SAMPLE_GOODREADS_CSV,
} from '../utils/goodreadsParser';

interface GoodreadsImportModalProps {
  existingBooks: Book[];
  onClose: () => void;
  onImport: (books: Book[], autoFollowRule: 'high-rated' | 'all' | 'none') => void;
}

export const GoodreadsImportModal: React.FC<GoodreadsImportModalProps> = ({
  existingBooks,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [parseResult, setParseResult] = useState<GoodreadsParseResult | null>(null);
  const [autoFollowRule, setAutoFollowRule] = useState<'high-rated' | 'all' | 'none'>('high-rated');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const existingKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const b of existingBooks) {
      if (b.isbn13) keys.add(`isbn:${b.isbn13}`);
      keys.add(`ta:${b.title.toLowerCase().trim()}::${b.author.toLowerCase().trim()}`);
    }
    return keys;
  }, [existingBooks]);

  const dedupeStats = useMemo(() => {
    if (!parseResult) return { newBooks: [] as Book[], duplicateCount: 0 };
    const newBooks: Book[] = [];
    let duplicateCount = 0;

    for (const b of parseResult.books) {
      const byIsbn = b.isbn13 && existingKeys.has(`isbn:${b.isbn13}`);
      const byTitleAuthor = existingKeys.has(
        `ta:${b.title.toLowerCase().trim()}::${b.author.toLowerCase().trim()}`
      );
      if (byIsbn || byTitleAuthor) {
        duplicateCount++;
      } else {
        newBooks.push(b);
      }
    }
    return { newBooks, duplicateCount };
  }, [parseResult, existingKeys]);

  const processCsvText = (text: string, name: string) => {
    setErrorMessage(null);
    const result = parseGoodreadsCsv(text);
    if (result.books.length === 0) {
      setErrorMessage(result.warnings[0] || 'No valid books found in that CSV file.');
      setParseResult(null);
      return;
    }
    setFileName(name);
    setParseResult(result);
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv') && !file.type.includes('text')) {
      setErrorMessage('Please select a Goodreads CSV file (.csv).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      processCsvText(content, file.name);
    };
    reader.onerror = () => setErrorMessage('Unable to read that file. Please try again.');
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_GOODREADS_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'goodreads_library_export_sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirm = () => {
    if (!parseResult || dedupeStats.newBooks.length === 0) return;
    onImport(dedupeStats.newBooks, autoFollowRule);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goodreads-import-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-[#E3E7EE] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#E8ECF2]">
          <div>
            <h2
              id="goodreads-import-title"
              className="font-serif text-2xl font-semibold text-[#11161F]"
            >
              Import from Goodreads
            </h2>
            <p className="mt-1 text-sm text-[#4B5565]">
              Upload your <span className="font-mono text-xs">goodreads_library_export.csv</span> from My Books → Import and Export.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Goodreads importer"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-2 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F0F3F8] hover:text-[#11161F] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
              isDragging
                ? 'border-[#1D4E89] bg-[#1D4E89]/5'
                : 'border-[#CBD5E1] bg-[#F7F8FA]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <FileSpreadsheet className="w-8 h-8 mx-auto text-[#1D4E89]" />
            <p className="mt-3 text-sm font-medium text-[#11161F]">
              {fileName ? `Loaded: ${fileName}` : 'Drop your Goodreads CSV export here'}
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">
              Parsed locally in your browser—books, ratings, shelves, dates read, and ISBNs.
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                Choose CSV File
              </button>
              <button
                type="button"
                onClick={() => processCsvText(SAMPLE_GOODREADS_CSV, 'goodreads_sample_export.csv')}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#D4DCE8] bg-white text-[#11161F] text-sm font-medium hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
              >
                Load Sample Export
              </button>
              <button
                type="button"
                onClick={handleDownloadSample}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-sm text-[#4B5565] hover:text-[#11161F] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download Sample CSV
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
            >
              {errorMessage}
            </div>
          )}

          {/* Preview summary */}
          {parseResult && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#E8ECF2]">
                <div>
                  <p className="text-xs text-[#6B7280]">New books</p>
                  <p className="mt-0.5 font-mono text-2xl font-semibold text-[#11161F] tabular-nums">
                    {dedupeStats.newBooks.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280]">Read</p>
                  <p className="mt-0.5 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
                    {parseResult.shelfCounts.read}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280]">Authors found</p>
                  <p className="mt-0.5 font-mono text-2xl font-semibold text-[#1D4E89] tabular-nums">
                    {parseResult.uniqueAuthors.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6B7280]">Duplicates skipped</p>
                  <p className="mt-0.5 font-mono text-2xl font-semibold text-[#6B7280] tabular-nums">
                    {dedupeStats.duplicateCount}
                  </p>
                </div>
              </div>

              {/* Author follow rule */}
              <div>
                <p className="text-sm font-semibold text-[#11161F]">
                  Follow authors automatically
                </p>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Choose which authors from this Goodreads export should be tracked for upcoming book releases.
                </p>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: 'high-rated' as const,
                      title: '4–5 star or 2+ books',
                      desc: 'Recommended',
                    },
                    {
                      id: 'all' as const,
                      title: 'All imported authors',
                      desc: `${parseResult.uniqueAuthors.length} authors`,
                    },
                    {
                      id: 'none' as const,
                      title: 'Import books only',
                      desc: 'Choose manually later',
                    },
                  ].map((opt) => {
                    const active = autoFollowRule === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAutoFollowRule(opt.id)}
                        className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1D4E89] bg-[#1D4E89]/5 text-[#11161F]'
                            : 'border-[#E3E7EE] bg-white text-[#4B5565] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{opt.title}</span>
                          {active && <Check className="w-4 h-4 text-[#1D4E89] shrink-0" />}
                        </div>
                        <span className="block mt-0.5 text-xs text-[#6B7280]">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Preview table */}
              <div>
                <p className="text-xs font-medium text-[#6B7280] mb-2">
                  Preview ({Math.min(6, dedupeStats.newBooks.length)} of {dedupeStats.newBooks.length} new entries)
                </p>
                <div className="divide-y divide-[#EEF1F5] border-t border-b border-[#E8ECF2]">
                  {dedupeStats.newBooks.slice(0, 6).map((book) => (
                    <div
                      key={book.id}
                      className="py-2.5 flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#11161F] truncate">{book.title}</p>
                        <p className="text-xs text-[#6B7280] truncate">
                          {book.author}
                          {book.yearPublished ? ` · ${book.yearPublished}` : ''}
                          {book.pages ? ` · ${book.pages} pp` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono text-xs text-[#4B5565] tabular-nums">
                        <span>
                          {book.status === 'read'
                            ? 'Read'
                            : book.status === 'currently-reading'
                              ? 'Reading'
                              : 'Want to Read'}
                        </span>
                        {book.rating > 0 && <span className="ml-2 text-[#11161F]">{book.rating}★</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F7F8FA] border-t border-[#E8ECF2] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium text-[#4B5565] hover:text-[#11161F] hover:bg-[#EAEFF5] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parseResult || dedupeStats.newBooks.length === 0}
            onClick={handleConfirm}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            {parseResult
              ? `Import ${dedupeStats.newBooks.length} Book${dedupeStats.newBooks.length === 1 ? '' : 's'}`
              : 'Import Books'}
          </button>
        </div>
      </div>
    </div>
  );
};
