import { Book, FollowedAuthor } from '../types';

export interface GitHubRepoTarget {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export interface GitHubStatePayload {
  schemaVersion: 1;
  app: 'Folio';
  updatedAt: string;
  books: Book[];
  followedAuthors: FollowedAuthor[];
}

export interface GitHubBackupResult {
  committedAt: string;
  stateCommitSha: string;
  authorsUpdated: boolean;
}

const VALID_SEGMENT = /^[A-Za-z0-9_.-]+$/;
const VALID_BRANCH = /^[A-Za-z0-9_./-]+$/;

export function validateRepoTarget(target: GitHubRepoTarget): string | null {
  if (!target.owner.trim() || !VALID_SEGMENT.test(target.owner.trim())) {
    return 'Enter a valid GitHub username or organization.';
  }
  if (!target.repo.trim() || !VALID_SEGMENT.test(target.repo.trim())) {
    return 'Enter a valid GitHub repository name.';
  }
  if (!target.branch.trim() || !VALID_BRANCH.test(target.branch.trim()) || target.branch.includes('..')) {
    return 'Enter a valid branch name (for example, main).';
  }
  if (!target.token.trim()) {
    return 'Provide a GitHub Personal Access Token with Contents read/write access.';
  }
  return null;
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function decodeUtf8Base64(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function buildHeaders(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

async function parseGitHubError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string };
    if (res.status === 401) {
      return 'GitHub rejected the token (401 Unauthorized). Check that it has not expired.';
    }
    if (res.status === 403) {
      return body.message || 'Permission denied (403). Ensure your token has Contents: Read and write access.';
    }
    if (res.status === 404) {
      return 'Repository or branch not found (404). Verify the owner, repo name, and token scope.';
    }
    return body.message ? `GitHub API error (${res.status}): ${body.message}` : `GitHub API error (${res.status}).`;
  } catch {
    return `GitHub API error (${res.status}).`;
  }
}

export async function testGitHubConnection(
  target: GitHubRepoTarget
): Promise<{ defaultBranch: string; fullName: string; canPush: boolean }> {
  const validationError = validateRepoTarget(target);
  if (validationError) throw new Error(validationError);

  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());

  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: buildHeaders(target.token),
  });
  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const data = (await res.json()) as {
    full_name: string;
    default_branch: string;
    permissions?: { push?: boolean };
  };

  return {
    defaultBranch: data.default_branch,
    fullName: data.full_name,
    canPush: data.permissions?.push ?? true,
  };
}

function encodeBranchRef(branch: string): string {
  return branch
    .trim()
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function normalizeRepoFilePath(filePath: string): { cleanPath: string; segments: string[] } {
  const segments = filePath
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);

  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
    throw new Error('Enter a valid file path within the repository (for example, data/folio-state.json).');
  }

  return {
    cleanPath: segments.join('/'),
    segments,
  };
}

interface GitRefResponse {
  ref?: string;
  object?: { sha?: string; type?: string };
}

async function getBranchHead(
  target: GitHubRepoTarget
): Promise<{ emptyRepo: true } | { emptyRepo: false; commitSha: string }> {
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());
  const branchRef = encodeBranchRef(target.branch);

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${branchRef}`,
    {
      headers: buildHeaders(target.token),
      cache: 'no-store',
    }
  );

  // GitHub returns 409 when the repository exists but has no commits yet
  if (res.status === 409) {
    return { emptyRepo: true };
  }

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const data = (await res.json()) as GitRefResponse | GitRefResponse[];
  const expectedRef = `refs/heads/${target.branch.trim()}`;
  const matched = Array.isArray(data)
    ? data.find((entry) => entry.ref === expectedRef)
    : data;

  const commitSha = matched?.object?.sha;
  if (!commitSha) {
    throw new Error(`Branch "${target.branch.trim()}" not found (404). Verify the branch name.`);
  }

  return { emptyRepo: false, commitSha };
}

async function getCommitTreeSha(target: GitHubRepoTarget, commitSha: string): Promise<string> {
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/commits/${encodeURIComponent(commitSha)}`,
    {
      headers: buildHeaders(target.token),
      cache: 'no-store',
    }
  );

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const data = (await res.json()) as { tree?: { sha?: string } };
  if (!data.tree?.sha) {
    throw new Error('Could not resolve repository tree from the latest commit.');
  }
  return data.tree.sha;
}

interface GitTreeEntry {
  path?: string;
  type?: string;
  sha?: string;
}

/**
 * Walks tree objects segment by segment (non-recursive) so lookups work reliably
 * even in very large repositories and never hit the Contents API 1 MB limit.
 */
