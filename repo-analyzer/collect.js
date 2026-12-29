"use strict";

/*
  OpenSource Buddy — Repository Analyzer: data collection
  --------------------------------------------------------
  Fetches public repository data from GitHub, respects the anonymous REST
  API quota, scans a small selection of source files from GitHub's raw
  content host (never executing repository code) and hands everything to
  RepoAnalysis.buildReport().

  Exposes window.RepoCollect.collectReport(parsed, { signal, onProgress }).
*/

(function () {
  const ISSUE_PER_PAGE = 50;
  const LABEL_PER_PAGE = 20;

  function taskLabel(key) {
    const labels = {
      tree: "File tree",
      readme: "README",
      issues: "Open issues",
      languages: "Language breakdown",
      gfi: "\u201cgood first issue\u201d label query",
      help: "\u201chelp wanted\u201d label query",
    };

    return labels[key] || key;
  }

  function describeTaskFailure(key, error) {
    const label = taskLabel(key);

    if (error && error.kind === "rate-limit") {
      return `${label} was skipped because GitHub's public API rate limit was reached.`;
    }

    if (error && error.kind === "network") {
      return `${label} could not be loaded because GitHub could not be reached.`;
    }

    if (error && error.userMessage) {
      return `${label} could not be loaded. ${error.userMessage}`;
    }

    return `${label} could not be loaded.`;
  }

  function resolveScanConfig(overrides) {
    if (window.RepoConfig && typeof window.RepoConfig.resolve === "function") {
      try {
        return window.RepoConfig.resolve(overrides || {});
      } catch (error) {
        // Fall through to bounded defaults below.
      }
    }
    return Object.assign(
      {
        maxFiles: 120,
        maxFileBytes: 200000,
        maxTotalChars: 3000000,
        maxFindings: 180,
        maxFindingsPerRule: 30,
        maxScanFiles: 40,
        maxConfigFiles: 12,
        maxScanFileBytes: 120000,
        maxMarkers: 100,
        fetchConcurrency: 4,
        fetchBatchSize: 16,
        maxTreeRequests: 24,
        maxTreeEntries: 100000,
        maxTreeNodes: 2000,
        maxChildrenPerDir: 250,
        maxIssuePages: 5,
        maxLabelPages: 3,
        issuePerPage: 50,
        skipSampleLimit: 25,
        failedFileSampleLimit: 100,
        retryRawFetch: 1,
      },
      overrides && typeof overrides === "object" ? overrides : {}
    );
  }

  async function collectReport(parsed, options) {
    const opts = options || {};
    const signal = opts.signal;
    const notify = typeof opts.onProgress === "function" ? opts.onProgress : function () {};
    const config = resolveScanConfig(opts.config);
    const issuePerPage = Math.max(10, Math.min(100, Number(config.issuePerPage) || ISSUE_PER_PAGE));

    const warnings = [];
    let repo;
    let tree = null;
    let readme = { present: false };
    let languages = {};
    let issueDetail = null;

    const issueState = {
      items: [],
      gfi: [],
      help: [],
      unavailable: false,
      reason: "",
      failed: false,
      errorMessage: "",
      gfiFailed: false,
      helpFailed: false,
      perPage: issuePerPage,
    };

    window.RepoGitHub.resetRateTracking();

    notify(
      "Fetching repository details\u2026",
      `Reading public information for ${parsed.owner}/${parsed.repo}.`
    );

    // The repository metadata request is required. Its error message already
    // distinguishes missing/private/deleted repositories and rate limits.
    repo = await window.RepoGitHub.fetchRepository(parsed, signal);

    const branch = typeof repo.default_branch === "string" && repo.default_branch
      ? repo.default_branch
      : "main";
    const rateAfterRepo = window.RepoGitHub.getRateSnapshot();
    let budget =
      rateAfterRepo.observed && rateAfterRepo.remaining !== null
        ? Math.max(0, rateAfterRepo.remaining)
        : 99;

    const tasks = [];

    if (parsed.kind === "issue") {
      // Required for issue URLs: if it fails, the whole request fails with a
      // clear message (not found, pull request, rate limit, etc.).
      tasks.push({
        key: "issueDetail",
        required: true,
        run: () => window.RepoGitHub.fetchIssue(parsed, parsed.issueNumber, signal),
      });
    }

    tasks.push({
      key: "tree",
      run: () => window.RepoGitHub.fetchTree(parsed, branch, signal, { config }),
    });
    tasks.push({
      key: "readme",
      run: () => window.RepoGitHub.fetchReadme(parsed, signal),
    });
    tasks.push({
      key: "issues",
      run: () =>
        window.RepoGitHub.fetchIssues(parsed, { perPage: issuePerPage, signal, config }),
    });
    tasks.push({
      key: "languages",
      run: () => window.RepoGitHub.fetchLanguages(parsed, signal),
    });
    tasks.push({
      key: "gfi",
      run: () =>
        window.RepoGitHub.fetchIssues(parsed, {
          labels: "good first issue",
          perPage: Math.min(issuePerPage, LABEL_PER_PAGE),
          signal,
          config,
        }),
    });
    tasks.push({
      key: "help",
      run: () =>
        window.RepoGitHub.fetchIssues(parsed, {
          labels: "help wanted",
          perPage: Math.min(issuePerPage, LABEL_PER_PAGE),
          signal,
          config,
        }),
    });

    const toRun = [];
    const skipped = [];
    let remainingBudget = budget;

    tasks.forEach((task) => {
      if (task.required) {
        toRun.push(task);
        remainingBudget = Math.max(0, remainingBudget - 1);
        return;
      }

      if (remainingBudget <= 0) {
        skipped.push(task.key);
        return;
      }

      toRun.push(task);
      remainingBudget -= 1;
    });

    if (skipped.length > 0) {
      const labels = skipped.map(taskLabel).join(", ");
      warnings.push(
        `GitHub's public API rate limit is nearly exhausted for this hour, so these checks were skipped: ${labels}.`
      );
    }

    notify(
      "Reading languages, README, file tree and issues\u2026",
      "Fetching several public GitHub endpoints in parallel and respecting the remaining API quota."
    );

    const settled = await Promise.allSettled(toRun.map((task) => task.run()));

    if (signal && signal.aborted) {
      const abortError = new Error("Aborted");
      abortError.name = "AbortError";
      throw abortError;
    }

    for (let index = 0; index < toRun.length; index += 1) {
      const task = toRun[index];
      const outcome = settled[index];

      if (outcome.status === "rejected") {
        const error = outcome.reason;

        if (error && error.name === "AbortError") {
          throw error;
        }

        if (task.required) {
          // Surface the original user-facing error for the issue request.
          throw error;
        }

        warnings.push(describeTaskFailure(task.key, error));

        if (task.key === "issues") {
          issueState.failed = true;
          issueState.errorMessage =
            error && error.userMessage ? error.userMessage : "The issues request failed.";
        } else if (task.key === "gfi") {
          issueState.gfiFailed = true;
        } else if (task.key === "help") {
          issueState.helpFailed = true;
        }

        continue;
      }

      const value = outcome.value;

      if (task.key === "issueDetail") {
        issueDetail = value;
      } else if (task.key === "tree") {
        tree = value;
        if (value && value.treeRateLimited) {
          warnings.push(
            "GitHub's file tree request hit the API rate limit during the directory walk, so only part of the file tree could be discovered."
          );
        }
        if (value && value.treeErrors > 0) {
          warnings.push(
            `${value.treeErrors} file tree request(s) failed during the directory-by-directory fallback, so nested folders may be missing from this run.`
          );
        }
        if (value && value.entryLimitReached) {
          warnings.push(
            `The file tree entry limit (${config.maxTreeEntries} entries) was reached, so discovery stopped early and coverage is partial.`
          );
        }
        if (value && value.treeMode === "recursive+partial-directory-walk") {
          warnings.push(
            `GitHub truncated the recursive file tree and the directory-by-directory fallback stopped after ${value.treeRequests || 0} request(s), so only part of the tree was discovered.`
          );
        }
      } else if (task.key === "readme") {
        readme = value;
      } else if (task.key === "languages") {
        languages = value;
      } else if (task.key === "issues") {
        issueState.items = value.issues;
        issueState.unavailable = Boolean(value.unavailable);
        issueState.reason = value.reason || "";
        if (value.truncated) {
          warnings.push(
            "GitHub returned more issue pages than the configured page limit, so the issue list only covers the first pages fetched."
          );
        }
        if (value.partial) {
          warnings.push(
            "A later page of issues could not be loaded, so the issue list is partial."
          );
        }
      } else if (task.key === "gfi") {
        issueState.gfi = value.issues;
        if (value.unavailable) {
          issueState.unavailable = true;
          issueState.reason = value.reason || "";
        }
      } else if (task.key === "help") {
        issueState.help = value.issues;
        if (value.unavailable) {
          issueState.unavailable = true;
          issueState.reason = value.reason || "";
        }
      }
    }

    /* ---- Source/config scan via raw.githubusercontent.com ---- */
    const fallbackLimits = window.RepoCodeUtils ? window.RepoCodeUtils.LIMITS : {
      MAX_FILES: Number(config.maxFiles) || 120,
      MAX_FILE_BYTES: Number(config.maxFileBytes) || 200000,
      MAX_TOTAL_CHARS: Number(config.maxTotalChars) || 3000000,
    };
    const maxMarkers = Math.max(1, Number(config.maxMarkers) || 100);
    const skipSampleLimit = Math.max(1, Number(config.skipSampleLimit) || 25);
    const failedFileSampleLimit = Math.max(1, Number(config.failedFileSampleLimit) || 100);
    let scan = {
      markers: [],
      scannedFiles: [],
      failedCount: 0,
      skippedCount: 0,
      totalSourceFiles: 0,
      limitReached: false,
      limit: Number(config.maxScanFiles) || 40,
      failedSamples: [],
    };
    const configContents = {};
    const staticFiles = [];
    const staticSelection = {
      selected: [],
      discoveredCount: 0,
      totalSourceFiles: 0,
      skippedOversizeCount: 0,
      skippedMinifiedCount: 0,
      skippedExcludedCount: 0,
      skippedBinaryCount: 0,
      skippedEmptyCount: 0,
      skippedUnsupportedLanguageCount: 0,
      skippedNonSourceCount: 0,
      skippedFileLimitCount: 0,
      skippedCharLimitCount: 0,
      skippedTotalLimitCount: 0,
      skipCounts: null,
      skipSamples: null,
      limitReached: false,
      limits: fallbackLimits,
    };
    const staticMeta = {
      treeAvailable: Boolean(tree),
      treeTruncated: Boolean(tree && tree.truncated),
      tree: tree
        ? {
            truncated: Boolean(tree.truncated),
            requests: Number(tree.treeRequests) || 0,
            errors: Number(tree.treeErrors) || 0,
            rateLimited: Boolean(tree.treeRateLimited),
            entryLimitReached: Boolean(tree.entryLimitReached),
            mode: typeof tree.treeMode === "string" ? tree.treeMode : "",
            entries: Array.isArray(tree.entries) ? tree.entries.length : 0,
          }
        : null,
      selectedCount: 0,
      discoveredCount: 0,
      totalSourceFiles: 0,
      skippedOversizeCount: 0,
      skippedMinifiedCount: 0,
      skippedExcludedCount: 0,
      skippedBinaryCount: 0,
      skippedEmptyCount: 0,
      skippedUnsupportedLanguageCount: 0,
      skippedNonSourceCount: 0,
      skippedFileLimitCount: 0,
      skippedCharLimitCount: 0,
      skippedTotalLimitCount: 0,
      skipCounts: null,
      skipSamples: null,
      skipSampleLimit,
      failedFileSampleLimit,
      limitReached: false,
      failedFetchCount: 0,
      rateLimitedCount: 0,
      unavailableCount: 0,
      failedSamples: [],
      collectionFailed: Boolean(!tree),
      fetchConcurrency: Number(config.fetchConcurrency) || 4,
      fetchBatchSize: Number(config.fetchBatchSize) || 16,
      fetchBatches: 0,
      fetchRequested: 0,
      fetchCompleted: 0,
    };
    const fileSet = new Set();

    if (tree && Array.isArray(tree.entries)) {
      const candidates = window.RepoAnalysis.computeScanCandidates(tree.entries, { config });
      const selection = window.RepoCodeUtils
        ? window.RepoCodeUtils.selectSourceFiles(tree.entries, {
            maxFiles: config.maxFiles,
            maxFileBytes: config.maxFileBytes,
            maxTotalBytes: config.maxTotalChars,
            skipSampleLimit,
          })
        : staticSelection;

      Object.assign(staticSelection, selection);
      staticMeta.selectedCount = selection.selected.length;
      staticMeta.discoveredCount = Number(selection.discoveredCount) || 0;
      staticMeta.totalSourceFiles = selection.totalSourceFiles;
      staticMeta.skippedOversizeCount = Number(selection.skippedOversizeCount) || 0;
      staticMeta.skippedMinifiedCount = Number(selection.skippedMinifiedCount) || 0;
      staticMeta.skippedExcludedCount = Number(selection.skippedExcludedCount) || 0;
      staticMeta.skippedBinaryCount = Number(selection.skippedBinaryCount) || 0;
      staticMeta.skippedEmptyCount = Number(selection.skippedEmptyCount) || 0;
      staticMeta.skippedUnsupportedLanguageCount = Number(selection.skippedUnsupportedLanguageCount) || 0;
      staticMeta.skippedNonSourceCount = Number(selection.skippedNonSourceCount) || 0;
      staticMeta.skippedFileLimitCount = Number(selection.skippedFileLimitCount) || 0;
      staticMeta.skippedCharLimitCount = Number(selection.skippedCharLimitCount) || 0;
      staticMeta.skippedTotalLimitCount = Number(selection.skippedTotalLimitCount) || 0;
      staticMeta.skipCounts = selection.skipCounts || null;
      staticMeta.skipSamples = selection.skipSamples || null;
      staticMeta.limitReached = Boolean(selection.limitReached);
      staticMeta.detectedLanguageCounts = selection.detectedLanguageCounts || {};
      staticMeta.unsupportedExtensions = selection.unsupportedExtensions || [];
      staticMeta.unsupportedFileCount = Number(selection.unsupportedFileCount) || 0;

      tree.entries.forEach((entry) => {
        if (entry && entry.type === "file" && typeof entry.path === "string") {
          fileSet.add(entry.path);
        }
      });

      const neededPaths = new Map();

      function need(path, kind) {
        if (!path) return;
        if (!neededPaths.has(path)) {
          neededPaths.set(path, { path, scan: false, config: false, static: false });
        }
        neededPaths.get(path)[kind] = true;
      }

      candidates.scanPaths.forEach((path) => need(path, "scan"));
      candidates.configPaths.forEach((path) => need(path, "config"));
      selection.selected.forEach((item) => need(item.path, "static"));

      const scanState = {
        scannedFiles: [],
        markers: [],
        failedCount: 0,
        failedSamples: [],
      };

      function processFetchBatch(results) {
        (Array.isArray(results) ? results : []).forEach((result) => {
          const request = (result && result.request) || { path: result && result.path };
          if (!result || !result.ok) {
            const error = (result && result.error) || {};
            const isRateLimit =
              error.kind === "rate-limit" ||
              error.rateLimited ||
              error.status === 403 ||
              error.status === 429;
            const reason = isRateLimit
              ? "rate-limited"
              : error.status === 404
              ? "unavailable"
              : error.kind || "http";
            const message =
              error.userMessage || error.message || "The file could not be downloaded.";

            if (request.scan) {
              scanState.failedCount += 1;
              if (scanState.failedSamples.length < failedFileSampleLimit) {
                scanState.failedSamples.push({
                  path: request.path,
                  status: Number(error.status) || null,
                  reason,
                  message,
                });
              }
            }

            if (request.static) {
              staticMeta.failedFetchCount += 1;
              if (isRateLimit) staticMeta.rateLimitedCount += 1;
              if (error.status === 404) staticMeta.unavailableCount += 1;
              if (staticMeta.failedSamples.length < failedFileSampleLimit) {
                staticMeta.failedSamples.push({
                  path: request.path,
                  status: Number(error.status) || null,
                  reason,
                  message,
                });
              }
            }
            return;
          }

          const text = result.text;

          if (request.config) {
            configContents[request.path] = text;
          }

          if (request.scan) {
            scanState.scannedFiles.push({
              path: request.path,
              size: typeof text === "string" ? text.length : 0,
            });

            if (scanState.markers.length < maxMarkers) {
              const found = window.RepoAnalysis.scanTextForMarkers(
                text,
                request.path,
                Math.min(6, maxMarkers - scanState.markers.length)
              );
              found.forEach((item) => {
                if (scanState.markers.length < maxMarkers) {
                  scanState.markers.push(item);
                }
              });
            }
          }

          if (request.static) {
            staticFiles.push({ path: request.path, text });
          }
        });
      }

      if (neededPaths.size > 0) {
        const selectedStaticCount = selection.selected.length;
        notify(
          "Inspecting selected repository files\u2026",
          `Downloading up to ${neededPaths.size} selected file(s) (${selectedStaticCount} source file(s) for built-in checks, plus TODO scan and dependency files) in batches of up to ${staticMeta.fetchBatchSize} with concurrency ${staticMeta.fetchConcurrency}. Repository code is never executed.`
        );

        const requests = Array.from(neededPaths.values());
        staticMeta.fetchRequested = requests.length;

        const fetchSummary = await window.RepoGitHub.fetchRawFiles(parsed, branch, requests, {
          config,
          concurrency: config.fetchConcurrency,
          batchSize: config.fetchBatchSize,
          retries: config.retryRawFetch,
          signal,
          onBatch: (results, meta) => {
            processFetchBatch(results);
            staticMeta.fetchBatches = Number(meta && meta.batchIndex) + 1;
            staticMeta.fetchCompleted = Number(meta && meta.completed) || staticMeta.fetchCompleted;
            if (signal && signal.aborted) return;
            notify(
              "Inspecting selected repository files\u2026",
              `Downloaded ${staticMeta.fetchCompleted} of ${requests.length} selected file(s) in batches of up to ${staticMeta.fetchBatchSize}. Repository code is never executed.`
            );
          },
        });

        if (signal && signal.aborted) {
          const abortError = new Error("Aborted");
          abortError.name = "AbortError";
          throw abortError;
        }

        staticMeta.fetchSummary = fetchSummary;

        if (
          candidates.scanPaths.length > 0 &&
          scanState.scannedFiles.length === 0 &&
          scanState.failedCount === candidates.scanPaths.length
        ) {
          warnings.push(
            "None of the selected source files could be read from GitHub's raw content host, so the TODO/FIXME scan was skipped."
          );
        }

        scan = {
          markers: scanState.markers,
          scannedFiles: scanState.scannedFiles,
          failedCount: scanState.failedCount,
          failedSamples: scanState.failedSamples,
          skippedCount: candidates.skippedCount,
          totalSourceFiles: candidates.totalSourceFiles,
          limitReached: candidates.limitReached,
          limit: candidates.limit,
        };
      } else {
        scan = {
          markers: [],
          scannedFiles: [],
          failedCount: 0,
          failedSamples: [],
          skippedCount: candidates.skippedCount,
          totalSourceFiles: candidates.totalSourceFiles,
          limitReached: false,
          limit: candidates.limit,
        };
      }
    }

    let staticAnalysis;
    try {
      if (window.RepoStatic && typeof window.RepoStatic.analyzeSources === "function") {
        staticAnalysis = window.RepoStatic.analyzeSources({
          files: staticFiles,
          fileSet,
          info: staticMeta,
          config,
        });
      } else {
        staticAnalysis = {
          available: Boolean(tree),
          treeAvailable: Boolean(tree),
          findings: [],
          counts: { error: 0, warning: 0, info: 0, total: 0 },
          classificationCounts: {
            "confirmed-error": 0,
            "potential-bug": 0,
            "security-concern": 0,
            "code-quality": 0,
            documentation: 0,
          },
          categories: {},
          toolsExecuted: [],
          coverageByLanguage: [],
          unsupportedExtensions: staticMeta.unsupportedExtensions || [],
          unsupportedFileCount: staticMeta.unsupportedFileCount || 0,
          perFile: {},
          analyzedFiles: [],
          scannedFiles: [],
          languages: [],
          languageCounts: {},
          filesSelected: 0,
          filesAnalyzed: 0,
          totalSourceFiles: staticMeta.totalSourceFiles,
          discoveredCount: staticMeta.discoveredCount,
          fileLimit: Number(config.maxFiles) || fallbackLimits.MAX_FILES,
          totalChars: 0,
          charsLimit: Number(config.maxTotalChars) || fallbackLimits.MAX_TOTAL_CHARS,
          limitReached: false,
          rateLimited: false,
          analyzerErrors: 0,
          collectionFailed: !tree,
          truncated: false,
          totalBeforeCaps: 0,
          skipped: {
            binary: staticMeta.skippedBinaryCount,
            oversize: staticMeta.skippedOversizeCount,
            minified: staticMeta.skippedMinifiedCount,
            excluded: staticMeta.skippedExcludedCount,
            empty: staticMeta.skippedEmptyCount,
            nonSource: staticMeta.skippedNonSourceCount,
            unsupported: staticMeta.skippedUnsupportedLanguageCount,
            fileLimit: staticMeta.skippedFileLimitCount,
            charLimit: staticMeta.skippedCharLimitCount,
            totalLimit: staticMeta.skippedTotalLimitCount,
            failedFetch: staticMeta.failedFetchCount,
            rateLimited: staticMeta.rateLimitedCount,
            unavailable: staticMeta.unavailableCount,
            unverified: 0,
          },
        };
        warnings.push("Code-level static analysis could not be loaded for this run.");
      }
    } catch (error) {
      staticAnalysis = null;
      warnings.push(
        "Code-level static analysis hit an unexpected error and was skipped for this run. Other repository checks are still shown."
      );
    }

    notify(
      "Building the report\u2026",
      "Summarising documentation, issues, code findings, contribution opportunities and project structure."
    );

    return window.RepoAnalysis.buildReport({
      parsed,
      repo,
      languages,
      readme,
      tree,
      issues: issueState,
      issueDetail,
      scan,
      staticAnalysis,
      configs: { contents: configContents },
      config,
      warnings,
      rate: window.RepoGitHub.getRateSnapshot(),
    });
  }

  window.RepoCollect = Object.freeze({ collectReport });
})();
