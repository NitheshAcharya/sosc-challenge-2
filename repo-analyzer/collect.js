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

  async function collectReport(parsed, options) {
    const opts = options || {};
    const signal = opts.signal;
    const notify = typeof opts.onProgress === "function" ? opts.onProgress : function () {};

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
      perPage: ISSUE_PER_PAGE,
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
      run: () => window.RepoGitHub.fetchTree(parsed, branch, signal),
    });
    tasks.push({
      key: "readme",
      run: () => window.RepoGitHub.fetchReadme(parsed, signal),
    });
    tasks.push({
      key: "issues",
      run: () =>
        window.RepoGitHub.fetchIssues(parsed, { perPage: ISSUE_PER_PAGE, signal }),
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
          perPage: LABEL_PER_PAGE,
          signal,
        }),
    });
    tasks.push({
      key: "help",
      run: () =>
        window.RepoGitHub.fetchIssues(parsed, {
          labels: "help wanted",
          perPage: LABEL_PER_PAGE,
          signal,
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
            "GitHub returned more issue pages than the bounded sample, so the issue list only covers the first pages fetched."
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
    let scan = {
      markers: [],
      scannedFiles: [],
      failedCount: 0,
      skippedCount: 0,
      totalSourceFiles: 0,
      limitReached: false,
      limit: window.RepoAnalysis.LIMITS.MAX_SCAN_FILES,
    };
    const configContents = {};
    const staticFiles = [];
    const staticSelection = {
      selected: [],
      totalSourceFiles: 0,
      skippedOversizeCount: 0,
      skippedMinifiedCount: 0,
      skippedExcludedCount: 0,
      skippedTotalLimitCount: 0,
      limitReached: false,
      limits: window.RepoCodeUtils ? window.RepoCodeUtils.LIMITS : null,
    };
    const staticMeta = {
      treeAvailable: Boolean(tree),
      selectedCount: 0,
      totalSourceFiles: 0,
      skippedOversizeCount: 0,
      skippedMinifiedCount: 0,
      skippedExcludedCount: 0,
      skippedTotalLimitCount: 0,
      limitReached: false,
      failedFetchCount: 0,
      rateLimitedCount: 0,
      unavailableCount: 0,
      collectionFailed: Boolean(!tree),
    };
    const fileSet = new Set();

    if (tree && Array.isArray(tree.entries)) {
      const candidates = window.RepoAnalysis.computeScanCandidates(tree.entries);
      const selection = window.RepoCodeUtils
        ? window.RepoCodeUtils.selectSourceFiles(tree.entries)
        : staticSelection;

      Object.assign(staticSelection, selection);
      staticMeta.selectedCount = selection.selected.length;
      staticMeta.totalSourceFiles = selection.totalSourceFiles;
      staticMeta.skippedOversizeCount = selection.skippedOversizeCount;
      staticMeta.skippedMinifiedCount = selection.skippedMinifiedCount;
      staticMeta.skippedExcludedCount = selection.skippedExcludedCount;
      staticMeta.skippedTotalLimitCount = selection.skippedTotalLimitCount;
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

      if (neededPaths.size > 0) {
        const selectedStaticCount = selection.selected.length;
        notify(
          "Inspecting a sample of source files\u2026",
          selectedStaticCount > 0
            ? `Running built-in static checks on up to ${selectedStaticCount} source file(s), looking for TODO/FIXME text and reading a few dependency files. Repository code is never executed.`
            : "Looking for TODO/FIXME text and reading a few dependency files. Repository code is never executed."
        );

        const requests = Array.from(neededPaths.values());

        const rawSettled = await Promise.allSettled(
          requests.map((request) =>
            window.RepoGitHub.fetchRawFile(parsed, branch, request.path, signal)
          )
        );

        if (signal && signal.aborted) {
          const abortError = new Error("Aborted");
          abortError.name = "AbortError";
          throw abortError;
        }

        const scannedFiles = [];
        const markers = [];
        let failedCount = 0;
        const maxMarkers = window.RepoAnalysis.LIMITS.MAX_MARKERS;

        rawSettled.forEach((outcome, index) => {
          const request = requests[index];

          if (outcome.status === "rejected") {
            if (outcome.reason && outcome.reason.name === "AbortError") {
              throw outcome.reason;
            }

            const error = outcome.reason || {};
            const isRateLimit =
              error.kind === "rate-limit" || error.status === 403 || error.status === 429;

            if (request.scan) {
              failedCount += 1;
            }

            if (request.static) {
              staticMeta.failedFetchCount += 1;
              if (isRateLimit) {
                staticMeta.rateLimitedCount += 1;
              }
              if (error.status === 404) {
                staticMeta.unavailableCount += 1;
              }
            }
            return;
          }

          const text = outcome.value;

          if (request.config) {
            configContents[request.path] = text;
          }

          if (request.scan) {
            scannedFiles.push({
              path: request.path,
              size: typeof text === "string" ? text.length : 0,
            });

            if (markers.length < maxMarkers) {
              const found = window.RepoAnalysis.scanTextForMarkers(
                text,
                request.path,
                Math.min(6, maxMarkers - markers.length)
              );
              found.forEach((item) => {
                if (markers.length < maxMarkers) {
                  markers.push(item);
                }
              });
            }
          }

          if (request.static) {
            staticFiles.push({ path: request.path, text });
          }
        });

        if (
          candidates.scanPaths.length > 0 &&
          scannedFiles.length === 0 &&
          failedCount === candidates.scanPaths.length
        ) {
          warnings.push(
            "None of the selected source files could be read from GitHub's raw content host, so the TODO/FIXME scan was skipped."
          );
        }

        scan = {
          markers,
          scannedFiles,
          failedCount,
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
          fileLimit: 24,
          totalChars: 0,
          charsLimit: 120000,
          limitReached: false,
          rateLimited: false,
          analyzerErrors: 0,
          collectionFailed: !tree,
          truncated: false,
          totalBeforeCaps: 0,
          skipped: {
            binary: 0,
            oversize: 0,
            minified: 0,
            excluded: 0,
            unsupported: 0,
            totalLimit: 0,
            failedFetch: 0,
            rateLimited: 0,
            unavailable: 0,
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
      warnings,
      rate: window.RepoGitHub.getRateSnapshot(),
    });
  }

  window.RepoCollect = Object.freeze({ collectReport });
})();