async function findBlobShaInTree(
  target: GitHubRepoTarget,
  rootTreeSha: string,
  segments: string[]
): Promise<string | null> {
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());

  let currentTreeSha = rootTreeSha;
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const isLast = i === segments.length - 1;

    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(currentTreeSha)}`,
      {
        headers: buildHeaders(target.token),
        cache: 'no-store',
      }
    );

    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new Error(await parseGitHubError(res));
    }

    const data = (await res.json()) as { tree?: GitTreeEntry[] };
    const entries = data.tree || [];

    if (isLast) {
      const blob = entries.find((entry) => entry.path === segment && entry.type === 'blob');
      return blob?.sha || null;
    }

    const subtree = entries.find((entry) => entry.path === segment && entry.type === 'tree');
    if (!subtree?.sha) {
      return null;
    }
    currentTreeSha = subtree.sha;
  }

  return null;
}

async function createGitBlob(target: GitHubRepoTarget, textContent: string): Promise<string> {
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());

  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/blobs`, {
    method: 'POST',
    headers: buildHeaders(target.token),
    body: JSON.stringify({
      content: textContent,
      encoding: 'utf-8',
    }),
  });

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const data = (await res.json()) as { sha?: string };
  if (!data.sha) {
    throw new Error('GitHub did not return a blob SHA when uploading backup state.');
  }
  return data.sha;
}

async function readGitBlobText(target: GitHubRepoTarget, blobSha: string): Promise<string> {
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/blobs/${encodeURIComponent(blobSha)}`,
    {
      headers: buildHeaders(target.token),
      cache: 'no-store',
    }
  );

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const data = (await res.json()) as { content?: string; encoding?: string };
  if (typeof data.content !== 'string') {
    throw new Error('GitHub returned an empty blob payload.');
  }

  if (data.encoding === 'utf-8') {
    return data.content;
  }
  return decodeUtf8Base64(data.content);
}

/**
 * Bootstraps an initial commit if the target repository is completely empty
 * (Git Data API requires at least one existing commit/ref).
 */
async function bootstrapEmptyRepoFile(
  target: GitHubRepoTarget,
  cleanPath: string,
  textContent: string,
  commitMessage: string
): Promise<{ commitSha: string; skippedUnchanged: boolean }> {
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());
  const encodedPath = cleanPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`,
    {
      method: 'PUT',
      headers: buildHeaders(target.token),
      body: JSON.stringify({
        message: commitMessage,
        content: encodeUtf8Base64(textContent),
        branch: target.branch.trim(),
      }),
    }
  );

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const json = (await res.json()) as { commit?: { sha?: string } };
  return {
    commitSha: json.commit?.sha || '',
    skippedUnchanged: false,
  };
}

/**
 * Upserts a file on a branch using GitHub's Git Data API (blobs, trees, commits, refs),
 * supporting files up to 100 MB and retrying cleanly if the branch advances concurrently.
 */
