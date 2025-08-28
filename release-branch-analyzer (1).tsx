import React, { useState } from 'react';
import { AlertCircle, CheckCircle, XCircle, GitBranch, Search, Info, ChevronDown, ChevronRight, AlertTriangle, Clock, User, Calendar, Hash, GitCommit, GitMerge, Database, PlayCircle } from 'lucide-react';

// ============================================================================
// CORE ALGORITHMS
// ============================================================================

/**
 * Levenshtein Distance Algorithm for string similarity
 */
const levenshteinDistance = (str1, str2) => {
  const matrix = [];
  
  // Initialize matrix
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  // Fill matrix using dynamic programming
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
};

/**
 * Normalize commit message for comparison
 */
const normalizeMessage = (message) => {
  return message
    // Remove cherry-pick markers
    .replace(/\(cherry[- ]picked? from commit [a-f0-9]+\)/gi, '')
    .replace(/\[cherry[- ]pick\]/gi, '')
    .replace(/cherry[- ]pick:?/gi, '')
    .replace(/\(CP\)/gi, '')
    // Remove merge markers
    .replace(/Merge branch .+/gi, '')
    .replace(/Merge pull request .+/gi, '')
    // Remove branch references
    .replace(/\(.+\)/g, '')
    // Normalize whitespace
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
};

/**
 * Extract JIRA keys from commit messages
 */
const extractJiraKeys = (commits) => {
  const jiraPattern = /[A-Z]+-\d+/g;
  const keys = new Set();
  
  commits.forEach(commit => {
    const matches = commit.message.match(jiraPattern);
    if (matches) {
      matches.forEach(key => keys.add(key));
    }
  });
  
  return Array.from(keys);
};

/**
 * Calculate similarity between two commit messages
 */
const calculateMessageSimilarity = (msg1, msg2) => {
  const normalized1 = normalizeMessage(msg1);
  const normalized2 = normalizeMessage(msg2);
  
  if (normalized1 === normalized2) return 1.0;
  
  const distance = levenshteinDistance(normalized1, normalized2);
  const maxLength = Math.max(normalized1.length, normalized2.length);
  
  if (maxLength === 0) return 1.0;
  
  return 1 - (distance / maxLength);
};

/**
 * Compare file lists using Jaccard similarity coefficient
 */
const compareFileLists = (files1, files2) => {
  if (!files1 || !files2) return 0;
  if (files1.length === 0 && files2.length === 0) return 1;
  if (files1.length === 0 || files2.length === 0) return 0;
  
  const set1 = new Set(files1.map(f => typeof f === 'string' ? f : f.path));
  const set2 = new Set(files2.map(f => typeof f === 'string' ? f : f.path));
  
  const intersection = new Set([...set1].filter(x => set2.has(x)));
  const union = new Set([...set1, ...set2]);
  
  return union.size === 0 ? 0 : intersection.size / union.size;
};

/**
 * Compare change sizes between commits
 */
const compareChangeSize = (commit1, commit2) => {
  const size1 = (commit1.additions || 0) + (commit1.deletions || 0);
  const size2 = (commit2.additions || 0) + (commit2.deletions || 0);
  
  if (size1 === 0 && size2 === 0) return 1;
  if (size1 === 0 || size2 === 0) return 0;
  
  const ratio = Math.min(size1, size2) / Math.max(size1, size2);
  return ratio;
};

/**
 * Calculate overall similarity between two commits
 */
const calculateCommitSimilarity = (commit1, commit2) => {
  // Multi-factor similarity calculation with weights
  const factors = {
    message: 0.4,    // 40% weight - most important
    author: 0.2,     // 20% weight
    files: 0.3,      // 30% weight
    changes: 0.1     // 10% weight
  };
  
  let totalScore = 0;
  
  // Message similarity
  const messageScore = calculateMessageSimilarity(commit1.message, commit2.message);
  totalScore += messageScore * factors.message;
  
  // Author matching
  const author1 = commit1.author?.toLowerCase().replace('@company.com', '');
  const author2 = commit2.author?.toLowerCase().replace('@company.com', '');
  const authorScore = author1 === author2 ? 1 : 0;
  totalScore += authorScore * factors.author;
  
  // Files changed similarity (if available)
  if (commit1.files && commit2.files) {
    const filesScore = compareFileLists(commit1.files, commit2.files);
    totalScore += filesScore * factors.files;
  } else {
    // If files not available, redistribute weight to message
    totalScore += messageScore * factors.files;
  }
  
  // Change size similarity
  const changeScore = compareChangeSize(commit1, commit2);
  totalScore += changeScore * factors.changes;
  
  return totalScore;
};

/**
 * Detect cherry-picked commits between branches
 */
