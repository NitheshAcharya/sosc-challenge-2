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

  /* Canonical severity scale used in reports and exports. Legacy analyzer
     severities (error / warning / info) are kept as a compatibility key so
     existing filters and counts keep working. */
  const SEVERITY_LEVELS = Object.freeze([
    "Critical",
    "High",
    "Medium",
    "Low",
    "Informational",
  ]);

  const SEVERITY_RANK = Object.freeze({
    Critical: 0,
    High: 1,
    Medium: 2,
    Low: 3,
    Informational: 4,
  });

  const REVIEW_LABELS = Object.freeze({
    confirmed: "Confirmed by rule",
    "manual-review": "Manual review needed",
  });

  function normalizeSeverity(value) {
    const raw = String(value === null || value === undefined ? "" : value)
      .trim()
      .toLowerCase();
    if (raw === "critical") return "Critical";
    if (raw === "high" || raw === "error") return "High";
    if (raw === "medium" || raw === "warning" || raw === "warn") return "Medium";
    if (raw === "low") return "Low";
    if (raw === "informational" || raw === "info" || raw === "note") return "Informational";
    return "Medium";
  }

  function legacySeverityFor(value) {
    const level = normalizeSeverity(value);
    if (level === "Critical" || level === "High") return "error";
    if (level === "Informational") return "info";
    return "warning";
  }

  function severityKeyFor(finding) {
    if (finding && (finding.severityKey === "error" || finding.severityKey === "warning" || finding.severityKey === "info")) {
      return finding.severityKey;
    }
    if (finding && (finding.legacySeverity === "error" || finding.legacySeverity === "warning" || finding.legacySeverity === "info")) {
      return finding.legacySeverity;
    }
    return legacySeverityFor(finding && finding.severity);
  }

  function severityRankFor(finding) {
    const level = normalizeSeverity(finding && finding.severity);
    return Object.prototype.hasOwnProperty.call(SEVERITY_RANK, level)
      ? SEVERITY_RANK[level]
      : SEVERITY_RANK.Medium;
  }

  function normalizeReviewStatus(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (raw === "confirmed" || raw === "confirmed-by-rule") return "confirmed";
    if (raw === "manual" || raw === "manual-review" || raw === "needs-review" || raw === "unconfirmed") {
      return "manual-review";
    }
    return "";
  }

  function reviewLabelFor(status) {
    return REVIEW_LABELS[status] || REVIEW_LABELS["manual-review"];
  }

  const WHY_IT_MATTERS = Object.freeze({
    security: "Security mistakes can expose data, let attackers run code, or weaken access control. This needs a careful human check before changing anything.",
    correctness: "Incorrect logic can make the program behave differently from what the author intended, especially for edge cases or unusual input.",
    "error-handling": "Errors that are ignored or hidden can turn a small failure into a crash or make debugging much harder.",
    syntax: "Syntax or parse errors can stop the file from loading or compiling at all.",
    accessibility: "Accessibility gaps can prevent people who use keyboards or assistive technology from using the interface.",
    resources: "Missing or broken resource paths can leave pages without styles, scripts or images.",
    maintainability: "Hard-to-follow or duplicated code is easier to break when someone changes it later.",
    performance: "Expensive patterns can slow the program down when data grows.",
    testing: "Automated tests help catch regressions, but missing tests are an opportunity, not proof of a bug.",
    dependency: "Dependency and manifest mismatches can make installs unreproducible or fail in a fresh environment.",
    configuration: "Configuration problems can cause surprising behaviour or make local setup harder to reproduce.",
    documentation: "Clear documentation helps new contributors install, run and trust the project.",
    structure: "A clear structure makes it easier to find where behaviour lives and to contribute safely.",
    analysis: "This is a note about the analysis itself, not a confirmed defect in the code.",
  });

  function whyItMattersFor(category, classification) {
    const key = String(category || "").toLowerCase();
    if (WHY_IT_MATTERS[key]) return WHY_IT_MATTERS[key];
    if (classification === "security-concern") return WHY_IT_MATTERS.security;
    if (classification === "documentation") return WHY_IT_MATTERS.documentation;
    if (classification === "confirmed-error") return WHY_IT_MATTERS.correctness;
    return "This pattern is worth reviewing because it can hide problems or surprise future maintainers, though it may be intentional in this context.";
  }

  const SECRET_PATTERNS = Object.freeze([
    [/(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g, "$1[REDACTED]$2"],
    [/((?:api[_-]?key|secret(?:[_-]?key)?|access[_-]?token|auth[_-]?token|token|password|passwd|pwd|client[_-]?secret|private[_-]?key)\s*[:=]\s*['"])([^'"\s]{4,})(['"])/gi, "$1[REDACTED]$3"],
    [/((?:DATABASE_URL|DB_PASSWORD|SECRET_KEY|AWS_SECRET_ACCESS_KEY|GROQ_API_KEY|OPENAI_API_KEY|GITHUB_TOKEN|API_KEY|AUTH_TOKEN)\s*[:=]\s*)([^\s'"`]{4,})/g, "$1[REDACTED]"],
    [/(Bearer\s+)[A-Za-z0-9._~+\/-]{8,}=*/g, "$1[REDACTED]"],
    [/\b(?:gsk_[A-Za-z0-9]{10,}|AIza[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{8,}|pk_(?:live|test)_[A-Za-z0-9]{8,}|rk_(?:live|test)_[A-Za-z0-9]{8,}|gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|xox[baprs]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{12,}|ASIA[0-9A-Z]{12,})\b/g, "[REDACTED]"],
    [/(https?:\/\/[^\/\s:@]+:)([^\/\s@]+)(@)/g, "$1[REDACTED]$3"],
  ]);

  /* Remove common secret-looking values before showing evidence, writing
     exports, or sending context to the optional AI assistant. */
  function redactSensitiveText(value) {
    let text = value === null || value === undefined ? "" : String(value);
    if (!text) return "";
    SECRET_PATTERNS.forEach(([pattern, replacement]) => {
      text = text.replace(pattern, replacement);
    });
    return text;
  }

  function redactDeep(value, depth) {
    if ((depth || 0) > 12) return "[truncated]";
    if (typeof value === "string") return redactSensitiveText(value);
    if (Array.isArray(value)) return value.map((item) => redactDeep(item, (depth || 0) + 1));
    if (value && typeof value === "object") {
      const out = {};
      Object.keys(value).forEach((key) => {
        if (/^(apiKey|api_key|secret|token|password|authorization)$/i.test(key)) {
          out[key] = "[REDACTED]";
        } else {
          out[key] = redactDeep(value[key], (depth || 0) + 1);
        }
      });
      return out;
    }
    return value;
  }

  function reviewStatusFor(data) {
    const explicit = normalizeReviewStatus(data && (data.reviewStatus || data.review));
    if (explicit) return explicit;
    if (data && data.confirmed === true) return "confirmed";
    if (data && data.confirmed === false) return "manual-review";
    const classification = data && data.classification;
    const confidence = data && data.confidence;
    if (classification === "confirmed-error" && confidence === "high") return "confirmed";
    return "manual-review";
  }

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
      lineText = redactSensitiveText(lineText);

      const legacyInput = data.legacySeverity || data.severityKey || data.severity;
      const severity = normalizeSeverity(data.severityLevel || data.severity || "warning");
      const severityKey =
        legacyInput === "error" || legacyInput === "warning" || legacyInput === "info"
          ? legacyInput
          : legacySeverityFor(severity);
      const category = data.category || "correctness";
      const languageId = data.language || language;
      const classification =
        normalizeClassification(data.classification) ||
        defaultClassification(severityKey, category);
      const suggestionText = data.suggestion || "Review this line and confirm whether the pattern is intentional.";
      const suggestion = redactSensitiveText(suggestionText);
      const confidence =
        data.confidence === "high" || data.confidence === "low" ? data.confidence : "medium";
      const detectionMethod =
        data.detectionMethod ||
        `Built-in ${languageLabel(languageId)} static check (browser-side rule-based parser)`;
      const message = redactSensitiveText(
        data.message || data.title || "Review this line in context."
      );
      const explanation = redactSensitiveText(
        data.explanation || data.beginnerExplanation || message
      );
      const whyItMatters = redactSensitiveText(
        data.whyItMatters || whyItMattersFor(category, classification)
      );
      const reviewStatus = reviewStatusFor(Object.assign({}, data, {
        classification,
        confidence,
      }));

      const context = [];
      if (lineNumber) {
        const start = Math.max(1, lineNumber - 2);
        const end = Math.min(lines.length, lineNumber + 2);
        for (let lineNo = start; lineNo <= end; lineNo += 1) {
          context.push({
            line: lineNo,
            text: redactSensitiveText(truncateValue(lines[lineNo - 1] || "", 220)),
            target: lineNo === lineNumber,
          });
        }
      }

      findings.push({
        path,
        filePath: path,
        fileName: getBasename(path),
        verifiedInTree: true,
        line: lineNumber,
        column:
          lineNumber && Number.isInteger(data.column) && data.column >= 1
            ? data.column
            : null,
        language: languageId,
        severity,
        severityKey,
        legacySeverity: severityKey,
        severityLabel: severity,
        classification,
        classificationLabel: classificationLabel(classification),
        category,
        rule: data.rule,
        title: redactSensitiveText(data.title || "Code finding"),
        message,
        evidence: lineText || (lineNumber ? "(blank line)" : "(no source line available)"),
        context,
        explanation,
        beginnerExplanation: explanation,
        whyItMatters,
        suggestion,
        suggestedCorrection: redactSensitiveText(data.suggestedCorrection || suggestion),
        confidence,
        reviewStatus,
        confirmed: reviewStatus === "confirmed",
        reviewLabel: reviewLabelFor(reviewStatus),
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
      const lowerPath = path.toLowerCase();
      const topDir = dir ? dir.split("/")[0] : "";
      const entryName = getBasename(path).toLowerCase();
      const isEntry =
        /^(index|main|app|server|cli|__init__|manage|wsgi|asgi|program|application|bootstrap)\.[a-z0-9]+$/.test(entryName) ||
        /(^|\/)(cmd\/[^/]+\/main\.go|src\/main\.(java|kt|c|cc|cpp)|main\.(c|cc|cpp|rs))$/i.test(path);
      const isImportantModule =
        /(^|\/)(auth|authentication|authorization|login|security|routes?|routers?|api|controllers?|handlers?|db|database|models?|schema|config|configs|settings|middleware|services?|core|server|controllers)(\/|\.|$)/i.test(lowerPath);
      const isDocs = /(^|\/)(docs?|documentation|examples?|samples?)\//i.test(lowerPath);
      const priority = inTest
        ? "tests"
        : isEntry
        ? "entry"
        : isDocs
        ? "docs"
        : isImportantModule
        ? "important-module"
        : "source";
      const priorityReason = inTest
        ? "Test file (useful, but lower priority than application code within a limited scan)"
        : isEntry
        ? "Likely entry point or startup file"
        : isDocs
        ? "Documentation or example source file"
        : isImportantModule
        ? "Important module area (auth, routing, API, database, config, middleware, services or core)"
        : "Regular source file";
      const shallowBonus = depth === 1 ? 0 : depth === 2 ? 2 : depth === 3 ? 4 : 7;
      const sizePenalty = size !== null && size > 50000 ? 2 : 0;
      const importantDir = /^(src|app|lib|source|pkg|cmd|internal|packages|modules)$/i.test(topDir)
        ? -4
        : /^(docs?|documentation|examples?|samples?|vendor|node_modules)$/i.test(topDir)
        ? 12
        : 0;
      const priorityBonus =
        priority === "entry" ? -24 :
        priority === "important-module" ? -14 :
        priority === "tests" ? 22 :
        priority === "docs" ? 16 : 0;
      const entryBonus = isEntry ? -4 : 0;
      const score = shallowBonus + priorityBonus + sizePenalty + importantDir + entryBonus;

      candidates.push({
        path,
        size,
        language,
        score,
        topDir,
        priority,
        priorityReason,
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
    const selectedPriorityCounts = {};
    selected.forEach((item) => {
      selectedPriorityCounts[item.priority] = (selectedPriorityCounts[item.priority] || 0) + 1;
    });

    return {
      selected: selected.map((item) => ({
        path: item.path,
        size: item.size,
        language: item.language,
        priority: item.priority,
        priorityReason: item.priorityReason,
      })),
      selectedPriorityCounts,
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
    return findings.slice().sort((a, b) => {
      const sev = severityRankFor(a) - severityRankFor(b);
      if (sev !== 0) return sev;
      const legacyA = severityKeyFor(a);
      const legacyB = severityKeyFor(b);
      const legacyOrder = { error: 0, warning: 1, info: 2 };
      if (sev === 0 && legacyOrder[legacyA] !== legacyOrder[legacyB]) {
        return (legacyOrder[legacyA] || 0) - (legacyOrder[legacyB] || 0);
      }
      const pathCompare = String(a.path || "").localeCompare(String(b.path || ""));
      if (pathCompare !== 0) return pathCompare;
      const lineA = a.line === null || a.line === undefined ? 0 : a.line;
      const lineB = b.line === null || b.line === undefined ? 0 : b.line;
      if (lineA !== lineB) return lineA - lineB;
      const colA = a.column === null || a.column === undefined ? 0 : a.column;
      const colB = b.column === null || b.column === undefined ? 0 : b.column;
      if (colA !== colB) return colA - colB;
      return String(a.rule || "").localeCompare(String(b.rule || ""));
    });
  }

  /* Attach the required beginner-friendly fields and canonical severity to
     findings that do not come from the source-code collector (repository,
     documentation, dependency and architecture checks). */
  function normalizeFinding(finding, defaults) {
    const source = Object.assign({}, finding || {});
    const base = defaults || {};
    const category = String(source.category || base.category || "configuration");
    const rawSeverity = source.severity || source.severityLevel || source.tone || base.severity;
    let severity;
    if (rawSeverity === "good" || rawSeverity === "info" || rawSeverity === "muted" || rawSeverity === "neutral") {
      severity = normalizeSeverity(rawSeverity === "good" ? "Informational" : rawSeverity === "info" ? "Low" : "Informational");
    } else if (rawSeverity === "warn") {
      severity = "Medium";
    } else {
      severity = normalizeSeverity(rawSeverity || "Low");
    }
    if (source.severityLevel) severity = normalizeSeverity(source.severityLevel);
    const severityKey = severityKeyFor({ severity, severityKey: source.severityKey, legacySeverity: source.legacySeverity });
    const confidence =
      source.confidence === "high" || source.confidence === "low" ? source.confidence : "medium";
    const classification =
      normalizeClassification(source.classification) ||
      defaultClassification(severityKey, category);
    const reviewStatus =
      normalizeReviewStatus(source.reviewStatus) ||
      (source.confirmed === true ? "confirmed" : source.confirmed === false ? "manual-review" : source.tone === "good" ? "confirmed" : "manual-review");
    const message = redactSensitiveText(source.message || source.detail || source.title || "");
    const suggestion = redactSensitiveText(
      source.suggestion || source.suggestedCorrection || base.suggestion || "Review the cited evidence and confirm whether a change is needed."
    );
    const path = typeof source.path === "string" ? source.path : typeof source.file === "string" ? source.file : "";
    const line = Number.isFinite(Number(source.line)) && Number(source.line) > 0 ? Number(source.line) : null;
    return Object.assign({}, source, {
      path,
      filePath: path,
      fileName: path ? getBasename(path) : "",
      line,
      column: Number.isFinite(Number(source.column)) && Number(source.column) > 0 ? Number(source.column) : null,
      severity,
      severityKey,
      legacySeverity: severityKey,
      severityLabel: severity,
      category,
      title: redactSensitiveText(source.title || "Finding"),
      message,
      detail: redactSensitiveText(source.detail || message),
      evidence: redactSensitiveText(source.evidence || source.detail || source.title || ""),
      beginnerExplanation: redactSensitiveText(source.beginnerExplanation || source.explanation || message),
      explanation: redactSensitiveText(source.explanation || source.beginnerExplanation || message),
      whyItMatters: redactSensitiveText(source.whyItMatters || whyItMattersFor(category, classification)),
      suggestion,
      suggestedCorrection: redactSensitiveText(source.suggestedCorrection || suggestion),
      confidence,
      classification,
      classificationLabel:
        source.classificationLabel || classificationLabel(classification),
      reviewStatus,
      confirmed: reviewStatus === "confirmed",
      reviewLabel: reviewLabelFor(reviewStatus),
      detectionMethod:
        source.detectionMethod || base.detectionMethod || "Rule-based check over GitHub data and fetched text",
    });
  }

  function findingDedupeKey(finding) {
    if (!finding) return "";
    return [
      finding.path || finding.filePath || "",
      finding.rule || finding.title || "",
      finding.line === null || finding.line === undefined ? "" : finding.line,
      finding.column === null || finding.column === undefined ? "" : finding.column,
      String(finding.message || finding.detail || "").slice(0, 120),
    ].join("|");
  }

  function dedupeFindings(findings) {
    const seen = new Set();
    const output = [];
    (Array.isArray(findings) ? findings : []).forEach((finding) => {
      const key = findingDedupeKey(finding);
      if (!key || seen.has(key)) return;
      seen.add(key);
      output.push(finding);
    });
    return output;
  }

  function countBySeverityLevels(findings) {
    const counts = {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
      Informational: 0,
      total: 0,
    };
    (Array.isArray(findings) ? findings : []).forEach((finding) => {
      const level = normalizeSeverity(finding && finding.severity);
      counts[level] = (counts[level] || 0) + 1;
      counts.total += 1;
    });
    return counts;
  }

  window.RepoCodeUtils = Object.freeze({
    LIMITS,
    SOURCE_LANGUAGES,
    LANGUAGE_LABELS,
    CLASSIFICATIONS,
    CLASSIFICATION_ORDER,
    SEVERITY_LEVELS,
    SEVERITY_RANK,
    REVIEW_LABELS,
    normalizeSeverity,
    legacySeverityFor,
    severityKeyFor,
    severityRankFor,
    normalizeReviewStatus,
    reviewLabelFor,
    whyItMattersFor,
    redactSensitiveText,
    redactDeep,
    normalizeFinding,
    findingDedupeKey,
    dedupeFindings,
    countBySeverityLevels,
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
