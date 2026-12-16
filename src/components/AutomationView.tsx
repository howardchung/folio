import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { Book, FollowedAuthor, GitHubBackupStatus, GitHubSyncConfig } from '../types';
import { testGitHubConnection } from '../utils/githubBackup';
import { PWAInstallButton } from './PWAInstallButton';

interface AutomationViewProps {
  books: Book[];
  followedAuthors: FollowedAuthor[];
  githubConfig: GitHubSyncConfig;
  githubToken: string;
  backupStatus: GitHubBackupStatus;
  backupError: string | null;
  isRestoringFromGitHub: boolean;
  feedGeneratedAt?: string;
  feedReleaseCount: number;
  isTriggeringWorkflow: boolean;
  workflowStatusMessage: { type: 'ok' | 'error'; text: string; actionsUrl?: string } | null;
  onSaveBackupSettings: (
    config: GitHubSyncConfig,
    token: string,
    triggerImmediateBackup?: boolean
  ) => void;
  onClearToken: () => void;
  onBackupNow: () => void;
  onRestoreFromGitHub: (config: GitHubSyncConfig, token: string) => void;
  onTriggerReleasesWorkflow: (config: GitHubSyncConfig, token: string) => void;
  onDownloadStateFile: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetLibrary: () => void;
}

const WORKFLOW_SNIPPET = `name: Fetch New Author Releases

on:
  schedule:
    # Run weekly on Mondays at 06:00 UTC
    - cron: '0 6 * * 1'
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: fetch-new-releases
  cancel-in-progress: false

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
          for i in 1 2 3; do
            git pull --rebase && git push && exit 0
            sleep 2
          done
          exit 1`;

