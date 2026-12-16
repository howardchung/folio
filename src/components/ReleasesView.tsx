import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Book, ReleaseBook } from '../types';
import { formatReleaseDate, getReleaseTiming, normalizeAuthorId } from '../data/initialData';
import { BookCover } from './BookCover';
import { PWAInstallButton } from './PWAInstallButton';

interface ReleasesViewProps {
  releases: ReleaseBook[];
  books: Book[];
  followedAuthorIds: Set<string>;
  followedAuthorCount: number;
  feedGeneratedAt?: string;
  isCheckingLive: boolean;
  liveCheckMessage?: string | null;
  onCheckLive: () => void;
  onOpenAddBook: () => void;
  onAddReleaseToLibrary: (release: ReleaseBook) => void;
  onNavigateTab: (tab: 'library' | 'authors' | 'automation') => void;
}

export const ReleasesView: React.FC<ReleasesViewProps> = ({
  releases,
  books,
  followedAuthorIds,
  followedAuthorCount,
  feedGeneratedAt,
  isCheckingLive,
  liveCheckMessage,
  onCheckLive,
  onOpenAddBook,
  onAddReleaseToLibrary,
  onNavigateTab,
}) => {
  const [timeFilter, setTimeFilter] = useState<'all' | 'upcoming' | 'recent'>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');

  // Filter releases to authors the user actually follows
  const followedReleases = useMemo(() => {
    return releases.filter((r) => followedAuthorIds.has(normalizeAuthorId(r.author)));
  }, [releases, followedAuthorIds]);

  const availableAuthors = useMemo(() => {
    const names = Array.from(new Set(followedReleases.map((r) => r.author)));
    return names.sort((a, b) => a.localeCompare(b));
  }, [followedReleases]);

  const libraryKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const b of books) {
      if (b.isbn13) keys.add(`isbn:${b.isbn13}`);
      keys.add(`ta:${b.title.toLowerCase().trim()}::${normalizeAuthorId(b.author)}`);
    }
    return keys;
  }, [books]);

  const isInLibrary = (release: ReleaseBook) => {
    if (release.isbn13 && libraryKeys.has(`isbn:${release.isbn13}`)) return true;
    return libraryKeys.has(`ta:${release.title.toLowerCase().trim()}::${normalizeAuthorId(release.author)}`);
  };

  const { upcoming, recent } = useMemo(() => {
    const filtered = followedReleases.filter((r) =>
      authorFilter === 'all' ? true : r.author === authorFilter
    );
    const up: ReleaseBook[] = [];
    const rec: ReleaseBook[] = [];

    for (const r of filtered) {
      const timing = getReleaseTiming(r.releaseDate);
      if (timing.isUpcoming) {
        up.push(r);
      } else {
        rec.push(r);
      }
    }

    // Upcoming sorted soonest first; recent sorted newest first
    up.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
    rec.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
    return { upcoming: up, recent: rec };
  }, [followedReleases, authorFilter]);

  const totalReadCount = useMemo(
    () => books.filter((b) => b.status === 'read').length,
    [books]
  );

  const featuredRelease =
    timeFilter !== 'recent' && upcoming.length > 0 ? upcoming[0] : null;
  const remainingUpcoming = featuredRelease ? upcoming.slice(1) : upcoming;

  const showUpcomingSection = timeFilter === 'all' || timeFilter === 'upcoming';
  const showRecentSection = timeFilter === 'all' || timeFilter === 'recent';

  const formattedFeedTime = feedGeneratedAt
    ? new Date(feedGeneratedAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <div className="space-y-8">
      {/* Editorial Header + KPI Strip */}
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#11161F]">
              Release Calendar
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#4B5565] leading-relaxed">
              New and forthcoming books by the authors you follow, updated automatically via GitHub Actions and ready for offline reading lists.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="toolbar" />
            <button
              type="button"
              onClick={onOpenAddBook}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#11161F] text-white text-sm font-medium hover:bg-[#232B3A] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              <span>Search &amp; Add Book</span>
            </button>
            <button
              type="button"
              onClick={onCheckLive}
              disabled={isCheckingLive || followedAuthorCount === 0}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-[#D4DCE8] bg-white text-sm font-medium text-[#11161F] hover:bg-[#F0F3F8] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isCheckingLive ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#1D4E89]" />
              ) : (
                <RefreshCw className="w-4 h-4 text-[#1D4E89]" />
              )}
              <span>{isCheckingLive ? 'Checking catalogs...' : 'Check for New Books'}</span>
            </button>
          </div>
        </div>

        {/* Full-width 4-column unboxed KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 py-4 border-y border-[#E3E7EE]">
          <div>
            <p className="text-xs text-[#6B7280]">Upcoming releases</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#11161F] tabular-nums">
              {upcoming.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6B7280]">Recently released</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#11161F] tabular-nums">
              {recent.length}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('authors')}
            className="text-left group cursor-pointer"
          >
            <p className="text-xs text-[#6B7280] group-hover:text-[#1D4E89] transition-colors">
              Authors followed
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#11161F] tabular-nums">
              {followedAuthorCount}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('library')}
            className="text-left group cursor-pointer"
          >
            <p className="text-xs text-[#6B7280] group-hover:text-[#1D4E89] transition-colors">
              Books read
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#11161F] tabular-nums">
              {totalReadCount}
            </p>
          </button>
        </div>

        {liveCheckMessage && (
          <p className="text-xs text-[#4B5565] font-medium">{liveCheckMessage}</p>
        )}
      </section>

      {/* Filter Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-lg bg-[#EAEFF5] self-start">
          {(
            [
              { id: 'all', label: 'All Releases' },
              { id: 'upcoming', label: `Upcoming (${upcoming.length})` },
              { id: 'recent', label: `Recently Out (${recent.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTimeFilter(tab.id)}
              className={`min-h-[36px] px-3.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                timeFilter === tab.id
                  ? 'bg-white text-[#11161F] shadow-xs'
                  : 'text-[#4B5565] hover:text-[#11161F]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs text-[#6B7280]">
          {formattedFeedTime && (
            <button
              type="button"
              onClick={() => onNavigateTab('automation')}
              className="hover:text-[#1D4E89] transition-colors cursor-pointer whitespace-nowrap"
            >
              Feed synced {formattedFeedTime}
            </button>
          )}
          <select
            aria-label="Filter releases by author"
            value={authorFilter}
            onChange={(e) => setAuthorFilter(e.target.value)}
            className="min-h-[40px] px-3 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
          >
            <option value="all">All followed authors</option>
            {availableAuthors.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Empty state if no releases match */}
      {followedReleases.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E3E7EE] p-10 text-center max-w-xl mx-auto">
          <Calendar className="w-8 h-8 mx-auto text-[#6B7280]" />
          <h2 className="mt-4 font-serif text-xl font-semibold text-[#11161F]">
            {followedAuthorCount === 0
              ? 'Start by adding books or following authors'
              : 'No releases matched your followed authors'}
          </h2>
          <p className="mt-2 text-sm text-[#4B5565] leading-relaxed">
            {followedAuthorCount === 0
              ? 'Search Open Library and Google Books to add books you have read, or import your Goodreads library to track upcoming releases automatically.'
              : 'Follow authors from your reading library or run a live catalog check to pull upcoming release dates.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAddBook}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
              Search &amp; Add Books
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('authors')}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4DCE8] bg-white text-[#11161F] text-sm font-medium hover:bg-[#F0F3F8] transition-colors cursor-pointer"
            >
              Manage Followed Authors
            </button>
            {followedAuthorCount > 0 && (
              <button
                type="button"
                onClick={onCheckLive}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4DCE8] bg-white text-[#11161F] text-sm font-medium hover:bg-[#F0F3F8] transition-colors cursor-pointer"
              >
                Check Live Catalog
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Featured Next Release Spotlight (2-column balanced split) */}
          {featuredRelease && (
            <section aria-label="Next upcoming release spotlight">
              <div className="rounded-2xl bg-white border border-[#E3E7EE] overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
                <div className="md:col-span-4 lg:col-span-3 bg-[#EEF1F5] p-6 flex items-center justify-center">
                  <div className="w-44 sm:w-48 md:w-full max-w-[210px]">
                    <BookCover
                      title={featuredRelease.title}
                      author={featuredRelease.author}
                      coverUrl={featuredRelease.coverUrl}
                      size="lg"
                      className="shadow-md"
                    />
                  </div>
                </div>

                <div className="md:col-span-8 lg:col-span-9 p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#4B5565]">
                      <span className="font-semibold text-[#1D4E89]">Next Upcoming Release</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-medium text-[#11161F] tabular-nums">
                        {formatReleaseDate(
                          featuredRelease.releaseDate,
                          featuredRelease.releaseDatePrecision
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[#B45309] font-medium tabular-nums">
                        {getReleaseTiming(featuredRelease.releaseDate).label}
                      </span>
                    </div>

                    <h2 className="mt-3 font-serif text-2xl sm:text-3xl font-semibold text-[#11161F] leading-tight">
                      {featuredRelease.title}
                    </h2>
                    <p className="mt-1 text-base text-[#4B5565] font-medium">
                      {featuredRelease.author}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B7280] font-mono tabular-nums">
                      {featuredRelease.publisher && <span>{featuredRelease.publisher}</span>}
                      {featuredRelease.format && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{featuredRelease.format}</span>
                        </>
                      )}
                      {featuredRelease.pages && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{featuredRelease.pages} pages</span>
                        </>
                      )}
                      {featuredRelease.isbn13 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>ISBN {featuredRelease.isbn13}</span>
                        </>
                      )}
                    </div>

                    {featuredRelease.description && (
                      <p className="mt-4 text-sm sm:text-[15px] text-[#4B5565] leading-relaxed max-w-2xl">
                        {featuredRelease.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#EEF1F5]">
                    {isInLibrary(featuredRelease) ? (
                      <span className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#EEF1F5] text-sm font-medium text-[#15803D]">
                        <BookmarkCheck className="w-4 h-4" />
                        Saved in Library
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddReleaseToLibrary(featuredRelease)}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#1D4E89] text-white text-sm font-medium hover:bg-[#163D6B] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <BookmarkPlus className="w-4 h-4" />
                        Add to Want to Read
                      </button>
                    )}

                    {featuredRelease.sourceUrl && (
                      <a
                        href={featuredRelease.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-sm font-medium text-[#4B5565] hover:text-[#11161F] transition-colors whitespace-nowrap"
                      >
                        <span>View catalog entry</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Upcoming Releases List */}
          {showUpcomingSection && remainingUpcoming.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  Forthcoming Releases
                </h2>
                <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                  {remainingUpcoming.length} scheduled
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {remainingUpcoming.map((release) => {
                  const timing = getReleaseTiming(release.releaseDate);
                  const saved = isInLibrary(release);
                  return (
                    <article
                      key={release.id}
                      className="rounded-2xl bg-white border border-[#E3E7EE] p-5 flex gap-4 sm:gap-5 hover:border-[#CBD5E1] transition-colors"
                    >
                      <BookCover
                        title={release.title}
                        author={release.author}
                        coverUrl={release.coverUrl}
                        size="md"
                      />
                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums">
                            <span className="font-medium text-[#11161F]">
                              {formatReleaseDate(release.releaseDate, release.releaseDatePrecision)}
                            </span>
                            <span className="text-[#94A3B8]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#B45309] font-medium">{timing.label}</span>
                          </div>

                          <h3 className="mt-1.5 font-serif text-lg font-semibold text-[#11161F] leading-snug">
                            {release.title}
                          </h3>
                          <p className="text-sm text-[#4B5565]">{release.author}</p>

                          {(release.publisher || release.pages) && (
                            <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
                              {[
                                release.publisher,
                                release.format,
                                release.pages ? `${release.pages} pp` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}

                          {release.description && (
                            <p className="mt-2 text-xs text-[#4B5565] leading-relaxed line-clamp-2">
                              {release.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F3F8]">
                          {saved ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                              <BookmarkCheck className="w-4 h-4" />
                              In Library
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onAddReleaseToLibrary(release)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-[#1D4E89] hover:text-[#163D6B] transition-colors cursor-pointer"
                            >
                              <BookmarkPlus className="w-4 h-4" />
                              Want to Read
                            </button>
                          )}

                          {release.sourceUrl && (
                            <a
                              href={release.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#11161F] transition-colors"
                            >
                              Details
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recently Released Section */}
          {showRecentSection && recent.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  Recently Published
                </h2>
                <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                  {recent.length} available now
                </span>
              </div>

              <div className="rounded-2xl bg-white border border-[#E3E7EE] divide-y divide-[#EEF1F5]">
                {recent.map((release) => {
                  const saved = isInLibrary(release);
                  return (
                    <article
                      key={release.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center gap-4 justify-between"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <BookCover
                          title={release.title}
                          author={release.author}
                          coverUrl={release.coverUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono tabular-nums">
                            <span className="text-[#15803D] font-medium">Out now</span>
                            <span className="text-[#94A3B8]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#4B5565]">
                              {formatReleaseDate(release.releaseDate, release.releaseDatePrecision)}
                            </span>
                            {release.publisher && (
                              <>
                                <span className="text-[#94A3B8]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-[#6B7280]">{release.publisher}</span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 font-serif text-lg font-semibold text-[#11161F]">
                            {release.title}
                          </h3>
                          <p className="text-sm text-[#4B5565]">{release.author}</p>
                          {release.description && (
                            <p className="mt-1.5 text-xs text-[#6B7280] line-clamp-2 max-w-2xl">
                              {release.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 sm:pl-4">
                        {saved ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap">
                            <BookmarkCheck className="w-4 h-4" />
                            In Library
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAddReleaseToLibrary(release)}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <BookmarkPlus className="w-4 h-4 text-[#1D4E89]" />
                            Add to Library
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