async function upsertGitHubFile(
  target: GitHubRepoTarget,
  filePath: string,
  textContent: string,
  commitMessage: string
): Promise<{ commitSha: string; skippedUnchanged: boolean }> {
  const { cleanPath, segments } = normalizeRepoFilePath(filePath);
  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());
  const branchRef = encodeBranchRef(target.branch);

  let head = await getBranchHead(target);
  if (head.emptyRepo) {
    return bootstrapEmptyRepoFile(target, cleanPath, textContent, commitMessage);
  }

  const newBlobSha = await createGitBlob(target, textContent);

  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      const refreshedHead = await getBranchHead(target);
      if (refreshedHead.emptyRepo) {
        return bootstrapEmptyRepoFile(target, cleanPath, textContent, commitMessage);
      }
      head = refreshedHead;
    }

    const baseTreeSha = await getCommitTreeSha(target, head.commitSha);

    // Git blob SHAs are deterministic content hashes: skip commit if identical
    if (attempt === 0) {
      const existingBlobSha = await findBlobShaInTree(target, baseTreeSha, segments);
      if (existingBlobSha && existingBlobSha === newBlobSha) {
        return { commitSha: head.commitSha, skippedUnchanged: true };
      }
    }

    const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees`, {
      method: 'POST',
      headers: buildHeaders(target.token),
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: [
          {
            path: cleanPath,
            mode: '100644',
            type: 'blob',
            sha: newBlobSha,
          },
        ],
      }),
    });

    if (!treeRes.ok) {
      throw new Error(await parseGitHubError(treeRes));
    }

    const treeData = (await treeRes.json()) as { sha?: string };
    if (!treeData.sha) {
      throw new Error('GitHub did not return a tree SHA when preparing the backup commit.');
    }

    const commitRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/commits`, {
      method: 'POST',
      headers: buildHeaders(target.token),
      body: JSON.stringify({
        message: commitMessage,
        tree: treeData.sha,
        parents: [head.commitSha],
      }),
    });

    if (!commitRes.ok) {
      throw new Error(await parseGitHubError(commitRes));
    }

    const commitData = (await commitRes.json()) as { sha?: string };
    if (!commitData.sha) {
      throw new Error('GitHub did not return a commit SHA for the backup.');
    }

    const refRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${branchRef}`,
      {
        method: 'PATCH',
        headers: buildHeaders(target.token),
        body: JSON.stringify({
          sha: commitData.sha,
          force: false,
        }),
      }
    );

    if (refRes.ok) {
      return {
        commitSha: commitData.sha,
        skippedUnchanged: false,
      };
    }

    // Retry on fast-forward conflict (for example, if GitHub Actions pushed releases.json concurrently)
    if ((refRes.status === 409 || refRes.status === 422) && attempt < maxAttempts - 1) {
      continue;
    }

    throw new Error(await parseGitHubError(refRes));
  }

  throw new Error('Failed to update GitHub branch reference after concurrent updates.');
}

/**
 * Commits the full Folio app state (`data/folio-state.json`) via the Git Data API
 * (supporting files up to 100 MB). This file also serves as the source of followed
 * authors for the GitHub Actions release fetcher.
 *
 * The GitHub token is never included in any committed payload.
 */
export async function pushAppStateToGitHub(
  target: GitHubRepoTarget,
  books: Book[],
  followedAuthors: FollowedAuthor[],
  options?: { stateFilePath?: string }
): Promise<GitHubBackupResult> {
  const validationError = validateRepoTarget(target);
  if (validationError) throw new Error(validationError);

  const now = new Date().toISOString();
  const statePath = (options?.stateFilePath || 'data/folio-state.json').replace(/^\/+/, '');

  const statePayload: GitHubStatePayload = {
    schemaVersion: 1,
    app: 'Folio',
    updatedAt: now,
    books,
    followedAuthors,
  };

  const stateRes = await upsertGitHubFile(
    target,
    statePath,
    `${JSON.stringify(statePayload, null, 2)}\n`,
    `chore(backup): sync Folio state (${books.length} books)`
  );

  return {
    committedAt: now,
    stateCommitSha: stateRes.commitSha,
    authorsUpdated: false,
  };
}

/**
 * Restores Folio app state from GitHub using the Git Data API (blobs & trees),
 * supporting backup files up to 100 MB.
 */
export async function pullAppStateFromGitHub(
  target: GitHubRepoTarget,
  stateFilePath = 'data/folio-state.json'
): Promise<GitHubStatePayload> {
  const validationError = validateRepoTarget(target);
  if (validationError) throw new Error(validationError);

  const { cleanPath, segments } = normalizeRepoFilePath(stateFilePath);
  const head = await getBranchHead(target);
  if (head.emptyRepo) {
    throw new Error(`No backup file found at ${cleanPath} on branch ${target.branch}.`);
  }

  const rootTreeSha = await getCommitTreeSha(target, head.commitSha);
  const blobSha = await findBlobShaInTree(target, rootTreeSha, segments);
  if (!blobSha) {
    throw new Error(`No backup file found at ${cleanPath} on branch ${target.branch}.`);
  }

  const rawText = await readGitBlobText(target, blobSha);
  const parsed = JSON.parse(rawText) as Partial<GitHubStatePayload>;
  if (!Array.isArray(parsed.books) || !Array.isArray(parsed.followedAuthors)) {
    throw new Error(`The file at ${cleanPath} is not a valid Folio backup.`);
  }

  return {
    schemaVersion: 1,
    app: 'Folio',
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    books: parsed.books,
    followedAuthors: parsed.followedAuthors,
  };
}

/**
 * Triggers the GitHub Actions release refresh workflow via `workflow_dispatch`.
 * Requires a token with `Actions: Read and write` permission (or classic `workflow` / `repo`).
 */
export async function triggerReleasesWorkflow(
  target: GitHubRepoTarget,
  workflowFile = 'fetch-new-releases.yml'
): Promise<{ actionsUrl: string }> {
  const validationError = validateRepoTarget(target);
  if (validationError) throw new Error(validationError);

  const owner = encodeURIComponent(target.owner.trim());
  const repo = encodeURIComponent(target.repo.trim());
  const workflowId = encodeURIComponent(workflowFile.trim());
  const branch = target.branch.trim();

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowId}/dispatches`,
    {
      method: 'POST',
      headers: buildHeaders(target.token),
      body: JSON.stringify({ ref: branch }),
    }
  );

  if (res.status === 403) {
    throw new Error(
      'Permission denied (403). Make sure your token has Actions: Read and write permission to run workflows.'
    );
  }
  if (res.status === 404) {
    throw new Error(
      `Workflow "${workflowFile}" not found on branch "${branch}" (404). Make sure .github/workflows/${workflowFile} exists on GitHub.`
    );
  }
  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  return {
    actionsUrl: `https://github.com/${owner}/${repo}/actions/workflows/${workflowId}`,
  };
}
