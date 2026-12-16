import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Loader2, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { FollowedAuthor, GitHubSyncConfig } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AutomationViewProps {
  followedAuthors: FollowedAuthor[];
  githubConfig: GitHubSyncConfig;
  feedGeneratedAt?: string;
  feedReleaseCount: number;
  isSyncingFeed: boolean;
  syncError: string | null;
  onUpdateGithubConfig: (config: GitHubSyncConfig) => void;
  onSyncFeed: (customUrl?: string) => void;
  onDownloadAuthorsManifest: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetLibrary: () => void;
}

const WORKFLOW_SNIPPET = `name: Fetch New Author Releases

on:
  schedule:
    - cron: '0 6 * * *'
  push:
    paths:
      - 'data/followed-authors.json'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  fetch-releases:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - name: Fetch latest and upcoming books
        env:
          GOOGLE_BOOKS_API_KEY: \${{ secrets.GOOGLE_BOOKS_API_KEY }}
        run: node scripts/fetch-new-releases.mjs
      - name: Commit updated release feed
        run: |
          if git diff --quiet public/data/releases.json; then exit 0; fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add public/data/releases.json
          git commit -m "chore(releases): update author release feed [skip ci]"
          git push`;

export const AutomationView: React.FC<AutomationViewProps> = ({
  followedAuthors,
  githubConfig,
  feedGeneratedAt,
  feedReleaseCount,
  isSyncingFeed,
  syncError,
  onUpdateGithubConfig,
  onSyncFeed,
  onDownloadAuthorsManifest,
  onExportBackup,
  onImportBackup,
  onResetLibrary,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [owner, setOwner] = useState(githubConfig.repoOwner);
  const [repo, setRepo] = useState(githubConfig.repoName);
  const [branch, setBranch] = useState(githubConfig.branch || 'main');
  const [copiedTarget, setCopiedTarget] = useState<'authors' | 'workflow' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const activeAuthors = useMemo(
    () => followedAuthors.filter((a) => a.isFollowing),
    [followedAuthors]
  );

  const authorsManifestJson = useMemo(
    () =>
      JSON.stringify(
        {
          updatedAt: new Date().toISOString(),
          authors: activeAuthors.map((a) => ({
            name: a.name,
            ...(a.openLibraryKey ? { openLibraryKey: a.openLibraryKey } : {}),
          })),
        },
        null,
        2
      ),
    [activeAuthors]
  );

  const computedRawUrl = useMemo(() => {
    if (!owner.trim() || !repo.trim()) return '';
    return `https://raw.githubusercontent.com/${owner.trim()}/${repo.trim()}/${branch.trim() || 'main'}/public/data/releases.json`;
  }, [owner, repo, branch]);

  const handleSaveGithubSync = (e: React.FormEvent) => {
    e.preventDefault();
    const nextConfig: GitHubSyncConfig = {
      repoOwner: owner.trim(),
      repoName: repo.trim(),
      branch: branch.trim() || 'main',
      customFeedUrl: computedRawUrl,
      lastSyncedAt: githubConfig.lastSyncedAt,
    };
    onUpdateGithubConfig(nextConfig);
    onSyncFeed(computedRawUrl || undefined);
  };

  const copyText = async (text: string, target: 'authors' | 'workflow') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  return (
    <div className="space-y-8">
      <section className="max-w-2xl">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#11161F]">
          GitHub Actions &amp; Offline Sync
        </h1>
        <p className="mt-2 text-sm sm:text-base text-[#4B5565] leading-relaxed">
          Your repository includes a scheduled GitHub Actions workflow that checks Google Books and Open Library daily for your followed authors and publishes <span className="font-mono text-xs">public/data/releases.json</span>.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Feed Connection & Authors Manifest */}
        <div className="lg:col-span-7 space-y-6">
          {/* Feed connection */}
          <section className="rounded-2xl bg-white border border-[#E3E7EE] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  1. Connect GitHub Actions Feed
                </h2>
                <p className="mt-1 text-xs text-[#4B5565]">
                  By default, Folio reads the bundled <span className="font-mono">/data/releases.json</span>. Enter your GitHub repository to pull daily Action commits live without redeploying.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSyncFeed(computedRawUrl || undefined)}
                disabled={isSyncingFeed}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSyncingFeed ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4E89]" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-[#1D4E89]" />
                )}
                Sync Feed Now
              </button>
            </div>

            <form onSubmit={handleSaveGithubSync} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="gh-owner" className="block text-xs font-medium text-[#4B5565] mb-1">
                    GitHub Username / Org
                  </label>
                  <input
                    id="gh-owner"
                    type="text"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                    placeholder="octocat"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="gh-repo" className="block text-xs font-medium text-[#4B5565] mb-1">
                    Repository Name
                  </label>
                  <input
                    id="gh-repo"
                    type="text"
                    value={repo}
                    onChange={(e) => setRepo(e.target.value)}
                    placeholder="folio-books"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="gh-branch" className="block text-xs font-medium text-[#4B5565] mb-1">
                    Branch
                  </label>
                  <input
                    id="gh-branch"
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="main"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF1F5]">
                <div className="text-xs text-[#6B7280] font-mono tabular-nums">
                  {feedReleaseCount} releases loaded
                  {feedGeneratedAt
                    ? ` · Updated ${new Date(feedGeneratedAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}`
                    : ''}
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-lg bg-[#1D4E89] text-white text-xs font-medium hover:bg-[#163D6B] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save &amp; Connect Feed
                </button>
              </div>
            </form>

            {syncError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {syncError}
              </p>
            )}
          </section>

          {/* Authors Manifest Export */}
          <section className="rounded-2xl bg-white border border-[#E3E7EE] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  2. Sync Followed Authors Manifest
                </h2>
                <p className="mt-1 text-xs text-[#4B5565]">
                  Commit this file to <span className="font-mono">data/followed-authors.json</span> in your repository to immediately trigger the GitHub Action.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(authorsManifestJson, 'authors')}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedTarget === 'authors' ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedTarget === 'authors' ? 'Copied' : 'Copy JSON'}
                </button>
                <button
                  type="button"
                  onClick={onDownloadAuthorsManifest}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#11161F] text-white text-xs font-medium hover:bg-[#232B3A] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>

            <pre className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E8ECF2] text-xs font-mono text-[#11161F] overflow-x-auto max-h-60 leading-relaxed">
              {authorsManifestJson}
            </pre>
          </section>
        </div>

        {/* Right Column: Workflow Preview + PWA & Backup */}
        <div className="lg:col-span-5 space-y-6">
          {/* Workflow Code Inspector */}
          <section className="rounded-2xl bg-white border border-[#E3E7EE] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  3. Included GitHub Action
                </h2>
                <p className="mt-1 text-xs text-[#4B5565] font-mono">
                  .github/workflows/fetch-new-releases.yml
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(WORKFLOW_SNIPPET, 'workflow')}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#D4DCE8] text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedTarget === 'workflow' ? (
                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedTarget === 'workflow' ? 'Copied' : 'Copy'}
              </button>
            </div>

            <pre className="p-4 rounded-xl bg-[#11161F] text-[#E2E8F0] text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed">
              {WORKFLOW_SNIPPET}
            </pre>

            <p className="text-xs text-[#4B5565] leading-relaxed">
              Optional: Add a <span className="font-mono text-[#11161F]">GOOGLE_BOOKS_API_KEY</span> repository secret for higher daily quota. The fetcher script (<span className="font-mono text-[#11161F]">scripts/fetch-new-releases.mjs</span>) also queries Open Library with zero API key required.
            </p>
          </section>

          {/* PWA Install & Local Backup */}
          <section className="rounded-2xl bg-white border border-[#E3E7EE] p-6 space-y-5">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                App Installation &amp; Backup
              </h2>
              <p className="mt-1 text-xs text-[#4B5565]">
                Install Folio as a standalone PWA for offline access, or back up your reading library locally.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-[#EEF1F5]">
              <PWAInstallButton variant="panel" />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export Backup JSON
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportBackup(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Restore Backup
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs font-medium text-[#6B7280] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Demo Data
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetLibrary();
                      setConfirmReset(false);
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[36px] px-2.5 rounded-lg text-xs text-[#4B5565] hover:bg-[#EEF1F5] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
