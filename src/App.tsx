/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Calendar, GitBranch, Users } from 'lucide-react';
import {
  ActiveTab,
  AuthorSummary,
  Book,
  BookStatus,
  FollowedAuthor,
  GitHubBackupStatus,
  GitHubSyncConfig,
  ReleaseBook,
} from './types';
import {
  DEFAULT_GITHUB_SYNC,
  INITIAL_BOOKS,
  INITIAL_FOLLOWED_AUTHORS,
  normalizeAuthorId,
} from './data/initialData';
import { fetchGitHubActionsFeed } from './utils/bookApi';
import {
  pullAppStateFromGitHub,
  pullPublicAppStateFromGitHub,
  pullReleaseFeedFromGitHub,
  pushAppStateToGitHub,
} from './utils/githubBackup';
import { ReleasesView } from './components/ReleasesView';
import { LibraryView } from './components/LibraryView';
import { AuthorsView } from './components/AuthorsView';
import { AutomationView } from './components/AutomationView';
import { GoodreadsImportModal } from './components/GoodreadsImportModal';
import { AddEditBookModal } from './components/AddEditBookModal';
import { OfflineIndicator } from './components/OfflineIndicator';

const STORAGE_KEYS = {
  books: 'folio_books_v2',
  legacyBooks: 'folio_books_v1',
  authors: 'folio_followed_authors_v2',
  legacyAuthors: 'folio_followed_authors_v1',
  releases: 'folio_releases_v2',
  legacyReleases: 'folio_releases_v1',
  feedMeta: 'folio_feed_meta_v1',
  github: 'folio_github_config_v1',
  githubToken: 'folio_github_token_v1',
};

const LEGACY_DEFAULT_BOOK_IDS = new Set([
  'bk-sea-of-tranquility',
  'bk-station-eleven',
  'bk-exhalation',
  'bk-piranesi',
  'bk-klara-and-the-sun',
  'bk-psalm-for-the-wild-built',
  'bk-lincoln-highway',
  'bk-remains-of-the-day',
]);

const LEGACY_DEFAULT_AUTHOR_IDS = new Set([
  'emily-st-john-mandel',
  'ted-chiang',
  'susanna-clarke',
  'kazuo-ishiguro',
  'becky-chambers',
  'amor-towles',
]);

const LEGACY_DEFAULT_RELEASE_IDS = new Set([
  'gha-rel-mandel-2027',
  'gha-rel-chiang-2027',
  'gha-rel-clarke-2027',
  'gha-rel-chambers-2027',
  'gha-rel-ishiguro-2026',
  'gha-rel-towles-2026',
  'gha-rel-kuang-2027',
  'gha-rel-weir-2027',
  'gha-rel-everett-2026',
  'gha-rel-zevin-2027',
]);

function loadInitialBooks(): Book[] {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEYS.books);
    if (rawV2) {
      return JSON.parse(rawV2) as Book[];
    }
    const rawLegacy = localStorage.getItem(STORAGE_KEYS.legacyBooks);
    if (rawLegacy) {
      const legacy = JSON.parse(rawLegacy) as Book[];
      localStorage.removeItem(STORAGE_KEYS.legacyBooks);
      return legacy.filter((b) => !LEGACY_DEFAULT_BOOK_IDS.has(b.id));
    }
  } catch {
    // Ignore storage parse failures
  }
  return INITIAL_BOOKS;
}

function loadInitialFollowedAuthors(): FollowedAuthor[] {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEYS.authors);
    if (rawV2) {
      return JSON.parse(rawV2) as FollowedAuthor[];
    }
    const rawLegacy = localStorage.getItem(STORAGE_KEYS.legacyAuthors);
    if (rawLegacy) {
      const legacy = JSON.parse(rawLegacy) as FollowedAuthor[];
      localStorage.removeItem(STORAGE_KEYS.legacyAuthors);
      return legacy.filter((a) => !LEGACY_DEFAULT_AUTHOR_IDS.has(a.id));
    }
  } catch {
    // Ignore storage parse failures
  }
  return INITIAL_FOLLOWED_AUTHORS;
}

