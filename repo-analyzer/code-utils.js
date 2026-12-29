"use strict";

/*
  OpenSource Buddy — Repository Analyzer: static code analysis helpers
  -------------------------------------------------------------------
  Shared, pure helpers for the built-in static analyzers:
    * language detection and source-file selection with hard limits
    * line / column lookup utilities
    * finding factory that keeps the report shape consistent
    * binary-file detection

  No repository code is ever executed. Exposes window.RepoCodeUtils.
*/

(function () {
  const DEFAULTS = window.RepoConfig && window.RepoConfig.DEFAULTS
    ? window.RepoConfig.DEFAULTS
    : {
        maxFiles: 120,
        maxFileBytes: 200000,
        maxTotalChars: 3000000,
        maxFindings: 180,
        maxFindingsPerRule: 30,
      };
  const LIMITS = Object.freeze({
    MAX_FILES: DEFAULTS.maxFiles,
    MAX_FILE_BYTES: DEFAULTS.maxFileBytes,
    MAX_FILE_CHARS: DEFAULTS.maxFileBytes,
    MAX_TOTAL_CHARS: DEFAULTS.maxTotalChars,
    MAX_FINDINGS: DEFAULTS.maxFindings,
    MAX_FINDINGS_PER_RULE: DEFAULTS.maxFindingsPerRule,
  });

  const SOURCE_LANGUAGES = Object.freeze({
    py: "python",
    js: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    mts: "typescript",
    cts: "typescript",
    html: "html",
    htm: "html",
    css: "css",
    java: "java",
    c: "c",
    h: "c",
    cpp: "cpp",
    cc: "cpp",
    cxx: "cpp",
    hpp: "cpp",
    hh: "cpp",
    php: "php",
    go: "go",
    rb: "ruby",
  });

  const LANGUAGE_LABELS = Object.freeze({
    python: "Python",
    javascript: "JavaScript",
    typescript: "TypeScript",
    html: "HTML",
    css: "CSS",
    java: "Java",
    c: "C",
    cpp: "C++",
    php: "PHP",
    go: "Go",
    ruby: "Ruby",
    rust: "Rust",
  });

  const CLASSIFICATIONS = Object.freeze({
    "confirmed-error": "Confirmed error",
    "potential-bug": "Potential bug",
    "security-concern": "Security concern",
    "code-quality": "Code quality suggestion",
    "documentation": "Documentation improvement",
  });

  const CLASSIFICATION_ORDER = Object.freeze([
    "confirmed-error",
    "potential-bug",
    "security-concern",
    "code-quality",
    "documentation",
  ]);

  const EXCLUDED_PATH_PARTS = new Set([
    "node_modules", "vendor", "dist", "build", "out", "coverage", ".git",
    "bower_components", "target", "third_party", "third-party", "__pycache__",
    ".next", ".nuxt", ".venv", "venv", "pods", "minified", "jquery", "bootstrap",
  ]);

  const TEST_DIR_PATTERN = /^(tests?|__tests__|spec|specs|e2e|integration-tests?|fixtures?|mocks?)$/i;
  const TEST_FILE_PATTERN = /(\.(test|spec)\.[a-z0-9]+$)|(^test_.*\.py$)|(^.*_test\.(py|go|rb|js|ts)$)/i;

  function getBasename(path) {
    return String(path || "").split("/").pop() || "";
  }

  function getDirname(path) {
    const index = String(path || "").lastIndexOf("/");
    return index > 0 ? String(path).slice(0, index) : "";
  }

  function getExtension(path) {
    const name = getBasename(path);
    const index = name.lastIndexOf(".");
    return index > 0 ? name.slice(index + 1).toLowerCase() : "";
  }

  function languageForPath(path) {
    const ext = getExtension(path);
    return Object.prototype.hasOwnProperty.call(SOURCE_LANGUAGES, ext)
      ? SOURCE_LANGUAGES[ext]
      : null;
  }

  function languageLabel(language) {
    return LANGUAGE_LABELS[language] || "Source code";
  }

  function normalizeClassification(value) {
    return Object.prototype.hasOwnProperty.call(CLASSIFICATIONS, value) ? value : "";
  }

  function classificationLabel(value) {
    return CLASSIFICATIONS[value] || "Code quality suggestion";
  }

  /* Conservative default mapping when an analyzer does not specify a class. */
  function defaultClassification(severity, category) {
    const cat = String(category || "").toLowerCase();
    if (cat === "security") return "security-concern";
    if (cat === "docs" || cat === "license" || cat === "documentation") return "documentation";
    if (severity === "error") return "confirmed-error";
    if (cat === "maintainability" || cat === "accessibility" || cat === "resources" ||
        cat === "structure" || cat === "performance" || cat === "analysis" || cat === "style") {
      return "code-quality";
    }
    return "potential-bug";
  }

  /* Common source-code extensions that have no built-in analyzer. This is used
     to report unsupported source types without counting docs, configs, images
     or data files as "unsupported code". */
  const UNSUPPORTED_SOURCE_EXTENSIONS = new Set([
    "rs", "kt", "kts", "cs", "fs", "vb", "swift", "scala",
    "sh", "bash", "zsh", "fish", "ps1", "bat", "cmd", "scss", "sass", "less",
    "vue", "svelte", "lua", "r", "pl", "pm", "dart", "ex", "exs", "erl", "hrl",
    "clj", "cljs", "cljc", "groovy", "gradle", "m", "mm", "sql", "hs", "zig",
    "nim", "jl", "asm", "s", "v", "sv", "vhd", "f90", "pas", "d", "cr", "elm",
    "ml", "mli", "sol", "tf", "hcl",
  ]);

  function summarizeExtensions(entries) {
    const languageCounts = {};
    const unsupportedCounts = {};
    let unsupportedTotal = 0;
    const blobs = (Array.isArray(entries) ? entries : []).filter(
      (entry) => entry && entry.type === "file" && typeof entry.path === "string" && entry.path
    );

    blobs.forEach((entry) => {
      const language = languageForPath(entry.path);
      if (language) {
        languageCounts[language] = (languageCounts[language] || 0) + 1;
        return;
      }
      if (isExcludedPath(entry.path)) return;
      const ext = getExtension(entry.path);
      if (!ext || !UNSUPPORTED_SOURCE_EXTENSIONS.has(ext)) return;
      unsupportedCounts[ext] = (unsupportedCounts[ext] || 0) + 1;
      unsupportedTotal += 1;
    });

    const unsupportedExtensions = Object.keys(unsupportedCounts)
      .map((extension) => ({ extension, count: unsupportedCounts[extension] }))
      .sort((a, b) => (b.count - a.count) || a.extension.localeCompare(b.extension))
      .slice(0, 12);

    return {
      languageCounts,
      unsupportedExtensions,
      unsupportedFileCount: unsupportedTotal,
    };
  }

  function isExcludedPath(path) {
    return String(path || "")
      .toLowerCase()
      .split("/")
      .some((part) => EXCLUDED_PATH_PARTS.has(part));
  }

  function isMinifiedPath(path) {
    const basename = getBasename(path).toLowerCase();
    return /\.min\.(js|css)$/.test(basename) || /-min\.(js|css)$/.test(basename);
  }

  /* Generated/minified output that should not be treated as hand-written source. */
  function isGeneratedPath(path) {
    const basename = getBasename(path).toLowerCase();
    return (
      isMinifiedPath(path) ||
      /\.generated\.[a-z0-9]+$/.test(basename) ||
      /\.bundle\.(js|css)$/.test(basename) ||
      /-bundle\.(js|css)$/.test(basename) ||
      /\.chunk\.(js|css)$/.test(basename)
    );
  }

  const BINARY_EXTENSIONS = new Set([
    "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tif", "tiff", "avif",
    "woff", "woff2", "ttf", "otf", "eot",
    "mp3", "wav", "ogg", "flac", "m4a", "aac",
    "mp4", "webm", "mov", "avi", "mkv",
    "pdf", "zip", "gz", "tgz", "bz2", "xz", "7z", "rar", "tar",
    "exe", "dll", "so", "dylib", "bin", "o", "a", "lib", "class", "jar",
    "pyc", "pyo", "pyd", "wasm", "dat", "db", "sqlite", "sqlite3",
    "psd", "ai", "sketch", "fig", "unitypackage", "apk", "ipa", "dmg", "iso",
  ]);

  function isBinaryPath(path) {
    const ext = getExtension(path);
    return Boolean(ext) && BINARY_EXTENSIONS.has(ext);
  }

  function isTestPath(path) {
    const lower = String(path || "").toLowerCase();
    const segments = lower.split("/");
    const dirs = segments.slice(0, -1);
    const basename = segments[segments.length - 1] || "";
    return dirs.some((dir) => TEST_DIR_PATTERN.test(dir)) || TEST_FILE_PATTERN.test(basename);
  }

  function isProbablyBinary(text) {
    if (typeof text !== "string" || text.length === 0) {
      return false;
    }

    const sample = text.slice(0, 12000);

    if (sample.indexOf("\u0000") !== -1) {
      return true;
    }

    let control = 0;
    let replacement = 0;

    for (let index = 0; index < sample.length; index += 1) {
      const code = sample.charCodeAt(index);

      if (code === 0xfffd) {
        replacement += 1;
      } else if (
        code < 32 &&
        code !== 9 &&
        code !== 10 &&
        code !== 12 &&
        code !== 13 &&
        code !== 27
      ) {
        control += 1;
      }
    }

    return control / sample.length > 0.02 || replacement / sample.length > 0.02;
  }

  function normalizeText(text) {
    return typeof text === "string" ? text.replace(/\r\n?/g, "\n") : "";
  }

  /* Build a line-start offset index so offsets can be mapped to 1-based lines. */
  function buildLineIndex(text) {
    const starts = [0];
    for (let index = 0; index < text.length; index += 1) {
      if (text.charCodeAt(index) === 10) {
        starts.push(index + 1);
      }
    }
    return starts;
  }

  function lineAtOffset(starts, offset) {
    let low = 0;
    let high = starts.length - 1;

    while (low <= high) {
      const mid = (low + high) >> 1;
      if (starts[mid] <= offset) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    return Math.max(0, high) + 1;
  }

  function columnAtOffset(starts, offset) {
    const line = lineAtOffset(starts, offset);
    return offset - starts[line - 1] + 1;
  }

  function truncateValue(value, limit) {
    const text = String(value === null || value === undefined ? "" : value);
    const max = limit || 220;

    if (text.length <= max) {
      return text;
    }

    return `${text.slice(0, max - 3).trimEnd()}...`;
  }

  function evidenceLine(lineText) {
    const raw = typeof lineText === "string" ? lineText.replace(/\s+$/g, "") : "";
    return truncateValue(raw, 240);
  }

  /*
    Create an `add()` function bound to one file. Every finding produced by every
    language analyzer goes through this factory so required fields (file, line,
    evidence, explanation, suggestion, severity, rule, confidence, class and
    detection method) are present. Context lines are captured around the finding
    so the dashboard can show nearby source without retaining whole files.
  */
  function createFindingCollector(path, rawText, language) {
    const text = normalizeText(rawText);
    const lines = text.split("\n");
    const findings = [];

    function add(spec) {
      const data = spec || {};
      let lineNumber = Number.isInteger(data.line) && data.line >= 1 ? data.line : null;

      if (lineNumber && lines.length > 0 && lineNumber > lines.length) {
        lineNumber = lines.length;
      }

      let lineText = "";
      if (data.evidence !== undefined && data.evidence !== null) {
        lineText = evidenceLine(data.evidence);
      } else if (lineNumber) {
        lineText = evidenceLine(lines[lineNumber - 1] || "");
      }

      const severity = data.severity === "error" || data.severity === "info"
        ? data.severity
        : "warning";
      const category = data.category || "correctness";
      const languageId = data.language || language;
      const classification =
        normalizeClassification(data.classification) || defaultClassification(severity, category);
      const suggestion = data.suggestion || "Review this line and confirm whether the pattern is intentional.";
      const confidence =
        data.confidence === "high" || data.confidence === "low" ? data.confidence : "medium";
      const detectionMethod =
        data.detectionMethod ||
        `Built-in ${languageLabel(languageId)} static check (browser-side rule-based parser)`;

      const context = [];
      if (lineNumber) {
        const start = Math.max(1, lineNumber - 2);
        const end = Math.min(lines.length, lineNumber + 2);
        for (let lineNo = start; lineNo <= end; lineNo += 1) {
          context.push({
            line: lineNo,
            text: truncateValue(lines[lineNo - 1] || "", 220),
            target: lineNo === lineNumber,
          });
        }
      }

      findings.push({
        path,
        fileName: getBasename(path),
        verifiedInTree: true,
        line: lineNumber,
        column:
          lineNumber && Number.isInteger(data.column) && data.column >= 1
            ? data.column
            : null,
        language: languageId,
        severity,
        classification,
        classificationLabel: classificationLabel(classification),
        category,
        rule: data.rule,
        title: data.title,
        message: data.message,
        evidence: lineText || (lineNumber ? "(blank line)" : "(no source line available)"),
        context,
        explanation: data.message || "",
        suggestion,
        confidence,
        detectionMethod,
      });

      return findings[findings.length - 1];
    }

    return {
      path,
      language,
      text,
      lines,
      findings,
      add,
      lineText(lineNumber) {
        return lineNumber && lines[lineNumber - 1] !== undefined ? lines[lineNumber - 1] : "";
      },
    };
  }

  /*
    Select source files for static analysis. Every file in the discovered tree
    is classified into exactly one bucket (selected, skipped with a reason) so
    the Repository Scan Summary can account for all files without silently
    dropping any. Supported source files inside excluded/vendor folders or
    skipped for size/minified/binary reasons are still reported as skipped.
  */
  function selectSourceFiles(entries, options) {
    const opts = options || {};
    const extensionSummary = summarizeExtensions(entries);
    const limits = {
      maxFiles: Math.max(1, Number(opts.maxFiles) || LIMITS.MAX_FILES),
      maxFileBytes: Math.max(1, Number(opts.maxFileBytes) || LIMITS.MAX_FILE_BYTES),
      maxTotalBytes: Math.max(1, Number(opts.maxTotalBytes) || LIMITS.MAX_TOTAL_CHARS),
    };
    const sampleLimit = Math.max(1, Number(opts.skipSampleLimit) || 25);

    const blobs = (Array.isArray(entries) ? entries : []).filter(
      (entry) => entry && entry.type === "file" && typeof entry.path === "string" && entry.path
    );

    const seenPaths = new Set();
    const uniqueBlobs = [];
    blobs.forEach((entry) => {
      if (seenPaths.has(entry.path)) {
        return;
      }
      seenPaths.add(entry.path);
      uniqueBlobs.push(entry);
    });

    const counts = {
      excluded: 0,
      minified: 0,
      binary: 0,
      oversize: 0,
      empty: 0,
      unsupported: 0,
      nonSource: 0,
      fileLimit: 0,
      charLimit: 0,
    };
    const samples = {
      excluded: [],
      minified: [],
      binary: [],
      oversize: [],
      empty: [],
      unsupported: [],
      nonSource: [],
      fileLimit: [],
      charLimit: [],
    };

    function record(reason, path) {
      counts[reason] += 1;
      if (samples[reason] && samples[reason].length < sampleLimit) {
        samples[reason].push(path);
      }
    }

    let totalSourceFiles = 0;
    const candidates = [];

    uniqueBlobs.forEach((entry) => {
      const path = entry.path;
      const language = languageForPath(path);

      if (language) {
        totalSourceFiles += 1;
      }

      if (isExcludedPath(path)) {
        record("excluded", path);
        return;
      }

      if (!language) {
        const ext = getExtension(path);
        if (isBinaryPath(path)) {
          record("binary", path);
        } else if (ext && UNSUPPORTED_SOURCE_EXTENSIONS.has(ext)) {
          record("unsupported", path);
        } else {
          record("nonSource", path);
        }
        return;
      }

      if (isGeneratedPath(path)) {
        record("minified", path);
        return;
      }

      if (isBinaryPath(path)) {
        record("binary", path);
        return;
      }

      const size = entry.size !== null && entry.size !== undefined && Number.isFinite(Number(entry.size))
        ? Number(entry.size)
        : null;

      if (size !== null && size > limits.maxFileBytes) {
        record("oversize", path);
        return;
      }

      if (size === 0) {
        record("empty", path);
        return;
      }

      const depth = path.split("/").length;
      const inTest = isTestPath(path);
      const dir = getDirname(path);
      const topDir = dir ? dir.split("/")[0] : "";
      const shallowBonus = depth === 1 ? 0 : depth === 2 ? 2 : depth === 3 ? 4 : 7;
      const sizePenalty = size !== null && size > 50000 ? 2 : 0;
      const importantDir = /^(src|app|lib|source|pkg|cmd|internal|packages|modules)$/i.test(topDir)
        ? -2
        : 0;
      const entryName = getBasename(path).toLowerCase();
      const entryBonus = /^(index|main|app|server|cli|__init__)\.[a-z0-9]+$/.test(entryName) ? -1 : 0;
      const score = shallowBonus + (inTest ? 10 : 0) + sizePenalty + importantDir + entryBonus;

      candidates.push({
        path,
        size,
        language,
        score,
        topDir,
      });
    });

    candidates.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      if (a.path.length !== b.path.length) return a.path.length - b.path.length;
      return a.path.localeCompare(b.path);
    });

    const selected = [];
    const remaining = candidates.slice();
    const usedGroups = new Map();
    let selectedBytes = 0;

    while (remaining.length > 0) {
      if (selected.length >= limits.maxFiles) {
        break;
      }

      // Pick the next affordable candidate from the least-used top-level folder.
      let bestIndex = -1;
      let bestGroupCount = Infinity;
      const scanLimit = Math.min(remaining.length, 200);

      for (let index = 0; index < scanLimit; index += 1) {
        const candidate = remaining[index];
        const estimate = candidate.size === null ? 4000 : candidate.size;

        if (selectedBytes + estimate > limits.maxTotalBytes) {
          continue;
        }

        const groupCount = usedGroups.get(candidate.topDir || "(root)") || 0;
        if (groupCount < bestGroupCount) {
          bestGroupCount = groupCount;
          bestIndex = index;
          if (groupCount === 0) break;
        }
      }

      if (bestIndex === -1) {
        // Search further down the priority list before declaring the budget full.
        for (let index = 0; index < remaining.length; index += 1) {
          const candidate = remaining[index];
          const estimate = candidate.size === null ? 4000 : candidate.size;
          if (selectedBytes + estimate <= limits.maxTotalBytes) {
            bestIndex = index;
            break;
          }
        }
      }

      if (bestIndex === -1) {
        break;
      }

      const picked = remaining.splice(bestIndex, 1)[0];
      const estimate = picked.size === null ? 4000 : picked.size;
      selectedBytes += estimate;
      usedGroups.set(picked.topDir || "(root)", (usedGroups.get(picked.topDir || "(root)") || 0) + 1);
      selected.push(picked);
    }

    if (remaining.length > 0) {
      if (selected.length >= limits.maxFiles) {
        remaining.forEach((candidate) => record("fileLimit", candidate.path));
      } else {
        remaining.forEach((candidate) => record("charLimit", candidate.path));
      }
    }

    const skippedTotalLimitCount = counts.fileLimit + counts.charLimit;

    return {
      selected: selected.map((item) => ({
        path: item.path,
        size: item.size,
        language: item.language,
      })),
      discoveredCount: uniqueBlobs.length,
      totalSourceFiles,
      skippedExcludedCount: counts.excluded,
      skippedMinifiedCount: counts.minified,
      skippedBinaryCount: counts.binary,
      skippedOversizeCount: counts.oversize,
      skippedEmptyCount: counts.empty,
      skippedUnsupportedLanguageCount: counts.unsupported,
      skippedNonSourceCount: counts.nonSource,
      skippedFileLimitCount: counts.fileLimit,
      skippedCharLimitCount: counts.charLimit,
      skippedTotalLimitCount,
      skipSamples: samples,
      skipCounts: counts,
      limitReached: remaining.length > 0,
      selectedBytes,
      limits,
      skipSampleLimit: sampleLimit,
      detectedLanguageCounts: extensionSummary.languageCounts,
      unsupportedExtensions: extensionSummary.unsupportedExtensions,
      unsupportedFileCount: extensionSummary.unsupportedFileCount,
    };
  }

  function sortFindings(findings) {
    const severityRank = { error: 0, warning: 1, info: 2 };
    const rankFor = (severity) =>
      Object.prototype.hasOwnProperty.call(severityRank, severity) ? severityRank[severity] : 9;
    return findings.slice().sort((a, b) => {
      const sev = rankFor(a.severity) - rankFor(b.severity);
      if (sev !== 0) return sev;
      const pathCompare = a.path.localeCompare(b.path);
      if (pathCompare !== 0) return pathCompare;
      const lineA = a.line === null ? 0 : a.line;
      const lineB = b.line === null ? 0 : b.line;
      if (lineA !== lineB) return lineA - lineB;
      const colA = a.column === null ? 0 : a.column;
      const colB = b.column === null ? 0 : b.column;
      if (colA !== colB) return colA - colB;
      return String(a.rule).localeCompare(String(b.rule));
    });
  }

  window.RepoCodeUtils = Object.freeze({
    LIMITS,
    SOURCE_LANGUAGES,
    LANGUAGE_LABELS,
    CLASSIFICATIONS,
    CLASSIFICATION_ORDER,
    getBasename,
    getDirname,
    getExtension,
    languageForPath,
    languageLabel,
    normalizeClassification,
    classificationLabel,
    defaultClassification,
    summarizeExtensions,
    isExcludedPath,
    isMinifiedPath,
    isGeneratedPath,
    isBinaryPath,
    BINARY_EXTENSIONS,
    UNSUPPORTED_SOURCE_EXTENSIONS,
    isTestPath,
    isProbablyBinary,
    normalizeText,
    buildLineIndex,
    lineAtOffset,
    columnAtOffset,
    truncateValue,
    evidenceLine,
    createFindingCollector,
    selectSourceFiles,
    sortFindings,
  });
})();
