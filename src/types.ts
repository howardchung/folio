export type BookStatus = 'read' | 'currently-reading' | 'to-read';

export interface Book {
  id: string;
  title: string;
  author: string;
  additionalAuthors?: string[];
  status: BookStatus;
  rating: number; // 0 = unrated, 1-5 stars
  dateRead?: string; // YYYY-MM-DD
  dateAdded: string; // YYYY-MM-DD
  yearPublished?: number;
  pages?: number;
  isbn?: string;
  isbn13?: string;
  publisher?: string;
  shelves: string[];
  notes?: string;
  coverUrl?: string;
  sourceUrl?: string;
  source: 'manual' | 'goodreads' | 'openlibrary' | 'release';
}

export interface FollowedAuthor {
  id: string;
  name: string;
  isFollowing: boolean;
  openLibraryKey?: string;
  followedAt?: string;
}

export interface AuthorSummary {
  id: string;
  name: string;
  isFollowing: boolean;
  openLibraryKey?: string;
  booksRead: number;
  currentlyReading: number;
  toRead: number;
  totalBooks: number;
  ratedCount: number;
  avgRating: number | null;
  latestBookTitle?: string;
  latestDateRead?: string;
  books: Book[];
  suggestedToFollow: boolean;
}

export interface ReleaseBook {
  id: string;
  title: string;
  author: string;
  releaseDate: string; // YYYY-MM-DD or YYYY-MM or YYYY
  releaseDatePrecision: 'day' | 'month' | 'year';
  publisher?: string;
  format?: string;
  pages?: number;
  isbn13?: string;
  description?: string;
  coverUrl?: string;
  sourceUrl?: string;
  source: 'github-actions' | 'live-fetch';
  fetchedAt: string;
}

export interface ReleaseFeedManifest {
  generatedAt: string;
  workflow?: string;
  authorsChecked: number;
  totalFollowedAuthors?: number;
  authorLastChecked?: Record<string, string>;
  releases: ReleaseBook[];
}

export type GitHubBackupStatus =
  | 'idle'
  | 'scheduled'
  | 'backing-up'
  | 'backed-up'
  | 'offline-queued'
  | 'error';

export interface GitHubSyncConfig {
  repoOwner: string;
  repoName: string;
  branch: string;
  customFeedUrl: string;
  lastSyncedAt?: string;
  autoBackupEnabled?: boolean;
  stateFilePath?: string;
  rememberToken?: boolean;
  lastBackupAt?: string;
  lastBackupCommitSha?: string;
}

export type ActiveTab = 'releases' | 'library' | 'authors' | 'automation';