function loadInitialReleases(): ReleaseBook[] {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEYS.releases);
    if (rawV2) {
      return JSON.parse(rawV2) as ReleaseBook[];
    }
    const rawLegacy = localStorage.getItem(STORAGE_KEYS.legacyReleases);
    if (rawLegacy) {
      const legacy = JSON.parse(rawLegacy) as ReleaseBook[];
      localStorage.removeItem(STORAGE_KEYS.legacyReleases);
      return legacy.filter((r) => !LEGACY_DEFAULT_RELEASE_IDS.has(r.id));
    }
  } catch {
    // Ignore storage parse failures
  }
  return [];
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const URL_TOKEN_PARAMS = ['token', 'github_token', 'gh_token'] as const;

function persistGitHubToken(token: string): void {
  try {
    const trimmed = token.trim();
    sessionStorage.removeItem(STORAGE_KEYS.githubToken);
    if (!trimmed) {
      localStorage.removeItem(STORAGE_KEYS.githubToken);
      return;
    }
    localStorage.setItem(STORAGE_KEYS.githubToken, trimmed);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function readGitHubTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    let foundToken: string | null = null;

    for (const key of URL_TOKEN_PARAMS) {
      const val = url.searchParams.get(key);
      if (val && val.trim()) {
        foundToken = val.trim();
        break;
      }
    }

    if (!foundToken && url.hash.length > 1) {
      const hashParams = new URLSearchParams(url.hash.slice(1));
      for (const key of URL_TOKEN_PARAMS) {
        const val = hashParams.get(key);
        if (val && val.trim()) {
          foundToken = val.trim();
          break;
        }
      }
    }

    if (foundToken) {
      persistGitHubToken(foundToken);
      return foundToken;
    }
  } catch {
    // Ignore URL parsing errors
  }
  return null;
}

function loadInitialGitHubToken(): { token: string; loadedFromUrl: boolean } {
  const fromUrl = readGitHubTokenFromUrl();
  if (fromUrl) {
    return { token: fromUrl, loadedFromUrl: true };
  }
  try {
    const stored =
      localStorage.getItem(STORAGE_KEYS.githubToken) ||
      sessionStorage.getItem(STORAGE_KEYS.githubToken) ||
      '';
    if (stored) {
      persistGitHubToken(stored);
    }
    return { token: stored, loadedFromUrl: false };
  } catch {
    return { token: '', loadedFromUrl: false };
  }
}

