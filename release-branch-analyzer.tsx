import React, { useState } from 'react';
import { AlertCircle, CheckCircle, XCircle, GitBranch, Search, Info, ChevronDown, ChevronRight } from 'lucide-react';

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
    cherryPicked: true
  });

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

  const compareCommitContent = (commit1, commit2) => {
    // Compare commits by author, message similarity, and files changed
    const message1 = commit1.message.toLowerCase().replace(/\s+/g, ' ').trim();
    const message2 = commit2.message.toLowerCase().replace(/\s+/g, ' ').trim();
    
    // Check if messages are similar (accounting for minor differences)
    const messageSimilarity = calculateSimilarity(message1, message2);
    
    // Check if author email matches
    const authorMatch = commit1.author?.email === commit2.author?.email;
    
    // If high message similarity and same author, likely the same commit
    return messageSimilarity > 0.8 && authorMatch;
  };

  const calculateSimilarity = (str1, str2) => {
    // Simple similarity calculation based on common words
    const words1 = new Set(str1.split(/\s+/));
    const words2 = new Set(str2.split(/\s+/));
    const intersection = new Set([...words1].filter(x => words2.has(x)));
    const union = new Set([...words1, ...words2]);
    return intersection.size / union.size;
  };

  const analyzeReleases = async () => {
    setLoading(true);
    setError('');
    setResults(null);

    try {
      // Validate required fields
      const requiredFields = ['bitbucketUrl', 'bitbucketToken', 'jiraUrl', 'jiraToken', 
                              'projectKey', 'repoSlug', 'currentReleaseBranch', 'mainBranch'];
      const missingFields = requiredFields.filter(field => !config[field]);
      
      if (missingFields.length > 0) {
        throw new Error(`Missing required fields: ${missingFields.join(', ')}`);
      }

      // Simulated API calls - in production, these would be actual fetch calls
      const mockResults = await simulateAnalysis(config);
      setResults(mockResults);

    } catch (err) {
      setError(err.message || 'An error occurred during analysis');
    } finally {
      setLoading(false);
    }
  };

  const simulateAnalysis = async (config) => {
    // Simulate processing delay
    await new Promise(resolve => setTimeout(resolve, 1500));

    // Mock data for demonstration
    return {
      summary: {
        totalCommitsAnalyzed: 145,
        currentBranchCommits: 45,
        previousBranchCommits: 38,
        mainBranchCommits: 62
      },
      issues: {
        missing: [
          {
            key: 'PROJ-1234',
            summary: 'Fix critical bug in payment processing',
            assignee: 'John Doe',
            status: 'Done',
            targetVersion: config.currentReleaseVersion || 'v2.0',
            commit: {
              hash: 'abc123def',
              message: 'PROJ-1234: Fix critical bug in payment processing',
              author: 'john.doe@company.com',
              date: '2024-01-15'
            },
            branches: ['main', 'release/v1.9'],
            reason: 'Present in main and previous release but missing from current release'
          },
          {
            key: 'PROJ-1235',
            summary: 'Update user authentication flow',
            assignee: 'Jane Smith',
            status: 'Done',
            targetVersion: config.currentReleaseVersion || 'v2.0',
            commit: {
              hash: 'def456ghi',
              message: 'PROJ-1235: Update authentication flow for security',
              author: 'jane.smith@company.com',
              date: '2024-01-16'
            },
            branches: ['main'],
            reason: 'Merged to main after release branch creation but not cherry-picked'
          }
        ],
        wrongVersion: [
          {
            key: 'PROJ-1240',
            summary: 'New feature: Advanced reporting',
            assignee: 'Bob Wilson',
            status: 'In Progress',
            targetVersion: 'v2.1',
            actualVersion: config.currentReleaseVersion || 'v2.0',
            commit: {
              hash: 'ghi789jkl',
              message: 'PROJ-1240: Add advanced reporting feature',
              author: 'bob.wilson@company.com',
              date: '2024-01-18'
            },
            branches: ['release/v2.0'],
            reason: 'Target version is v2.1 but commit found in v2.0 release branch'
          }
        ],
        cherryPicked: [
          {
            key: 'PROJ-1236',
            summary: 'Hotfix: Database connection issue',
            status: 'Done',
            originalCommit: {
              hash: 'mno012pqr',
              branch: 'main',
              message: 'PROJ-1236: Fix database connection timeout',
              date: '2024-01-17'
            },
            cherryPickedCommit: {
              hash: 'stu345vwx',
              branch: 'release/v2.0',
              message: 'PROJ-1236: Fix database connection timeout (cherry-picked)',
              date: '2024-01-19'
            },
            verified: true
          }
        ]
      },
      timestamp: new Date().toISOString()
    };
  };

  const IssueCard = ({ issue, type }) => {
    const [expanded, setExpanded] = useState(false);

    const getStatusColor = (status) => {
      switch(status?.toLowerCase()) {
        case 'done': return 'text-green-600';
        case 'in progress': return 'text-blue-600';
        case 'todo': return 'text-gray-600';
        default: return 'text-gray-500';
      }
    };

    return (
      <div className="bg-white rounded-lg border border-gray-200 p-4 mb-3 hover:shadow-md transition-shadow">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <a 
                href={`${config.jiraUrl}/browse/${issue.key}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 font-semibold hover:underline"
              >
                {issue.key}
              </a>
              <span className={`text-sm ${getStatusColor(issue.status)}`}>
                {issue.status}
              </span>
              {issue.targetVersion && (
                <span className="text-sm bg-gray-100 px-2 py-1 rounded">
                  Target: {issue.targetVersion}
                </span>
              )}
            </div>
            <p className="text-gray-700 mb-2">{issue.summary}</p>
            <div className="flex items-center gap-4 text-sm text-gray-500">
              <span>Assignee: {issue.assignee || 'Unassigned'}</span>
              {issue.commit && (
                <span>Commit: {issue.commit.hash.substring(0, 8)}</span>
              )}
            </div>
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="ml-4 p-1 hover:bg-gray-100 rounded"
          >
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        {expanded && (
          <div className="mt-4 pt-4 border-t border-gray-100">
            <div className="bg-gray-50 rounded p-3">
              <p className="text-sm font-semibold text-gray-600 mb-2">Reason:</p>
              <p className="text-sm text-gray-700">{issue.reason}</p>
              
              {issue.commit && (
                <div className="mt-3">
                  <p className="text-sm font-semibold text-gray-600 mb-1">Commit Details:</p>
                  <div className="text-sm text-gray-600 space-y-1">
                    <p>Message: {issue.commit.message}</p>
                    <p>Author: {issue.commit.author}</p>
                    <p>Date: {issue.commit.date}</p>
                  </div>
                </div>
              )}
              
              {issue.branches && (
                <div className="mt-3">
                  <p className="text-sm font-semibold text-gray-600 mb-1">Found in branches:</p>
                  <div className="flex gap-2 flex-wrap">
                    {issue.branches.map(branch => (
                      <span key={branch} className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                        {branch}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
          <h1 className="text-3xl font-bold text-gray-800 mb-2 flex items-center gap-3">
            <GitBranch className="w-8 h-8 text-blue-600" />
            Release Branch JIRA Analyzer
          </h1>
          <p className="text-gray-600">
            Analyze JIRA issues across release branches to identify missing commits and version mismatches
          </p>
        </div>

        {/* Configuration Form */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4 text-gray-800">Configuration</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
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
                Main Branch
              </label>
              <input
                type="text"
                value={config.mainBranch}
                onChange={(e) => handleConfigChange('mainBranch', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="main"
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
            <button
              onClick={analyzeReleases}
              disabled={loading}
              className="bg-blue-600 text-white px-6 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Analyzing...
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  Analyze Branches
                </>
              )}
            </button>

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
            {/* Summary */}
            <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
              <h2 className="text-xl font-semibold mb-4 text-gray-800">Analysis Summary</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600 mb-1">Total Commits</p>
                  <p className="text-2xl font-bold text-gray-800">{results.summary.totalCommitsAnalyzed}</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600 mb-1">Current Branch</p>
                  <p className="text-2xl font-bold text-blue-600">{results.summary.currentBranchCommits}</p>
                </div>
                <div className="bg-green-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600 mb-1">Previous Branch</p>
                  <p className="text-2xl font-bold text-green-600">{results.summary.previousBranchCommits}</p>
                </div>
                <div className="bg-purple-50 rounded-lg p-4">
                  <p className="text-sm text-gray-600 mb-1">Main Branch</p>
                  <p className="text-2xl font-bold text-purple-600">{results.summary.mainBranchCommits}</p>
                </div>
              </div>
              <p className="text-sm text-gray-500 mt-4">
                Analysis completed at {new Date(results.timestamp).toLocaleString()}
              </p>
            </div>

            {/* Missing JIRAs */}
            <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
              <div 
                className="flex items-center justify-between cursor-pointer"
                onClick={() => toggleSection('missing')}
              >
                <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                  <XCircle className="w-6 h-6 text-red-500" />
                  Missing JIRAs ({results.issues.missing.length})
                </h2>
                {expandedSections.missing ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
              </div>
              
              {expandedSections.missing && (
                <>
                  <p className="text-gray-600 mt-2 mb-4">
                    JIRAs that should be in the current release branch but are missing
                  </p>
                  {results.issues.missing.length > 0 ? (
                    <div className="space-y-3">
                      {results.issues.missing.map(issue => (
                        <IssueCard key={issue.key} issue={issue} type="missing" />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500">
                      <CheckCircle className="w-12 h-12 mx-auto mb-2 text-green-500" />
                      <p>No missing JIRAs found</p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Wrong Version JIRAs */}
            <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
              <div 
                className="flex items-center justify-between cursor-pointer"
                onClick={() => toggleSection('wrongVersion')}
              >
                <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                  <AlertCircle className="w-6 h-6 text-yellow-500" />
                  Version Mismatches ({results.issues.wrongVersion.length})
                </h2>
                {expandedSections.wrongVersion ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
              </div>
              
              {expandedSections.wrongVersion && (
                <>
                  <p className="text-gray-600 mt-2 mb-4">
                    JIRAs with target versions that don't match their branch location
                  </p>
                  {results.issues.wrongVersion.length > 0 ? (
                    <div className="space-y-3">
                      {results.issues.wrongVersion.map(issue => (
                        <IssueCard key={issue.key} issue={issue} type="wrongVersion" />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500">
                      <CheckCircle className="w-12 h-12 mx-auto mb-2 text-green-500" />
                      <p>No version mismatches found</p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Cherry-picked Commits */}
            <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
              <div 
                className="flex items-center justify-between cursor-pointer"
                onClick={() => toggleSection('cherryPicked')}
              >
                <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                  <Info className="w-6 h-6 text-blue-500" />
                  Detected Cherry-picks ({results.issues.cherryPicked.length})
                </h2>
                {expandedSections.cherryPicked ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
              </div>
              
              {expandedSections.cherryPicked && (
                <>
                  <p className="text-gray-600 mt-2 mb-4">
                    Commits that were cherry-picked (different hashes but same content)
                  </p>
                  {results.issues.cherryPicked.length > 0 ? (
                    <div className="space-y-3">
                      {results.issues.cherryPicked.map((item, index) => (
                        <div key={index} className="bg-blue-50 rounded-lg p-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-semibold text-blue-700">{item.key}</span>
                            <span className="text-sm bg-green-100 text-green-700 px-2 py-1 rounded">
                              Verified Cherry-pick
                            </span>
                          </div>
                          <p className="text-gray-700 mb-3">{item.summary}</p>
                          <div className="grid md:grid-cols-2 gap-4">
                            <div className="bg-white rounded p-3">
                              <p className="text-sm font-semibold text-gray-600 mb-1">Original Commit</p>
                              <p className="text-xs text-gray-600">
                                Branch: {item.originalCommit.branch}<br/>
                                Hash: {item.originalCommit.hash.substring(0, 8)}<br/>
                                Date: {item.originalCommit.date}
                              </p>
                            </div>
                            <div className="bg-white rounded p-3">
                              <p className="text-sm font-semibold text-gray-600 mb-1">Cherry-picked Commit</p>
                              <p className="text-xs text-gray-600">
                                Branch: {item.cherryPickedCommit.branch}<br/>
                                Hash: {item.cherryPickedCommit.hash.substring(0, 8)}<br/>
                                Date: {item.cherryPickedCommit.date}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-500">
                      <Info className="w-12 h-12 mx-auto mb-2 text-gray-400" />
                      <p>No cherry-picked commits detected</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default App;