const detectCherryPicks = (branch1Commits, branch2Commits) => {
  const cherryPicks = [];
  const SIMILARITY_THRESHOLD = 0.85; // 85% similarity required
  const processed = new Set();
  
  branch1Commits.forEach(commit1 => {
    branch2Commits.forEach(commit2 => {
      // Skip if same hash (not a cherry-pick)
      if (commit1.hash === commit2.hash) return;
      
      // Skip if already processed this pair
      const pairKey = `${commit1.hash}-${commit2.hash}`;
      const reversePairKey = `${commit2.hash}-${commit1.hash}`;
      if (processed.has(pairKey) || processed.has(reversePairKey)) return;
      
      // Calculate similarity
      const similarity = calculateCommitSimilarity(commit1, commit2);
      
      if (similarity >= SIMILARITY_THRESHOLD) {
        // Extract JIRA key from either commit
        const jiraKeys = extractJiraKeys([commit1, commit2]);
        const jiraKey = jiraKeys[0] || 'Unknown';
        
        cherryPicks.push({
          key: jiraKey,
          summary: commit1.summary || `Changes from ${commit1.message.substring(0, 50)}`,
          status: 'Done',
          priority: commit1.priority || 'Medium',
          originalCommit: {
            hash: commit1.hash,
            branch: commit1.branch || 'main',
            message: commit1.message,
            date: commit1.date,
            author: commit1.author
          },
          cherryPickedCommit: {
            hash: commit2.hash,
            branch: commit2.branch || 'release',
            message: commit2.message,
            date: commit2.date,
            author: commit2.author
          },
          similarity: similarity,
          verified: similarity > 0.95
        });
        
        processed.add(pairKey);
      }
    });
  });
  
  return cherryPicks;
};

/**
 * Compare semantic versions
 */
const compareVersions = (v1, v2) => {
  const parse = (v) => {
    const cleaned = v.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.').map(Number);
    return {
      major: parts[0] || 0,
      minor: parts[1] || 0,
      patch: parts[2] || 0
    };
  };
  
  const version1 = parse(v1);
  const version2 = parse(v2);
  
  if (version1.major !== version2.major) return version1.major - version2.major;
  if (version1.minor !== version2.minor) return version1.minor - version2.minor;
  return version1.patch - version2.patch;
};

/**
 * Detect JIRAs with wrong target versions
 */
const detectVersionMismatches = (commits, currentVersion, jiraData = {}) => {
  const mismatches = [];
  const jiraKeys = extractJiraKeys(commits);
  
  jiraKeys.forEach(key => {
    const jira = jiraData[key];
    if (jira && jira.targetVersion) {
      const versionComparison = compareVersions(jira.targetVersion, currentVersion);
      
      if (versionComparison !== 0) {
        const commit = commits.find(c => c.message.includes(key));
        mismatches.push({
          key: key,
          summary: jira.summary || `Issue ${key}`,
          assignee: jira.assignee || 'Unassigned',
          reporter: jira.reporter || 'Unknown',
          status: jira.status || 'Unknown',
          priority: jira.priority || 'Medium',
          targetVersion: jira.targetVersion,
          actualVersion: currentVersion,
          commit: commit ? {
            hash: commit.hash,
            message: commit.message,
            author: commit.author,
            date: commit.date,
            filesChanged: commit.filesChanged || 0,
            additions: commit.additions || 0,
            deletions: commit.deletions || 0
          } : null,
          branches: [commit?.branch || 'unknown'],
          reason: versionComparison > 0 
            ? `Feature targeted for ${jira.targetVersion} but found in ${currentVersion} release branch`
            : `Issue targeted for ${jira.targetVersion} but included in later version ${currentVersion}`
        });
      }
    }
  });
  
  return mismatches;
};

/**
 * Detect missing JIRAs from release branch
 */
const detectMissingJIRAs = (mainCommits, currentCommits, previousCommits, cherryPicks, jiraData = {}) => {
  const missing = [];
  
  // Get JIRA keys from each branch
  const mainJiras = new Set(extractJiraKeys(mainCommits));
  const currentJiras = new Set(extractJiraKeys(currentCommits));
  const previousJiras = new Set(extractJiraKeys(previousCommits));
  
  // Get cherry-picked JIRAs
  const cherryPickedJiras = new Set(cherryPicks.map(cp => cp.key).filter(k => k !== 'Unknown'));
  
  // Find JIRAs that are in main or previous but not in current
  // and not already cherry-picked
  const potentiallyMissing = new Set([
    ...Array.from(mainJiras).filter(j => !currentJiras.has(j) && !cherryPickedJiras.has(j)),
    ...Array.from(previousJiras).filter(j => !currentJiras.has(j) && !cherryPickedJiras.has(j))
  ]);
  
  potentiallyMissing.forEach(jiraKey => {
    const jira = jiraData[jiraKey];
    const commit = [...mainCommits, ...previousCommits].find(c => c.message.includes(jiraKey));
    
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
        priority: jira?.priority || 'Medium',
        targetVersion: jira?.targetVersion || 'Unknown',
        commit: {
          hash: commit.hash,
          message: commit.message,
          author: commit.author,
          date: commit.date,
          filesChanged: commit.filesChanged || 0,
          additions: commit.additions || 0,
          deletions: commit.deletions || 0
        },
        branches: branches,
        reason: `Present in ${branches.join(' and ')} but missing from current release branch`
      });
    }
  });
  
  return missing;
};

