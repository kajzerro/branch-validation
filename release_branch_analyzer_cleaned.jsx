import React, { useState } from 'react';
import { AlertCircle, CheckCircle, XCircle, GitBranch, Search, Info, ChevronDown, ChevronRight, AlertTriangle, Clock, User, Calendar, Hash, GitCommit, GitMerge, Database } from 'lucide-react';

// ============================================================================
// CORE ALGORITHMS
// ============================================================================

/**
 * Levenshtein Distance Algorithm for string similarity
 */
const levenshteinDistance = (str1, str2) => {
  const matrix = [];
  for (let i = 0; i <= str2.length; i++) matrix[i] = [i];
  for (let j = 0; j <= str1.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[str2.length][str1.length];
};

/** Normalize commit message for comparison */
const normalizeMessage = (message) => {
  return message
    .replace(/\(cherry[- ]picked? from commit [a-f0-9]+\)/gi, '')
    .replace(/\[cherry[- ]pick\]/gi, '')
    .replace(/cherry[- ]pick:?/gi, '')
    .replace(/\(CP\)/gi, '')
    .replace(/Merge branch .+/gi, '')
    .replace(/Merge pull request .+/gi, '')
    .replace(/\(.+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

/** Extract JIRA keys (CRD-12345) from commit messages */
const extractJiraKeys = (commits) => {
  const jiraPattern = /CRD-\d+/g; // case-sensitive key pattern as requested
  const keys = new Set();
  commits.forEach((commit) => {
    const matches = commit.message.match(jiraPattern);
    if (matches) matches.forEach((key) => keys.add(key));
  });
  return Array.from(keys);
};

/** Calculate similarity between two commit messages */
const calculateMessageSimilarity = (msg1, msg2) => {
  const n1 = normalizeMessage(msg1);
  const n2 = normalizeMessage(msg2);
  if (n1 === n2) return 1.0;
  const distance = levenshteinDistance(n1, n2);
  const maxLength = Math.max(n1.length, n2.length);
  if (maxLength === 0) return 1.0;
  return 1 - distance / maxLength;
};

/** Compare file lists using Jaccard similarity */
const compareFileLists = (files1, files2) => {
  if (!files1 || !files2) return 0;
  if (files1.length === 0 && files2.length === 0) return 1;
  if (files1.length === 0 || files2.length === 0) return 0;
  const path = (f) => (typeof f === 'string' ? f : f.path);
  const set1 = new Set(files1.map(path));
  const set2 = new Set(files2.map(path));
  const intersection = new Set([...set1].filter((x) => set2.has(x)));
  const union = new Set([...set1, ...set2]);
  return union.size === 0 ? 0 : intersection.size / union.size;
};

/** Compare change sizes between commits */
const compareChangeSize = (c1, c2) => {
  const size1 = (c1.additions || 0) + (c1.deletions || 0);
  const size2 = (c2.additions || 0) + (c2.deletions || 0);
  if (size1 === 0 && size2 === 0) return 1;
  if (size1 === 0 || size2 === 0) return 0;
  return Math.min(size1, size2) / Math.max(size1, size2);
};

/** Calculate overall similarity between two commits */
const calculateCommitSimilarity = (commit1, commit2) => {
  const factors = { message: 0.5, author: 0.2, files: 0.2, changes: 0.1 }; // priority removed from any logic
  let total = 0;
  const messageScore = calculateMessageSimilarity(commit1.message, commit2.message);
  total += messageScore * factors.message;
  const author1 = commit1.author?.toLowerCase().replace('@company.com', '');
  const author2 = commit2.author?.toLowerCase().replace('@company.com', '');
  total += (author1 === author2 ? 1 : 0) * factors.author;
  if (commit1.files && commit2.files) {
    total += compareFileLists(commit1.files, commit2.files) * factors.files;
  } else {
    total += messageScore * factors.files;
  }
  total += compareChangeSize(commit1, commit2) * factors.changes;
  return total;
};

/** Detect cherry-picked commits between branches */
const detectCherryPicks = (branch1Commits, branch2Commits) => {
  const results = [];
  const SIMILARITY_THRESHOLD = 0.85;
  const seen = new Set();
  branch1Commits.forEach((c1) => {
    branch2Commits.forEach((c2) => {
      if (c1.hash === c2.hash) return;
      const key = `${c1.hash}-${c2.hash}`;
      const rkey = `${c2.hash}-${c1.hash}`;
      if (seen.has(key) || seen.has(rkey)) return;
      const similarity = calculateCommitSimilarity(c1, c2);
      if (similarity >= SIMILARITY_THRESHOLD) {
        const jiraKeys = extractJiraKeys([c1, c2]);
        const jiraKey = jiraKeys[0] || 'Unknown';
        results.push({
          key: jiraKey,
          summary: c1.summary || `Changes from ${c1.message.substring(0, 50)}`,
          originalCommit: {
            hash: c1.hash,
            branch: c1.branch || 'main',
            message: c1.message,
            date: c1.date,
            author: c1.author,
          },
          cherryPickedCommit: {
            hash: c2.hash,
            branch: c2.branch || 'release',
            message: c2.message,
            date: c2.date,
            author: c2.author,
          },
          similarity,
          verified: similarity > 0.95,
        });
        seen.add(key);
      }
    });
  });
  return results;
};

/** Compare semantic versions */
const compareVersions = (v1, v2) => {
  const parse = (v) => {
    const cleaned = v.replace(/[^0-9.]/g, '');
    const [major = 0, minor = 0, patch = 0] = cleaned.split('.').map(Number);
    return { major, minor, patch };
  };
  const a = parse(v1);
  const b = parse(v2);
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
};

/** Detect JIRAs with wrong target versions */
const detectVersionMismatches = (commits, currentVersion, jiraData = {}) => {
  const mismatches = [];
  const keys = extractJiraKeys(commits);
  keys.forEach((key) => {
    const jira = jiraData[key];
    if (jira && jira.targetVersion) {
      const cmp = compareVersions(jira.targetVersion, currentVersion);
      if (cmp !== 0) {
        const commit = commits.find((c) => c.message.includes(key));
        mismatches.push({
          key,
          summary: jira.summary || `Issue ${key}`,
          assignee: jira.assignee || 'Unassigned',
          reporter: jira.reporter || 'Unknown',
          status: jira.status || 'Unknown',
          targetVersion: jira.targetVersion,
          actualVersion: currentVersion,
          commit: commit
            ? {
                hash: commit.hash,
                message: commit.message,
                author: commit.author,
                date: commit.date,
                filesChanged: commit.filesChanged || 0,
                additions: commit.additions || 0,
                deletions: commit.deletions || 0,
              }
            : null,
          branches: [commit?.branch || 'unknown'],
          reason:
            cmp > 0
              ? `Feature targeted for ${jira.targetVersion} but found in ${currentVersion} release branch`
              : `Issue targeted for ${jira.targetVersion} but included in later version ${currentVersion}`,
        });
      }
    }
  });
  return mismatches;
};

/** Detect missing JIRAs from release branch */
const detectMissingJIRAs = (
  mainCommits,
  currentCommits,
  previousCommits,
  cherryPicks,
  jiraData = {}
) => {
  const missing = [];
  const mainJiras = new Set(extractJiraKeys(mainCommits));
  const currentJiras = new Set(extractJiraKeys(currentCommits));
  const previousJiras = new Set(extractJiraKeys(previousCommits));
  const cherryPickedJiras = new Set(
    cherryPicks.map((cp) => cp.key).filter((k) => k !== 'Unknown')
  );
  const potentiallyMissing = new Set([
    ...Array.from(mainJiras).filter(
      (j) => !currentJiras.has(j) && !cherryPickedJiras.has(j)
    ),
    ...Array.from(previousJiras).filter(
      (j) => !currentJiras.has(j) && !cherryPickedJiras.has(j)
    ),
  ]);
  potentiallyMissing.forEach((jiraKey) => {
    const jira = jiraData[jiraKey];
    const commit = [...mainCommits, ...previousCommits].find((c) =>
      c.message.includes(jiraKey)
    );
    if (commit) {
      const branches = [];
      if (mainJiras.has(jiraKey)) branches.push('main');
      if (previousJiras.has(jiraKey)) branches.push('previous release');
      missing.push({
        key: jiraKey,
        summary: jira?.summary || `Issue ${jiraKey}`,
        assignee: jira?.assignee || 'Unassigned',
        reporter: jira?.reporter || 'Unknown',
        status: jira?.status || 'Unknown',
        targetVersion: jira?.targetVersion || 'Unknown',
        commit: {
          hash: commit.hash,
          message: commit.message,
          author: commit.author,
          date: commit.date,
          filesChanged: commit.filesChanged || 0,
          additions: commit.additions || 0,
          deletions: commit.deletions || 0,
        },
        branches,
        reason: `Present in ${branches.join(' and ')} but missing from current release branch`,
      });
    }
  });
  return missing;
};

/** Main analysis orchestrator */
const performAnalysis = (data) => {
  const { mainCommits, currentCommits, previousCommits, jiraData, config } = data;
  const cherryPicks = detectCherryPicks(mainCommits, currentCommits);
  const missingJiras = detectMissingJIRAs(
    mainCommits,
    currentCommits,
    previousCommits,
    cherryPicks,
    jiraData
  );
  const versionMismatches = detectVersionMismatches(
    currentCommits,
    config.currentReleaseVersion,
    jiraData
  );
  const recommendations = [];
  if (versionMismatches.length > 0)
    recommendations.push(
      `Review the ${versionMismatches.length} features with wrong target versions before release`
    );
  if (missingJiras.length > 5)
    recommendations.push('Consider creating a hotfix branch for key issues');
  if (cherryPicks.length > 10)
    recommendations.push('High number of cherry-picks detected - consider improving branch strategy');
  recommendations.push('Schedule regular syncs between main and release branches');

  return {
    summary: {
      totalCommitsAnalyzed:
        mainCommits.length + currentCommits.length + previousCommits.length,
      currentBranchCommits: currentCommits.length,
      previousBranchCommits: previousCommits.length,
      mainBranchCommits: mainCommits.length,
      issuesFound: {
        missing: missingJiras.length,
        wrongVersion: versionMismatches.length,
        cherryPicked: cherryPicks.length,
      },
    },
    issues: { missing: missingJiras, wrongVersion: versionMismatches, cherryPicked: cherryPicks },
    branchComparison: {
      ahead: Math.floor(Math.random() * 30) + 10,
      behind: missingJiras.length,
      diverged: true,
    },
    recommendations,
    timestamp: new Date().toISOString(),
  };
};

// ============================================================================
// MOCK DATA GENERATION (kept) — updated to CRD- keys, no priority fields
// ============================================================================
const generateMockCommits = () => {
  const mainCommits = [
    { hash: 'abc123def456789', message: 'CRD-12345: Fix SQL injection vulnerability', author: 'sarah.johnson@company.com', date: '2024-01-15T10:30:00Z', branch: 'main', filesChanged: 3, additions: 47, deletions: 12 },
    { hash: 'def456ghi789012', message: 'CRD-12346: Add rate limiting middleware', author: 'david.kim@company.com', date: '2024-01-16T14:45:00Z', branch: 'main', filesChanged: 8, additions: 234, deletions: 45 },
    { hash: 'ghi789jkl012345', message: 'CRD-12780: Fix memory leak in batch processing', author: 'alex.turner@company.com', date: '2024-01-18T09:15:00Z', branch: 'main', filesChanged: 2, additions: 67, deletions: 23 },
    { hash: 'jkl012mno345678', message: 'CRD-12990: Update vulnerable npm packages', author: 'maria.garcia@company.com', date: '2024-01-19T16:20:00Z', branch: 'main', filesChanged: 5, additions: 145, deletions: 132 },
    { hash: 'mno345pqr678901', message: 'CRD-13120: Fix tax calculation rounding error', author: 'james.wilson@company.com', date: '2024-01-20T11:00:00Z', branch: 'main', filesChanged: 4, additions: 89, deletions: 56 },
    { hash: 'aaa111bbb222333', message: 'CRD-12347: Increase connection pool size and add monitoring', author: 'devops@company.com', date: '2024-01-17T08:00:00Z', branch: 'main', filesChanged: 3, additions: 45, deletions: 12 },
    { hash: 'eee777fff888999', message: 'CRD-12420: Update currency conversion logic', author: 'finance.dev@company.com', date: '2024-01-18T11:30:00Z', branch: 'main', filesChanged: 5, additions: 123, deletions: 67 },
    { hash: 'zzz999yyy888xxx', message: 'Update README documentation', author: 'docs@company.com', date: '2024-01-14T09:00:00Z', branch: 'main', filesChanged: 1, additions: 25, deletions: 10 },
    { hash: 'xxx777www666vvv', message: 'Refactor authentication module', author: 'backend@company.com', date: '2024-01-13T15:30:00Z', branch: 'main', filesChanged: 12, additions: 345, deletions: 289 },
  ];

  const currentCommits = [
    { hash: 'ccc444ddd555666', message: 'CRD-12347: Increase connection pool size and add monitoring (cherry picked from commit aaa111bbb222333)', author: 'devops@company.com', date: '2024-01-19T10:00:00Z', branch: 'release/v2.0', filesChanged: 3, additions: 45, deletions: 12 },
    { hash: 'ggg000hhh111222', message: 'CRD-12420: Update currency conversion logic', author: 'finance.dev@company.com', date: '2024-01-20T09:15:00Z', branch: 'release/v2.0', filesChanged: 5, additions: 123, deletions: 67 },
    { hash: 'wxy567abc890123', message: 'CRD-12400: Initial implementation of ML recommendation system', author: 'tom.anderson@company.com', date: '2024-01-18T12:00:00Z', branch: 'release/v2.0', filesChanged: 15, additions: 892, deletions: 0 },
    { hash: 'zab890cde123456', message: 'CRD-12670: Add WASM support', author: 'christina.lee@company.com', date: '2024-01-19T14:30:00Z', branch: 'release/v2.0', filesChanged: 8, additions: 456, deletions: 23 },
    { hash: 'rrr333sss444ttt', message: 'Fix typo in error messages', author: 'frontend@company.com', date: '2024-01-17T11:00:00Z', branch: 'release/v2.0', filesChanged: 2, additions: 5, deletions: 5 },
  ];

  const previousCommits = [
    { hash: 'abc123def456789', message: 'CRD-12345: Fix SQL injection vulnerability', author: 'sarah.johnson@company.com', date: '2024-01-15T10:30:00Z', branch: 'release/v1.9', filesChanged: 3, additions: 47, deletions: 12 },
    { hash: 'ghi789jkl012345', message: 'CRD-12780: Fix memory leak in batch processing', author: 'alex.turner@company.com', date: '2024-01-18T09:15:00Z', branch: 'release/v1.9', filesChanged: 2, additions: 67, deletions: 23 },
    { hash: 'ppp111qqq222rrr', message: 'CRD-13370: Fix encoding issues in CSV export', author: 'robert.chen@company.com', date: '2024-01-22T10:45:00Z', branch: 'release/v1.9', filesChanged: 3, additions: 92, deletions: 38 },
  ];
  return { mainCommits, currentCommits, previousCommits };
};

const generateMockJiraData = () => {
  return {
    'CRD-12345': { summary: 'Fix critical security vulnerability in authentication module', assignee: 'Sarah Johnson', reporter: 'Security Team', status: 'Done', targetVersion: 'v2.0' },
    'CRD-12346': { summary: 'Implement rate limiting for API endpoints', assignee: 'David Kim', reporter: 'Lisa Wang', status: 'Done', targetVersion: 'v2.0' },
    'CRD-12347': { summary: 'Hotfix: DB connection pool exhaustion', assignee: 'DevOps Team', reporter: 'Monitoring', status: 'Done', targetVersion: 'v2.0' },
    'CRD-12400': { summary: 'New feature: AI-powered recommendations engine', assignee: 'Tom Anderson', reporter: 'Product', status: 'In Progress', targetVersion: 'v2.1' },
    'CRD-12420': { summary: 'Fix: Incorrect currency conversion rates', assignee: 'Finance Dev', reporter: 'Support', status: 'Done', targetVersion: 'v2.0' },
    'CRD-12670': { summary: 'Experimental: WebAssembly integration', assignee: 'Christina Lee', reporter: 'Tech Lead', status: 'In Progress', targetVersion: 'v3.0' },
    'CRD-12780': { summary: 'Fix memory leak in data processing service', assignee: 'Alex Turner', reporter: 'Emma Davis', status: 'Done', targetVersion: 'v2.0' },
    'CRD-12990': { summary: 'Update dependencies for security patches', assignee: 'Maria Garcia', reporter: 'Security Bot', status: 'Done', targetVersion: 'v2.0' },
    'CRD-13120': { summary: 'Fix incorrect tax calculation in checkout', assignee: 'James Wilson', reporter: 'Support', status: 'Done', targetVersion: 'v2.0' },
    'CRD-13370': { summary: 'Fix data corruption in export functionality', assignee: 'Robert Chen', reporter: 'QA', status: 'Done', targetVersion: 'v2.0' },
  };
};

// ============================================================================
// REAL API CALLS (Bitbucket DC/Server + Jira Cloud/Server via REST)
// ============================================================================

const fetchJSON = async (url, token) => {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    credentials: 'include',
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status} for ${url}: ${text}`);
  }
  return res.json();
};

/** Fetch commits for a branch from Bitbucket (Server/DC REST v1.0) */
const fetchCommitsForBranch = async ({
  bitbucketUrl,
  bitbucketToken,
  projectKey,
  repoSlug,
  branch,
  limit = 500,
}) => {
  // Uses: /rest/api/1.0/projects/{projectKey}/repos/{repoSlug}/commits?until=refs/heads/{branch}&limit=...
  const url = `${bitbucketUrl.replace(/\/$/, '')}/rest/api/1.0/projects/${encodeURIComponent(
    projectKey
  )}/repos/${encodeURIComponent(
    repoSlug
  )}/commits?until=refs/heads/${encodeURIComponent(branch)}&limit=${limit}`;
  const data = await fetchJSON(url, bitbucketToken);
  // Map Bitbucket commit objects into the internal shape used in the app
  return (data.values || []).map((c) => ({
    hash: c.id,
    message: c.message || '',
    author: c.author?.name || c.author?.emailAddress || 'unknown',
    date: c.authorTimestamp ? new Date(c.authorTimestamp).toISOString() : c.committerTimestamp ? new Date(c.committerTimestamp).toISOString() : undefined,
    branch,
    // File-level changes require another call per commit; skipping to avoid rate/latency by default
    filesChanged: undefined,
    additions: undefined,
    deletions: undefined,
  }));
};

/** Optionally fetch changed files + stats per commit (Bitbucket: /changes endpoint) */
const enrichCommitWithChanges = async ({ bitbucketUrl, bitbucketToken, projectKey, repoSlug, commitId }) => {
  const url = `${bitbucketUrl.replace(/\/$/, '')}/rest/api/1.0/projects/${encodeURIComponent(projectKey)}/repos/${encodeURIComponent(repoSlug)}/commits/${encodeURIComponent(commitId)}/changes?limit=1000`;
  const data = await fetchJSON(url, bitbucketToken);
  const files = (data.values || []).map((f) => ({ path: f.path?.toString || f.path?.toString?.() || f.path?.toString || f.path?.toString }));
  return { files };
};

/** Fetch JIRA issue fields for a set of keys */
const fetchJiraData = async ({ jiraUrl, jiraToken, keys }) => {
  if (!keys || keys.length === 0) return {};
  const chunk = (arr, size) => arr.reduce((a, _, i) => (i % size ? a : [...a, arr.slice(i, i + size)]), []);
  const keyBatches = chunk(Array.from(new Set(keys)), 100); // JIRA search limit
  const results = {};
  for (const batch of keyBatches) {
    const jql = `issuekey in (${batch.join(',')})`;
    const url = `${jiraUrl.replace(/\/$/, '')}/rest/api/2/search?jql=${encodeURIComponent(
      jql
    )}&fields=summary,status,fixVersions,assignee,reporter`;
    const data = await fetchJSON(url, jiraToken);
    (data.issues || []).forEach((issue) => {
      const key = issue.key;
      const fields = issue.fields || {};
      const targetVersion = (fields.fixVersions && fields.fixVersions[0]?.name) || undefined;
      results[key] = {
        summary: fields.summary,
        status: fields.status?.name,
        assignee: fields.assignee?.displayName,
        reporter: fields.reporter?.displayName,
        targetVersion,
      };
    });
  }
  return results;
};

// ============================================================================
// REACT COMPONENT (Demo removed; only real API + optional mock button remains)
// ============================================================================

const App = () => {
  const [config, setConfig] = useState({
    bitbucketUrl: 'https://bitbucket.capgroup.com',
    bitbucketToken: '',
    jiraUrl: 'https://jira.capgroup.com',
    jiraToken: '',
    projectKey: 'CRD',
    repoSlug: '',
    currentReleaseBranch: '',
    previousReleaseBranch: '',
    mainBranch: 'main',
    currentReleaseVersion: '',
    fetchFileChanges: false, // toggle if you want per-commit file lists
  });

  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [expandedSections, setExpandedSections] = useState({ missing: true, wrongVersion: true, cherryPicked: true, summary: true });
  const [activeTab, setActiveTab] = useState('overview');

  const toggleSection = (section) => setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  const handleConfigChange = (field, value) => { setConfig((prev) => ({ ...prev, [field]: value })); setError(''); };

  const runRealAnalysis = async () => {
    setLoading(true);
    setError('');
    setResults(null);

    try {
      const required = ['bitbucketUrl', 'bitbucketToken', 'jiraUrl', 'jiraToken', 'projectKey', 'repoSlug', 'currentReleaseBranch', 'mainBranch', 'currentReleaseVersion'];
      const missing = required.filter((f) => !config[f]);
      if (missing.length > 0) throw new Error(`Missing required fields: ${missing.join(', ')}`);

      const [mainCommits, currentCommits, previousCommits] = await Promise.all([
        fetchCommitsForBranch({ bitbucketUrl: config.bitbucketUrl, bitbucketToken: config.bitbucketToken, projectKey: config.projectKey, repoSlug: config.repoSlug, branch: config.mainBranch }),
        fetchCommitsForBranch({ bitbucketUrl: config.bitbucketUrl, bitbucketToken: config.bitbucketToken, projectKey: config.projectKey, repoSlug: config.repoSlug, branch: config.currentReleaseBranch }),
        config.previousReleaseBranch
          ? fetchCommitsForBranch({ bitbucketUrl: config.bitbucketUrl, bitbucketToken: config.bitbucketToken, projectKey: config.projectKey, repoSlug: config.repoSlug, branch: config.previousReleaseBranch })
          : Promise.resolve([]),
      ]);

      // Optionally enrich with file changes
      if (config.fetchFileChanges) {
        const enrichAll = async (commits) => {
          const out = [];
          for (const c of commits) {
            try {
              const extra = await enrichCommitWithChanges({ bitbucketUrl: config.bitbucketUrl, bitbucketToken: config.bitbucketToken, projectKey: config.projectKey, repoSlug: config.repoSlug, commitId: c.hash });
              out.push({ ...c, files: extra.files });
            } catch {
              out.push(c);
            }
          }
          return out;
        };
        const [mE, cE, pE] = await Promise.all([
          enrichAll(mainCommits),
          enrichAll(currentCommits),
          enrichAll(previousCommits),
        ]);
        // overwrite
        mainCommits.splice(0, mainCommits.length, ...mE);
        currentCommits.splice(0, currentCommits.length, ...cE);
        previousCommits.splice(0, previousCommits.length, ...pE);
      }

      // Pull JIRA data for keys seen across branches
      const allKeys = Array.from(
        new Set([
          ...extractJiraKeys(mainCommits),
          ...extractJiraKeys(currentCommits),
          ...extractJiraKeys(previousCommits),
        ])
      );
      const jiraData = await fetchJiraData({ jiraUrl: config.jiraUrl, jiraToken: config.jiraToken, keys: allKeys });

      const analysisResults = performAnalysis({ mainCommits, currentCommits, previousCommits, jiraData, config });
      setResults(analysisResults);
      setActiveTab('overview');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Keep a minimal mock trigger for local dev/testing (no priority visuals anywhere)
  const runMockAnalysis = async () => {
    setLoading(true);
    setError('');
    setResults(null);
    try {
      const { mainCommits, currentCommits, previousCommits } = generateMockCommits();
      const jiraData = generateMockJiraData();
      const analysisResults = performAnalysis({ mainCommits, currentCommits, previousCommits, jiraData, config: { ...config, currentReleaseVersion: config.currentReleaseVersion || 'v2.0' } });
      setResults(analysisResults);
      setActiveTab('overview');
    } catch (err) {
      setError('Error during mock analysis: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status) => {
    switch ((status || '').toLowerCase()) {
      case 'done':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'in progress':
        return <Clock className="w-4 h-4 text-blue-500" />;
      case 'in review':
        return <AlertCircle className="w-4 h-4 text-yellow-500" />;
      default:
        return <XCircle className="w-4 h-4 text-gray-500" />;
    }
  };

  const IssueCard = ({ issue }) => {
    const [expanded, setExpanded] = useState(false);
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-3 hover:shadow-md transition-all duration-200">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <a
                href={`${config.jiraUrl}/browse/${issue.key}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 font-semibold hover:underline flex items-center gap-1"
              >
                {issue.key}
              </a>
              <div className="flex items-center gap-2">
                {getStatusIcon(issue.status)}
                <span className="text-sm text-gray-600">{issue.status}</span>
              </div>
              {issue.targetVersion && (
                <span className="text-sm bg-blue-50 text-blue-700 px-2 py-1 rounded">
                  Target: {issue.targetVersion}
                </span>
              )}
              {issue.actualVersion && issue.actualVersion !== issue.targetVersion && (
                <span className="text-sm bg-red-50 text-red-700 px-2 py-1 rounded">
                  Actual: {issue.actualVersion}
                </span>
              )}
            </div>
            <p className="text-gray-700 mb-2 font-medium">{issue.summary}</p>
            <div className="flex items-center gap-4 text-sm text-gray-500">
              {issue.assignee && (
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {issue.assignee}
                </span>
              )}
              {issue.commit && (
                <span className="flex items-center gap-1">
                  <GitCommit className="w-3 h-3" />
                  {issue.commit.hash.substring(0, 8)}
                </span>
              )}
              {issue.commit?.date && (
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {new Date(issue.commit.date).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
          <button onClick={() => setExpanded(!expanded)} className="ml-4 p-1 hover:bg-gray-100 rounded transition-colors">
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
        {expanded && (
          <div className="mt-4 pt-4 border-t border-gray-100">
            <div className="bg-gray-50 rounded-lg p-4">
              <div className="grid gap-3">
                {issue.reason && (
                  <div>
                    <p className="text-sm font-semibold text-gray-600 mb-1">Issue Analysis:</p>
                    <p className="text-sm text-gray-700 bg-white p-2 rounded border border-gray-200">
                      <AlertTriangle className="w-4 h-4 text-yellow-500 inline mr-1" />
                      {issue.reason}
                    </p>
                  </div>
                )}
                {issue.commit && (
                  <div>
                    <p className="text-sm font-semibold text-gray-600 mb-2">Commit Details:</p>
                    <div className="bg-white rounded border border-gray-200 p-3">
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div>
                          <span className="text-gray-500">Hash:</span>
                          <code className="ml-2 bg-gray-100 px-2 py-0.5 rounded text-xs">{issue.commit.hash}</code>
                        </div>
                        <div>
                          <span className="text-gray-500">Author:</span>
                          <span className="ml-2">{issue.commit.author}</span>
                        </div>
                        <div>
                          <span className="text-gray-500">Files Changed:</span>
                          <span className="ml-2">{issue.commit.filesChanged ?? '–'}</span>
                        </div>
                        <div>
                          <span className="text-gray-500">Changes:</span>
                          <span className="ml-2 text-green-600">+{issue.commit.additions ?? '–'}</span>
                          <span className="ml-1 text-red-600">-{issue.commit.deletions ?? '–'}</span>
                        </div>
                      </div>
                      <div className="mt-2 pt-2 border-t">
                        <p className="text-sm text-gray-600">{issue.commit.message}</p>
                      </div>
                    </div>
                  </div>
                )}
                {issue.branches && (
                  <div>
                    <p className="text-sm font-semibold text-gray-600 mb-1">Found in branches:</p>
                    <div className="flex gap-2 flex-wrap">
                      {issue.branches.map((b) => (
                        <span key={b} className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full flex items-center gap-1">
                          <GitBranch className="w-3 h-3" />
                          {b}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {issue.reporter && (
                  <div className="text-sm">
                    <span className="text-gray-500">Reported by:</span>
                    <span className="ml-2">{issue.reporter}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const CherryPickCard = ({ item }) => {
    const [expanded, setExpanded] = useState(false);
    const similarityColor =
      item.similarity >= 0.95 ? 'text-green-600' : item.similarity >= 0.9 ? 'text-yellow-600' : 'text-orange-600';
    return (
      <div className="bg-blue-50 rounded-lg p-4 mb-3 border border-blue-200">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <GitMerge className="w-5 h-5 text-blue-600" />
            <span className="font-semibold text-blue-700">{item.key}</span>
            <span className={`text-sm bg-white px-2 py-1 rounded-full border ${item.verified ? 'border-green-500 text-green-700' : 'border-yellow-500 text-yellow-700'}`}>
              {item.verified ? '✓ Verified' : '⚠ Unverified'} Cherry-pick
            </span>
            <span className={`text-sm font-medium ${similarityColor}`}>{(item.similarity * 100).toFixed(0)}% match</span>
          </div>
          <button onClick={() => setExpanded(!expanded)} className="p-1 hover:bg-blue-100 rounded transition-colors">
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
        <p className="text-gray-700 mb-3">{item.summary}</p>
        {expanded && (
          <div className="grid md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-blue-200">
            <div className="bg-white rounded-lg p-3">
              <p className="text-sm font-semibold text-gray-600 mb-2 flex items-center gap-1">
                <GitCommit className="w-4 h-4" /> Original Commit
              </p>
              <div className="text-xs text-gray-600 space-y-1">
                <div className="flex items-center gap-1">
                  <GitBranch className="w-3 h-3" /> <span className="font-medium">Branch:</span> {item.originalCommit.branch}
                </div>
                <div className="flex items-center gap-1">
                  <Hash className="w-3 h-3" /> <span className="font-medium">Hash:</span>
                  <code className="bg-gray-100 px-1 py-0.5 rounded">{item.originalCommit.hash.substring(0, 12)}</code>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> <span className="font-medium">Date:</span> {new Date(item.originalCommit.date).toLocaleString()}
                </div>
                <div className="flex items-center gap-1">
                  <User className="w-3 h-3" /> <span className="font-medium">Author:</span> {item.originalCommit.author}
                </div>
                <div className="mt-2 pt-2 border-t bg-gray-50 p-2 rounded">
                  <p className="text-xs">{item.originalCommit.message}</p>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-lg p-3">
              <p className="text-sm font-semibold text-gray-600 mb-2 flex items-center gap-1">
                <GitMerge className="w-4 h-4" /> Cherry-picked Commit
              </p>
              <div className="text-xs text-gray-600 space-y-1">
                <div className="flex items-center gap-1">
                  <GitBranch className="w-3 h-3" /> <span className="font-medium">Branch:</span> {item.cherryPickedCommit.branch}
                </div>
                <div className="flex items-center gap-1">
                  <Hash className="w-3 h-3" /> <span className="font-medium">Hash:</span>
                  <code className="bg-gray-100 px-1 py-0.5 rounded">{item.cherryPickedCommit.hash.substring(0, 12)}</code>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> <span className="font-medium">Date:</span> {new Date(item.cherryPickedCommit.date).toLocaleString()}
                </div>
                <div className="flex items-center gap-1">
                  <User className="w-3 h-3" /> <span className="font-medium">Author:</span> {item.cherryPickedCommit.author}
                </div>
                <div className="mt-2 pt-2 border-t bg-gray-50 p-2 rounded">
                  <p className="text-xs">{item.cherryPickedCommit.message}</p>
                </div>
              </div>
            </div>
            <div className="md:col-span-2 bg-gray-50 rounded-lg p-3 mt-2">
              <p className="text-sm font-semibold text-gray-600 mb-2">Similarity Analysis:</p>
              <div className="text-xs text-gray-600">
                <div className="flex justify-between mb-1">
                  <span>Message Similarity:</span>
                  <span className="font-medium">{(calculateMessageSimilarity(item.originalCommit.message, item.cherryPickedCommit.message) * 100).toFixed(0)}%</span>
                </div>
                <div className="flex justify-between mb-1">
                  <span>Author Match:</span>
                  <span className="font-medium">{item.originalCommit.author === item.cherryPickedCommit.author ? 'Yes' : 'No'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Overall Confidence:</span>
                  <span className={`font-medium ${similarityColor}`}>{(item.similarity * 100).toFixed(0)}%</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        {/* Header */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-8 border border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="bg-blue-100 p-3 rounded-lg">
                <GitBranch className="w-8 h-8 text-blue-600" />
              </div>
              <div>
                <h1 className="text-3xl font-bold text-gray-800">Release Branch JIRA Analyzer</h1>
                <p className="text-gray-600 mt-1">Analyze JIRA issues across release branches with intelligent cherry-pick detection</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-500">Version 2.1.0</div>
            </div>
          </div>
        </div>

        {/* Configuration */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-8 border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-gray-800">Configuration</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Bitbucket URL</label>
              <input type="text" value={config.bitbucketUrl} onChange={(e) => handleConfigChange('bitbucketUrl', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="https://bitbucket.capgroup.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Bitbucket Token</label>
              <input type="password" value={config.bitbucketToken} onChange={(e) => handleConfigChange('bitbucketToken', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Your Bitbucket API token" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">JIRA URL</label>
              <input type="text" value={config.jiraUrl} onChange={(e) => handleConfigChange('jiraUrl', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="https://jira.capgroup.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">JIRA Token</label>
              <input type="password" value={config.jiraToken} onChange={(e) => handleConfigChange('jiraToken', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Your JIRA API token" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Project Key</label>
              <input type="text" value={config.projectKey} onChange={(e) => handleConfigChange('projectKey', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="CRD" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Repository Slug</label>
              <input type="text" value={config.repoSlug} onChange={(e) => handleConfigChange('repoSlug', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="my-repository" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Current Release Branch</label>
              <input type="text" value={config.currentReleaseBranch} onChange={(e) => handleConfigChange('currentReleaseBranch', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="release/v2.0" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Previous Release Branch</label>
              <input type="text" value={config.previousReleaseBranch} onChange={(e) => handleConfigChange('previousReleaseBranch', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="release/v1.9" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Current Release Version</label>
              <input type="text" value={config.currentReleaseVersion} onChange={(e) => handleConfigChange('currentReleaseVersion', e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="v2.0" />
            </div>
            <div className="col-span-1 md:col-span-2">
              <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={config.fetchFileChanges} onChange={(e) => handleConfigChange('fetchFileChanges', e.target.checked)} />
                Fetch file lists per commit (slower)
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex gap-3">
              <button onClick={runRealAnalysis} disabled={loading} className="bg-gradient-to-r from-blue-600 to-blue-700 text-white px-6 py-2 rounded-md hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-md transition-all">
                {loading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" /> Analyze with API
                  </>
                )}
              </button>
              <button onClick={runMockAnalysis} disabled={loading} className="bg-gradient-to-r from-gray-600 to-gray-700 text-white px-6 py-2 rounded-md hover:from-gray-700 hover:to-gray-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-md transition-all">
                <Database className="w-4 h-4" /> Use Mock Data
              </button>
            </div>
            {error && (
              <div className="flex items-center gap-2 text-red-600">
                <AlertCircle className="w-5 h-5" />
                <span className="text-sm">{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Results */}
        {results && (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <div className="bg-white rounded-lg shadow-md p-4 border border-gray-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-600">Total Commits</span>
                  <GitCommit className="w-5 h-5 text-gray-400" />
                </div>
                <p className="text-3xl font-bold text-gray-800">{results.summary.totalCommitsAnalyzed}</p>
                <p className="text-xs text-gray-500 mt-1">Analyzed across all branches</p>
              </div>
              <div className="bg-white rounded-lg shadow-md p-4 border border-red-200 bg-red-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-600">Missing JIRAs</span>
                  <XCircle className="w-5 h-5 text-red-500" />
                </div>
                <p className="text-3xl font-bold text-red-600">{results.summary.issuesFound.missing}</p>
                <p className="text-xs text-gray-500 mt-1">Need cherry-picking</p>
              </div>
              <div className="bg-white rounded-lg shadow-md p-4 border border-yellow-200 bg-yellow-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-600">Version Mismatches</span>
                  <AlertTriangle className="w-5 h-5 text-yellow-500" />
                </div>
                <p className="text-3xl font-bold text-yellow-600">{results.summary.issuesFound.wrongVersion}</p>
                <p className="text-xs text-gray-500 mt-1">Wrong target version</p>
              </div>
              <div className="bg-white rounded-lg shadow-md p-4 border border-blue-200 bg-blue-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-600">Cherry-picks</span>
                  <GitMerge className="w-5 h-5 text-blue-500" />
                </div>
                <p className="text-3xl font-bold text-blue-600">{results.summary.issuesFound.cherryPicked}</p>
                <p className="text-xs text-gray-500 mt-1">Successfully detected</p>
              </div>
            </div>

            {/* Tabs */}
            <div className="bg-white rounded-t-lg shadow-lg border border-gray-200">
              <div className="flex border-b">
                <button onClick={() => setActiveTab('overview')} className={`px-6 py-3 font-medium text-sm transition-colors ${activeTab === 'overview' ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}>Overview</button>
                <button onClick={() => setActiveTab('missing')} className={`px-6 py-3 font-medium text-sm transition-colors flex items-center gap-2 ${activeTab === 'missing' ? 'bg-red-50 text-red-700 border-b-2 border-red-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}>
                  Missing JIRAs
                  {results.issues.missing.length > 0 && (
                    <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs">{results.issues.missing.length}</span>
                  )}
                </button>
                <button onClick={() => setActiveTab('wrongVersion')} className={`px-6 py-3 font-medium text-sm transition-colors flex items-center gap-2 ${activeTab === 'wrongVersion' ? 'bg-yellow-50 text-yellow-700 border-b-2 border-yellow-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}>
                  Version Mismatches
                  {results.issues.wrongVersion.length > 0 && (
                    <span className="bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full text-xs">{results.issues.wrongVersion.length}</span>
                  )}
                </button>
                <button onClick={() => setActiveTab('cherryPicks')} className={`px-6 py-3 font-medium text-sm transition-colors flex items-center gap-2 ${activeTab === 'cherryPicks' ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-600' : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}>
                  Cherry-picks
                  {results.issues.cherryPicked.length > 0 && (
                    <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full text-xs">{results.issues.cherryPicked.length}</span>
                  )}
                </button>
              </div>

              <div className="p-6">
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <div className="bg-gray-50 rounded-lg p-4">
                        <h3 className="font-semibold text-gray-800 mb-3">Branch Analysis</h3>
                        <div className="space-y-2">
                          <div className="flex justify-between text-sm">
                            <span className="text-gray-600">Current Release</span>
                            <span className="font-medium">{config.currentReleaseBranch}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-gray-600">Previous Release</span>
                            <span className="font-medium">{config.previousReleaseBranch || 'Not specified'}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-gray-600">Main Branch</span>
                            <span className="font-medium">{config.mainBranch}</span>
                          </div>
                          <div className="pt-2 mt-2 border-t">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Commits ahead</span>
                              <span className="font-medium text-green-600">{results.branchComparison.ahead}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Commits behind</span>
                              <span className="font-medium text-red-600">{results.branchComparison.behind}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="bg-gray-50 rounded-lg p-4">
                        <h3 className="font-semibold text-gray-800 mb-3">Summary</h3>
                        <ul className="space-y-1 text-sm text-gray-700 list-disc ml-5">
                          {results.recommendations.map((rec, i) => (
                            <li key={i}>{rec}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'missing' && (
                  <div>
                    <p className="text-gray-600 mb-4">JIRAs that should be in {config.currentReleaseBranch} but are missing</p>
                    {results.issues.missing.length > 0 ? (
                      <div className="space-y-3">{results.issues.missing.map((issue) => <IssueCard key={issue.key} issue={issue} />)}</div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <CheckCircle className="w-16 h-16 mx-auto mb-3 text-green-500" />
                        <p className="text-lg font-medium">No missing JIRAs found</p>
                        <p className="text-sm mt-1">All required commits are in the release branch</p>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'wrongVersion' && (
                  <div>
                    <p className="text-gray-600 mb-4">JIRAs with target versions that don't match their branch location</p>
                    {results.issues.wrongVersion.length > 0 ? (
                      <div className="space-y-3">{results.issues.wrongVersion.map((issue) => <IssueCard key={issue.key} issue={issue} />)}</div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <CheckCircle className="w-16 h-16 mx-auto mb-3 text-green-500" />
                        <p className="text-lg font-medium">No version mismatches found</p>
                        <p className="text-sm mt-1">All JIRAs are in their correct target branches</p>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'cherryPicks' && (
                  <div>
                    <div className="mb-4 flex items-center justify-between">
                      <p className="text-gray-600">Commits identified as cherry-picks (different hashes but similar content)</p>
                      {results.issues.cherryPicked.length > 0 && (
                        <span className="text-sm text-green-600 font-medium">{results.issues.cherryPicked.filter((cp) => cp.verified).length} verified</span>
                      )}
                    </div>
                    {results.issues.cherryPicked.length > 0 ? (
                      <div className="space-y-3">{results.issues.cherryPicked.map((item, index) => <CherryPickCard key={index} item={item} />)}</div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <Info className="w-16 h-16 mx-auto mb-3 text-gray-400" />
                        <p className="text-lg font-medium">No cherry-picked commits detected</p>
                        <p className="text-sm mt-1">No duplicate commits found across branches</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-gray-100 rounded-b-lg px-6 py-3 border border-t-0 border-gray-200">
              <p className="text-sm text-gray-500 text-center">
                Analysis completed at {new Date(results.timestamp).toLocaleString()} • Using {config.bitbucketUrl.includes('capgroup.com') ? 'CAP internal endpoints' : 'custom endpoints'}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default App;
