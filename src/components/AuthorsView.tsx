import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Search,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AuthorSummary, ReleaseBook } from '../types';
import { formatReleaseDate, getReleaseTiming, normalizeAuthorId } from '../data/initialData';

interface AuthorsViewProps {
  authorSummaries: AuthorSummary[];
  releases: ReleaseBook[];
  authorLastChecked: Record<string, string>;
  onToggleFollow: (authorName: string) => void;
  onFollowMultiple: (authorNames: string[]) => void;
  onAddCustomAuthor: (authorName: string) => void;
  onDownloadStateFile: () => void;
}

function formatLastChecked(iso?: string): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const AuthorsView: React.FC<AuthorsViewProps> = ({
  authorSummaries,
  releases,
  authorLastChecked,
  onToggleFollow,
  onFollowMultiple,
  onAddCustomAuthor,
  onDownloadStateFile,
}) => {
  const [filter, setFilter] = useState<'all' | 'following' | 'suggested'>('all');
  const [search, setSearch] = useState('');
  const [newAuthorName, setNewAuthorName] = useState('');
  const [expandedAuthorId, setExpandedAuthorId] = useState<string | null>(null);

  const releasesByAuthor = useMemo(() => {
    const map = new Map<string, ReleaseBook[]>();
    for (const r of releases) {
      const id = normalizeAuthorId(r.author);
      const list = map.get(id) || [];
      list.push(r);
      map.set(id, list);
    }
    return map;
  }, [releases]);

  const followingCount = useMemo(
    () => authorSummaries.filter((a) => a.isFollowing).length,
    [authorSummaries]
  );

  const suggestedAuthors = useMemo(
    () => authorSummaries.filter((a) => !a.isFollowing && a.suggestedToFollow),
    [authorSummaries]
  );

  const filteredAuthors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return authorSummaries.filter((a) => {
      if (filter === 'following' && !a.isFollowing) return false;
      if (filter === 'suggested' && (!a.suggestedToFollow || a.isFollowing)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.books.some((b) => b.title.toLowerCase().includes(q))
      );
    });
  }, [authorSummaries, filter, search]);

  const handleAddAuthorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAuthorName.trim();
    if (!trimmed) return;
    onAddCustomAuthor(trimmed);
    setNewAuthorName('');
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#11161F]">
            Authors to Follow
          </h1>
          <p className="mt-2 text-sm text-[#4B5565] max-w-2xl">
            Automatically built from the books in your library. Followed authors drive your release calendar and are read directly from <span className="font-mono text-xs">data/folio-state.json</span> by GitHub Actions.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadStateFile}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#D4DCE8] bg-white text-sm font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[#1D4E89]" />
          Export State JSON
        </button>
      </section>

      {/* Suggested Authors Callout (only shown when high-rated/repeat authors aren't followed yet) */}
      {suggestedAuthors.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#D4DCE8] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#11161F]">
              {suggestedAuthors.length} recommended author{suggestedAuthors.length === 1 ? '' : 's'} from your library
            </p>
            <p className="mt-1 text-xs text-[#4B5565]">
              Based on books you rated 4–5 stars or authors you&apos;ve read multiple times:{' '}
              <span className="text-[#11161F] font-medium">
                {suggestedAuthors
                  .slice(0, 4)
                  .map((a) => a.name)
                  .join(', ')}
                {suggestedAuthors.length > 4 ? ` +${suggestedAuthors.length - 4} more` : ''}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onFollowMultiple(suggestedAuthors.map((a) => a.name))}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#1D4E89] text-white text-xs font-medium hover:bg-[#163D6B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            Follow All Suggested
          </button>
        </section>
      )}

      {/* Filter bar + Quick Follow Input */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-lg bg-[#EAEFF5] self-start">
          {(
            [
              { id: 'all', label: `All (${authorSummaries.length})` },
              { id: 'following', label: `Following (${followingCount})` },
              { id: 'suggested', label: `Suggested (${suggestedAuthors.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-3.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#11161F] shadow-xs'
                  : 'text-[#4B5565] hover:text-[#11161F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative sm:w-56">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search authors..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[#D4DCE8] bg-white text-sm text-[#11161F] placeholder:text-[#6B7280] focus:border-[#1D4E89] focus:outline-none"
            />
          </div>

          <form onSubmit={handleAddAuthorSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={newAuthorName}
              onChange={(e) => setNewAuthorName(e.target.value)}
              placeholder="Add author to follow..."
              className="flex-1 sm:w-52 min-h-[40px] px-3 rounded-lg border border-[#D4DCE8] bg-white text-sm text-[#11161F] placeholder:text-[#6B7280] focus:border-[#1D4E89] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newAuthorName.trim()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#11161F] text-white text-xs font-medium hover:bg-[#232B3A] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Follow
            </button>
          </form>
        </div>
      </section>

      {/* Author Directory */}
      {filteredAuthors.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E3E7EE] p-10 text-center max-w-lg mx-auto">
          <p className="font-serif text-xl font-semibold text-[#11161F]">No authors in this view</p>
          <p className="mt-2 text-sm text-[#4B5565]">
            Add books or import your Goodreads library to populate authors automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#E3E7EE] divide-y divide-[#EEF1F5]">
          {filteredAuthors.map((author) => {
            const authorReleases = releasesByAuthor.get(author.id) || [];
            const upcomingRelease = authorReleases
              .filter((r) => getReleaseTiming(r.releaseDate).isUpcoming)
              .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))[0];
            const lastCheckedIso = authorLastChecked[author.id];
            const formattedLastChecked = formatLastChecked(lastCheckedIso);
            const isExpanded = expandedAuthorId === author.id;

            return (
              <div key={author.id} className="p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-serif text-lg font-semibold text-[#11161F] truncate">
                        {author.name}
                      </h3>
                      {!author.isFollowing && author.suggestedToFollow && (
                        <span className="text-xs font-medium text-[#1D4E89] whitespace-nowrap">
                          Suggested
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B7280] font-mono tabular-nums">
                      <span>
                        {author.booksRead} read
                        {author.totalBooks > author.booksRead
                          ? ` / ${author.totalBooks} tracked`
                          : ''}
                      </span>
                      {author.avgRating !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#11161F] font-medium">
                            {author.avgRating.toFixed(1)}★ avg
                          </span>
                        </>
                      )}
                      {upcomingRelease && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B45309] font-medium">
                            Next book {formatReleaseDate(upcomingRelease.releaseDate, upcomingRelease.releaseDatePrecision)}
                          </span>
                        </>
                      )}
                      {formattedLastChecked ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            title={`Last release check: ${new Date(lastCheckedIso).toLocaleString()}`}
                          >
                            Updated {formattedLastChecked}
                          </span>
                        </>
                      ) : author.isFollowing ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Not checked yet</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {author.books.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedAuthorId(isExpanded ? null : author.id)}
                        className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg text-xs font-medium text-[#4B5565] hover:bg-[#F0F3F8] hover:text-[#11161F] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>
                          {author.books.length} book{author.books.length === 1 ? '' : 's'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleFollow(author.name)}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        author.isFollowing
                          ? 'bg-[#EEF1F5] text-[#11161F] hover:bg-[#E2E8F0]'
                          : 'bg-[#1D4E89] text-white hover:bg-[#163D6B]'
                      }`}
                    >
                      {author.isFollowing ? (
                        <>
                          <UserCheck className="w-4 h-4 text-[#15803D]" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded author books + releases */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-[#EEF1F5] grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <p className="text-xs font-semibold text-[#4B5565] mb-2">In your library</p>
                      <ul className="space-y-2">
                        {author.books.map((book) => (
                          <li
                            key={book.id}
                            className="flex items-center justify-between gap-3 text-sm"
                          >
                            <span className="text-[#11161F] truncate">{book.title}</span>
                            <span className="font-mono text-xs text-[#6B7280] shrink-0 tabular-nums">
                              {book.rating > 0 ? `${book.rating}★ · ` : ''}
                              {book.status === 'read'
                                ? 'Read'
                                : book.status === 'currently-reading'
                                  ? 'Reading'
                                  : 'Want'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-[#4B5565] mb-2">
                        Tracked releases from feed
                      </p>
                      {authorReleases.length === 0 ? (
                        <p className="text-xs text-[#6B7280]">
                          No new releases in the current feed yet.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {authorReleases.map((rel) => (
                            <li
                              key={rel.id}
                              className="flex items-center justify-between gap-3 text-sm"
                            >
                              <span className="text-[#11161F] truncate">{rel.title}</span>
                              <span className="font-mono text-xs text-[#1D4E89] shrink-0 tabular-nums">
                                {formatReleaseDate(rel.releaseDate, rel.releaseDatePrecision)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