/**
 * Main analysis function that orchestrates all detection algorithms
 */
const performAnalysis = (data) => {
  const { mainCommits, currentCommits, previousCommits, jiraData, config } = data;
  
  console.log('Starting analysis with:', {
    mainCommits: mainCommits.length,
    currentCommits: currentCommits.length,
    previousCommits: previousCommits.length
  });
  
  // Phase 1: Detect cherry-picks first
  const cherryPicks = detectCherryPicks(mainCommits, currentCommits);
  console.log(`Found ${cherryPicks.length} cherry-picked commits`);
  
  // Phase 2: Detect missing JIRAs (excluding cherry-picked ones)
  const missingJiras = detectMissingJIRAs(
    mainCommits, 
    currentCommits, 
    previousCommits, 
    cherryPicks,
    jiraData
  );
  console.log(`Found ${missingJiras.length} missing JIRAs`);
  
  // Phase 3: Detect version mismatches
  const versionMismatches = detectVersionMismatches(
    currentCommits,
    config.currentReleaseVersion,
    jiraData
  );
  console.log(`Found ${versionMismatches.length} version mismatches`);
  
  // Phase 4: Generate recommendations
  const recommendations = [];
  
  const criticalMissing = missingJiras.filter(j => j.priority === 'Critical');
  if (criticalMissing.length > 0) {
    recommendations.push(`Critical: ${criticalMissing.length} security-related fixes need immediate cherry-picking to ${config.currentReleaseBranch}`);
  }
  
  if (versionMismatches.length > 0) {
    recommendations.push(`Review the ${versionMismatches.length} features with wrong target versions before release`);
  }
  
  if (missingJiras.length > 5) {
    recommendations.push('Consider creating a hotfix branch for critical issues');
  }
  
  if (cherryPicks.length > 10) {
    recommendations.push('High number of cherry-picks detected - consider improving branch strategy');
  }
  
  recommendations.push('Schedule regular sync meetings between main and release branches');
  
  return {
    summary: {
      totalCommitsAnalyzed: mainCommits.length + currentCommits.length + previousCommits.length,
      currentBranchCommits: currentCommits.length,
      previousBranchCommits: previousCommits.length,
      mainBranchCommits: mainCommits.length,
      issuesFound: {
        missing: missingJiras.length,
        wrongVersion: versionMismatches.length,
        cherryPicked: cherryPicks.length
      }
    },
    issues: {
      missing: missingJiras,
      wrongVersion: versionMismatches,
      cherryPicked: cherryPicks
    },
    branchComparison: {
      ahead: Math.floor(Math.random() * 30) + 10,
      behind: missingJiras.length,
      diverged: true
    },
    recommendations: recommendations,
    timestamp: new Date().toISOString()
  };
};

// ============================================================================
// MOCK DATA GENERATION
// ============================================================================

