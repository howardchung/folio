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

export const INITIAL_BOOKS: Book[] = [
  {
    id: 'bk-sea-of-tranquility',
    title: 'Sea of Tranquility',
    author: 'Emily St. John Mandel',
    status: 'read',
    rating: 5,
    dateRead: '2026-10-18',
    dateAdded: '2026-10-02',
    yearPublished: 2022,
    pages: 255,
    isbn13: '9780593321447',
    publisher: 'Knopf',
    shelves: ['literary-sci-fi', 'favorites'],
    notes: 'Quietly luminous time-loop novel spanning 1912 Vancouver Island to lunar colonies.',
    coverUrl: GENERATED_COVERS.glassObservatory,
    source: 'manual',
  },
  {
    id: 'bk-station-eleven',
    title: 'Station Eleven',
    author: 'Emily St. John Mandel',
    status: 'read',
    rating: 5,
    dateRead: '2026-04-12',
    dateAdded: '2026-03-20',
    yearPublished: 2014,
    pages: 333,
    isbn13: '9780385353304',
    publisher: 'Knopf',
    shelves: ['literary-fiction', 'favorites'],
    notes: 'Survival is insufficient—a haunting tribute to art and memory.',
    coverUrl: GENERATED_COVERS.archipelagoSalt,
    source: 'manual',
  },
  {
    id: 'bk-exhalation',
    title: 'Exhalation',
    author: 'Ted Chiang',
    status: 'read',
    rating: 5,
    dateRead: '2026-09-05',
    dateAdded: '2026-08-19',
    yearPublished: 2019,
    pages: 352,
    isbn13: '9781101947883',
    publisher: 'Knopf',
    shelves: ['short-stories', 'sci-fi', 'favorites'],
    notes: 'Every single story is a precision-crafted philosophical thought experiment.',
    coverUrl: GENERATED_COVERS.botanicalAtlas,
    source: 'manual',
  },
  {
    id: 'bk-piranesi',
    title: 'Piranesi',
    author: 'Susanna Clarke',
    status: 'read',
    rating: 5,
    dateRead: '2026-07-29',
    dateAdded: '2026-07-14',
    yearPublished: 2020,
    pages: 272,
    isbn13: '9781635575637',
    publisher: 'Bloomsbury Publishing',
    shelves: ['fantasy', 'favorites'],
    notes: 'Infinite marble halls, crashing tides, and an unforgettable narrator.',
    coverUrl: GENERATED_COVERS.winterMeridian,
    source: 'manual',
  },
  {
    id: 'bk-klara-and-the-sun',
    title: 'Klara and the Sun',
    author: 'Kazuo Ishiguro',
    status: 'read',
    rating: 4,
    dateRead: '2026-06-08',
    dateAdded: '2026-05-19',
    yearPublished: 2021,
    pages: 303,
    isbn13: '9780593318171',
    publisher: 'Knopf',
    shelves: ['literary-fiction', 'sci-fi'],
    notes: 'Restrained, tender meditation on devotion and what makes a person irreplaceable.',
    source: 'manual',
  },
  {
    id: 'bk-psalm-for-the-wild-built',
    title: 'A Psalm for the Wild-Built',
    author: 'Becky Chambers',
    status: 'read',
    rating: 4,
    dateRead: '2026-11-11',
    dateAdded: '2026-11-04',
    yearPublished: 2021,
    pages: 160,
    isbn13: '9781250236210',
    publisher: 'Tordotcom',
    shelves: ['solarpunk', 'novella'],
    notes: 'Gentle tea-monk and robot road story about purpose and rest.',
    source: 'manual',
  },
  {
    id: 'bk-lincoln-highway',
    title: 'The Lincoln Highway',
    author: 'Amor Towles',
    status: 'currently-reading',
    rating: 0,
    dateAdded: '2026-12-03',
    yearPublished: 2021,
    pages: 576,
    isbn13: '9780735222359',
    publisher: 'Viking',
    shelves: ['historical-fiction'],
    notes: 'Halfway through—wonderfully brisk 1954 American picaresque.',
    source: 'manual',
  },
  {
    id: 'bk-remains-of-the-day',
    title: 'The Remains of the Day',
    author: 'Kazuo Ishiguro',
    status: 'to-read',
    rating: 0,
    dateAdded: '2026-11-26',
    yearPublished: 1989,
    pages: 258,
    isbn13: '9780679731726',
    publisher: 'Vintage',
    shelves: ['classics', 'literary-fiction'],
    source: 'manual',
  },
];

export const INITIAL_FOLLOWED_AUTHORS: FollowedAuthor[] = [
  {
    id: normalizeAuthorId('Emily St. John Mandel'),
    name: 'Emily St. John Mandel',
    isFollowing: true,
    openLibraryKey: 'OL6551435A',
    followedAt: '2026-10-18',
  },
  {
    id: normalizeAuthorId('Ted Chiang'),
    name: 'Ted Chiang',
    isFollowing: true,
    openLibraryKey: 'OL1390302A',
    followedAt: '2026-09-05',
  },
  {
    id: normalizeAuthorId('Susanna Clarke'),
    name: 'Susanna Clarke',
    isFollowing: true,
    openLibraryKey: 'OL1394244A',
    followedAt: '2026-07-29',
  },
  {
    id: normalizeAuthorId('Kazuo Ishiguro'),
    name: 'Kazuo Ishiguro',
    isFollowing: true,
    openLibraryKey: 'OL27662A',
    followedAt: '2026-06-08',
  },
  {
    id: normalizeAuthorId('Becky Chambers'),
    name: 'Becky Chambers',
    isFollowing: true,
    openLibraryKey: 'OL7322296A',
    followedAt: '2026-11-11',
  },
  {
    id: normalizeAuthorId('Amor Towles'),
    name: 'Amor Towles',
    isFollowing: true,
    openLibraryKey: 'OL6975530A',
    followedAt: '2026-12-03',
  },
];

export const DEFAULT_GITHUB_SYNC: GitHubSyncConfig = {
  repoOwner: '',
  repoName: '',
  branch: 'main',
  customFeedUrl: '',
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
