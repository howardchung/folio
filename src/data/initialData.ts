import { Book, FollowedAuthor, GitHubSyncConfig } from '../types';

export const GENERATED_COVERS = {
  archipelagoSalt: '/src/assets/images/cover_archipelago_salt_1797410255913.jpg',
  glassObservatory: '/src/assets/images/cover_glass_observatory_1797410255279.jpg',
  botanicalAtlas: '/src/assets/images/cover_botanical_atlas_1797410257929.jpg',
  winterMeridian: '/src/assets/images/cover_winter_meridian_1797410257076.jpg',
};

export function normalizeAuthorId(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const INITIAL_BOOKS: Book[] = [];

export const INITIAL_FOLLOWED_AUTHORS: FollowedAuthor[] = [];

export const DEFAULT_GITHUB_SYNC: GitHubSyncConfig = {
  repoOwner: 'howardchung',
  repoName: 'folio',
  branch: 'main',
  customFeedUrl: 'https://raw.githubusercontent.com/howardchung/folio/main/public/data/releases.json',
  autoBackupEnabled: true,
  stateFilePath: 'data/folio-state.json',
  rememberToken: true,
};

export function formatReleaseDate(dateStr: string, precision: 'day' | 'month' | 'year' = 'day'): string {
  if (!dateStr) return 'Release date TBA';
  if (precision === 'year' || /^\d{4}$/.test(dateStr)) {
    return dateStr.slice(0, 4);
  }
  const parts = dateStr.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length === 2 || precision === 'month') {
    const dt = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, 1));
    return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  const dt = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getReleaseTiming(releaseDate: string): {
  isUpcoming: boolean;
  daysDelta: number;
  label: string;
} {
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const parts = releaseDate.split('-').map((n) => Number.parseInt(n, 10));
  const year = parts[0] || now.getUTCFullYear();
  const month = (parts[1] || 12) - 1;
  const day = parts[2] || 1;
  const targetUtc = Date.UTC(year, month, day);
  const daysDelta = Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));

  if (daysDelta > 0) {
    if (daysDelta === 1) return { isUpcoming: true, daysDelta, label: 'Releases tomorrow' };
    if (daysDelta <= 30) return { isUpcoming: true, daysDelta, label: `In ${daysDelta} days` };
    const months = Math.round(daysDelta / 30);
    return {
      isUpcoming: true,
      daysDelta,
      label: months === 1 ? 'In 1 month' : `In ${months} months`,
    };
  }
  if (daysDelta === 0) {
    return { isUpcoming: true, daysDelta: 0, label: 'Releases today' };
  }
  const pastDays = Math.abs(daysDelta);
  if (pastDays <= 14) return { isUpcoming: false, daysDelta, label: `Out ${pastDays}d ago` };
  if (pastDays <= 60) return { isUpcoming: false, daysDelta, label: 'New release' };
  return { isUpcoming: false, daysDelta, label: 'Released' };
}