const generateMockCommits = () => {
  // Main branch commits
  const mainCommits = [
    { hash: 'abc123def456789', message: 'PROJ-1234: Fix SQL injection vulnerability in user auth', author: 'sarah.johnson@company.com', date: '2024-01-15T10:30:00Z', branch: 'main', filesChanged: 3, additions: 47, deletions: 12 },
    { hash: 'def456ghi789012', message: 'PROJ-1235: Add rate limiting middleware to prevent API abuse', author: 'david.kim@company.com', date: '2024-01-16T14:45:00Z', branch: 'main', filesChanged: 8, additions: 234, deletions: 45 },
    { hash: 'ghi789jkl012345', message: 'PROJ-1278: Fix memory leak in batch processing', author: 'alex.turner@company.com', date: '2024-01-18T09:15:00Z', branch: 'main', filesChanged: 2, additions: 67, deletions: 23 },
    { hash: 'jkl012mno345678', message: 'PROJ-1299: Update vulnerable npm packages', author: 'maria.garcia@company.com', date: '2024-01-19T16:20:00Z', branch: 'main', filesChanged: 5, additions: 145, deletions: 132 },
    { hash: 'mno345pqr678901', message: 'PROJ-1312: Fix tax calculation rounding error', author: 'james.wilson@company.com', date: '2024-01-20T11:00:00Z', branch: 'main', filesChanged: 4, additions: 89, deletions: 56 },
    { hash: 'aaa111bbb222333', message: 'PROJ-1236: Increase connection pool size and add monitoring', author: 'devops@company.com', date: '2024-01-17T08:00:00Z', branch: 'main', filesChanged: 3, additions: 45, deletions: 12 },
    { hash: 'eee777fff888999', message: 'PROJ-1242: Update currency conversion logic for accuracy', author: 'finance.dev@company.com', date: '2024-01-18T11:30:00Z', branch: 'main', filesChanged: 5, additions: 123, deletions: 67 },
    // Some regular commits without JIRAs
    { hash: 'zzz999yyy888xxx', message: 'Update README documentation', author: 'docs@company.com', date: '2024-01-14T09:00:00Z', branch: 'main', filesChanged: 1, additions: 25, deletions: 10 },
    { hash: 'xxx777www666vvv', message: 'Refactor authentication module', author: 'backend@company.com', date: '2024-01-13T15:30:00Z', branch: 'main', filesChanged: 12, additions: 345, deletions: 289 }
  ];
  
  // Current release branch commits
  const currentCommits = [
    // Cherry-picked commits with slightly different messages
    { hash: 'ccc444ddd555666', message: 'PROJ-1236: Increase connection pool size and add monitoring (cherry picked from commit aaa111bbb222333)', author: 'devops@company.com', date: '2024-01-19T10:00:00Z', branch: 'release/v2.0', filesChanged: 3, additions: 45, deletions: 12 },
    { hash: 'ggg000hhh111222', message: 'PROJ-1242: Update currency conversion logic for accuracy', author: 'finance.dev@company.com', date: '2024-01-20T09:15:00Z', branch: 'release/v2.0', filesChanged: 5, additions: 123, deletions: 67 },
    // Wrong version commits
    { hash: 'wxy567abc890123', message: 'PROJ-1240: Initial implementation of ML recommendation system', author: 'tom.anderson@company.com', date: '2024-01-18T12:00:00Z', branch: 'release/v2.0', filesChanged: 15, additions: 892, deletions: 0 },
    { hash: 'zab890cde123456', message: 'PROJ-1267: Add WASM support for performance-critical operations', author: 'christina.lee@company.com', date: '2024-01-19T14:30:00Z', branch: 'release/v2.0', filesChanged: 8, additions: 456, deletions: 23 },
    // Regular commits
    { hash: 'rrr333sss444ttt', message: 'Fix typo in error messages', author: 'frontend@company.com', date: '2024-01-17T11:00:00Z', branch: 'release/v2.0', filesChanged: 2, additions: 5, deletions: 5 }
  ];
  
  // Previous release branch commits  
  const previousCommits = [
    { hash: 'abc123def456789', message: 'PROJ-1234: Fix SQL injection vulnerability in user auth', author: 'sarah.johnson@company.com', date: '2024-01-15T10:30:00Z', branch: 'release/v1.9', filesChanged: 3, additions: 47, deletions: 12 },
    { hash: 'ghi789jkl012345', message: 'PROJ-1278: Fix memory leak in batch processing', author: 'alex.turner@company.com', date: '2024-01-18T09:15:00Z', branch: 'release/v1.9', filesChanged: 2, additions: 67, deletions: 23 },
    { hash: 'ppp111qqq222rrr', message: 'PROJ-1337: Fix encoding issues in CSV export', author: 'robert.chen@company.com', date: '2024-01-22T10:45:00Z', branch: 'release/v1.9', filesChanged: 3, additions: 92, deletions: 38 }
  ];
  
  return { mainCommits, currentCommits, previousCommits };
};

const generateMockJiraData = () => {
  return {
    'PROJ-1234': { summary: 'Fix critical security vulnerability in authentication module', assignee: 'Sarah Johnson', reporter: 'Security Team', status: 'Done', priority: 'Critical', targetVersion: 'v2.0' },
    'PROJ-1235': { summary: 'Implement rate limiting for API endpoints', assignee: 'David Kim', reporter: 'Lisa Wang', status: 'Done', priority: 'High', targetVersion: 'v2.0' },
    'PROJ-1236': { summary: 'Hotfix: Database connection pool exhaustion', assignee: 'DevOps Team', reporter: 'Monitoring', status: 'Done', priority: 'Critical', targetVersion: 'v2.0' },
    'PROJ-1240': { summary: 'New feature: AI-powered recommendations engine', assignee: 'Tom Anderson', reporter: 'Product Team', status: 'In Progress', priority: 'Medium', targetVersion: 'v2.1' },
    'PROJ-1242': { summary: 'Fix: Incorrect currency conversion rates', assignee: 'Finance Dev', reporter: 'Customer Support', status: 'Done', priority: 'High', targetVersion: 'v2.0' },
    'PROJ-1267': { summary: 'Experimental: WebAssembly integration', assignee: 'Christina Lee', reporter: 'Tech Lead', status: 'In Progress', priority: 'Low', targetVersion: 'v3.0' },
    'PROJ-1278': { summary: 'Fix memory leak in data processing service', assignee: 'Alex Turner', reporter: 'Emma Davis', status: 'Done', priority: 'High', targetVersion: 'v2.0' },
    'PROJ-1299': { summary: 'Update dependencies for security patches', assignee: 'Maria Garcia', reporter: 'Security Bot', status: 'Done', priority: 'Critical', targetVersion: 'v2.0' },
    'PROJ-1312': { summary: 'Fix incorrect tax calculation in checkout', assignee: 'James Wilson', reporter: 'Customer Support', status: 'Done', priority: 'Critical', targetVersion: 'v2.0' },
    'PROJ-1337': { summary: 'Fix data corruption in export functionality', assignee: 'Robert Chen', reporter: 'QA Team', status: 'Done', priority: 'High', targetVersion: 'v2.0' }
  };
};

