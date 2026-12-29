"use strict";

/*
  OpenSource Buddy — Repository Analyzer: report builder
  ------------------------------------------------------
  Turns the raw result of the API calls into the structured report used by
  the dashboard: confirmed findings, possible concerns, health summary
  (no arbitrary scores), starter tasks and the beginner explanation.
*/

(function () {
  function mergeIssues(lists) {
    const seen = new Set();
    const merged = [];

    lists.forEach((list) => {
      (Array.isArray(list) ? list : []).forEach((issue) => {
        if (!issue || seen.has(issue.number)) {
          return;
        }

        seen.add(issue.number);
        merged.push(issue);
      });
    });

    return merged;
  }

  function hasLabel(issue, name) {
    const target = name.toLowerCase();
    return issue.labels.some((label) => label.name.toLowerCase() === target);
  }

  function uniqueStrings(list) {
    const seen = new Set();
    return list.filter((item) => {
      if (!item || seen.has(item)) {
        return false;
      }
      seen.add(item);
      return true;
    });
  }

  function reportLimitsFromConfig(config) {
    let cfg = config && typeof config === "object" ? config : null;
    if (!cfg && window.RepoConfig && typeof window.RepoConfig.resolve === "function") {
      try {
        cfg = window.RepoConfig.resolve();
      } catch (error) {
        cfg = null;
      }
    }
    const source = cfg || {};
    return {
      maxFiles: Math.max(1, Number(source.maxFiles) || 120),
      maxFileBytes: Math.max(256, Number(source.maxFileBytes) || 200000),
      maxTotalChars: Math.max(1000, Number(source.maxTotalChars) || 3000000),
      maxFindings: Math.max(1, Number(source.maxFindings) || 180),
      maxFindingsPerRule: Math.max(1, Number(source.maxFindingsPerRule) || 30),
      maxTreeNodes: Math.max(1, Number(source.maxTreeNodes) || 2000),
      maxChildrenPerDir: Math.max(1, Number(source.maxChildrenPerDir) || 250),
      maxScanFiles: Math.max(1, Number(source.maxScanFiles) || 40),
      maxConfigFiles: Math.max(1, Number(source.maxConfigFiles) || 12),
      maxScanFileBytes: Math.max(256, Number(source.maxScanFileBytes) || 120000),
      maxMarkers: Math.max(1, Number(source.maxMarkers) || 100),
    };
  }

  function emptySkipped() {
    return {
      binary: 0,
      oversize: 0,
      minified: 0,
      excluded: 0,
      empty: 0,
      nonSource: 0,
      unsupported: 0,
      fileLimit: 0,
      charLimit: 0,
      totalLimit: 0,
      failedFetch: 0,
      rateLimited: 0,
      unavailable: 0,
      unverified: 0,
    };
  }

  function buildEmptyScanSummary(treeAvailable, limits) {
    const lim = limits || reportLimitsFromConfig();
    return {
      available: Boolean(treeAvailable),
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
      failures: { total: 0, rateLimited: 0, unavailable: 0, other: 0 },
      reasons: [],
      failureReasons: [],
      failedSamples: [],
      coverageFormula:
        "Coverage = Successfully analysed files / Supported files selected for analysis \u00d7 100",
      coverageNote:
        "Coverage is processing coverage of the selected supported source files, not bug-detection accuracy.",
      scanMode: "",
      scanModeLabel: "",
      selectedPriorityCounts: {},
      durationMs: 0,
      retryCount: 0,
      limits: {
        maxFiles: lim.maxFiles,
        maxFileBytes: lim.maxFileBytes,
        maxTotalChars: lim.maxTotalChars,
        maxFindings: lim.maxFindings,
        maxFindingsPerRule: lim.maxFindingsPerRule,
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

  function buildEmptyStaticAnalysis(treeAvailable, failed, config) {
    const limits = reportLimitsFromConfig(config);
    return {
      available: Boolean(treeAvailable) && !failed,
      treeAvailable: Boolean(treeAvailable),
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
      discoveredCount: 0,
      fileLimit: limits.maxFiles,
      fileBytesLimit: limits.maxFileBytes,
      totalChars: 0,
      charsLimit: limits.maxTotalChars,
      limitReached: false,
      rateLimited: false,
      analyzerErrors: 0,
      collectionFailed: Boolean(failed || !treeAvailable),
      truncated: false,
      totalBeforeCaps: 0,
      skipped: emptySkipped(),
      scanSummary: buildEmptyScanSummary(treeAvailable, limits),
    };
  }

  function normalizeCountMap(raw, keys) {
    const source = raw && typeof raw === "object" ? raw : {};
    const out = {};
    keys.forEach((key) => {
      out[key] = Math.max(0, Number(source[key]) || 0);
    });
    return out;
  }

  function normalizeScanSummary(rawSummary, staticData, treeAvailable, limits, treeTruncated) {
    const base = buildEmptyScanSummary(treeAvailable, limits);
    const skipped = staticData.skipped || {};
    const summary = rawSummary && typeof rawSummary === "object" ? rawSummary : {};
    const selectionKeys = [
      "excluded",
      "minified",
      "binary",
      "oversize",
      "empty",
      "unsupported",
      "nonSource",
      "fileLimit",
      "charLimit",
    ];
    const analysisKeys = ["binary", "oversize", "unsupported", "unavailable", "unverified", "charLimit"];

    let selectionSkipped;
    let analysisSkipped;
    if (rawSummary && rawSummary.selectionSkipped && rawSummary.analysisSkipped) {
      selectionSkipped = normalizeCountMap(rawSummary.selectionSkipped, selectionKeys);
      analysisSkipped = normalizeCountMap(rawSummary.analysisSkipped, analysisKeys);
    } else {
      selectionSkipped = normalizeCountMap(skipped, selectionKeys);
      analysisSkipped = {
        binary: 0,
        oversize: 0,
        unsupported: 0,
        unavailable: 0,
        unverified: Math.max(0, Number(skipped.unverified) || 0),
        charLimit: 0,
      };
    }

    const selectionTotal = selectionKeys.reduce((sum, key) => sum + selectionSkipped[key], 0);
    const analysisTotal = analysisKeys.reduce((sum, key) => sum + analysisSkipped[key], 0);
    const analyzed = Math.max(
      0,
      Number(rawSummary.analyzed !== undefined ? rawSummary.analyzed : staticData.filesAnalyzed) || 0
    );
    const failed = Math.max(
      0,
      Number(
        rawSummary.failed !== undefined
          ? rawSummary.failed
          : rawSummary.failures && rawSummary.failures.total !== undefined
          ? rawSummary.failures.total
          : skipped.failedFetch
      ) || 0
    );
    const selected = Math.max(
      0,
      Number(
        rawSummary.selected !== undefined
          ? rawSummary.selected
          : staticData.filesSelected || analyzed + failed
      ) || 0
    );
    const discovered = Math.max(
      0,
      Number(
        rawSummary.discovered !== undefined
          ? rawSummary.discovered
          : staticData.discoveredCount !== undefined
          ? staticData.discoveredCount
          : selected + selectionTotal
      ) || 0
    );
    const supported = Math.max(
      0,
      Number(
        rawSummary.supported !== undefined
          ? rawSummary.supported
          : staticData.totalSourceFiles
      ) || 0
    );
    const skippedTotal = Math.max(0, selectionTotal + analysisTotal);
    const coveragePercent = selected > 0
      ? Math.round((analyzed / selected) * 1000) / 10
      : 0;
    const discoveredCoveragePercent = discovered > 0
      ? Math.round((analyzed / discovered) * 1000) / 10
      : 0;

    const failuresRaw = rawSummary.failures && typeof rawSummary.failures === "object"
      ? rawSummary.failures
      : {};
    const rateLimited = Math.max(0, Number(failuresRaw.rateLimited !== undefined ? failuresRaw.rateLimited : skipped.rateLimited) || 0);
    const unavailable = Math.max(0, Number(failuresRaw.unavailable !== undefined ? failuresRaw.unavailable : skipped.unavailable) || 0);
    const other = Math.max(
      0,
      Number(failuresRaw.other !== undefined ? failuresRaw.other : Math.max(0, failed - Math.min(failed, rateLimited) - Math.min(failed - Math.min(failed, rateLimited), unavailable))) || 0
    );

    const reasons = Array.isArray(rawSummary.reasons)
      ? rawSummary.reasons
          .filter((item) => item && typeof item === "object")
          .map((item) => ({
            source: item.source === "analysis" ? "analysis" : "selection",
            key: typeof item.key === "string" ? item.key : "",
            label: typeof item.label === "string" ? item.label : "",
            count: Math.max(0, Number(item.count) || 0),
            samples: Array.isArray(item.samples)
              ? item.samples.filter((value) => typeof value === "string").slice(0, 200)
              : [],
          }))
          .filter((item) => item.count > 0)
      : [];

    const failureReasons = Array.isArray(rawSummary.failureReasons)
      ? rawSummary.failureReasons
          .filter((item) => item && typeof item === "object")
          .map((item) => ({
            key: typeof item.key === "string" ? item.key : "",
            label: typeof item.label === "string" ? item.label : "",
            count: Math.max(0, Number(item.count) || 0),
          }))
          .filter((item) => item.count > 0)
      : [];

    const failedSamples = Array.isArray(rawSummary.failedSamples)
      ? rawSummary.failedSamples
          .filter((item) => item && typeof item === "object" && typeof item.path === "string")
          .map((item) => ({
            path: item.path,
            status: Number.isFinite(Number(item.status)) ? Number(item.status) : null,
            reason: typeof item.reason === "string" ? item.reason : "",
            message: typeof item.message === "string" ? item.message : "",
          }))
          .slice(0, 200)
      : [];

    const treeRaw = rawSummary.tree && typeof rawSummary.tree === "object" ? rawSummary.tree : {};
    return Object.assign({}, base, {
      available: Boolean(treeAvailable),
      discovered,
      supported,
      selected,
      analyzed,
      skipped: skippedTotal,
      failed,
      coveragePercent,
      discoveredCoveragePercent,
      selectionSkipped,
      selectionSkippedTotal: selectionTotal,
      analysisSkipped,
      analysisSkippedTotal: analysisTotal,
      failures: {
        total: failed,
        rateLimited,
        unavailable,
        other,
      },
      reasons,
      failureReasons,
      failedSamples,
      coverageFormula:
        typeof rawSummary.coverageFormula === "string" && rawSummary.coverageFormula
          ? rawSummary.coverageFormula
          : base.coverageFormula,
      coverageNote:
        typeof rawSummary.coverageNote === "string" && rawSummary.coverageNote
          ? rawSummary.coverageNote
          : base.coverageNote,
      scanMode:
        typeof rawSummary.scanMode === "string" && rawSummary.scanMode
          ? rawSummary.scanMode
          : base.scanMode,
      scanModeLabel:
        typeof rawSummary.scanModeLabel === "string" && rawSummary.scanModeLabel
          ? rawSummary.scanModeLabel
          : base.scanModeLabel,
      selectedPriorityCounts:
        rawSummary.selectedPriorityCounts && typeof rawSummary.selectedPriorityCounts === "object"
          ? rawSummary.selectedPriorityCounts
          : {},
      durationMs: Math.max(0, Number(rawSummary.durationMs) || 0),
      retryCount: Math.max(0, Number(rawSummary.retryCount) || 0),
      limits: {
        maxFiles: Number(rawSummary.limits && rawSummary.limits.maxFiles) || limits.maxFiles,
        maxFileBytes: Number(rawSummary.limits && rawSummary.limits.maxFileBytes) || limits.maxFileBytes,
        maxTotalChars: Number(rawSummary.limits && rawSummary.limits.maxTotalChars) || limits.maxTotalChars,
        maxFindings: Number(rawSummary.limits && rawSummary.limits.maxFindings) || limits.maxFindings,
        maxFindingsPerRule: Number(rawSummary.limits && rawSummary.limits.maxFindingsPerRule) || limits.maxFindingsPerRule,
      },
      tree: {
        truncated: treeRaw.truncated !== undefined ? Boolean(treeRaw.truncated) : Boolean(treeTruncated),
        requests: Math.max(0, Number(treeRaw.requests) || 0),
        errors: Math.max(0, Number(treeRaw.errors) || 0),
        rateLimited: Boolean(treeRaw.rateLimited),
        entryLimitReached: Boolean(treeRaw.entryLimitReached),
        mode: typeof treeRaw.mode === "string" ? treeRaw.mode : "",
        entries: Math.max(0, Number(treeRaw.entries) || 0),
      },
    });
  }

  function normalizeStaticAnalysis(raw, treeAvailable, config, treeInfo) {
    const limits = reportLimitsFromConfig(config);
    if (!raw || typeof raw !== "object") {
      return buildEmptyStaticAnalysis(treeAvailable, true, config);
    }

    const base = buildEmptyStaticAnalysis(treeAvailable, Boolean(raw.collectionFailed), config);
    const utils = window.RepoCodeUtils || null;
    const normalize = utils && typeof utils.normalizeFinding === "function"
      ? utils.normalizeFinding
      : (finding) => finding;
    const dedupe = utils && typeof utils.dedupeFindings === "function"
      ? utils.dedupeFindings
      : (list) => list;
    const rawFindings = Array.isArray(raw.findings)
      ? raw.findings.filter((finding) => finding && typeof finding === "object")
      : [];
    const findings = dedupe(
      rawFindings.map((finding) => normalize(finding, {
        category: finding.category || "correctness",
        detectionMethod:
          finding.detectionMethod ||
          "Built-in static check over fetched source text (browser-side rule-based parser)",
      }))
    );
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
    const severityCounts = utils && typeof utils.countBySeverityLevels === "function"
      ? utils.countBySeverityLevels(findings)
      : { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0, total: findings.length };
    const skipped = Object.assign({}, base.skipped, raw.skipped || {});

    const normalized = Object.assign(base, raw, {
      available: Boolean(raw.available),
      treeAvailable: raw.treeAvailable !== false && Boolean(treeAvailable),
      findings,
      counts,
      severityCounts,
      categories: raw.categories && typeof raw.categories === "object" ? raw.categories : {},
      classificationCounts: Object.assign(
        {},
        base.classificationCounts,
        raw.classificationCounts && typeof raw.classificationCounts === "object"
          ? raw.classificationCounts
          : {}
      ),
      toolsExecuted: Array.isArray(raw.toolsExecuted) ? raw.toolsExecuted : [],
      coverageByLanguage: Array.isArray(raw.coverageByLanguage) ? raw.coverageByLanguage : [],
      unsupportedExtensions: Array.isArray(raw.unsupportedExtensions) ? raw.unsupportedExtensions : [],
      unsupportedFileCount: Number(raw.unsupportedFileCount) || 0,
      perFile: raw.perFile && typeof raw.perFile === "object" ? raw.perFile : {},
      analyzedFiles: Array.isArray(raw.analyzedFiles) ? raw.analyzedFiles : [],
      scannedFiles: Array.isArray(raw.scannedFiles) ? raw.scannedFiles : [],
      languages: Array.isArray(raw.languages) ? raw.languages : [],
      skipped,
      filesAnalyzed: Number(raw.filesAnalyzed) || 0,
      filesSelected: Number(raw.filesSelected) || 0,
      totalSourceFiles: Number(raw.totalSourceFiles) || 0,
      discoveredCount: Number(raw.discoveredCount) || 0,
      fileLimit: limits.maxFiles,
      fileBytesLimit: limits.maxFileBytes,
      totalChars: Number(raw.totalChars) || 0,
      charsLimit: limits.maxTotalChars,
      analyzerErrors: Number(raw.analyzerErrors) || 0,
      totalBeforeCaps: Number(raw.totalBeforeCaps) || findings.length,
    });

    normalized.scanSummary = normalizeScanSummary(
      raw.scanSummary,
      normalized,
      treeAvailable,
      limits,
      Boolean(treeInfo && treeInfo.truncated)
    );
    normalized.limits = normalized.scanSummary.limits;
    return normalized;
  }

  function describeSkipCounts(skipped) {
    const data = skipped || {};
    const parts = [];
    if (data.excluded > 0) parts.push(`${data.excluded} in excluded folders`);
    if (data.minified > 0) parts.push(`${data.minified} minified or generated`);
    if (data.oversize > 0) parts.push(`${data.oversize} over the size limit`);
    if (data.binary > 0) parts.push(`${data.binary} binary`);
    if (data.empty > 0) parts.push(`${data.empty} empty`);
    if (data.unsupported > 0) parts.push(`${data.unsupported} unsupported language`);
    if (data.nonSource > 0) parts.push(`${data.nonSource} non-source`);
    if (data.fileLimit > 0) parts.push(`${data.fileLimit} over the file-count limit`);
    if (data.charLimit > 0) parts.push(`${data.charLimit} over the character limit`);
    else if (data.totalLimit > 0 && !data.fileLimit) parts.push(`${data.totalLimit} over the total limit`);
    if (data.unverified > 0) parts.push(`${data.unverified} not found in the repository tree`);
    return parts.join(", ");
  }

function classifyReportFinding(finding) {
    if (!finding || finding.classification) return finding;
    const category = String(finding.category || "").toLowerCase();
    if (category === "docs" || category === "license" || category === "documentation") {
      finding.classification = "documentation";
    } else if (category === "security") {
      finding.classification = "security-concern";
    } else if (category === "code" && finding.tone === "warn") {
      finding.classification = "potential-bug";
    } else {
      finding.classification = "code-quality";
    }
    finding.classificationLabel =
      (window.RepoCodeUtils && typeof window.RepoCodeUtils.classificationLabel === "function"
        ? window.RepoCodeUtils.classificationLabel(finding.classification)
        : finding.classification);
    finding.detectionMethod =
      finding.detectionMethod || "Rule-based check over GitHub API data and fetched text";
    return finding;
  }

  function buildFindings(input) {
    const {
      readme,
      licenseName,
      issues,
      gfiCount,
      helpCount,
      todo,
      treeAvailable,
      staticAnalysis,
    } = input;
    const findings = [];

    if (!readme.present) {
      findings.push({
        category: "docs",
        tone: "warn",
        title: "No README file was found",
        detail:
          "GitHub's README endpoint returned no README, so the repository has no in-repo page explaining what it is, how to install it and how to use it.",
      });
    } else if (readme.unreadable) {
      findings.push({
        category: "docs",
        tone: "info",
        title: "README content could not be read here",
        detail: `A README exists (${readme.path}), but its text was empty or too large for this analysis. Open it on GitHub to read it.`,
      });
    } else {
      if (readme.tooShort) {
        findings.push({
          category: "docs",
          tone: "warn",
          title: `README is very short (about ${readme.wordCount} words)`,
          detail:
            "A short README can still be useful, but it may leave installation, usage and contribution steps unclear.",
        });
      }

      readme.missing.forEach((section) => {
        let detail = "";

        if (section.key === "description") {
          detail = "No matching heading or introductory paragraph was found in the README.";
        } else if (section.key === "installation") {
          detail = "No installation/setup heading or common install command was found in the README.";
        } else if (section.key === "usage") {
          detail = "No usage/examples heading or command example was found in the README.";
        } else if (section.key === "contributing") {
          detail = "No contributing section was found in the README and no CONTRIBUTING file was detected in the repository.";
        } else if (section.key === "license") {
          detail = "No license section was found in the README and no license metadata was detected.";
        } else {
          detail = "No clear section for this topic was found in the README.";
        }

        findings.push({
          category: "docs",
          tone: "warn",
          title: `README has no clear ${section.label} section`,
          detail,
        });
      });
    }

    if (!licenseName && !(readme && readme.hasLicense)) {
      findings.push({
        category: "license",
        tone: "warn",
        title: "No license was detected",
        detail:
          "GitHub's repository data has no license field and no LICENSE file was detected. Without a license, others do not clearly have permission to reuse or share the code.",
      });
    }

    if (issues.disabled) {
      findings.push({
        category: "issues",
        tone: "info",
        title: "Issues are disabled for this repository",
        detail:
          "GitHub returned HTTP 410 when asked for issues, which means the issues feature is turned off for this repository.",
      });
    } else if (issues.failed) {
      findings.push({
        category: "issues",
        tone: "info",
        title: "Open issues could not be loaded",
        detail:
          issues.errorMessage ||
          "The issues request did not succeed, so open work could not be checked. Issues may still exist.",
      });
    } else if (issues.all.length === 0) {
      findings.push({
        category: "issues",
        tone: "good",
        title: "No open issues were returned",
        detail: `The open-issues request returned no issues. GitHub's repository count is ${issues.totalOpenCount} open item(s), which can include pull requests.`,
      });
    } else {
      findings.push({
        category: "issues",
        tone: "info",
        title: `${issues.all.length} open issue(s) in the fetched sample`,
        detail: `GitHub reports ${issues.totalOpenCount} open item(s) for the repository (this count can include pull requests). The issues API returned ${issues.all.length} actual issue(s) in the fetched sample.`,
      });
    }

    if (gfiCount > 0) {
      findings.push({
        category: "contribution",
        tone: "good",
        title: `${gfiCount} open issue(s) labelled \u201cgood first issue\u201d`,
        detail:
          "Maintainers use this label to mark tasks they consider suitable for newer contributors. Open Contribution Opportunities to read them.",
      });
    }

    if (helpCount > 0) {
      findings.push({
        category: "contribution",
        tone: "good",
        title: `${helpCount} open issue(s) labelled \u201chelp wanted\u201d`,
        detail:
          "Maintainers added this label to signal that they welcome help on these issues.",
      });
    }

    if (treeAvailable) {
      if (todo.markers.length > 0) {
        findings.push({
          category: "code",
          tone: "warn",
          title: `${todo.markers.length} TODO/FIXME marker(s) found in scanned source files`,
          detail: `Found in ${todo.scannedCount} scanned source file(s). These markers are text left in the code: they can point to unfinished work, but they are not confirmed bugs.`,
        });
      } else {
        findings.push({
          category: "code",
          tone: "good",
          title: "No TODO/FIXME markers found in the scanned files",
          detail: `Scanned ${todo.scannedCount} of ${todo.totalSourceFiles} source file(s) (scan limit ${todo.limit}) and found no TODO or FIXME text. This does not prove the codebase has no unfinished work.`,
        });
      }
    }

    if (treeAvailable && staticAnalysis) {
      const counts = staticAnalysis.counts;
      const analyzedCount = staticAnalysis.filesAnalyzed;

      const scanSummary = staticAnalysis.scanSummary || {};
      const selectedCount =
        scanSummary.selected || staticAnalysis.filesSelected || staticAnalysis.totalSourceFiles || analyzedCount;
      const coverageText =
        typeof scanSummary.coveragePercent === "number"
          ? ` (${scanSummary.coveragePercent}% of selected supported source files)`
          : "";
      const scanDetail =
        scanSummary.available !== false
          ? ` Scan summary: ${scanSummary.discovered || 0} file(s) discovered, ${scanSummary.supported || 0} supported, ${scanSummary.selected || selectedCount} selected, ${scanSummary.analyzed || analyzedCount} analyzed, ${scanSummary.skipped || 0} skipped and ${scanSummary.failed || 0} failed to download.`
          : "";

      if (counts.total > 0) {
        findings.push({
          category: "code",
          tone: counts.error > 0 || counts.warning > 0 ? "warn" : "info",
          title: `${counts.total} code-level finding(s) across ${analyzedCount} analyzed source file(s)`,
          detail: `${counts.error} error(s), ${counts.warning} warning(s) and ${counts.info} info item(s) were reported by the built-in static checks in ${analyzedCount} of ${selectedCount} selected supported source file(s)${coverageText}.${scanDetail} Each finding below includes the file name, line number, explanation and source-line evidence. These are rule-based checks over the selected sample, not a full compiler or security audit.`,
        });
      } else if (analyzedCount > 0) {
        findings.push({
          category: "code",
          tone: "good",
          title: "No problems found by the built-in static checks",
          detail: `Checked ${analyzedCount} of ${selectedCount} selected supported source file(s)${coverageText} and found no issues with the built-in rules.${scanDetail} Passing these checks does not prove the code is free of defects.`,
        });
      } else if (staticAnalysis.collectionFailed) {
        findings.push({
          category: "code",
          tone: "info",
          title: "Code-level static analysis was skipped",
          detail:
            "No source files could be selected for static checks in this run. Other README, issue and configuration checks are still shown.",
        });
      } else if (staticAnalysis.totalSourceFiles === 0) {
        findings.push({
          category: "code",
          tone: "info",
          title: "No supported source files were found for code-level checks",
          detail:
            "The built-in static checks look at .py, .js, .ts, .java, .c, .cpp, .html, .htm, .css, .php, .go and .rb files. None were found in the repository file tree.",
        });
      }
    }

    return findings;
  }

  function buildHealth(input) {
    const {
      readme,
      config,
      findings,
      concerns,
      issues,
      gfi,
      help,
      todo,
      tree,
      treeStructure,
      treeAvailable,
      treeTruncated,
      languageList,
      repo,
      licenseName,
      suggestions,
      staticAnalysis,
    } = input;

    /* Documentation */
    let docTone = "good";
    let docStatus = "Looks good";
    let docSummary = "The README covers the key sections and license information is present.";

    if (!readme.present) {
      docTone = "warn";
      docStatus = "Needs attention";
      docSummary = "No README was found by the GitHub API.";
    } else if (readme.unreadable) {
      docTone = "muted";
      docStatus = "Limited data";
      docSummary = "A README exists, but its text could not be read for analysis.";
    } else if (readme.missing.length > 0 || !readme.hasLicense) {
      docTone = "warn";
      docStatus = "Could be improved";
      const missingCount = readme.missing.length + (readme.hasLicense ? 0 : 1);
      docSummary = `The README is present, with ${missingCount} documentation gap(s) detected.`;
    }

    const docPoints = [];
    docPoints.push(
      readme.present
        ? `README: ${readme.path} found${readme.unreadable ? "" : ` (about ${readme.wordCount} words, ${readme.headingCount} headings)`}`
        : "README: not found (the README endpoint returned no file)"
    );

    if (readme.present && !readme.unreadable) {
      const foundLabels = readme.sections.filter((s) => s.found).map((s) => s.label);
      const missingLabels = readme.missing.map((s) => s.label);
      docPoints.push(
        foundLabels.length > 0 ? `README topics found: ${foundLabels.join(", ")}` : "No matching README topics were found"
      );
      if (missingLabels.length > 0) {
        docPoints.push(`README topics not found: ${missingLabels.join(", ")}`);
      }
    }

    docPoints.push(
      licenseName
        ? `License: ${licenseName}`
        : readme.hasLicenseFile
        ? "License: LICENSE file found in the repository"
        : "License: not detected in GitHub repository data or the file tree"
    );

    const extraDocs = [
      readme.hasContributingFile ? "CONTRIBUTING file" : "",
      config.docsDir ? "docs folder" : "",
      treeAvailable && tree.entries.some((e) => /^code_of_conduct/i.test(e.path.split("/").pop() || ""))
        ? "CODE_OF_CONDUCT file"
        : "",
      treeAvailable && tree.entries.some((e) => /^security(\.[a-z0-9]+)?$/i.test(e.path.split("/").pop() || ""))
        ? "SECURITY policy"
        : "",
    ].filter(Boolean);

    if (extraDocs.length > 0) {
      docPoints.push(`Other documentation found: ${extraDocs.join(", ")}`);
    }

    /* Issues */
    let issueTone = "neutral";
    let issueStatus = "Open issues found";
    let issueSummary = `${issues.all.length} open issue(s) were returned in the fetched sample.`;
    const issuePoints = [];

    if (issues.failed) {
      issueTone = "muted";
      issueStatus = "Limited data";
      issueSummary = "Open issues could not be loaded from GitHub.";
      issuePoints.push(issues.errorMessage || "The issues request did not succeed.");
      issuePoints.push(
        `GitHub repository count: ${issues.totalOpenCount} open item(s) (includes pull requests)`
      );
    } else if (issues.disabled) {
      issueTone = "muted";
      issueStatus = "Issues disabled";
      issueSummary = "Issues are turned off for this repository.";
      issuePoints.push("GitHub returned HTTP 410 for the issues request.");
      issuePoints.push(
        `GitHub repository count: ${issues.totalOpenCount} open item(s) (includes pull requests)`
      );
    } else if (issues.all.length === 0) {
      issueTone = "good";
      issueStatus = "No open issues returned";
      issueSummary = "The open-issues request returned no issues for this repository.";
      issuePoints.push(
        `GitHub repository count: ${issues.totalOpenCount} open item(s) (includes pull requests)`
      );
      issuePoints.push("Good first issue labels in sample: 0");
      issuePoints.push("Help wanted labels in sample: 0");
    } else {
      issuePoints.push(
        `Sample: ${issues.all.length} actual issue(s) fetched (pull requests excluded). GitHub's open_issues_count is ${issues.totalOpenCount} and includes pull requests.`
      );
      issuePoints.push(`Good first issue labels: ${gfi.length}`);
      issuePoints.push(`Help wanted labels: ${help.length}`);
      if (issues.labelQueriesPartial) {
        issuePoints.push(
          "Label-specific requests were incomplete, so contributor-label counts may be lower than the real total."
        );
      }
    }

    /* Contribution opportunities */
    const labelledCount = gfi.length + help.length;
    let contribTone = "neutral";
    let contribStatus = "No labelled issues found";
    let contribSummary = "No contributor-friendly issues were returned in the fetched sample.";

    if (issues.failed) {
      contribTone = "muted";
      contribStatus = "Limited data";
      contribSummary = "Contributor-friendly issues could not be checked because the issues request failed.";
    } else if (gfi.length > 0 || help.length > 0) {
      contribTone = "good";
      contribStatus = "Opportunities found";
      contribSummary = `${gfi.length} good first issue and ${help.length} help wanted issue(s) were found in the fetched sample.`;
    } else if (issues.all.length > 0) {
      contribTone = "neutral";
      contribStatus = "Open issues to explore";
      contribSummary = "No labelled newcomer issues were found in the sample, but other open issues are available.";
    }

    const contribPoints = [];
    if (gfi.length > 0) {
      contribPoints.push(
        `Good first issue: ${gfi.slice(0, 4).map((issue) => `#${issue.number}`).join(", ")}${gfi.length > 4 ? ", ..." : ""}`
      );
    }
    if (help.length > 0) {
      contribPoints.push(
        `Help wanted: ${help.slice(0, 4).map((issue) => `#${issue.number}`).join(", ")}${help.length > 4 ? ", ..." : ""}`
      );
    }
    if (!issues.failed && !issues.disabled) {
      contribPoints.push(
        issues.all.length > 0
          ? `${issues.all.length} open issue(s) in the sample can be selected in the Contribution Assistant`
          : "No open issues were returned in the fetched sample"
      );
    }
    contribPoints.push(
      treeAvailable
        ? `TODO/FIXME markers: ${todo.markers.length} found across ${todo.scannedCount} scanned source file(s)`
        : "TODO/FIXME scan skipped because the file tree was not available"
    );
    contribPoints.push(
      treeAvailable && staticAnalysis
        ? `Code-level findings: ${staticAnalysis.findings.length} in ${staticAnalysis.filesAnalyzed} analyzed source file(s)`
        : "Code-level static analysis skipped because the file tree was not available"
    );
    if (issues.labelQueriesPartial) {
      contribPoints.push("Some label-specific issue requests failed, so counts may be incomplete.");
    }

    /* Project structure */
    let structureTone = "good";
    let structureStatus = "Mapped";
    let structureSummary = `${treeStructure.totalFiles} file(s) and ${treeStructure.totalDirs} folder(s) are listed in GitHub's file tree.`;
    const structurePoints = [];

    if (!treeAvailable) {
      structureTone = "muted";
      structureStatus = "Limited data";
      structureSummary = "The file tree could not be loaded, so structure checks were skipped.";
      structurePoints.push(
        languageList.length > 0
          ? `Languages from GitHub: ${languageList.map((l) => `${l.name}${l.estimated ? "" : ` ${l.percent}%`}`).join(", ")}`
          : "Languages: not available"
      );
      structurePoints.push("Dependency, test and CI checks were skipped because no file tree was loaded.");
    } else {
      if (treeTruncated) {
        structureTone = "neutral";
        structureStatus = "Partially mapped";
        structureSummary = "GitHub marked the file tree as truncated because the repository is very large.";
      }

      if (staticAnalysis) {
        const counts = staticAnalysis.counts;
        if (staticAnalysis.collectionFailed) {
          structureTone = "muted";
          structureStatus = "Limited data";
          structureSummary = "Code-level static analysis was skipped because the source sample could not be collected.";
        } else if (counts.error > 0) {
          structureTone = "warn";
          structureStatus = "Code errors found";
          structureSummary = `${treeStructure.totalFiles} file(s) and ${treeStructure.totalDirs} folder(s) are listed in GitHub's file tree. Built-in static checks reported ${counts.error} error(s) and ${counts.warning} warning(s) in ${staticAnalysis.filesAnalyzed} analyzed source file(s).`;
        } else if (counts.warning > 0) {
          structureTone = "warn";
          structureStatus = "Code findings to review";
          structureSummary = `${treeStructure.totalFiles} file(s) and ${treeStructure.totalDirs} folder(s) are listed in GitHub's file tree. Built-in static checks reported ${counts.warning} warning(s) in ${staticAnalysis.filesAnalyzed} analyzed source file(s).`;
        } else if (staticAnalysis.filesAnalyzed > 0) {
          structureSummary = `${treeStructure.totalFiles} file(s) and ${treeStructure.totalDirs} folder(s) are listed in GitHub's file tree. Built-in static checks reported no issues in ${staticAnalysis.filesAnalyzed} analyzed source file(s).`;
        } else if (staticAnalysis.totalSourceFiles === 0) {
          structureTone = "neutral";
          structureStatus = "No source sample";
          structureSummary = `${treeStructure.totalFiles} file(s) and ${treeStructure.totalDirs} folder(s) are listed in GitHub's file tree. No supported source files were found for code-level checks.`;
        }
      }

      structurePoints.push(
        languageList.length > 0
          ? `Language breakdown: ${languageList.slice(0, 4).map((l) => `${l.name}${l.estimated ? "" : ` ${l.percent}%`}`).join(", ")}`
          : "Language breakdown: not available from GitHub"
      );
      if (staticAnalysis) {
        const counts = staticAnalysis.counts;
        const summary = staticAnalysis.scanSummary || null;
        const sf = summary && summary.limits ? summary.limits : {
          maxFiles: staticAnalysis.fileLimit,
          maxFileBytes: staticAnalysis.fileBytesLimit || 200000,
          maxTotalChars: staticAnalysis.charsLimit,
        };
        if (staticAnalysis.collectionFailed) {
          structurePoints.push("Code-level static analysis: skipped because the file tree was not loaded or files could not be collected");
        } else if (staticAnalysis.filesAnalyzed > 0) {
          const selectedCount = summary && summary.selected
            ? summary.selected
            : staticAnalysis.filesSelected || staticAnalysis.totalSourceFiles || staticAnalysis.filesAnalyzed;
          const coveragePercent = summary
            ? summary.coveragePercent
            : Math.round((staticAnalysis.filesAnalyzed / Math.max(1, selectedCount)) * 1000) / 10;
          structurePoints.push(
            `Code-level static analysis: ${staticAnalysis.filesAnalyzed} of ${selectedCount} selected supported source file(s) analyzed (${coveragePercent}% coverage; ${staticAnalysis.totalSourceFiles || selectedCount} supported in tree; limits: ${sf.maxFiles} files, ${Math.round((sf.maxFileBytes || 0) / 1000)} KB/file, ${Math.round((sf.maxTotalChars || 0) / 1000)}K characters per run)`
          );
          structurePoints.push(
            `Code-level findings: ${counts.error} error(s), ${counts.warning} warning(s), ${counts.info} info item(s)${staticAnalysis.truncated ? " (list capped)" : ""}`
          );
          if (summary) {
            structurePoints.push(
              `Repository scan summary: ${summary.discovered} file(s) discovered, ${summary.supported} supported source file(s), ${summary.selected} selected for checks, ${summary.analyzed} analyzed, ${summary.skipped} skipped, ${summary.failed} failed to download (${summary.coveragePercent}% of selected supported source files analyzed).`
            );
          }
          const skipText = describeSkipCounts(staticAnalysis.skipped);
          if (skipText) {
            structurePoints.push(`Code scan skipped or failed files: ${skipText}`);
          }
          if (staticAnalysis.rateLimited) {
            structurePoints.push(
              "Some selected source files were not downloaded because GitHub's raw content host returned a rate limit or access error."
            );
          }
          if (summary && summary.tree && (summary.tree.truncated || summary.tree.errors > 0 || summary.tree.rateLimited || summary.tree.entryLimitReached)) {
            structurePoints.push(
              `File tree discovery note: ${summary.tree.mode || "recursive tree"}; ${summary.tree.requests} request(s), ${summary.tree.errors} error(s)${summary.tree.truncated ? ", truncated" : ""}${summary.tree.entryLimitReached ? ", entry limit reached" : ""}${summary.tree.rateLimited ? ", rate limit hit during directory walk" : ""}.`
            );
          }
        } else if (staticAnalysis.totalSourceFiles === 0) {
          structurePoints.push(
            "Code-level static analysis: no supported source files (.py, .js, .ts, .jsx, .tsx, .java, .c, .cpp, .html, .htm, .css, .php, .go, .rb) were found"
          );
        } else {
          structurePoints.push(
            `Code-level static analysis: no supported source files were analyzed (limits: ${sf.maxFiles} files, ${Math.round((sf.maxFileBytes || 0) / 1000)} KB/file, ${Math.round((sf.maxTotalChars || 0) / 1000)}K characters per run)`
          );
        }
      }
      structurePoints.push(
        config.manifests.length > 0
          ? `Dependency manifests: ${config.manifests.slice(0, 5).join(", ")}${config.manifests.length > 5 ? ", ..." : ""}`
          : "Dependency manifests: none of the common manifest names were found"
      );
      structurePoints.push(
        config.lockfiles.length > 0
          ? `Lockfiles: ${config.lockfiles.slice(0, 4).join(", ")}`
          : "Lockfiles: none detected"
      );
      structurePoints.push(
        config.tests.count > 0
          ? `Test files: ${config.tests.count} detected (for example ${config.tests.sample.slice(0, 2).join(", ")})`
          : "Test files: no common test folders or test file names detected"
      );
      structurePoints.push(
        config.ciWorkflows.length > 0
          ? `CI workflows: ${config.ciWorkflows.slice(0, 3).join(", ")}`
          : "CI workflows: no files found under .github/workflows/"
      );
      structurePoints.push(
        config.gitignore ? `.gitignore: found (${config.gitignore})` : ".gitignore: not found at the repository root"
      );
      if (config.envFiles.length > 0) {
        structurePoints.push(`Environment files tracked: ${config.envFiles.slice(0, 3).join(", ")}`);
      }
      if (config.dependencyReview) {
        const dep = config.dependencyReview;
        structurePoints.push(
          `Dependency review: ${dep.manifests.length} manifest(s) parsed across ${dep.ecosystems.length} ecosystem(s); ${dep.missingDependencies.length} possible undeclared import(s), ${dep.suspiciousConfig.length} suspicious configuration pattern(s)${dep.missingEnvExample ? ", no .env.example found" : ""}. Outdated versions were not checked against a registry.`
        );
      }
      if (treeTruncated) {
        structurePoints.push("Tree note: GitHub truncated the recursive tree, so checks cover only returned entries.");
      }
      if (treeStructure.limited) {
        structurePoints.push(
          `Explorer cap: ${treeStructure.shownNodes} of ${treeStructure.entryCount} entries are shown in the explorer.`
        );
      }
    }

    /* Potential improvement areas */
    const improvementPoints = suggestions.slice(0, 8);
    const improvementTone = improvementPoints.length > 0 ? "info" : "good";
    const improvementStatus = improvementPoints.length > 0 ? "Suggestions ready" : "Nothing obvious";
    const improvementSummary =
      improvementPoints.length > 0
        ? `${improvementPoints.length} possible improvement area(s) are listed below.`
        : "The checks did not flag any obvious improvement areas, though manual review can still find things to improve.";

    return {
      docs: {
        status: docStatus,
        tone: docTone,
        summary: docSummary,
        points: docPoints,
      },
      issues: {
        status: issueStatus,
        tone: issueTone,
        summary: issueSummary,
        points: issuePoints,
      },
      contributions: {
        status: contribStatus,
        tone: contribTone,
        summary: contribSummary,
        points: contribPoints,
      },
      structure: {
        status: structureStatus,
        tone: structureTone,
        summary: structureSummary,
        points: structurePoints,
      },
      improvements: {
        status: improvementStatus,
        tone: improvementTone,
        summary: improvementSummary,
        points: improvementPoints,
      },
    };
  }

  function buildStarterTasks(input) {
    const { readme, licenseName, markers, issues, concerns, codeFindings } = input;
    const tasks = [];

    if (!readme.present) {
      tasks.push({
        title: "Write a short README",
        detail: "Explain what the project is, how to install it and how to use it.",
        tab: "codebase",
      });
    } else if (!readme.unreadable) {
      readme.missing.slice(0, 3).forEach((section) => {
        tasks.push({
          title: `Add a clear ${section.label} section to the README`,
          detail: `The README (${readme.path}) does not currently contain an obvious ${section.label} section.`,
          tab: "codebase",
        });
      });
    }

    if (!licenseName && !(readme && readme.hasLicense)) {
      tasks.push({
        title: "Ask the maintainers about adding a license",
        detail: "A LICENSE file makes reuse terms clear. Check with maintainers before choosing one.",
        tab: "health",
      });
    }

    (Array.isArray(codeFindings) ? codeFindings : [])
      .filter((finding) => finding.severity === "error" || finding.severity === "warning")
      .slice(0, 2)
      .forEach((finding) => {
        const location = finding.line
          ? `${finding.path}:${finding.line}${finding.column ? `:${finding.column}` : ""}`
          : finding.path;
        tasks.push({
          title: `Review ${finding.severity} finding at ${location}: ${finding.title}`,
          detail: finding.message,
          path: finding.path,
          line: finding.line,
          tab: "issues",
        });
      });

    markers.slice(0, 3).forEach((marker) => {
      tasks.push({
        title: `Investigate ${marker.marker} marker in ${marker.path}:${marker.line}`,
        detail: marker.text,
        path: marker.path,
        line: marker.line,
        tab: "issues",
      });
    });

    mergeIssues([issues.goodFirst, issues.helpWanted]).slice(0, 2).forEach((issue) => {
      tasks.push({
        title: `Read contributor-friendly issue #${issue.number}`,
        detail: issue.title,
        issueNumber: issue.number,
        tab: "contributions",
      });
    });

    concerns.slice(0, 2).forEach((concern) => {
      tasks.push({
        title: `Check: ${concern.title}`,
        detail: concern.detail,
        tab: "health",
      });
    });

    return tasks.slice(0, 6);
  }

  function emptyArchitecture() {
    return {
      available: false,
      summary: "Architecture mapping was not available for this run.",
      summaryParagraphs: [],
      analyzedSourceFiles: 0,
      scannedChars: 0,
      entryPoints: [],
      localDependencies: [],
      importedBy: {},
      missingReferences: [],
      externalDependencies: [],
      externalDependencyCount: 0,
      routes: [],
      routeCount: 0,
      modules: [],
      configFiles: [],
      limitations:
        "Architecture mapping is a conservative static reading of fetched file names and import statements only.",
    };
  }

  function uniqueStringList(list) {
    return uniqueStrings((Array.isArray(list) ? list : []).filter((item) => typeof item === "string" && item.trim()));
  }

  function buildContributionFinder(input) {
    const {
      issues,
      readme,
      config,
      todo,
      staticAnalysis,
      architecture,
      dependencyReview,
      treeAvailable,
    } = input || {};

    const codeFindings = Array.isArray(staticAnalysis && staticAnalysis.findings)
      ? staticAnalysis.findings
      : [];
    const languageLabel = (finding) => {
      if (window.RepoCodeUtils && typeof window.RepoCodeUtils.languageLabel === "function") {
        return window.RepoCodeUtils.languageLabel(finding.language);
      }
      return finding.language || "the project language";
    };

    const githubIssueItems = (issues && Array.isArray(issues.all) ? issues.all : []).map((issue) => {
      const labels = Array.isArray(issue.labels)
        ? issue.labels.map((label) => (label && label.name ? label.name : "")).filter(Boolean)
        : [];
      const goodFirst = hasLabel(issue, "good first issue");
      const helpWanted = hasLabel(issue, "help wanted");
      return {
        source: "github",
        number: issue.number,
        title: issue.title,
        url: issue.htmlUrl || "",
        state: issue.state || "open",
        author: issue.author || "",
        labels,
        goodFirstIssue: goodFirst,
        helpWanted,
        beginnerFriendly: goodFirst,
        beginnerEvidence: goodFirst
          ? "The existing GitHub issue carries the real \u201cgood first issue\u201d label."
          : "No \u201cgood first issue\u201d label was present on this issue; it is not marked beginner-friendly by this tool.",
      };
    });

    const githubIssues = {
      source: "github",
      available: Boolean(issues) && !issues.failed && !issues.disabled,
      failed: Boolean(issues && issues.failed),
      disabled: Boolean(issues && issues.disabled),
      sampleCount: githubIssueItems.length,
      goodFirstIssueCount: githubIssueItems.filter((item) => item.goodFirstIssue).length,
      helpWantedCount: githubIssueItems.filter((item) => item.helpWanted).length,
      beginnerFriendlyIssues: githubIssueItems.filter((item) => item.beginnerFriendly),
      items: githubIssueItems,
      note:
        "These items are real open issues returned by the GitHub API. Labels are shown exactly as GitHub provides them; this tool never creates issues or invents beginner labels.",
    };

    const inferred = [];

    function addInferred(spec) {
      if (!spec || !spec.title) return;
      inferred.push(Object.assign({
        source: "inferred",
        kind: "improvement",
        category: "documentation",
        title: "",
        detail: "",
        evidence: "",
        path: "",
        line: null,
        skillsRequired: [],
        firstSteps: [],
        beginnerFriendly: false,
        confidence: "medium",
        reviewStatus: "manual-review",
        requiresManualReview: true,
      }, spec));
    }

    /* Documentation improvements */
    if (!readme || !readme.present) {
      addInferred({
        kind: "documentation",
        category: "documentation",
        title: "Add a README that explains the project",
        detail: "No README was returned by the GitHub API, so installation and usage steps are not documented in the repository.",
        evidence: "GitHub README endpoint returned no README file.",
        beginnerFriendly: true,
        confidence: "high",
        skillsRequired: ["Clear writing", "Reading documentation"],
        firstSteps: [
          "Read the repository description and important file names to describe what the project does.",
          "Draft short Overview, Installation and Usage sections.",
          "Ask maintainers which setup command is currently correct before opening a pull request.",
        ],
      });
    } else if (!readme.unreadable && Array.isArray(readme.missing)) {
      readme.missing.slice(0, 4).forEach((section) => {
        addInferred({
          kind: "documentation",
          category: "documentation",
          title: `Document the missing \u201c${section.label}\u201d section`,
          detail: `The README (${readme.path}) does not contain an obvious ${section.label} section.`,
          evidence: `README ${readme.path}: no clear ${section.label} heading or matching content was detected.`,
          path: readme.path || "",
          beginnerFriendly: true,
          confidence: "medium",
          skillsRequired: ["Technical writing", "Reading the project README"],
          firstSteps: [
            `Open ${readme.path} and confirm the section is really missing.`,
            `Look at similar projects for a short ${section.label} example.`,
            "Add a concise section using only commands and facts that can be verified in the repository.",
          ],
        });
      });
    }

    /* Missing or incomplete tests */
    if (treeAvailable && config && config.tests && config.tests.count === 0) {
      const hasCode =
        (staticAnalysis && staticAnalysis.totalSourceFiles > 0) ||
        (config.manifests && config.manifests.length > 0);
      if (hasCode) {
        const primaryLanguage =
          staticAnalysis && Array.isArray(staticAnalysis.languages) && staticAnalysis.languages.length > 0
            ? staticAnalysis.languages[0].label
            : "";
        const packageNote =
          config.packageJson && config.packageJson.hasTestScript === false
            ? " package.json also has no test script."
            : "";
        addInferred({
          kind: "tests",
          category: "testing",
          title: "Add or document a first automated test",
          detail:
            `No common test folder or test file name was detected in the file tree.${packageNote} Tests may live elsewhere or run manually, so confirm before adding a new test setup.`,
          evidence:
            `File tree contains ${treeAvailable ? config.tests.count : 0} test-pattern file(s).` +
            `${config.manifests && config.manifests.length ? ` Dependency manifests present: ${config.manifests.slice(0, 4).join(", ")}.` : ""}`,
          beginnerFriendly: true,
          confidence: "medium",
          skillsRequired: uniqueStringList([
            "Testing basics",
            "Reading code",
            primaryLanguage ? `Basic ${primaryLanguage}` : "Basic programming",
          ]),
          firstSteps: [
            "Check the README and CI configuration to see how checks are normally run.",
            "Pick one small, pure function or endpoint and write a test for its current behaviour.",
            "Run the test locally and document the command if it was not already documented.",
          ],
        });
      }
    }
    if (config && config.packageJson && config.packageJson.hasTestScript === false) {
      if (!inferred.some((item) => item.kind === "tests")) {
        addInferred({
          kind: "tests",
          category: "testing",
          title: "Add a test script to package.json",
          detail:
            "package.json does not define a scripts.test command. Some test runners may still be configured another way, so check the repository first.",
          evidence: `package.json (${config.packageJson.path || "package.json"}) has no test script.`,
          path: config.packageJson.path || "package.json",
          beginnerFriendly: true,
          confidence: "medium",
          skillsRequired: ["Testing basics", "Node.js scripts"],
          firstSteps: [
            "Look for existing test files or a test runner config before adding dependencies.",
            "If a runner already exists, add its command as scripts.test in package.json.",
            "Document the command in the README.",
          ],
        });
      }
    }

    /* Unfinished-work notes from source markers */
    if (Array.isArray(todo && todo.markers) && todo.markers.length > 0) {
      const sample = todo.markers.slice(0, 3);
      const primaryFinding = codeFindings[0];
      addInferred({
        kind: "unfinished-work",
        category: "maintenance",
        title: `Review ${todo.markers.length} TODO/FIXME marker(s) in scanned files`,
        detail:
          "Markers are notes left by developers. They can point to unfinished work, but they are not confirmed bugs or issues.",
        evidence: sample.map((marker) => `${marker.path}:${marker.line} ${marker.marker} ${marker.text || ""}`.trim()).join("; "),
        path: sample[0].path || "",
        line: sample[0].line || null,
        beginnerFriendly: true,
        confidence: "medium",
        skillsRequired: uniqueStringList([
          "Reading code",
          "Asking clear questions",
          primaryFinding ? languageLabel(primaryFinding) : "Basic programming",
        ]),
        firstSteps: [
          "Open the cited file and line to read the surrounding code.",
          "Search open issues for an existing discussion before starting work.",
          "Ask maintainers whether the marker is still relevant, then make the smallest possible change.",
        ],
      });
    }

    /* Low-severity code-quality findings that are reasonable first reviews */
    const easiestFindings = codeFindings.filter(
      (finding) =>
        finding &&
        (finding.severity === "Low" ||
          finding.severity === "Informational" ||
          finding.classification === "code-quality") &&
        finding.confidence !== "low"
    );
    easiestFindings.slice(0, 3).forEach((finding) => {
      addInferred({
        kind: "code-quality",
        category: finding.category || "code-quality",
        title: `Review low-severity finding: ${finding.title}`,
        detail: `${finding.message || finding.title} Review the exact line and evidence before changing anything.`,
        evidence: `${finding.path}${finding.line ? `:${finding.line}` : ""} \u2014 ${finding.evidence || finding.message || finding.title}`,
        path: finding.path || "",
        line: finding.line || null,
        beginnerFriendly: true,
        confidence: finding.confidence || "medium",
        skillsRequired: uniqueStringList(["Reading code", `Basic ${languageLabel(finding)}`, "Careful testing"]),
        firstSteps: [
          `Open ${finding.path}${finding.line ? ` at line ${finding.line}` : ""} and read the surrounding context.`,
          "Decide whether the pattern is intentional in this codebase.",
          finding.suggestedCorrection || finding.suggestion || "Apply the smallest safe change and test it.",
        ],
      });
    });

    /* Manual-review areas: higher-risk findings, dependency/config concerns,
       architecture gaps and partial scan coverage. */
    const manualFindings = codeFindings.filter(
      (finding) =>
        finding &&
        (finding.severity === "Critical" ||
          finding.severity === "High" ||
          finding.classification === "security-concern")
    );
    manualFindings.slice(0, 3).forEach((finding) => {
      addInferred({
        kind: "manual-review",
        category: finding.category || "code-review",
        title: `Manual review needed: ${finding.title}`,
        detail:
          `${finding.message || finding.title} This is a rule-based finding that should be checked by someone familiar with the code before changes are made.`,
        evidence: `${finding.path}${finding.line ? `:${finding.line}` : ""} \u2014 ${finding.evidence || finding.message || finding.title}`,
        path: finding.path || "",
        line: finding.line || null,
        beginnerFriendly: false,
        confidence: finding.confidence || "medium",
        requiresManualReview: true,
        skillsRequired: uniqueStringList([
          "Careful code review",
          `Basic ${languageLabel(finding)}`,
          finding.category === "security" ? "Security awareness" : "Debugging",
        ]),
        firstSteps: [
          `Open ${finding.path}${finding.line ? ` at line ${finding.line}` : ""} and inspect the context.`,
          "Confirm whether the pattern is intentional or reachable with untrusted input.",
          "Ask a maintainer for guidance before changing security-sensitive behaviour.",
        ],
      });
    });

    const dependency = dependencyReview || (config && config.dependencyReview) || null;
    if (dependency) {
      dependency.missingDependencies.slice(0, 3).forEach((item) => {
        addInferred({
          kind: "manual-review",
          category: "dependency",
          title: `Verify dependency declaration for \u201c${item.name}\u201d`,
          detail:
            `An import or reference was observed but no matching declaration was found in ${item.manifest}. It may be a transitive dependency, workspace package, generated file or a real omission.`,
          evidence: item.evidence || `${item.path}${item.line ? `:${item.line}` : ""} -> ${item.name}`,
          path: item.path || "",
          line: item.line || null,
          beginnerFriendly: false,
          confidence: "low",
          requiresManualReview: true,
          skillsRequired: ["Reading manifests", "Dependency management"],
          firstSteps: [
            `Open ${item.path || "the importing file"} and confirm the import is used.`,
            `Check ${item.manifest} and lockfiles to see whether the package comes from another dependency.`,
            "Ask maintainers before adding a dependency or changing a lockfile.",
          ],
        });
      });
      dependency.suspiciousConfig.slice(0, 3).forEach((item) => {
        addInferred({
          kind: "manual-review",
          category: item.kind === "secret-like-value" ? "security" : "configuration",
          title: item.message,
          detail:
            "A configuration pattern was matched by a heuristic rule. The evidence is redacted here; treat the original file as sensitive until reviewed.",
          evidence: `${item.path}${item.line ? `:${item.line}` : ""} \u2014 ${item.evidence || ""}`,
          path: item.path || "",
          line: item.line || null,
          beginnerFriendly: false,
          confidence: "low",
          requiresManualReview: true,
          skillsRequired:
            item.kind === "secret-like-value"
              ? ["Security awareness", "Secret management"]
              : ["Configuration review", "Deployment basics"],
          firstSteps: [
            "Open the cited line in a private setting (do not paste secrets into public issues).",
            "Check whether the value is an example placeholder or a real credential.",
            "If it is real, follow the repository security policy and rotate the credential before removing it from code.",
          ],
        });
      });
      if (dependency.missingEnvExample) {
        addInferred({
          kind: "documentation",
          category: "configuration",
          title: "Add an .env.example documenting required environment variables",
          detail:
            "Source or configuration text references environment variables, but no .env.example/.sample/.template file was found in the file tree.",
          evidence: `Referenced variables: ${(dependency.envVarsReferenced || []).slice(0, 8).map((item) => item.name).join(", ")}`,
          beginnerFriendly: true,
          confidence: "medium",
          skillsRequired: ["Documentation", "Basic configuration"],
          firstSteps: [
            "Collect the environment variable names referenced in the code (names only, never real values).",
            "Create .env.example with placeholder values and a comment for each variable.",
            "Mention copying .env.example to .env in the README.",
          ],
        });
      }
    }

    if (architecture && Array.isArray(architecture.missingReferences) && architecture.missingReferences.length > 0) {
      const sample = architecture.missingReferences.slice(0, 3);
      addInferred({
        kind: "manual-review",
        category: "architecture",
        title: `Verify ${architecture.missingReferences.length} unresolved local import reference(s)`,
        detail:
          "Some local import/include statements did not match a file in the discovered tree. Build aliases, generated files or truncated discovery can explain this, so it needs manual verification.",
        evidence: sample.map((item) => `${item.path}:${item.line} -> ${item.specifier}`).join("; "),
        path: sample[0].path || "",
        line: sample[0].line || null,
        beginnerFriendly: false,
        confidence: "low",
        requiresManualReview: true,
        skillsRequired: ["Reading import statements", "Build tool basics"],
        firstSteps: [
          "Open each cited file and check whether the import path uses an alias or generated module.",
          "Inspect build configuration (tsconfig, webpack/vite config, Makefile, Maven/Gradle) for path mappings.",
          "Only treat it as a missing file after checking the build configuration.",
        ],
      });
    }

    if (staticAnalysis && staticAnalysis.scanSummary && staticAnalysis.scanSummary.failed > 0) {
      addInferred({
        kind: "manual-review",
        category: "coverage",
        title: `Retry or manually review ${staticAnalysis.scanSummary.failed} file(s) that failed to download`,
        detail:
          "Some selected source files could not be read from GitHub's raw content host, so code findings are partial. Use the retry control or open the files on GitHub directly.",
        evidence: (staticAnalysis.scanSummary.failedSamples || [])
          .slice(0, 3)
          .map((item) => `${item.path}${item.status ? ` (HTTP ${item.status})` : ""}`)
          .join("; "),
        beginnerFriendly: false,
        confidence: "high",
        requiresManualReview: true,
        skillsRequired: ["Browser basics", "Reading code"],
        firstSteps: [
          "Use the Retry failed downloads button to request only the failed files again.",
          "If failures persist, open the files on GitHub directly and check them manually.",
        ],
      });
    }

    const inferredOpportunities = inferred.slice(0, 20);
    return {
      githubIssues,
      inferredOpportunities,
      inferredCount: inferred.length,
      manualReviewAreas: inferredOpportunities.filter((item) => item.kind === "manual-review"),
      beginnerFriendlyInferred: inferredOpportunities.filter((item) => item.beginnerFriendly),
      note:
        "GitHub issues come from the public GitHub API and keep their real labels. Inferred opportunities are rule-based suggestions derived from actual analyzer evidence in this report; they are not GitHub issues and are not confirmed bugs.",
    };
  }

  function buildMetrics(input) {
    const {
      repo,
      parsed,
      languageList,
      staticAnalysis,
      scanSummary,
      findings,
      scanConfig,
      durationMs,
      retryCount,
    } = input || {};
    const codeFindings = Array.isArray(staticAnalysis && staticAnalysis.findings)
      ? staticAnalysis.findings
      : [];
    const severityCounts = (staticAnalysis && staticAnalysis.severityCounts) || null;
    const bySeverity = severityCounts || { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0, total: codeFindings.length };
    const summary = scanSummary || {};
    return {
      repository: repo && repo.full_name ? repo.full_name : parsed ? `${parsed.owner}/${parsed.repo}` : "",
      defaultBranch: (repo && repo.default_branch) || "",
      discovered: Number(summary.discovered) || 0,
      supported: Number(summary.supported) || 0,
      selected: Number(summary.selected) || 0,
      analyzed: Number(summary.analyzed) || 0,
      skipped: Number(summary.skipped) || 0,
      failed: Number(summary.failed) || 0,
      coveragePercent: Number(summary.coveragePercent) || 0,
      coverageFormula:
        summary.coverageFormula ||
        "Coverage = Successfully analysed files / Supported files selected for analysis \u00d7 100",
      coverageNote:
        summary.coverageNote ||
        "Coverage is processing coverage of the selected supported source files, not bug-detection accuracy.",
      languagesDetected: (languageList || []).map((language) => language.name).filter(Boolean),
      codeLanguagesAnalyzed: (staticAnalysis && Array.isArray(staticAnalysis.languages)
        ? staticAnalysis.languages
        : []
      ).map((language) => language.label || language.language),
      findingsBySeverity: {
        Critical: Number(bySeverity.Critical) || 0,
        High: Number(bySeverity.High) || 0,
        Medium: Number(bySeverity.Medium) || 0,
        Low: Number(bySeverity.Low) || 0,
        Informational: Number(bySeverity.Informational) || 0,
        total: codeFindings.length,
      },
      reportFindingCount: Array.isArray(findings) ? findings.length : 0,
      scanDurationMs: Math.max(0, Number(durationMs) || 0),
      retryCount: Math.max(0, Number(retryCount) || 0),
      scanMode: (scanConfig && scanConfig.scanMode) || summary.scanMode || "",
      scanModeLabel: summary.scanModeLabel || "",
      limitsAreUpperBounds: true,
      limitsNote:
        "Quick, Standard and Deep scan limits are upper bounds, not guarantees: exclusions, size limits, total character limits and download failures can reduce what is analysed.",
    };
  }

  function buildReport(input) {
    const data = input || {};
    const parsed = data.parsed;
    const repo = data.repo || {};
    const tree = data.tree || null;
    const treeAvailable = Boolean(tree);
    const treeTruncated = Boolean(tree && tree.truncated);
    const entries = tree && Array.isArray(tree.entries) ? tree.entries : [];
    const filePaths = entries.filter((entry) => entry.type === "file").map((entry) => entry.path);
    const warnings = Array.isArray(data.warnings) ? data.warnings.slice() : [];
    let scanConfig = data.config && typeof data.config === "object" ? data.config : null;
    if (!scanConfig || typeof scanConfig.maxFiles !== "number") {
      if (window.RepoConfig && typeof window.RepoConfig.resolve === "function") {
        try {
          scanConfig = window.RepoConfig.resolve(scanConfig || {});
        } catch (error) {
          scanConfig = null;
        }
      }
    }
    const limits = reportLimitsFromConfig(scanConfig);

    const languageList = window.RepoAnalysis.buildLanguageList(
      data.languages || {},
      repo.language,
      entries
    );

    const importantFiles = window.RepoAnalysis.collectImportantFiles(entries);
    const readmeResult = data.readme || { present: false };

    if (readmeResult.present && readmeResult.path && !importantFiles.some((f) => f.path === readmeResult.path)) {
      const info = window.RepoAnalysis.getFileInfo(readmeResult.path);
      importantFiles.unshift({
        path: readmeResult.path,
        label: info.label,
        purpose: info.purpose,
        category: info.category,
        rank: 100,
        size: readmeResult.size || null,
        depth: readmeResult.path.split("/").length,
      });
      importantFiles.splice(window.RepoAnalysis.LIMITS.MAX_IMPORTANT_FILES);
    }

    const treeStructure = window.RepoAnalysis.buildTreeStructure(entries, {
      maxNodes: limits.maxTreeNodes,
      maxChildrenPerDir: limits.maxChildrenPerDir,
    });
    const readme = window.RepoAnalysis.analyzeReadme({
      readme: readmeResult,
      treePaths: filePaths,
      repo,
    });
    const configContents = (data.configs && data.configs.contents) || {};
    const sourceFiles = Array.isArray(data.sourceFiles)
      ? data.sourceFiles.filter((file) => file && typeof file.path === "string" && typeof file.text === "string")
      : [];
    let architecture = emptyArchitecture();
    if (window.RepoArchitecture && typeof window.RepoArchitecture.analyze === "function") {
      try {
        architecture = window.RepoArchitecture.analyze({
          files: sourceFiles,
          entries,
          configContents,
        });
      } catch (error) {
        architecture = emptyArchitecture();
      }
    }
    const config = window.RepoAnalysis.analyzeConfig({
      entries,
      configContents,
      sourceFiles,
      externalDependencies: architecture.externalDependencies || [],
      treeAvailable,
    });
    const dependencyReview = config.dependencyReview || {
      ecosystems: [],
      manifests: [],
      declaredCount: 0,
      missingDependencies: [],
      suspiciousConfig: [],
      envVarsReferenced: [],
      missingEnvExample: false,
      outdatedDependencies: [],
      outdatedCheck:
        "Outdated dependency versions were not checked because no package-registry or network lookup is performed. No version is claimed to be outdated.",
    };

    const rawIssues = data.issues || {};
    const issueItems = Array.isArray(rawIssues.items) ? rawIssues.items : [];
    const gfiItems = Array.isArray(rawIssues.gfi) ? rawIssues.gfi : [];
    const helpItems = Array.isArray(rawIssues.help) ? rawIssues.help : [];
    const allIssues = mergeIssues([issueItems, gfiItems, helpItems]);
    const gfi = allIssues.filter((issue) => hasLabel(issue, "good first issue"));
    const help = allIssues.filter((issue) => hasLabel(issue, "help wanted"));

    const issues = {
      all: allIssues,
      goodFirst: gfi,
      helpWanted: help,
      unavailable: Boolean(rawIssues.unavailable),
      disabled: rawIssues.reason === "disabled" || Boolean(rawIssues.unavailable),
      failed: Boolean(rawIssues.failed),
      errorMessage: rawIssues.errorMessage || "",
      totalOpenCount: Number.isFinite(Number(repo.open_issues_count))
        ? Number(repo.open_issues_count)
        : 0,
      labelQueriesPartial: Boolean(rawIssues.gfiFailed || rawIssues.helpFailed),
      sampleLimit: Number(rawIssues.perPage) || 50,
    };

    const licenseName =
      repo.license && typeof repo.license === "object"
        ? (repo.license.spdx_id && repo.license.spdx_id !== "NOASSERTION"
            ? repo.license.spdx_id
            : repo.license.name || "")
        : "";

    const scan = data.scan || {};
    const markers = Array.isArray(scan.markers) ? scan.markers : [];
    const scannedFiles = Array.isArray(scan.scannedFiles) ? scan.scannedFiles : [];
    const todo = {
      markers,
      scannedFiles,
      scannedCount: scannedFiles.length,
      totalSourceFiles: Number(scan.totalSourceFiles) || 0,
      limit: Number(scan.limit) || window.RepoAnalysis.LIMITS.MAX_SCAN_FILES,
      failedCount: Number(scan.failedCount) || 0,
      skippedCount: Number(scan.skippedCount) || 0,
      limitReached: Boolean(scan.limitReached),
      treeAvailable,
    };

    if (treeAvailable && scan.failedCount > 0) {
      warnings.push(
        `${scan.failedCount} source file(s) could not be read from GitHub's raw content host, so the TODO/FIXME scan is partial.`
      );
    }

    const staticAnalysis = normalizeStaticAnalysis(
      data.staticAnalysis,
      treeAvailable,
      Object.assign({}, limits, scanConfig || {}),
      tree
    );
    const codeFindings = staticAnalysis.findings;
    const scanSummary = staticAnalysis.scanSummary;
    const durationMs = Math.max(0, Number(data.scanDurationMs) || 0);
    const retryCount = Math.max(0, Number(data.retryCount) || 0);
    scanSummary.durationMs = durationMs;
    scanSummary.retryCount = retryCount;
    if (!scanSummary.scanMode && scanConfig && scanConfig.scanMode) {
      scanSummary.scanMode = scanConfig.scanMode;
    }
    if (!scanSummary.scanModeLabel && window.RepoConfig && typeof window.RepoConfig.modeLabel === "function") {
      scanSummary.scanModeLabel = window.RepoConfig.modeLabel(scanSummary.scanMode || (scanConfig && scanConfig.scanMode));
    }

    if (treeAvailable) {
      if (staticAnalysis.collectionFailed) {
        warnings.push(
          "Code-level static analysis could not collect a source sample for this run."
        );
      } else {
        if (staticAnalysis.skipped.failedFetch > 0) {
          const rateNote = staticAnalysis.skipped.rateLimited > 0
            ? ` (${staticAnalysis.skipped.rateLimited} rate-limited or access-restricted)`
            : "";
          warnings.push(
            `${staticAnalysis.skipped.failedFetch} selected source file(s) could not be read from GitHub's raw content host${rateNote}, so code-level findings are partial.`
          );
        } else if (staticAnalysis.rateLimited) {
          warnings.push(
            "Some selected source files were not downloaded because GitHub's raw content host returned a rate limit or access error, so code-level findings are partial."
          );
        }
        if (staticAnalysis.limitReached) {
          warnings.push(
            `Code-level checks cover ${staticAnalysis.filesAnalyzed} of ${scanSummary.selected || staticAnalysis.filesSelected || staticAnalysis.totalSourceFiles} selected supported source file(s) (${scanSummary.coveragePercent}% coverage) because of the file-count, size and character limits (configured up to ${limits.maxFiles} files and ${Math.round(limits.maxTotalChars / 1000)}K characters per run).`
          );
        }
        if (staticAnalysis.truncated) {
          warnings.push(
            `Code-level findings were capped at ${staticAnalysis.findings.length} (${staticAnalysis.totalBeforeCaps} matched before the cap), so the findings list is partial.`
          );
        }
        if (
          scanSummary.selected > 0 &&
          scanSummary.analyzed < scanSummary.selected &&
          !staticAnalysis.limitReached &&
          !staticAnalysis.collectionFailed
        ) {
          warnings.push(
            `${scanSummary.selected - scanSummary.analyzed} selected supported source file(s) were skipped or could not be analyzed, so coverage is ${scanSummary.coveragePercent}% of selected supported source files.`
          );
        }
        if (scanSummary.tree && scanSummary.tree.truncated) {
          warnings.push(
            "GitHub truncated the recursive file tree or the directory fallback stopped early, so discovered file counts and coverage may be partial."
          );
        }
      }
    }

    if (treeTruncated) {
      warnings.push(
        "GitHub marked the recursive file tree as truncated because the repository is very large. Structure checks cover only the entries that were returned."
      );
    }

    const concerns = config.concerns.slice();

    if (markers.length > 0) {
      concerns.push({
        category: "code",
        title: `${markers.length} TODO/FIXME marker(s) may point to unfinished work`,
        detail:
          "Markers are notes left in source text. They often mark unfinished work, but they are not proof of a bug \u2014 read the surrounding code first.",
        verify:
          "Heuristic based on TODO/FIXME text markers — verify manually by opening the listed file and line.",
      });
    }

    const findingUtils = window.RepoCodeUtils || null;
    const findings = buildFindings({
      readme,
      licenseName,
      issues,
      gfiCount: gfi.length,
      helpCount: help.length,
      todo,
      treeAvailable,
      staticAnalysis,
    })
      .map(classifyReportFinding)
      .map((finding) => {
        const withDefaults = Object.assign({}, finding, {
          filePath: finding.path || (readme && readme.present ? readme.path || "" : ""),
          path: finding.path || (readme && readme.present ? readme.path || "" : ""),
          confidence: finding.confidence || (finding.tone === "good" ? "high" : "medium"),
          reviewStatus: finding.reviewStatus || (finding.tone === "good" ? "confirmed" : "manual-review"),
        });
        return findingUtils && typeof findingUtils.normalizeFinding === "function"
          ? findingUtils.normalizeFinding(withDefaults, { category: finding.category || "docs" })
          : withDefaults;
      });

    const suggestions = [];

    if (!readme.present) {
      suggestions.push("Add a README that explains what the project is, how to install it and how to use it.");
    } else if (!readme.unreadable) {
      readme.missing.forEach((section) => {
        suggestions.push(`Add a clear ${section.label} section to the README.`);
      });
    }

    if (!licenseName && !readme.hasLicense) {
      suggestions.push("Ask the maintainers whether they want to add a LICENSE file so reuse terms are clear.");
    }

    if (gfi.length > 0 || help.length > 0) {
      const sampleIssue = gfi[0] || help[0];
      suggestions.push(
        `Look at contributor-friendly issue #${sampleIssue.number}: ${sampleIssue.title}.`
      );
    }

    if (markers.length > 0) {
      suggestions.push(
        `Review ${markers.length} TODO/FIXME marker(s) in the scanned files and decide whether they are still relevant.`
      );
    }

    if (staticAnalysis.counts.error > 0) {
      suggestions.push(
        `Review ${staticAnalysis.counts.error} error-level code finding(s) in ${staticAnalysis.filesAnalyzed} analyzed source file(s); open the Code-level findings card for exact lines and evidence.`
      );
    } else if (staticAnalysis.counts.warning > 0) {
      suggestions.push(
        `Review ${staticAnalysis.counts.warning} warning-level code finding(s) in ${staticAnalysis.filesAnalyzed} analyzed source file(s); open the Code-level findings card for exact lines and evidence.`
      );
    }

    config.concerns.slice(0, 3).forEach((concern) => {
      suggestions.push(`Check: ${concern.title}.`);
    });

    const uniqueSuggestions = uniqueStrings(suggestions);

    const health = buildHealth({
      readme,
      config,
      findings,
      concerns,
      issues,
      gfi,
      help,
      todo,
      tree,
      treeStructure,
      treeAvailable,
      treeTruncated,
      languageList,
      repo,
      licenseName,
      suggestions: uniqueSuggestions,
      staticAnalysis,
    });

    const starterTasks = buildStarterTasks({
      readme,
      licenseName,
      markers,
      issues,
      concerns,
      codeFindings,
    });

    const purpose = window.RepoAnalysis.buildPurpose({
      repo,
      languageList,
      readmeAnalysis: readme,
      importantFiles,
      filePaths,
      treeAvailable,
    });

    const contributionFinder = buildContributionFinder({
      issues,
      readme,
      config,
      todo,
      staticAnalysis,
      architecture,
      dependencyReview,
      treeAvailable,
    });

    const metrics = buildMetrics({
      repo,
      parsed,
      languageList,
      staticAnalysis,
      scanSummary,
      findings,
      scanConfig: Object.assign({}, scanConfig || limits, {
        scanMode: scanSummary.scanMode || (scanConfig && scanConfig.scanMode) || "",
      }),
      durationMs,
      retryCount,
    });

    const kind = parsed && parsed.kind === "issue" ? "issue" : "repository";
    const finalWarnings = uniqueStrings(warnings);

    return {
      kind,
      parsed,
      repo,
      ownerLogin:
        repo.owner && typeof repo.owner.login === "string"
          ? repo.owner.login
          : parsed
          ? parsed.owner
          : "",
      languageList,
      importantFiles,
      treeStructure,
      treeAvailable,
      treeTruncated,
      readme,
      readmeResult,
      config,
      dependencyReview,
      architecture,
      contributionFinder,
      findings,
      concerns,
      health,
      starterTasks,
      todo,
      staticAnalysis,
      codeFindings,
      purpose,
      issues,
      issueDetail: data.issueDetail || null,
      warnings: finalWarnings,
      rate: data.rate || null,
      scan,
      scanConfig: scanConfig || limits,
      scanSummary,
      scanDurationMs: durationMs,
      retryCount,
      metrics,
      licenseName,
      context: {
        repo,
        parsed,
        treeEntries: entries,
        filePaths,
        readme,
        config,
        dependencyReview,
        architecture,
        contributionFinder,
        importantFiles,
        languageList,
        staticAnalysis,
        treeAvailable,
        scanSummary,
        metrics,
      },
    };
  }

  window.RepoAnalysis = Object.assign(window.RepoAnalysis || {}, {
    mergeIssues,
    hasLabel,
    buildReport,
    buildFindings,
    buildHealth,
    buildStarterTasks,
  });
})();
