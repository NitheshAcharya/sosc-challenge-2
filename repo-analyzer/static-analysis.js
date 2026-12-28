"use strict";

/*
  OpenSource Buddy — Repository Analyzer: static analysis orchestrator
  --------------------------------------------------------------------
  Runs the language-specific analyzers over fetched source files. Each file
  is isolated in a try/catch so one unexpected input cannot break the whole
  report. Findings are sorted, capped per rule and in total, and grouped by
  file for the dashboard. Repository code is never executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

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
      if (finding.severity === "error") counts.error += 1;
      else if (finding.severity === "info") counts.info += 1;
      else counts.warning += 1;
    });
    return counts;
  }

  function analyzeSources(input) {
    const opts = input || {};
    const limits = utils.LIMITS;
    const rawFiles = Array.isArray(opts.files) ? opts.files : [];
    const info = opts.info || {};
    const fileSet = opts.fileSet instanceof Set
      ? opts.fileSet
      : Array.isArray(opts.fileSet)
      ? new Set(opts.fileSet)
      : null;
    const analyzers = window.RepoStaticAnalyzers || {};

    const skipped = {
      binary: 0,
      oversize: Number(info.skippedOversizeCount) || 0,
      minified: Number(info.skippedMinifiedCount) || 0,
      excluded: Number(info.skippedExcludedCount) || 0,
      unsupported: 0,
      totalLimit: Number(info.skippedTotalLimitCount) || 0,
      failedFetch: Number(info.failedFetchCount) || 0,
      rateLimited: Number(info.rateLimitedCount) || 0,
      unavailable: Number(info.unavailableCount) || 0,
      unverified: 0,
    };

    const seenPaths = new Set();
    const rawFindings = [];
    const analyzedFiles = [];
    const languageCounts = {};
    let analyzerErrors = 0;
    let totalChars = 0;
    let totalLimitSkipped = 0;
    let budgetExhausted = false;

    for (let index = 0; index < rawFiles.length; index += 1) {
      const file = rawFiles[index] || {};
      const path = typeof file.path === "string" ? file.path : "";
      if (!path || seenPaths.has(path)) continue;
      seenPaths.add(path);

      const language = utils.languageForPath(path);
      if (!language) {
        skipped.unsupported += 1;
        continue;
      }

      // Findings must point at real files from the repository tree.
      if (opts.verifyPaths !== false && fileSet && fileSet.size > 0 && !fileSet.has(path)) {
        skipped.unverified += 1;
        continue;
      }

      if (typeof file.text !== "string") {
        skipped.unavailable += 1;
        continue;
      }

      if (budgetExhausted) {
        totalLimitSkipped += 1;
        continue;
      }

      const analyzer = analyzers[language];
      if (typeof analyzer !== "function") {
        skipped.unsupported += 1;
        continue;
      }

      const rawText = file.text;
      if (rawText.length > limits.MAX_FILE_CHARS) {
        skipped.oversize += 1;
        continue;
      }

      if (utils.isProbablyBinary(rawText)) {
        skipped.binary += 1;
        continue;
      }

      if (totalChars + rawText.length > limits.MAX_TOTAL_CHARS) {
        budgetExhausted = true;
        totalLimitSkipped += 1;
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

    skipped.totalLimit += totalLimitSkipped;

    /* Sort and apply per-rule + total caps. */
    const sorted = utils.sortFindings(rawFindings);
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
      if (finding.severity === "error") bucket.error += 1;
      else if (finding.severity === "info") bucket.info += 1;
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

    return {
      available: treeAvailable,
      treeAvailable,
      findings: capped,
      counts,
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
      filesSelected: Number(info.selectedCount) || rawFiles.length,
      filesAnalyzed: analyzedFiles.length,
      totalSourceFiles: Number(info.totalSourceFiles) || 0,
      fileLimit: limits.MAX_FILES,
      totalChars,
      charsLimit: limits.MAX_TOTAL_CHARS,
      limitReached: Boolean(info.limitReached) || totalLimitSkipped > 0,
      rateLimited: skipped.rateLimited > 0,
      analyzerErrors,
      collectionFailed: Boolean(info.collectionFailed),
      truncated,
      totalBeforeCaps: sorted.length,
      skipped,
    };
  }

  window.RepoStatic = Object.freeze({
    analyzeSources,
    emptyResult,
    TOOL_INFO,
    toolInfoFor,
  });
})();