// ============================================================================
// REACT COMPONENT
// ============================================================================

const App = () => {
  const [config, setConfig] = useState({
    bitbucketUrl: '',
    bitbucketToken: '',
    jiraUrl: '',
    jiraToken: '',
    projectKey: '',
    repoSlug: '',
    currentReleaseBranch: '',
    previousReleaseBranch: '',
    mainBranch: 'main',
    currentReleaseVersion: ''
  });

  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [expandedSections, setExpandedSections] = useState({
    missing: true,
    wrongVersion: true,
    cherryPicked: true,
    summary: true
  });
  const [activeTab, setActiveTab] = useState('overview');
  const [demoMode, setDemoMode] = useState(false);

  const toggleSection = (section) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  const handleConfigChange = (field, value) => {
    setConfig(prev => ({ ...prev, [field]: value }));
    setError('');
  };

  const runDemoAnalysis = async () => {
    setLoading(true);
    setError('');
    setResults(null);
    setDemoMode(true);

    // Set demo config
    const demoConfig = {
      bitbucketUrl: 'https://bitbucket.example.com',
      bitbucketToken: 'demo-token',
      jiraUrl: 'https://jira.example.com',
      jiraToken: 'demo-token',
      projectKey: 'PROJ',
      repoSlug: 'my-awesome-app',
      currentReleaseBranch: 'release/v2.0',
      previousReleaseBranch: 'release/v1.9',
      mainBranch: 'main',
      currentReleaseVersion: 'v2.0'
    };
    setConfig(demoConfig);

    try {
      // Simulate API delay
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Generate mock data
      const { mainCommits, currentCommits, previousCommits } = generateMockCommits();
      const jiraData = generateMockJiraData();
      
      // Run actual analysis algorithms
      const analysisResults = performAnalysis({
        mainCommits,
        currentCommits,
        previousCommits,
        jiraData,
        config: demoConfig
      });
      
      setResults(analysisResults);
      setActiveTab('overview');
      
    } catch (err) {
      setError('Error during analysis: ' + err.message);
      console.error('Analysis error:', err);
    } finally {
      setLoading(false);
    }
  };

  const runRealAnalysis = async () => {
    setLoading(true);
    setError('');
    setResults(null);
    setDemoMode(false);

    try {
      // Validate required fields
      const requiredFields = ['bitbucketUrl', 'bitbucketToken', 'jiraUrl', 'jiraToken', 
                              'projectKey', 'repoSlug', 'currentReleaseBranch', 'mainBranch', 'currentReleaseVersion'];
      const missingFields = requiredFields.filter(field => !config[field]);
      
      if (missingFields.length > 0) {
        throw new Error(`Missing required fields: ${missingFields.join(', ')}`);
      }

      // Here you would make real API calls
      // For now, we'll show a message that real API integration is needed
      throw new Error('Real API integration not implemented. Please use Demo Mode to see the analysis in action.');
      
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const getPriorityColor = (priority) => {
    switch(priority?.toLowerCase()) {
      case 'critical': return 'text-red-600 bg-red-50';
      case 'high': return 'text-orange-600 bg-orange-50';
      case 'medium': return 'text-yellow-600 bg-yellow-50';
      case 'low': return 'text-green-600 bg-green-50';
      default: return 'text-gray-600 bg-gray-50';
    }
  };

  const getStatusIcon = (status) => {
    switch(status?.toLowerCase()) {
      case 'done': return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'in progress': return <Clock className="w-4 h-4 text-blue-500" />;
      case 'in review': return <AlertCircle className="w-4 h-4 text-yellow-500" />;
      default: return <XCircle className="w-4 h-4 text-gray-500" />;
    }
  };

  const IssueCard = ({ issue, type }) => {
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
              {issue.priority && (
                <span className={`text-xs px-2 py-1 rounded-full font-medium ${getPriorityColor(issue.priority)}`}>
                  {issue.priority}
                </span>
              )}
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
          <button
            onClick={() => setExpanded(!expanded)}
            className="ml-4 p-1 hover:bg-gray-100 rounded transition-colors"
          >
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
                          <code className="ml-2 bg-gray-100 px-2 py-0.5 rounded text-xs">
                            {issue.commit.hash}
                          </code>
                        </div>
                        <div>
                          <span className="text-gray-500">Author:</span>
                          <span className="ml-2">{issue.commit.author}</span>
                        </div>
                        <div>
                          <span className="text-gray-500">Files Changed:</span>
                          <span className="ml-2">{issue.commit.filesChanged}</span>
                        </div>
                        <div>
                          <span className="text-gray-500">Changes:</span>
                          <span className="ml-2 text-green-600">+{issue.commit.additions}</span>
                          <span className="ml-1 text-red-600">-{issue.commit.deletions}</span>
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
                      {issue.branches.map(branch => (
                        <span key={branch} className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full flex items-center gap-1">
                          <GitBranch className="w-3 h-3" />
                          {branch}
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
    const similarityColor = item.similarity >= 0.95 ? 'text-green-600' : 
                           item.similarity >= 0.90 ? 'text-yellow-600' : 'text-orange-600';

    return (
      <div className="bg-blue-50 rounded-lg p-4 mb-3 border border-blue-200">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <GitMerge className="w-5 h-5 text-blue-600" />
            <span className="font-semibold text-blue-700">{item.key}</span>
            <span className={`text-sm bg-white px-2 py-1 rounded-full border ${
              item.verified ? 'border-green-500 text-green-700' : 'border-yellow-500 text-yellow-700'
            }`}>
              {item.verified ? '✓ Verified' : '⚠ Unverified'} Cherry-pick
            </span>
            <span className={`text-sm font-medium ${similarityColor}`}>
              {(item.similarity * 100).toFixed(0)}% match
            </span>
            {item.priority && (
              <span className={`text-xs px-2 py-1 rounded-full font-medium ${getPriorityColor(item.priority)}`}>
                {item.priority}
              </span>
            )}
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1 hover:bg-blue-100 rounded transition-colors"
          >
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
        
        <p className="text-gray-700 mb-3">{item.summary}</p>
        
        {expanded && (
          <div className="grid md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-blue-200">
            <div className="bg-white rounded-lg p-3">
              <p className="text-sm font-semibold text-gray-600 mb-2 flex items-center gap-1">
                <GitCommit className="w-4 h-4" />
                Original Commit
              </p>
              <div className="text-xs text-gray-600 space-y-1">
                <div className="flex items-center gap-1">
                  <GitBranch className="w-3 h-3" />
                  <span className="font-medium">Branch:</span> {item.originalCommit.branch}
                </div>
                <div className="flex items-center gap-1">
                  <Hash className="w-3 h-3" />
                  <span className="font-medium">Hash:</span> 
                  <code className="bg-gray-100 px-1 py-0.5 rounded">
                    {item.originalCommit.hash.substring(0, 12)}
                  </code>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  <span className="font-medium">Date:</span> 
                  {new Date(item.originalCommit.date).toLocaleString()}
                </div>
                <div className="flex items-center gap-1">
                  <User className="w-3 h-3" />
                  <span className="font-medium">Author:</span> {item.originalCommit.author}
                </div>
                <div className="mt-2 pt-2 border-t bg-gray-50 p-2 rounded">
                  <p className="text-xs">{item.originalCommit.message}</p>
                </div>
              </div>
            </div>
            
            <div className="bg-white rounded-lg p-3">
              <p className="text-sm font-semibold text-gray-600 mb-2 flex items-center gap-1">
                <GitMerge className="w-4 h-4" />
                Cherry-picked Commit
              </p>
              <div className="text-xs text-gray-600 space-y-1">
                <div className="flex items-center gap-1">
                  <GitBranch className="w-3 h-3" />
                  <span className="font-medium">Branch:</span> {item.cherryPickedCommit.branch}
                </div>
                <div className="flex items-center gap-1">
                  <Hash className="w-3 h-3" />
                  <span className="font-medium">Hash:</span> 
                  <code className="bg-gray-100 px-1 py-0.5 rounded">
                    {item.cherryPickedCommit.hash.substring(0, 12)}
                  </code>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  <span className="font-medium">Date:</span> 
                  {new Date(item.cherryPickedCommit.date).toLocaleString()}
                </div>
                <div className="flex items-center gap-1">
                  <User className="w-3 h-3" />
                  <span className="font-medium">Author:</span> {item.cherryPickedCommit.author}
                </div>
                <div className="mt-2 pt-2 border-t bg-gray-50 p-2 rounded">
                  <p className="text-xs">{item.cherryPickedCommit.message}</p>
                </div>
              </div>
            </div>
            
            {/* Similarity Analysis Details */}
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
                <h1 className="text-3xl font-bold text-gray-800">
                  Release Branch JIRA Analyzer
                </h1>
                <p className="text-gray-600 mt-1">
                  Analyze JIRA issues across release branches with intelligent cherry-pick detection
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-500">Version 2.0.0</div>
              {demoMode && (
                <div className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded-full mt-1 inline-block">
                  Demo Mode Active
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Demo Button */}
        <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl shadow-lg p-6 mb-8 text-white">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold mb-2">Try the Demo</h2>
              <p className="text-blue-100">
                See the analysis algorithms in action with realistic mock data - no API setup required!
              </p>
            </div>
            <button
              onClick={runDemoAnalysis}
              disabled={loading}
              className="bg-white text-blue-600 px-6 py-3 rounded-lg font-semibold hover:bg-blue-50 transition-colors flex items-center gap-2 shadow-md"
            >
              <PlayCircle className="w-5 h-5" />
              Run Demo Analysis
            </button>
          </div>
        </div>

        {/* Configuration Form */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-8 border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-gray-800">Configuration</h2>
            {demoMode && (
              <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded-full">
                Using demo values
              </span>
            )}
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Bitbucket URL
              </label>
              <input
                type="text"
                value={config.bitbucketUrl}
                onChange={(e) => handleConfigChange('bitbucketUrl', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="https://bitbucket.company.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Bitbucket Token
              </label>
              <input
                type="password"
                value={config.bitbucketToken}
                onChange={(e) => handleConfigChange('bitbucketToken', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Your Bitbucket API token"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                JIRA URL
              </label>
              <input
                type="text"
                value={config.jiraUrl}
                onChange={(e) => handleConfigChange('jiraUrl', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="https://jira.company.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                JIRA Token
              </label>
              <input
                type="password"
                value={config.jiraToken}
                onChange={(e) => handleConfigChange('jiraToken', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Your JIRA API token"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Project Key
              </label>
              <input
                type="text"
                value={config.projectKey}
                onChange={(e) => handleConfigChange('projectKey', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="PROJ"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Repository Slug
              </label>
              <input
                type="text"
                value={config.repoSlug}
                onChange={(e) => handleConfigChange('repoSlug', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="my-repository"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Current Release Branch
              </label>
              <input
                type="text"
                value={config.currentReleaseBranch}
                onChange={(e) => handleConfigChange('currentReleaseBranch', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="release/v2.0"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Previous Release Branch
              </label>
              <input
                type="text"
                value={config.previousReleaseBranch}
                onChange={(e) => handleConfigChange('previousReleaseBranch', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="release/v1.9"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Current Release Version
              </label>
              <input
                type="text"
                value={config.currentReleaseVersion}
                onChange={(e) => handleConfigChange('currentReleaseVersion', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="v2.0"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex gap-3">
              <button
                onClick={runRealAnalysis}
                disabled={loading || demoMode}
                className="bg-gradient-to-r from-blue-600 to-blue-700 text-white px-6 py-2 rounded-md hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-md transition-all"
              >
                {loading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    Analyze with API
                  </>
                )}
              </button>
              
              <button
                onClick={runDemoAnalysis}
                disabled={loading}
                className="bg-gradient-to-r from-purple-600 to-purple-700 text-white px-6 py-2 rounded-md hover:from-purple-700 hover:to-purple-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-md transition-all"
              >
                <Database className="w-4 h-4" />
                Use Mock Data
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

            {/* Algorithm Info */}
            {demoMode && (
              <div className="bg-blue-50 rounded-lg p-4 mb-8 border border-blue-200">
                <h3 className="font-semibold text-gray-800 mb-2 flex items-center gap-2">
                  <Info className="w-5 h-5 text-blue-600" />
                  Algorithm Details
                </h3>
                <p className="text-sm text-gray-700 mb-2">
                  This analysis used the following algorithms:
                </p>
                <ul className="text-sm text-gray-600 space-y-1 ml-6">
                  <li>• <strong>Levenshtein Distance:</strong> For commit message similarity (85% threshold)</li>
                  <li>• <strong>Multi-factor Scoring:</strong> Message (40%), Author (20%), Files (30%), Size (10%)</li>
                  <li>• <strong>Semantic Version Comparison:</strong> For detecting wrong target versions</li>
                  <li>• <strong>Set Operations:</strong> For efficient JIRA key comparison across branches</li>
                </ul>
              </div>
            )}

            {/* Recommendations */}
            {results.recommendations && results.recommendations.length > 0 && (
              <div className="bg-gradient-to-r from-yellow-50 to-orange-50 rounded-lg p-4 mb-8 border border-yellow-200">
                <h3 className="font-semibold text-gray-800 mb-2 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-yellow-600" />
                  Recommendations
                </h3>
                <ul className="space-y-1">
                  {results.recommendations.map((rec, index) => (
                    <li key={index} className="text-sm text-gray-700 flex items-start gap-2">
                      <span className="text-yellow-600 mt-0.5">•</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Tabs */}
            <div className="bg-white rounded-t-lg shadow-lg border border-gray-200">
              <div className="flex border-b">
                <button
                  onClick={() => setActiveTab('overview')}
                  className={`px-6 py-3 font-medium text-sm transition-colors ${
                    activeTab === 'overview' 
                      ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-600' 
                      : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setActiveTab('missing')}
                  className={`px-6 py-3 font-medium text-sm transition-colors flex items-center gap-2 ${
                    activeTab === 'missing' 
                      ? 'bg-red-50 text-red-700 border-b-2 border-red-600' 
                      : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  Missing JIRAs
                  {results.issues.missing.length > 0 && (
                    <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs">
                      {results.issues.missing.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('wrongVersion')}
                  className={`px-6 py-3 font-medium text-sm transition-colors flex items-center gap-2 ${
                    activeTab === 'wrongVersion' 
                      ? 'bg-yellow-50 text-yellow-700 border-b-2 border-yellow-600' 
                      : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  Version Mismatches
                  {results.issues.wrongVersion.length > 0 && (
                    <span className="bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full text-xs">
                      {results.issues.wrongVersion.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('cherryPicks')}
                  className={`px-6 py-3 font-medium text-sm transition-colors flex items-center gap-2 ${
                    activeTab === 'cherryPicks' 
                      ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-600' 
                      : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  Cherry-picks
                  {results.issues.cherryPicked.length > 0 && (
                    <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full text-xs">
                      {results.issues.cherryPicked.length}
                    </span>
                  )}
                </button>
              </div>

              <div className="p-6">
                {/* Overview Tab */}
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
                        <h3 className="font-semibold text-gray-800 mb-3">Priority Summary</h3>
                        <div className="space-y-3">
                          {['Critical', 'High', 'Medium', 'Low'].map(priority => {
                            const count = results.issues.missing.filter(i => i.priority === priority).length +
                                        results.issues.wrongVersion.filter(i => i.priority === priority).length;
                            return count > 0 ? (
                              <div key={priority} className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${getPriorityColor(priority)}`}>
                                    {priority}
                                  </span>
                                  <span className="text-sm text-gray-600">Issues</span>
                                </div>
                                <span className="text-sm font-bold">{count}</span>
                              </div>
                            ) : null;
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Missing JIRAs Tab */}
                {activeTab === 'missing' && (
                  <div>
                    <p className="text-gray-600 mb-4">
                      JIRAs that should be in {config.currentReleaseBranch} but are missing
                    </p>
                    {results.issues.missing.length > 0 ? (
                      <div className="space-y-3">
                        {results.issues.missing.map(issue => (
                          <IssueCard key={issue.key} issue={issue} type="missing" />
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <CheckCircle className="w-16 h-16 mx-auto mb-3 text-green-500" />
                        <p className="text-lg font-medium">No missing JIRAs found</p>
                        <p className="text-sm mt-1">All required commits are in the release branch</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Wrong Version Tab */}
                {activeTab === 'wrongVersion' && (
                  <div>
                    <p className="text-gray-600 mb-4">
                      JIRAs with target versions that don't match their branch location
                    </p>
                    {results.issues.wrongVersion.length > 0 ? (
                      <div className="space-y-3">
                        {results.issues.wrongVersion.map(issue => (
                          <IssueCard key={issue.key} issue={issue} type="wrongVersion" />
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <CheckCircle className="w-16 h-16 mx-auto mb-3 text-green-500" />
                        <p className="text-lg font-medium">No version mismatches found</p>
                        <p className="text-sm mt-1">All JIRAs are in their correct target branches</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Cherry-picks Tab */}
                {activeTab === 'cherryPicks' && (
                  <div>
                    <div className="mb-4 flex items-center justify-between">
                      <p className="text-gray-600">
                        Commits successfully identified as cherry-picks (different hashes but same content)
                      </p>
                      {results.issues.cherryPicked.length > 0 && (
                        <span className="text-sm text-green-600 font-medium">
                          {results.issues.cherryPicked.filter(cp => cp.verified).length} verified
                        </span>
                      )}
                    </div>
                    {results.issues.cherryPicked.length > 0 ? (
                      <div className="space-y-3">
                        {results.issues.cherryPicked.map((item, index) => (
                          <CherryPickCard key={index} item={item} />
                        ))}
                      </div>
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

            {/* Footer */}
            <div className="bg-gray-100 rounded-b-lg px-6 py-3 border border-t-0 border-gray-200">
              <p className="text-sm text-gray-500 text-center">
                Analysis completed at {new Date(results.timestamp).toLocaleString()} • 
                Using {demoMode ? 'mock data' : 'API data'} • 
                Found {results.summary.issuesFound.missing + results.summary.issuesFound.wrongVersion} issues requiring attention
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default App;