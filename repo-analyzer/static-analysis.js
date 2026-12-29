"use strict";

/*
  OpenSource Buddy â€” Repository Analyzer: static analysis orchestrator
  --------------------------------------------------------------------
  Runs the language-specific analyzers over fetched source files. Each file
  is isolated in a try/catch so one unexpected input cannot break the whole
  report. Findings are sorted, capped per rule and in total, and grouped by
  file for the dashboard. Repository code is never executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  function limitsFor(config) {
    if (config && typeof config === "object") {
      if (config.MAX_FILES && config.MAX_TOTAL_CHARS) {
        return {
          MAX_FILES: Number(config.MAX_FILES) || utils.LIMITS.MAX_FILES,
          MAX_FILE_BYTES: Number(config.MAX_FILE_BYTES) || utils.LIMITS.MAX_FILE_BYTES,
          MAX_FILE_CHARS: Number(config.MAX_FILE_CHARS || config.MAX_FILE_BYTES) || utils.LIMITS.MAX_FILE_CHARS,
          MAX_TOTAL_CHARS: Number(config.MAX_TOTAL_CHARS) || utils.LIMITS.MAX_TOTAL_CHARS,
          MAX_FINDINGS: Number(config.MAX_FINDINGS) || utils.LIMITS.MAX_FINDINGS,
          MAX_FINDINGS_PER_RULE: Number(config.MAX_FINDINGS_PER_RULE) || utils.LIMITS.MAX_FINDINGS_PER_RULE,
        };
      }
      if (window.RepoConfig && typeof window.RepoConfig.codeLimits === "function") {
        return window.RepoConfig.codeLimits(config);
      }
      return {
        MAX_FILES: Number(config.maxFiles) || utils.LIMITS.MAX_FILES,
        MAX_FILE_BYTES: Number(config.maxFileBytes) || utils.LIMITS.MAX_FILE_BYTES,
        MAX_FILE_CHARS: Number(config.maxFileBytes) || utils.LIMITS.MAX_FILE_CHARS,
        MAX_TOTAL_CHARS: Number(config.maxTotalChars) || utils.LIMITS.MAX_TOTAL_CHARS,
        MAX_FINDINGS: Number(config.maxFindings) || utils.LIMITS.MAX_FINDINGS,
        MAX_FINDINGS_PER_RULE: Number(config.maxFindingsPerRule) || utils.LIMITS.MAX_FINDINGS_PER_RULE,
      };
    }
    return utils.LIMITS;
  }

  const SKIP_REASON_LABELS = Object.freeze({
    excluded: "in excluded/vendor/build folders",
    minified: "minified or generated",
    binary: "binary file type",
    oversize: "over the per-file size limit",
    empty: "empty file",
    unsupported: "unsupported language",
    nonSource: "non-source file",
    fileLimit: "over the file-count limit",
    charLimit: "over the total character limit",
    unavailable: "file unavailable",
    unverified: "not verified in the repository tree",
  });

  function countOf(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function emptyScanSummary(limits) {
    return {
      available: false,
      discovered: 0,
      supported: 0,
      selected: 0,
      analyzed: 0,
      skipped: 0,
      failed: 0,
      coveragePercent: 0,
      discoveredCoveragePercent: 0,
      selectionSkipped: {
        excluded: 0,
        minified: 0,
        binary: 0,
        oversize: 0,
        empty: 0,
        unsupported: 0,
        nonSource: 0,
        fileLimit: 0,
        charLimit: 0,
      },
      selectionSkippedTotal: 0,
      analysisSkipped: {
        binary: 0,
        oversize: 0,
        unsupported: 0,
        unavailable: 0,
        unverified: 0,
        charLimit: 0,
      },
      analysisSkippedTotal: 0,
      failures: {
        total: 0,
        rateLimited: 0,
        unavailable: 0,
        other: 0,
      },
      reasons: [],
      failureReasons: [],
      failedSamples: [],
      limits: {
        maxFiles: limits.MAX_FILES,
        maxFileBytes: limits.MAX_FILE_BYTES,
        maxTotalChars: limits.MAX_TOTAL_CHARS,
        maxFindings: limits.MAX_FINDINGS,
        maxFindingsPerRule: limits.MAX_FINDINGS_PER_RULE,
      },
      tree: {
        truncated: false,
        requests: 0,
        errors: 0,
        rateLimited: false,
        entryLimitReached: false,
        mode: "",
        entries: 0,
      },
    };
  }
  const TOOL_INFO = Object.freeze({
    python: {
      builtIn: "Built-in Python syntax, indentation, import and pattern checks",
      external: "Python interpreter syntax validation and Ruff linting",
      limitation: "Ruff and a Python runtime are not executed in this browser-only build. Checks cover basic syntax structure, indentation, imports, conservative name usage and selected suspicious patterns; full type or semantic analysis is unavailable.",
    },
    javascript: {
      builtIn: "Built-in JavaScript syntax, scope and pattern checks",
      external: "Node.js syntax checking and ESLint",
      limitation: "Node.js and ESLint are not executed in this browser-only build. Checks use a lightweight lexer and heuristics for syntax structure, unused/undefined names and suspicious APIs; they are not a full ESLint or parser run.",
    },
    typescript: {
      builtIn: "Built-in JavaScript/TypeScript syntax and pattern checks",
      external: "TypeScript compiler (tsc) type checking",
      limitation: "The TypeScript compiler is not executed in this browser-only build, so type errors are not verified. Only shared JS/TS syntax and pattern heuristics run; do not treat this as a type check.",
    },
    html: {
      builtIn: "Built-in tolerant HTML structure, accessibility and resource checks",
      external: "Standards HTML validator",
      limitation: "An external HTML validator is not executed. Checks use a tolerant tag parser for basic structure, attributes, accessibility and local resource paths.",
    },
    css: {
      builtIn: "Built-in CSS syntax, declaration and asset checks",
      external: "Standards CSS validator",
      limitation: "An external CSS validator is not executed. Checks use a lightweight comment/string masker for basic syntax, declarations and local asset references.",
    },
    java: {
      builtIn: "Built-in Java syntax, import and error-handling checks",
      external: "javac compilation and Java static analysis",
      limitation: "javac and Java static analysis tools are not executed in this browser-only build. Checks cover delimiter balance, filename/public-type consistency, imports and empty catch blocks only.",
    },
    c: {
      builtIn: "Built-in C syntax, preprocessor and unsafe-pattern checks",
      external: "gcc/clang compiler diagnostics and static analysis",
      limitation: "gcc/clang are not executed in this browser-only build. Checks are lightweight delimiter, preprocessor and selected unsafe-call heuristics, not compiler diagnostics.",
    },
    cpp: {
      builtIn: "Built-in C++ syntax, preprocessor and unsafe-pattern checks",
      external: "clang++/g++ compiler diagnostics and static analysis",
      limitation: "C++ compilers and static analyzers are not executed in this browser-only build. Checks are lightweight delimiter, preprocessor and selected unsafe-call heuristics, not compiler diagnostics.",
    },
    php: {
      builtIn: "Built-in PHP delimiter, open-tag and security-pattern checks",
      external: "PHP lint (php -l) and PHPStan/Psalm",
      limitation: "PHP and external PHP analyzers are not executed in this browser-only build. Checks cover basic token/delimiter structure, open tags and selected dangerous-function and comparison patterns.",
    },
    go: {
      builtIn: "Built-in Go syntax, import and pattern checks",
      external: "go vet, gofmt and golangci-lint",
      limitation: "Go tooling is not executed in this browser-only build. Checks cover basic delimiter/package/import structure and selected error-handling, security and loop-pattern heuristics.",
    },
    ruby: {
      builtIn: "Built-in Ruby block, delimiter and security-pattern checks",
      external: "ruby -c, RuboCop and Brakeman",
      limitation: "Ruby and external Ruby analyzers are not executed in this browser-only build. Checks cover lightweight block/delimiter structure and selected security and rescue-pattern heuristics.",
    },
  });

  function toolInfoFor(language) {
    return TOOL_INFO[language] || {
      builtIn: "Built-in basic source pattern checks",
      external: "Language-specific compiler or linter",
      limitation: "No external compiler or linter is executed in this browser-only build; only basic built-in pattern checks are available.",
    };
  }

  function emptyResult(overrides) {
    const limits = utils.LIMITS;
    return Object.assign({
      available: false,
      treeAvailable: false,
      findings: [],
      counts: { error: 0, warning: 0, info: 0, total: 0 },
      severityCounts: { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0, total: 0 },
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
      unsupportedExtensions: [],
      unsupportedFileCount: 0,
      perFile: {},
      analyzedFiles: [],
      scannedFiles: [],
      languages: [],
      languageCounts: {},
      filesSelected: 0,
      filesAnalyzed: 0,
      totalSourceFiles: 0,
      fileLimit: limits.MAX_FILES,
      totalChars: 0,
      charsLimit: limits.MAX_TOTAL_CHARS,
      limitReached: false,
      rateLimited: false,
      analyzerErrors: 0,
      collectionFailed: false,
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
    }, overrides || {});
  }

  function countBySeverity(findings) {
    const counts = { error: 0, warning: 0, info: 0, total: findings.length };
    findings.forEach((finding) => {
      const key = utils && typeof utils.severityKeyFor === "function"
        ? utils.severityKeyFor(finding)
        : finding.severity === "error" || finding.severity === "info"
        ? finding.severity
        : "warning";
      if (key === "error") counts.error += 1;
      else if (key === "info") counts.info += 1;
      else counts.warning += 1;
    });
    return counts;
  }

  function countBySeverityLevels(findings) {
    if (utils && typeof utils.countBySeverityLevels === "function") {
      return utils.countBySeverityLevels(findings);
    }
    const counts = { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0, total: findings.length };
    findings.forEach((finding) => {
      const level = finding && finding.severity ? finding.severity : "Medium";
      counts[level] = (counts[level] || 0) + 1;
    });
    return counts;
  }

  function analyzeSources(input) {
    const opts = input || {};
    const limits = limitsFor(opts.config || opts.codeLimits || opts.limits);
    const rawFiles = Array.isArray(opts.files) ? opts.files : [];
    const info = opts.info || {};
    const fileSet = opts.fileSet instanceof Set
      ? opts.fileSet
      : Array.isArray(opts.fileSet)
      ? new Set(opts.fileSet)
      : null;
    const analyzers = window.RepoStaticAnalyzers || {};
    const selectionCounts = info.skipCounts && typeof info.skipCounts === "object"
      ? info.skipCounts
      : {};

    const selectionSkipped = {
      excluded: countOf(info.skippedExcludedCount) || countOf(selectionCounts.excluded),
      minified: countOf(info.skippedMinifiedCount) || countOf(selectionCounts.minified),
      binary: countOf(info.skippedBinaryCount) || countOf(selectionCounts.binary),
      oversize: countOf(info.skippedOversizeCount) || countOf(selectionCounts.oversize),
      empty: countOf(info.skippedEmptyCount) || countOf(selectionCounts.empty),
      unsupported:
        countOf(info.skippedUnsupportedLanguageCount) || countOf(selectionCounts.unsupported),
      nonSource: countOf(info.skippedNonSourceCount) || countOf(selectionCounts.nonSource),
      fileLimit: countOf(info.skippedFileLimitCount) || countOf(selectionCounts.fileLimit),
      charLimit: countOf(info.skippedCharLimitCount) || countOf(selectionCounts.charLimit),
    };

    const analysisSkipped = {
      binary: 0,
      oversize: 0,
      unsupported: 0,
      unavailable: 0,
      unverified: 0,
      charLimit: 0,
    };
    const sampleLimit = Math.max(1, Number(info.skipSampleLimit) || 25);
    const analysisSamples = {
      binary: [],
      oversize: [],
      unsupported: [],
      unavailable: [],
      unverified: [],
      charLimit: [],
    };

    function noteAnalysisSkip(reason, path) {
      analysisSkipped[reason] += 1;
      if (analysisSamples[reason] && analysisSamples[reason].length < sampleLimit) {
        analysisSamples[reason].push(path);
      }
    }

    const skipped = {
      excluded: selectionSkipped.excluded,
      minified: selectionSkipped.minified,
      binary: selectionSkipped.binary,
      oversize: selectionSkipped.oversize,
      empty: selectionSkipped.empty,
      unsupported: selectionSkipped.unsupported,
      nonSource: selectionSkipped.nonSource,
      fileLimit: selectionSkipped.fileLimit,
      charLimit: selectionSkipped.charLimit,
      totalLimit: 0,
      failedFetch: countOf(info.failedFetchCount),
      rateLimited: countOf(info.rateLimitedCount),
      unavailable: countOf(info.unavailableCount),
      unverified: 0,
    };

    const seenPaths = new Set();
    const rawFindings = [];
    const analyzedFiles = [];
    const languageCounts = {};
    let analyzerErrors = 0;
    let totalChars = 0;
    let analysisCharLimitSkipped = 0;
    let budgetExhausted = false;

    for (let index = 0; index < rawFiles.length; index += 1) {
      const file = rawFiles[index] || {};
      const path = typeof file.path === "string" ? file.path : "";
      if (!path || seenPaths.has(path)) continue;
      seenPaths.add(path);

      const language = utils.languageForPath(path);
      if (!language) {
        noteAnalysisSkip("unsupported", path);
        skipped.unsupported += 1;
        continue;
      }

      // Findings must point at real files from the repository tree.
      if (opts.verifyPaths !== false && fileSet && fileSet.size > 0 && !fileSet.has(path)) {
        noteAnalysisSkip("unverified", path);
        skipped.unverified += 1;
        continue;
      }

      if (typeof file.text !== "string") {
        noteAnalysisSkip("unavailable", path);
        skipped.unavailable += 1;
        continue;
      }

      if (budgetExhausted) {
        noteAnalysisSkip("charLimit", path);
        analysisCharLimitSkipped += 1;
        continue;
      }

      const analyzer = analyzers[language];
      if (typeof analyzer !== "function") {
        noteAnalysisSkip("unsupported", path);
        skipped.unsupported += 1;
        continue;
      }

      const rawText = file.text;
      if (rawText.length > limits.MAX_FILE_CHARS) {
        noteAnalysisSkip("oversize", path);
        skipped.oversize += 1;
        continue;
      }

      if (utils.isProbablyBinary(rawText)) {
        noteAnalysisSkip("binary", path);
        skipped.binary += 1;
        continue;
      }

      if (totalChars + rawText.length > limits.MAX_TOTAL_CHARS) {
        budgetExhausted = true;
        noteAnalysisSkip("charLimit", path);
        analysisCharLimitSkipped += 1;
        continue;
      }

      totalChars += rawText.length;

      const collector = utils.createFindingCollector(path, rawText, language);
      if (fileSet) {
        // Shared read-only reference used by HTML/CSS resource checks.
      }

      try {
        analyzer(collector, { fileSet, limits });
      } catch (error) {
        analyzerErrors += 1;
        collector.add({
          line: 1,
          severity: "info",
          category: "analysis",
          rule: "analysis-check-failed",
          title: "Built-in checks could not finish for this file",
          message: "One of the static checks hit unexpected input in this file. Other checks and files were still processed.",
          suggestion: "Open the file on GitHub to review it manually.",
          confidence: "low",
        });
      }

      const fileFindings = collector.findings.filter(
        (finding) => finding.rule !== "analysis-check-failed"
      );
      fileFindings.forEach((finding) => rawFindings.push(finding));
      languageCounts[language] = (languageCounts[language] || 0) + 1;
      const info = toolInfoFor(language);
      analyzedFiles.push({
        path,
        language,
        label: utils.languageLabel(language),
        lines: collector.lines.length,
        chars: rawText.length,
        tool: info.builtIn,
        coverageLevel: "basic",
      });
    }

    skipped.charLimit += analysisCharLimitSkipped;
    skipped.totalLimit = skipped.fileLimit + skipped.charLimit;

    /* Deduplicate, sort and apply per-rule + total caps. */
    const uniqueFindings = utils && typeof utils.dedupeFindings === "function"
      ? utils.dedupeFindings(rawFindings)
      : rawFindings;
    const sorted = utils.sortFindings(uniqueFindings);
    const ruleCounts = new Map();
    const capped = [];
    let truncated = false;

    for (let index = 0; index < sorted.length; index += 1) {
      const finding = sorted[index];
      if (capped.length >= limits.MAX_FINDINGS) {
        truncated = true;
        break;
      }
      const ruleKey = `${finding.rule}`;
      const used = ruleCounts.get(ruleKey) || 0;
      if (used >= limits.MAX_FINDINGS_PER_RULE) {
        truncated = true;
        continue;
      }
      ruleCounts.set(ruleKey, used + 1);
      capped.push(finding);
    }

    const counts = countBySeverity(capped);
    const severityCounts = countBySeverityLevels(capped);
    const classificationCounts = {
      "confirmed-error": 0,
      "potential-bug": 0,
      "security-concern": 0,
      "code-quality": 0,
      documentation: 0,
    };
    const categories = {};
    const perFile = {};
    const findingsByPath = {};

    capped.forEach((finding) => {
      categories[finding.category] = (categories[finding.category] || 0) + 1;
      const key = utils.normalizeClassification(finding.classification) || "code-quality";
      classificationCounts[key] = (classificationCounts[key] || 0) + 1;
      if (!perFile[finding.path]) {
        const analyzed = analyzedFiles.find((item) => item.path === finding.path) || null;
        const language = finding.language || (analyzed && analyzed.language) || utils.languageForPath(finding.path) || "";
        perFile[finding.path] = {
          path: finding.path,
          language,
          label: utils.languageLabel(language),
          count: 0,
          error: 0,
          warning: 0,
          info: 0,
          findings: [],
        };
        findingsByPath[finding.path] = perFile[finding.path];
      }
      const bucket = perFile[finding.path];
      bucket.count += 1;
      const legacySeverity = utils && typeof utils.severityKeyFor === "function"
        ? utils.severityKeyFor(finding)
        : finding.severity;
      if (legacySeverity === "error") bucket.error += 1;
      else if (legacySeverity === "info") bucket.info += 1;
      else bucket.warning += 1;
      bucket.findings.push(finding);
    });

    const scannedFiles = analyzedFiles.map((file) => Object.assign({}, file, {
      count: perFile[file.path] ? perFile[file.path].count : 0,
    }));

    const languages = Object.keys(languageCounts).map((language) => ({
      language,
      label: utils.languageLabel(language),
      files: languageCounts[language],
    })).sort((a, b) => a.label.localeCompare(b.label));

    const detectedCounts = info.detectedLanguageCounts && typeof info.detectedLanguageCounts === "object"
      ? info.detectedLanguageCounts
      : {};
    const coverageLanguages = new Set([
      ...Object.keys(languageCounts),
      ...Object.keys(detectedCounts),
    ]);
    const coverageByLanguage = Array.from(coverageLanguages).map((language) => {
      const infoForTool = toolInfoFor(language);
      const filesChecked = languageCounts[language] || 0;
      const filesDetected = Number(detectedCounts[language]) || filesChecked;
      return {
        language,
        label: utils.languageLabel(language),
        filesDetected,
        filesChecked,
        coverageLevel: filesChecked > 0 ? "basic" : "not-analyzed",
        coverageLabel: filesChecked > 0 ? "Basic built-in checks only" : "Not analyzed in this run",
        fullyAnalyzed: false,
        tool: infoForTool.builtIn,
        externalTool: infoForTool.external,
        externalToolStatus: "Not executed (browser-only build)",
        limitation: infoForTool.limitation,
      };
    }).sort((a, b) => a.label.localeCompare(b.label));

    const toolsExecuted = coverageByLanguage
      .filter((entry) => entry.filesChecked > 0)
      .map((entry) => ({
        language: entry.language,
        label: entry.label,
        tool: entry.tool,
        coverageLevel: "basic",
        filesChecked: entry.filesChecked,
        externalTool: entry.externalTool,
        externalToolStatus: entry.externalToolStatus,
      }));

    const treeAvailable = info.treeAvailable !== false;
    const failedFetch = countOf(info.failedFetchCount);
    const filesSelected = countOf(info.selectedCount) || rawFiles.length + failedFetch;
    const selectionTotal =
      selectionSkipped.excluded +
      selectionSkipped.minified +
      selectionSkipped.binary +
      selectionSkipped.oversize +
      selectionSkipped.empty +
      selectionSkipped.unsupported +
      selectionSkipped.nonSource +
      selectionSkipped.fileLimit +
      selectionSkipped.charLimit;
    const analysisTotal =
      analysisSkipped.binary +
      analysisSkipped.oversize +
      analysisSkipped.unsupported +
      analysisSkipped.unavailable +
      analysisSkipped.unverified +
      analysisSkipped.charLimit;
    const discoveredFromInfo = countOf(info.discoveredCount);
    const discovered = discoveredFromInfo > 0
      ? discoveredFromInfo
      : filesSelected + selectionTotal;
    const totalSourceFiles = countOf(info.totalSourceFiles);
    const supported = totalSourceFiles > 0
      ? totalSourceFiles
      : Math.max(0, filesSelected + selectionSkipped.excluded + selectionSkipped.oversize + selectionSkipped.minified + selectionSkipped.binary + selectionSkipped.fileLimit + selectionSkipped.charLimit);
    const analyzedCount = analyzedFiles.length;
    const coveragePercent = filesSelected > 0
      ? Math.round((analyzedCount / filesSelected) * 1000) / 10
      : 0;
    const discoveredCoveragePercent = discovered > 0
      ? Math.round((analyzedCount / discovered) * 1000) / 10
      : 0;
    const rateLimitedFailures = Math.min(failedFetch, skipped.rateLimited);
    const unavailableFailures = Math.min(failedFetch - rateLimitedFailures, countOf(info.unavailableCount));
    const otherFailures = Math.max(0, failedFetch - rateLimitedFailures - unavailableFailures);

    const selectionLabels = {
      excluded: "in excluded/vendor/build folders",
      minified: "minified or generated",
      binary: "binary file type",
      oversize: "over the per-file size limit",
      empty: "empty file",
      unsupported: "unsupported language",
      nonSource: "non-source file",
      fileLimit: "over the file-count limit",
      charLimit: "over the total character limit",
    };
    const analysisLabels = {
      binary: "binary content detected",
      oversize: "over the per-file character limit",
      unsupported: "unsupported during analysis",
      unavailable: "missing downloaded text",
      unverified: "not verified in the repository tree",
      charLimit: "over the total character limit",
    };
    const infoSkipSamples = info.skipSamples && typeof info.skipSamples === "object"
      ? info.skipSamples
      : {};
    const reasons = [];

    Object.keys(selectionLabels).forEach((key) => {
      const count = selectionSkipped[key];
      if (count > 0) {
        reasons.push({
          source: "selection",
          key,
          label: selectionLabels[key],
          count,
          samples: Array.isArray(infoSkipSamples[key]) ? infoSkipSamples[key].slice(0, sampleLimit) : [],
        });
      }
    });
    Object.keys(analysisLabels).forEach((key) => {
      const count = analysisSkipped[key];
      if (count > 0) {
        reasons.push({
          source: "analysis",
          key,
          label: analysisLabels[key],
          count,
          samples: analysisSamples[key].slice(0, sampleLimit),
        });
      }
    });

    const failureReasons = [];
    if (rateLimitedFailures > 0) {
      failureReasons.push({
        key: "rate-limited",
        label: "rate-limited or access-restricted",
        count: rateLimitedFailures,
      });
    }
    if (unavailableFailures > 0) {
      failureReasons.push({
        key: "unavailable",
        label: "not found or unavailable",
        count: unavailableFailures,
      });
    }
    if (otherFailures > 0) {
      failureReasons.push({
        key: "other",
        label: "other download errors",
        count: otherFailures,
      });
    }

    const failedSamples = Array.isArray(info.failedSamples)
      ? info.failedSamples.filter((item) => item && typeof item === "object").slice(0, 100)
      : [];
    const failureSampleLimit = Math.max(
      1,
      Number(info.failedFileSampleLimit) || 100
    );
    const treeMeta = info.tree && typeof info.tree === "object" ? info.tree : {};
    const scanSummary = {
      available: treeAvailable,
      discovered,
      supported,
      selected: filesSelected,
      analyzed: analyzedCount,
      skipped: selectionTotal + analysisTotal,
      failed: failedFetch,
      coveragePercent,
      discoveredCoveragePercent,
      coverageFormula:
        "Coverage = Successfully analysed files / Supported files selected for analysis \u00d7 100",
      coverageNote:
        "Coverage is processing coverage of the selected supported source files, not bug-detection accuracy.",
      scanMode: typeof info.scanMode === "string" ? info.scanMode : "",
      scanModeLabel: typeof info.scanModeLabel === "string" ? info.scanModeLabel : "",
      selectedPriorityCounts:
        info.selectedPriorityCounts && typeof info.selectedPriorityCounts === "object"
          ? info.selectedPriorityCounts
          : {},
      selectionSkipped: Object.assign({}, selectionSkipped),
      selectionSkippedTotal: selectionTotal,
      analysisSkipped: Object.assign({}, analysisSkipped),
      analysisSkippedTotal: analysisTotal,
      failures: {
        total: failedFetch,
        rateLimited: countOf(skipped.rateLimited),
        unavailable: countOf(info.unavailableCount),
        other: otherFailures,
      },
      reasons,
      failureReasons,
      failedSamples: failedSamples.slice(0, failureSampleLimit),
      limits: {
        maxFiles: limits.MAX_FILES,
        maxFileBytes: limits.MAX_FILE_BYTES,
        maxTotalChars: limits.MAX_TOTAL_CHARS,
        maxFindings: limits.MAX_FINDINGS,
        maxFindingsPerRule: limits.MAX_FINDINGS_PER_RULE,
      },
      tree: {
        truncated: Boolean(info.treeTruncated),
        requests: countOf(treeMeta.requests),
        errors: countOf(treeMeta.errors),
        rateLimited: Boolean(treeMeta.rateLimited),
        entryLimitReached: Boolean(treeMeta.entryLimitReached),
        mode: typeof treeMeta.mode === "string" ? treeMeta.mode : "",
        entries: countOf(treeMeta.entries),
      },
    };

    return {
      available: treeAvailable,
      treeAvailable,
      findings: capped,
      counts,
      severityCounts,
      classificationCounts,
      categories,
      toolsExecuted,
      coverageByLanguage,
      unsupportedExtensions: Array.isArray(info.unsupportedExtensions) ? info.unsupportedExtensions : [],
      unsupportedFileCount: Number(info.unsupportedFileCount) || 0,
      perFile,
      analyzedFiles: scannedFiles,
      scannedFiles,
      languages,
      languageCounts,
      filesSelected: filesSelected,
      filesAnalyzed: analyzedFiles.length,
      totalSourceFiles: supported,
      discoveredCount: discovered,
      fileLimit: limits.MAX_FILES,
      fileBytesLimit: limits.MAX_FILE_BYTES,
      totalChars,
      charsLimit: limits.MAX_TOTAL_CHARS,
      limitReached: Boolean(info.limitReached) || analysisCharLimitSkipped > 0,
      rateLimited: skipped.rateLimited > 0,
      analyzerErrors,
      collectionFailed: Boolean(info.collectionFailed),
      truncated,
      totalBeforeCaps: sorted.length,
      skipped,
      skipCounts: selectionSkipped,
      scanSummary,
    };
  }

  window.RepoStatic = Object.freeze({
    analyzeSources,
    emptyResult,
    TOOL_INFO,
    toolInfoFor,
  });
})();