export default function App() {
  const initialTokenBoot = useMemo(() => loadInitialGitHubToken(), []);
  const [activeTab, setActiveTab] = useState<ActiveTab>('releases');
  const [books, setBooks] = useState<Book[]>(() => loadInitialBooks());
  const [followedAuthors, setFollowedAuthors] = useState<FollowedAuthor[]>(() =>
    loadInitialFollowedAuthors()
  );
  const [releases, setReleases] = useState<ReleaseBook[]>(() => loadInitialReleases());
  const [feedGeneratedAt, setFeedGeneratedAt] = useState<string | undefined>(() => {
    const stored = loadJson<{ generatedAt?: string }>(STORAGE_KEYS.feedMeta, {}).generatedAt;
    return stored?.trim() ? stored : undefined;
  });
  const [authorLastChecked, setAuthorLastChecked] = useState<Record<string, string>>(() => {
    const stored = loadJson<{ authorLastChecked?: Record<string, string> }>(
      STORAGE_KEYS.feedMeta,
      {}
    ).authorLastChecked;
    return stored && typeof stored === 'object' ? stored : {};
  });
  const [githubToken, setGithubToken] = useState<string>(initialTokenBoot.token);
  const [githubConfig, setGithubConfig] = useState<GitHubSyncConfig>(() => {
    const stored = loadJson<Partial<GitHubSyncConfig>>(STORAGE_KEYS.github, {});
    const hasToken = Boolean(initialTokenBoot.token);
    const repoOwner = stored.repoOwner?.trim() || DEFAULT_GITHUB_SYNC.repoOwner;
    const repoName = stored.repoName?.trim() || DEFAULT_GITHUB_SYNC.repoName;
    const branch = stored.branch?.trim() || DEFAULT_GITHUB_SYNC.branch;
    const defaultRawFeedUrl = `https://raw.githubusercontent.com/${repoOwner}/${repoName}/${branch}/public/data/releases.json`;
    return {
      ...DEFAULT_GITHUB_SYNC,
      ...stored,
      repoOwner,
      repoName,
      branch,
      customFeedUrl: stored.customFeedUrl?.trim() || defaultRawFeedUrl,
      autoBackupEnabled: hasToken
        ? stored.autoBackupEnabled !== false
        : DEFAULT_GITHUB_SYNC.autoBackupEnabled,
      rememberToken: true,
    };
  });

  const [backupStatus, setBackupStatus] = useState<GitHubBackupStatus>('idle');
  const [backupError, setBackupError] = useState<string | null>(null);
  const [isRestoringFromGitHub, setIsRestoringFromGitHub] = useState(false);

  const [showGoodreadsModal, setShowGoodreadsModal] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | undefined>(undefined);
  const [bookModalInitialQuery, setBookModalInitialQuery] = useState<string>('');
  const [showBookModal, setShowBookModal] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const hasMountedRef = useRef(false);
  const hasUserEditedSinceBootRef = useRef(false);
  const suppressNextBackupRef = useRef(false);
  const backupInFlightRef = useRef(false);
  const pendingBackupRef = useRef(false);
  const latestDataRef = useRef({
    books,
    followedAuthors,
    githubConfig,
    githubToken,
  });

  useEffect(() => {
    latestDataRef.current = { books, followedAuthors, githubConfig, githubToken };
  }, [books, followedAuthors, githubConfig, githubToken]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }, []);

  // Persist core collections locally for instant offline PWA support
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.books, JSON.stringify(books));
  }, [books]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.authors, JSON.stringify(followedAuthors));
  }, [followedAuthors]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.releases, JSON.stringify(releases));
  }, [releases]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.github, JSON.stringify(githubConfig));
  }, [githubConfig]);

  // Execute a serialized GitHub backup commit; coalesces overlapping edits cleanly
  const runGitHubBackup = useCallback(
    async (options?: { manual?: boolean; overrideConfig?: GitHubSyncConfig; overrideToken?: string }) => {
      const current = latestDataRef.current;
      const cfg = options?.overrideConfig || current.githubConfig;
      const token = options?.overrideToken !== undefined ? options.overrideToken : current.githubToken;

      if (!cfg.repoOwner.trim() || !cfg.repoName.trim() || !token.trim()) {
        if (options?.manual) {
          const msg = 'Enter your GitHub repository and Personal Access Token before backing up.';
          setBackupError(msg);
          setBackupStatus('error');
        }
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        pendingBackupRef.current = true;
        setBackupStatus('offline-queued');
        setBackupError(null);
        if (options?.manual) {
          showToast('Offline — backup queued until you reconnect');
        }
        return;
      }

      if (backupInFlightRef.current) {
        pendingBackupRef.current = true;
        return;
      }

      backupInFlightRef.current = true;
      setBackupStatus('backing-up');
      setBackupError(null);

      try {
        const result = await pushAppStateToGitHub(
          {
            owner: cfg.repoOwner.trim(),
            repo: cfg.repoName.trim(),
            branch: cfg.branch.trim() || 'main',
            token: token.trim(),
          },
          current.books,
          current.followedAuthors,
          {
            stateFilePath: cfg.stateFilePath || 'data/folio-state.json',
          }
        );

        setGithubConfig((prev) => ({
          ...prev,
          lastBackupAt: result.committedAt,
          lastBackupCommitSha: result.stateCommitSha,
        }));
        setBackupStatus('backed-up');
        if (options?.manual) {
          showToast('Backed up library state to GitHub');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'GitHub backup failed.';
        setBackupError(msg);
        setBackupStatus('error');
        showToast('GitHub auto-backup failed — check Automation tab');
      } finally {
        backupInFlightRef.current = false;
        if (pendingBackupRef.current) {
          pendingBackupRef.current = false;
          void runGitHubBackup({ manual: false });
        }
      }
    },
    [showToast]
  );

  // Debounced auto-backup whenever books or followed authors change via UI actions
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (suppressNextBackupRef.current) {
      suppressNextBackupRef.current = false;
      return;
    }

    hasUserEditedSinceBootRef.current = true;

    if (
      !githubConfig.autoBackupEnabled ||
      !githubConfig.repoOwner.trim() ||
      !githubConfig.repoName.trim() ||
      !githubToken.trim()
    ) {
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      pendingBackupRef.current = true;
      setBackupStatus('offline-queued');
      return;
    }

    setBackupStatus('scheduled');
    const timer = window.setTimeout(() => {
      void runGitHubBackup({ manual: false });
    }, 1400);

    return () => window.clearTimeout(timer);
    // Intentionally triggers only on user data mutations (books / followedAuthors)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, followedAuthors]);

  // Flush queued GitHub backup automatically when connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      const current = latestDataRef.current;
      if (
        pendingBackupRef.current &&
        current.githubConfig.autoBackupEnabled &&
        current.githubToken.trim()
      ) {
        pendingBackupRef.current = false;
        void runGitHubBackup({ manual: false });
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [runGitHubBackup]);

  // Notify when a GitHub token was loaded from the URL parameter
  useEffect(() => {
    if (initialTokenBoot.loadedFromUrl) {
      showToast('GitHub token saved from URL — auto-backup ready');
    }
  }, [initialTokenBoot.loadedFromUrl, showToast]);

  const handleSaveGitHubBackupSettings = useCallback(
    (nextConfig: GitHubSyncConfig, nextToken: string, triggerImmediateBackup = false) => {
      const sanitizedConfig: GitHubSyncConfig = {
        ...nextConfig,
        rememberToken: true,
      };
      persistGitHubToken(nextToken);
      setGithubToken(nextToken.trim());
      setGithubConfig(sanitizedConfig);
      setBackupError(null);
      if (!nextToken.trim()) {
        setBackupStatus('idle');
      } else if (triggerImmediateBackup) {
        void runGitHubBackup({
          manual: true,
          overrideConfig: sanitizedConfig,
          overrideToken: nextToken.trim(),
        });
      }
    },
    [runGitHubBackup]
  );

  const handleClearGitHubToken = useCallback(() => {
    persistGitHubToken('');
    setGithubToken('');
    setGithubConfig((prev) => ({ ...prev, autoBackupEnabled: false }));
    setBackupStatus('idle');
    setBackupError(null);
    showToast('Cleared GitHub token from browser');
  }, [showToast]);

  const handleRestoreFromGitHub = useCallback(
    async (overrideConfig?: GitHubSyncConfig, overrideToken?: string) => {
      const current = latestDataRef.current;
      const cfg = overrideConfig || current.githubConfig;
      const token = overrideToken !== undefined ? overrideToken : current.githubToken;

      setIsRestoringFromGitHub(true);
      setBackupError(null);
      try {
        const remote = await pullAppStateFromGitHub(
          {
            owner: cfg.repoOwner.trim(),
            repo: cfg.repoName.trim(),
            branch: cfg.branch.trim() || 'main',
            token: token.trim(),
          },
          cfg.stateFilePath || 'data/folio-state.json'
        );
        suppressNextBackupRef.current = true;
        setBooks(remote.books);
        setFollowedAuthors(remote.followedAuthors);
        showToast(`Restored ${remote.books.length} books from GitHub`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to restore backup from GitHub.';
        setBackupError(msg);
        showToast('Could not restore state from GitHub');
      } finally {
        setIsRestoringFromGitHub(false);
      }
    },
    [showToast]
  );

  // Merge releases deduplicated by normalized author + title
  const mergeReleases = useCallback((incoming: ReleaseBook[], replaceFeed = false) => {
    setReleases((prev) => {
      const map = new Map<string, ReleaseBook>();
      const base = replaceFeed ? prev.filter((r) => r.source === 'live-fetch') : prev;
      for (const r of base) {
        const key = `${normalizeAuthorId(r.author)}::${r.title.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
        map.set(key, r);
      }
      for (const r of incoming) {
        const key = `${normalizeAuthorId(r.author)}::${r.title.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
        map.set(key, r);
      }
      return Array.from(map.values()).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
    });
  }, []);

  // Load the GitHub Actions release feed directly from the configured GitHub repo
  // (Git Data API when a token is available, then raw.githubusercontent.com, then local /data/releases.json)
  const loadReleaseFeed = useCallback(
    async (overrideConfig?: GitHubSyncConfig, overrideToken?: string) => {
      const cfg = overrideConfig || latestDataRef.current.githubConfig;
      const token =
        overrideToken !== undefined ? overrideToken : latestDataRef.current.githubToken;
      const owner = cfg.repoOwner.trim() || DEFAULT_GITHUB_SYNC.repoOwner;
      const repo = cfg.repoName.trim() || DEFAULT_GITHUB_SYNC.repoName;
      const branch = cfg.branch.trim() || DEFAULT_GITHUB_SYNC.branch;
      const rawFeedUrl =
        cfg.customFeedUrl?.trim() ||
        `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/public/data/releases.json`;

      const applyManifest = (manifest: {
        generatedAt?: string;
        authorLastChecked?: Record<string, string>;
        releases?: ReleaseBook[];
      }) => {
        mergeReleases(manifest.releases || [], true);
        const nextGeneratedAt = manifest.generatedAt?.trim() ? manifest.generatedAt : undefined;
        const nextAuthorLastChecked =
          manifest.authorLastChecked && typeof manifest.authorLastChecked === 'object'
            ? manifest.authorLastChecked
            : {};
        setFeedGeneratedAt(nextGeneratedAt);
        setAuthorLastChecked(nextAuthorLastChecked);
        localStorage.setItem(
          STORAGE_KEYS.feedMeta,
          JSON.stringify({
            generatedAt: nextGeneratedAt,
            authorLastChecked: nextAuthorLastChecked,
          })
        );
      };

      if (token.trim()) {
        try {
          const manifest = await pullReleaseFeedFromGitHub({
            owner,
            repo,
            branch,
            token: token.trim(),
          });
          applyManifest(manifest);
          return;
        } catch {
          // Fall through to raw URL / local fallback
        }
      }

      try {
        const manifest = await fetchGitHubActionsFeed(rawFeedUrl);
        applyManifest(manifest);
        return;
      } catch {
        // Fall through to bundled local feed
      }

      try {
        const manifest = await fetchGitHubActionsFeed('/data/releases.json');
        applyManifest(manifest);
      } catch {
        // Keep cached release feed when offline or unavailable
      }
    },
    [mergeReleases]
  );

  // Initial load from GitHub: hydrate both data/folio-state.json and public/data/releases.json
  useEffect(() => {
    let cancelled = false;
    const cfg = latestDataRef.current.githubConfig;
    const token = latestDataRef.current.githubToken.trim();
    const owner = cfg.repoOwner.trim() || DEFAULT_GITHUB_SYNC.repoOwner;
    const repo = cfg.repoName.trim() || DEFAULT_GITHUB_SYNC.repoName;
    const branch = cfg.branch.trim() || DEFAULT_GITHUB_SYNC.branch;
    const stateFilePath = cfg.stateFilePath || 'data/folio-state.json';

    const hydrateStateFromGitHub = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      let remote = null;
      if (token) {
        try {
          remote = await pullAppStateFromGitHub(
            { owner, repo, branch, token },
            stateFilePath
          );
        } catch {
          // Fall back to public raw fetch below
        }
      }

      if (!remote) {
        try {
          remote = await pullPublicAppStateFromGitHub(owner, repo, branch, stateFilePath);
        } catch {
          // Offline, private repo without token, or file not created yet — keep local state
          return;
        }
      }

      if (cancelled || hasUserEditedSinceBootRef.current) return;

      suppressNextBackupRef.current = true;
      setBooks(remote.books);
      setFollowedAuthors(remote.followedAuthors);
      setGithubConfig((prev) => ({
        ...prev,
        lastBackupAt: remote.updatedAt,
      }));
    };

    void hydrateStateFromGitHub();
    void loadReleaseFeed(cfg, token);

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derived Author Directory combining tracked books + explicitly followed authors
  const authorSummaries = useMemo<AuthorSummary[]>(() => {
    const map = new Map<string, AuthorSummary>();
    const followedLookup = new Map<string, FollowedAuthor>();

    for (const fa of followedAuthors) {
      followedLookup.set(fa.id, fa);
    }

    for (const book of books) {
      const id = normalizeAuthorId(book.author);
      if (!id) continue;
      let entry = map.get(id);
      if (!entry) {
        const stored = followedLookup.get(id);
        entry = {
          id,
          name: stored?.name || book.author,
          isFollowing: stored?.isFollowing ?? false,
          openLibraryKey: stored?.openLibraryKey,
          booksRead: 0,
          currentlyReading: 0,
          toRead: 0,
          totalBooks: 0,
          ratedCount: 0,
          avgRating: null,
          books: [],
          suggestedToFollow: false,
        };
        map.set(id, entry);
      }

      entry.books.push(book);
      entry.totalBooks++;
      if (book.status === 'read') {
        entry.booksRead++;
        if (
          book.dateRead &&
          (!entry.latestDateRead || book.dateRead > entry.latestDateRead)
        ) {
          entry.latestDateRead = book.dateRead;
          entry.latestBookTitle = book.title;
        }
      } else if (book.status === 'currently-reading') {
        entry.currentlyReading++;
      } else {
        entry.toRead++;
      }
    }

    // Include manually followed authors who don't yet have books logged
    for (const fa of followedAuthors) {
      if (fa.isFollowing && !map.has(fa.id)) {
        map.set(fa.id, {
          id: fa.id,
          name: fa.name,
          isFollowing: true,
          openLibraryKey: fa.openLibraryKey,
          booksRead: 0,
          currentlyReading: 0,
          toRead: 0,
          totalBooks: 0,
          ratedCount: 0,
          avgRating: null,
          books: [],
          suggestedToFollow: false,
        });
      }
    }

    const list = Array.from(map.values()).map((entry) => {
      const rated = entry.books.filter((b) => b.rating > 0);
      const avg =
        rated.length > 0
          ? rated.reduce((sum, b) => sum + b.rating, 0) / rated.length
          : null;
      const suggested =
        !entry.isFollowing &&
        ((avg !== null && avg >= 4) || entry.booksRead >= 2 || entry.totalBooks >= 2);
      return {
        ...entry,
        ratedCount: rated.length,
        avgRating: avg,
        suggestedToFollow: suggested,
      };
    });

    return list.sort((a, b) => {
      if (a.isFollowing !== b.isFollowing) return a.isFollowing ? -1 : 1;
      if (a.suggestedToFollow !== b.suggestedToFollow) return a.suggestedToFollow ? -1 : 1;
      return b.booksRead - a.booksRead || a.name.localeCompare(b.name);
    });
  }, [books, followedAuthors]);

  const followedAuthorIds = useMemo(
    () => new Set(followedAuthors.filter((a) => a.isFollowing).map((a) => a.id)),
    [followedAuthors]
  );

  const followAuthorsByName = useCallback((names: string[]) => {
    const today = new Date().toISOString().slice(0, 10);
    setFollowedAuthors((prev) => {
      const map = new Map(prev.map((a) => [a.id, a]));
      for (const rawName of names) {
        const name = rawName.trim();
        const id = normalizeAuthorId(name);
        if (!id) continue;
        const existing = map.get(id);
        map.set(id, {
          id,
          name: existing?.name || name,
          openLibraryKey: existing?.openLibraryKey,
          isFollowing: true,
          followedAt: existing?.followedAt || today,
        });
      }
      return Array.from(map.values());
    });
  }, []);

  const handleToggleFollow = (authorName: string) => {
    const id = normalizeAuthorId(authorName);
    const today = new Date().toISOString().slice(0, 10);
    setFollowedAuthors((prev) => {
      const existing = prev.find((a) => a.id === id);
      if (existing) {
        const nextState = !existing.isFollowing;
        showToast(nextState ? `Following ${existing.name}` : `Unfollowed ${existing.name}`);
        return prev.map((a) =>
          a.id === id
            ? { ...a, isFollowing: nextState, followedAt: nextState ? today : a.followedAt }
            : a
        );
      }
      showToast(`Following ${authorName}`);
      return [...prev, { id, name: authorName, isFollowing: true, followedAt: today }];
    });
  };

  const handleGoodreadsImport = (
    importedBooks: Book[],
    autoFollowRule: 'high-rated' | 'all' | 'none'
  ) => {
    setBooks((prev) => [...importedBooks, ...prev]);

    if (autoFollowRule === 'all') {
      const allAuthors = Array.from(new Set(importedBooks.map((b) => b.author)));
      followAuthorsByName(allAuthors);
      showToast(
        `Imported ${importedBooks.length} books and followed ${allAuthors.length} authors`
      );
    } else if (autoFollowRule === 'high-rated') {
      const authorStats = new Map<string, { name: string; count: number; maxRating: number }>();
      for (const b of importedBooks) {
        const id = normalizeAuthorId(b.author);
        const cur = authorStats.get(id) || { name: b.author, count: 0, maxRating: 0 };
        cur.count++;
        cur.maxRating = Math.max(cur.maxRating, b.rating);
        authorStats.set(id, cur);
      }
      const qualified = Array.from(authorStats.values())
        .filter((s) => s.maxRating >= 4 || s.count >= 2)
        .map((s) => s.name);
      if (qualified.length > 0) {
        followAuthorsByName(qualified);
      }
      showToast(
        `Imported ${importedBooks.length} Goodreads books · Following ${qualified.length} authors`
      );
    } else {
      showToast(`Imported ${importedBooks.length} Goodreads books`);
    }
  };

  const handleSaveBook = (book: Book, shouldFollow: boolean) => {
    setBooks((prev) => {
      const exists = prev.some((b) => b.id === book.id);
      return exists ? prev.map((b) => (b.id === book.id ? book : b)) : [book, ...prev];
    });
    if (shouldFollow) {
      followAuthorsByName([book.author]);
    }
    showToast(`Saved "${book.title}"`);
  };

  const handleDeleteBook = (bookId: string) => {
    const target = books.find((b) => b.id === bookId);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    if (target) showToast(`Removed "${target.title}"`);
  };

  const handleUpdateStatus = (bookId: string, status: BookStatus) => {
    const today = new Date().toISOString().slice(0, 10);
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId
          ? {
              ...b,
              status,
              dateRead: status === 'read' ? b.dateRead || today : b.dateRead,
            }
          : b
      )
    );
  };

  const handleUpdateRating = (bookId: string, rating: number) => {
    setBooks((prev) => prev.map((b) => (b.id === bookId ? { ...b, rating } : b)));
  };

  const handleAddReleaseToLibrary = (release: ReleaseBook) => {
    const today = new Date().toISOString().slice(0, 10);
    const newBook: Book = {
      id: `bk-rel-${release.id}`,
      title: release.title,
      author: release.author,
      status: 'to-read',
      rating: 0,
      dateAdded: today,
      yearPublished: Number.parseInt(release.releaseDate.slice(0, 4), 10) || undefined,
      pages: release.pages,
      isbn13: release.isbn13,
      publisher: release.publisher,
      shelves: ['upcoming-release'],
      notes: release.description,
      coverUrl: release.coverUrl,
      sourceUrl: release.sourceUrl,
      source: 'release',
    };
    setBooks((prev) => [newBook, ...prev]);
    showToast(`Added "${release.title}" to Want to Read`);
  };

  const handleDownloadStateFile = () => {
    const payload = {
      schemaVersion: 1,
      app: 'Folio',
      updatedAt: new Date().toISOString(),
      books,
      followedAuthors,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'folio-state.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded folio-state.json');
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Folio',
      books,
      followedAuthors,
      githubConfig,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `folio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported full library backup');
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as {
          books?: Book[];
          followedAuthors?: FollowedAuthor[];
          githubConfig?: GitHubSyncConfig;
        };
        if (Array.isArray(parsed.books)) setBooks(parsed.books);
        if (Array.isArray(parsed.followedAuthors)) setFollowedAuthors(parsed.followedAuthors);
        if (parsed.githubConfig) setGithubConfig(parsed.githubConfig);
        showToast('Restored library backup');
      } catch {
        showToast('Invalid backup JSON file');
      }
    };
    reader.readAsText(file);
  };

  const handleResetLibrary = () => {
    setBooks(INITIAL_BOOKS);
    setFollowedAuthors(INITIAL_FOLLOWED_AUTHORS);
    setGithubConfig(DEFAULT_GITHUB_SYNC);
    void loadReleaseFeed(DEFAULT_GITHUB_SYNC);
    showToast('Cleared library data');
  };

  const openAddBookModal = (initialQuery = '') => {
    setEditingBook(undefined);
    setBookModalInitialQuery(initialQuery);
    setShowBookModal(true);
  };

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof Calendar }> = [
    { id: 'releases', label: 'Releases', icon: Calendar },
    { id: 'library', label: 'Library', icon: BookOpen },
    { id: 'authors', label: 'Authors', icon: Users },
    { id: 'automation', label: 'Automation', icon: GitBranch },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#11161F]">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-[56px] sm:h-[64px] bg-[#F7F8FA]/92 backdrop-blur-md border-b border-[#E3E7EE]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('releases')}
            className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#11161F] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Folio
          </button>

          {/* Zone 2: 4 single-line text navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#1D4E89] text-[#11161F]'
                      : 'border-transparent text-[#4B5565] hover:text-[#11161F]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowGoodreadsModal(true)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1D4E89] text-white text-xs sm:text-sm font-medium hover:bg-[#163D6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import Goodreads
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 pb-24 md:pb-12">
        {activeTab === 'releases' && (
          <ReleasesView
            releases={releases}
            books={books}
            followedAuthorIds={followedAuthorIds}
            followedAuthorCount={followedAuthorIds.size}
            feedGeneratedAt={feedGeneratedAt}
            onOpenAddBook={() => openAddBookModal('')}
            onAddReleaseToLibrary={handleAddReleaseToLibrary}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            books={books}
            onAddBook={(initialQuery) => openAddBookModal(initialQuery || '')}
            onEditBook={(book) => {
              setEditingBook(book);
              setBookModalInitialQuery('');
              setShowBookModal(true);
            }}
            onDeleteBook={handleDeleteBook}
            onUpdateStatus={handleUpdateStatus}
            onUpdateRating={handleUpdateRating}
            onOpenGoodreadsImport={() => setShowGoodreadsModal(true)}
          />
        )}

        {activeTab === 'authors' && (
          <AuthorsView
            authorSummaries={authorSummaries}
            releases={releases}
            authorLastChecked={authorLastChecked}
            onToggleFollow={handleToggleFollow}
            onFollowMultiple={(names) => {
              followAuthorsByName(names);
              showToast(`Followed ${names.length} recommended authors`);
            }}
            onAddCustomAuthor={(name) => {
              followAuthorsByName([name]);
              showToast(`Following ${name}`);
            }}
            onDownloadStateFile={handleDownloadStateFile}
          />
        )}

        {activeTab === 'automation' && (
          <AutomationView
            books={books}
            followedAuthors={followedAuthors}
            githubConfig={githubConfig}
            githubToken={githubToken}
            backupStatus={backupStatus}
            backupError={backupError}
            isRestoringFromGitHub={isRestoringFromGitHub}
            feedGeneratedAt={feedGeneratedAt}
            feedReleaseCount={releases.length}
            onSaveBackupSettings={handleSaveGitHubBackupSettings}
            onClearToken={handleClearGitHubToken}
            onBackupNow={() => void runGitHubBackup({ manual: true })}
            onRestoreFromGitHub={(cfg, tok) => void handleRestoreFromGitHub(cfg, tok)}
            onDownloadStateFile={handleDownloadStateFile}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetLibrary={handleResetLibrary}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E3E7EE] pb-safe"
      >
        <div className="grid grid-cols-4 h-[60px] items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#1D4E89]' : 'text-[#6B7280]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.75} />
                <span className="text-[11px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      {showGoodreadsModal && (
        <GoodreadsImportModal
          existingBooks={books}
          onClose={() => setShowGoodreadsModal(false)}
          onImport={handleGoodreadsImport}
        />
      )}

      {showBookModal && (
        <AddEditBookModal
          initialBook={editingBook}
          initialQuery={bookModalInitialQuery}
          existingBooks={books}
          onClose={() => {
            setShowBookModal(false);
            setEditingBook(undefined);
            setBookModalInitialQuery('');
          }}
          onSave={handleSaveBook}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 rounded-lg bg-[#11161F] text-white text-xs font-medium px-4 py-2.5 shadow-lg"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