function formatBackupTimestamp(iso?: string): string {
  if (!iso) return 'Not backed up yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const AutomationView: React.FC<AutomationViewProps> = ({
  books,
  followedAuthors,
  githubConfig,
  githubToken,
  backupStatus,
  backupError,
  isRestoringFromGitHub,
  feedGeneratedAt,
  feedReleaseCount,
  isTriggeringWorkflow,
  workflowStatusMessage,
  onSaveBackupSettings,
  onClearToken,
  onBackupNow,
  onRestoreFromGitHub,
  onTriggerReleasesWorkflow,
  onDownloadStateFile,
  onExportBackup,
  onImportBackup,
  onResetLibrary,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [owner, setOwner] = useState(githubConfig.repoOwner);
  const [repo, setRepo] = useState(githubConfig.repoName);
  const [branch, setBranch] = useState(githubConfig.branch || 'main');
  const [stateFilePath, setStateFilePath] = useState(
    githubConfig.stateFilePath || 'data/folio-state.json'
  );
  const [tokenInput, setTokenInput] = useState(githubToken);
  const [showToken, setShowToken] = useState(false);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(
    githubConfig.autoBackupEnabled !== false
  );

  useEffect(() => {
    setTokenInput(githubToken);
  }, [githubToken]);

  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [copiedTarget, setCopiedTarget] = useState<'state' | 'workflow' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const stateSnapshotJson = useMemo(
    () =>
      JSON.stringify(
        {
          schemaVersion: 1,
          app: 'Folio',
          books,
          followedAuthors,
        },
        null,
        2
      ),
    [books, followedAuthors]
  );

  const computedRawUrl = useMemo(() => {
    if (!owner.trim() || !repo.trim()) return '';
    return `https://raw.githubusercontent.com/${owner.trim()}/${repo.trim()}/${branch.trim() || 'main'}/public/data/releases.json`;
  }, [owner, repo, branch]);

  const buildDraftConfig = (enableAuto: boolean): GitHubSyncConfig => ({
    ...githubConfig,
    repoOwner: owner.trim(),
    repoName: repo.trim(),
    branch: branch.trim() || 'main',
    customFeedUrl: computedRawUrl,
    stateFilePath: stateFilePath.trim() || 'data/folio-state.json',
    autoBackupEnabled: enableAuto,
    rememberToken: true,
  });

  const handleSaveAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectionMessage(null);
    const trimmedToken = tokenInput.trim();
    const nextConfig = buildDraftConfig(autoBackupEnabled);

    if (!trimmedToken) {
      onSaveBackupSettings(nextConfig, '', false);
      setConnectionMessage({
        type: 'ok',
        text: 'Repository feed settings saved. Add a GitHub token to enable automatic backups.',
      });
      return;
    }

    setIsTestingConnection(true);
    try {
      const info = await testGitHubConnection({
        owner: nextConfig.repoOwner,
        repo: nextConfig.repoName,
        branch: nextConfig.branch,
        token: trimmedToken,
      });

      if (!info.canPush) {
        setConnectionMessage({
          type: 'error',
          text: `Connected to ${info.fullName}, but this token does not have write access. Grant Contents: Read and write permission.`,
        });
        return;
      }

      const finalConfig = {
        ...nextConfig,
        autoBackupEnabled: true,
      };
      setAutoBackupEnabled(true);
      onSaveBackupSettings(finalConfig, trimmedToken, true);
      setConnectionMessage({
        type: 'ok',
        text: `Connected to ${info.fullName} (${finalConfig.branch}). Automatic backups are now active.`,
      });
    } catch (err) {
      setConnectionMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to verify GitHub repository access.',
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleToggleAutoBackup = (checked: boolean) => {
    setAutoBackupEnabled(checked);
    const nextConfig = buildDraftConfig(checked);
    onSaveBackupSettings(nextConfig, tokenInput.trim(), false);
  };

  const handleClear = () => {
    setTokenInput('');
    setAutoBackupEnabled(false);
    setConnectionMessage(null);
    onClearToken();
  };

  const copyText = async (text: string, target: 'state' | 'workflow') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const statusText = useMemo(() => {
    if (backupStatus === 'backing-up') return 'Backing up to GitHub...';
    if (backupStatus === 'scheduled') return 'Changes pending — backing up shortly...';
    if (backupStatus === 'offline-queued') return 'Offline — backup queued for reconnect';
    if (backupStatus === 'error') return 'Last backup failed';
    if (githubConfig.lastBackupAt) {
      const shortSha = githubConfig.lastBackupCommitSha
        ? ` · ${githubConfig.lastBackupCommitSha.slice(0, 7)}`
        : '';
      return `Last backed up ${formatBackupTimestamp(githubConfig.lastBackupAt)}${shortSha}`;
    }
    return githubConfig.autoBackupEnabled && githubToken
      ? 'Auto-backup ready'
      : 'Auto-backup not configured';
  }, [backupStatus, githubConfig, githubToken]);

  const hasRepoAndToken = Boolean(owner.trim() && repo.trim() && tokenInput.trim());

  return (
    <div className="space-y-8">
      <section className="max-w-2xl">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#11161F]">
          GitHub Sync &amp; Automation
        </h1>
        <p className="mt-2 text-sm sm:text-base text-[#4B5565] leading-relaxed">
          Connect a GitHub repository and Personal Access Token to automatically commit your library state on every UI change and keep your weekly GitHub Actions release fetcher in sync.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: GitHub Auto-Backup + Authors Manifest */}
        <div className="lg:col-span-7 space-y-6">
          {/* Automatic GitHub Backup & Repo Connection */}
          <section className="rounded-2xl bg-white border border-[#E3E7EE] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  1. Automatic GitHub Backup
                </h2>
                <p className="mt-1 text-xs text-[#4B5565] leading-relaxed">
                  Whenever you add, rate, edit, import books, or change followed authors, Folio debounces edits and commits <span className="font-mono text-[#11161F]">{stateFilePath || 'data/folio-state.json'}</span> directly to your repository.
                </p>
              </div>
              <div className="text-right font-mono text-xs tabular-nums">
                <span
                  className={
                    backupStatus === 'error'
                      ? 'text-red-700 font-medium'
                      : backupStatus === 'backing-up' || backupStatus === 'scheduled'
                        ? 'text-[#1D4E89] font-medium'
                        : backupStatus === 'offline-queued'
                          ? 'text-[#B45309] font-medium'
                          : githubConfig.lastBackupAt
                            ? 'text-[#15803D] font-medium'
                            : 'text-[#6B7280]'
                  }
                >
                  {statusText}
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveAndVerify} className="space-y-4">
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
                    placeholder="howardchung"
                    autoComplete="off"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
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
                    placeholder="folio"
                    autoComplete="off"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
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
                    autoComplete="off"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label htmlFor="gh-token" className="block text-xs font-medium text-[#4B5565] mb-1">
                    GitHub Personal Access Token
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="gh-token"
                      type={showToken ? 'text' : 'password'}
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="github_pat_..."
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full min-h-[42px] pl-3 pr-20 rounded-lg border border-[#D4DCE8] text-sm font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                    />
                    <div className="absolute right-1.5 flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => setShowToken((prev) => !prev)}
                        aria-label={showToken ? 'Hide token' : 'Show token'}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-[#6B7280] hover:bg-[#F0F3F8] hover:text-[#11161F] transition-colors cursor-pointer"
                      >
                        {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      {tokenInput && (
                        <button
                          type="button"
                          onClick={handleClear}
                          aria-label="Clear saved token"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-[#6B7280] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B7280]">
                    Use a fine-grained PAT with <span className="font-mono text-[#11161F]">Contents</span> &amp; <span className="font-mono text-[#11161F]">Actions: Read and write</span>, or pass it via <span className="font-mono text-[#11161F]">?token=...</span>. Saved only in this browser and never committed.
                  </p>
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="gh-state-path" className="block text-xs font-medium text-[#4B5565] mb-1">
                    Backup File Path
                  </label>
                  <input
                    id="gh-state-path"
                    type="text"
                    value={stateFilePath}
                    onChange={(e) => setStateFilePath(e.target.value)}
                    placeholder="data/folio-state.json"
                    autoComplete="off"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#D4DCE8] text-xs font-mono text-[#11161F] focus:border-[#1D4E89] focus:outline-none"
                  />
                </div>
              </div>

              {/* Options */}
              <div className="space-y-2.5 pt-2 border-t border-[#EEF1F5]">
                <label className="flex items-start gap-2.5 text-sm text-[#11161F] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoBackupEnabled}
                    onChange={(e) => handleToggleAutoBackup(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-[#CBD5E1] accent-[#1D4E89]"
                  />
                  <span>
                    <span className="font-medium">Automatically back up whenever a change is applied</span>
                    <span className="block text-xs text-[#6B7280]">
                      Commits changes after a short pause (~1.4s) so rapid edits coalesce cleanly. Offline edits queue automatically.
                    </span>
                  </span>
                </label>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EEF1F5]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={isTestingConnection || !owner.trim() || !repo.trim()}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#1D4E89] text-white text-xs sm:text-sm font-medium hover:bg-[#163D6B] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isTestingConnection && <Loader2 className="w-4 h-4 animate-spin" />}
                    {tokenInput.trim() ? 'Verify, Save & Enable' : 'Save Repository'}
                  </button>

                  <button
                    type="button"
                    disabled={!hasRepoAndToken || backupStatus === 'backing-up'}
                    onClick={onBackupNow}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {backupStatus === 'backing-up' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4E89]" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-[#1D4E89]" />
                    )}
                    Back Up Now
                  </button>

                  <button
                    type="button"
                    disabled={!hasRepoAndToken || isRestoringFromGitHub}
                    onClick={() =>
                      onRestoreFromGitHub(buildDraftConfig(autoBackupEnabled), tokenInput.trim())
                    }
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isRestoringFromGitHub ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4E89]" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[#4B5565]" />
                    )}
                    Restore from GitHub
                  </button>
                </div>
              </div>
            </form>

            {connectionMessage && (
              <p
                role="status"
                className={`text-xs rounded-lg px-3.5 py-2.5 border ${
                  connectionMessage.type === 'ok'
                    ? 'text-[#15803D] bg-emerald-50/70 border-emerald-200'
                    : 'text-red-700 bg-red-50 border-red-200'
                }`}
              >
                {connectionMessage.text}
              </p>
            )}

            {backupError && (
              <p
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
              >
                {backupError}
              </p>
            )}

            {/* Release Refresh Workflow Strip */}
            <div className="pt-4 border-t border-[#EEF1F5] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#6B7280] font-mono tabular-nums">
                Release feed: {feedReleaseCount} titles loaded
                {feedGeneratedAt
                  ? ` · Updated ${new Date(feedGeneratedAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}`
                  : ''}
              </div>
              <button
                type="button"
                onClick={() =>
                  onTriggerReleasesWorkflow(buildDraftConfig(autoBackupEnabled), tokenInput.trim())
                }
                disabled={!hasRepoAndToken || isTriggeringWorkflow}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isTriggeringWorkflow ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4E89]" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#1D4E89]" />
                )}
                {isTriggeringWorkflow ? 'Triggering Workflow...' : 'Run Release Refresh'}
              </button>
            </div>

            {workflowStatusMessage && (
              <div
                role={workflowStatusMessage.type === 'error' ? 'alert' : 'status'}
                className={`text-xs rounded-lg px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 ${
                  workflowStatusMessage.type === 'ok'
                    ? 'text-[#15803D] bg-emerald-50/70 border-emerald-200'
                    : 'text-red-700 bg-red-50 border-red-200'
                }`}
              >
                <span>{workflowStatusMessage.text}</span>
                {workflowStatusMessage.actionsUrl && (
                  <a
                    href={workflowStatusMessage.actionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium underline hover:no-underline whitespace-nowrap"
                  >
                    View Actions
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </section>

          {/* App State Snapshot Export */}
          <section className="rounded-2xl bg-white border border-[#E3E7EE] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#11161F]">
                  2. State File Snapshot
                </h2>
                <p className="mt-1 text-xs text-[#4B5565]">
                  Committed automatically to <span className="font-mono">{stateFilePath || 'data/folio-state.json'}</span> and read by GitHub Actions for <span className="font-mono">followedAuthors</span>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(stateSnapshotJson, 'state')}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#D4DCE8] bg-white text-xs font-medium text-[#11161F] hover:bg-[#F0F3F8] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedTarget === 'state' ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedTarget === 'state' ? 'Copied' : 'Copy JSON'}
                </button>
                <button
                  type="button"
                  onClick={onDownloadStateFile}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[#11161F] text-white text-xs font-medium hover:bg-[#232B3A] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>

            <pre className="p-4 rounded-xl bg-[#F7F8FA] border border-[#E8ECF2] text-xs font-mono text-[#11161F] overflow-x-auto max-h-60 leading-relaxed">
              {stateSnapshotJson}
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
                App Installation &amp; Local Files
              </h2>
              <p className="mt-1 text-xs text-[#4B5565]">
                Install Folio as a standalone PWA for offline access, or export a local JSON snapshot.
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
                  Clear Library Data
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
