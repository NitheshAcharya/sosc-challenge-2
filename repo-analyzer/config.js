"use strict";

/*
  OpenSource Buddy - Repository Analyzer: scan configuration
  ----------------------------------------------------------
  Central place for configurable scan limits. Defaults keep scans bounded
  while covering substantially more files than the old tiny sample. Values
  can be overridden (in increasing priority) by:
    * values saved in localStorage by window.RepoConfig.saveSettings()
    * window.REPO_ANALYZER_CONFIG
    * URL query parameters such as ?raScanMode=standard or ?raMaxFiles=200
    * options.config passed to RepoCollect.collectReport()

  Scan modes:
    * quick    - up to 120 supported source files (default, backwards compatible)
    * standard - up to 300 supported source files
    * deep     - up to 500 supported source files
  These are upper bounds, not guarantees: exclusions, file sizes, download
  failures and total character limits can reduce what is actually analysed.

  No network, DOM or repository code is touched here.
*/

(function () {
  const STORAGE_KEY = "opensource-buddy:repository-analyzer:scan-limits";

  const SCAN_MODES = Object.freeze({
    quick: Object.freeze({
      key: "quick",
      label: "Quick Scan",
      maxFiles: 120,
      description: "Up to 120 supported source files. Fastest; best for a first look.",
    }),
    standard: Object.freeze({
      key: "standard",
      label: "Standard Scan",
      maxFiles: 300,
      description: "Up to 300 supported source files. Balanced for medium repositories.",
    }),
    deep: Object.freeze({
      key: "deep",
      label: "Deep Scan",
      maxFiles: 500,
      description: "Up to 500 supported source files. Broadest coverage; slowest.",
    }),
  });

  const DEFAULT_MODE = "quick";

  const DEFAULTS = Object.freeze({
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
  });

  const BOUNDS = Object.freeze({
    maxFiles: [1, 2000],
    maxFileBytes: [256, 5000000],
    maxTotalChars: [1000, 50000000],
    maxFindings: [10, 5000],
    maxFindingsPerRule: [1, 1000],
    maxScanFiles: [1, 2000],
    maxConfigFiles: [0, 100],
    maxScanFileBytes: [256, 5000000],
    maxMarkers: [1, 1000],
    fetchConcurrency: [1, 12],
    fetchBatchSize: [1, 100],
    maxTreeRequests: [1, 500],
    maxTreeEntries: [100, 500000],
    maxTreeNodes: [50, 20000],
    maxChildrenPerDir: [10, 2000],
    maxIssuePages: [1, 20],
    maxLabelPages: [1, 20],
    issuePerPage: [10, 100],
    skipSampleLimit: [1, 200],
    failedFileSampleLimit: [1, 1000],
    retryRawFetch: [0, 3],
  });

  const FIELD_ALIASES = Object.freeze({
    scanMode: "scanMode",
    mode: "scanMode",
    maxFiles: "maxFiles",
    maxFileBytes: "maxFileBytes",
    maxTotalChars: "maxTotalChars",
    maxFindings: "maxFindings",
    maxFindingsPerRule: "maxFindingsPerRule",
    maxScanFiles: "maxScanFiles",
    maxConfigFiles: "maxConfigFiles",
    maxScanFileBytes: "maxScanFileBytes",
    maxMarkers: "maxMarkers",
    concurrency: "fetchConcurrency",
    fetchConcurrency: "fetchConcurrency",
    batchSize: "fetchBatchSize",
    fetchBatchSize: "fetchBatchSize",
    maxTreeRequests: "maxTreeRequests",
    maxTreeEntries: "maxTreeEntries",
    maxTreeNodes: "maxTreeNodes",
    maxChildrenPerDir: "maxChildrenPerDir",
    maxIssuePages: "maxIssuePages",
    maxLabelPages: "maxLabelPages",
    issuePerPage: "issuePerPage",
    skipSampleLimit: "skipSampleLimit",
    failedFileSampleLimit: "failedFileSampleLimit",
    retryRawFetch: "retryRawFetch",
  });

  const QUERY_PARAMS = Object.freeze({
    raScanMode: "scanMode",
    raMode: "scanMode",
    raMaxFiles: "maxFiles",
    raMaxFileBytes: "maxFileBytes",
    raMaxTotalChars: "maxTotalChars",
    raMaxFindings: "maxFindings",
    raMaxFindingsPerRule: "maxFindingsPerRule",
    raMaxScanFiles: "maxScanFiles",
    raMaxConfigFiles: "maxConfigFiles",
    raMaxMarkers: "maxMarkers",
    raConcurrency: "fetchConcurrency",
    raBatchSize: "fetchBatchSize",
    raMaxTreeRequests: "maxTreeRequests",
    raMaxTreeNodes: "maxTreeNodes",
    raMaxIssuePages: "maxIssuePages",
  });

  function normalizeScanMode(raw) {
    if (typeof raw !== "string") {
      return "";
    }
    const value = raw.trim().toLowerCase().replace(/[\s_-]+/g, "");
    if (value === "quick" || value === "quickmode") return "quick";
    if (value === "standard" || value === "standardmode" || value === "normal") return "standard";
    if (value === "deep" || value === "deepmode") return "deep";
    return "";
  }

  function modeLabel(mode) {
    const key = normalizeScanMode(mode) || DEFAULT_MODE;
    return SCAN_MODES[key].label;
  }

  function modeMaxFiles(mode) {
    const key = normalizeScanMode(mode) || DEFAULT_MODE;
    return SCAN_MODES[key].maxFiles;
  }

  /* Return a named mode when maxFiles matches one exactly, otherwise "custom". */
  function modeForMaxFiles(maxFiles) {
    const value = Number(maxFiles);
    const names = Object.keys(SCAN_MODES);
    for (let index = 0; index < names.length; index += 1) {
      if (SCAN_MODES[names[index]].maxFiles === value) {
        return names[index];
      }
    }
    return "custom";
  }

  function clampValue(key, raw) {
    if (raw === null || raw === undefined || raw === "") {
      return null;
    }

    const number = Number(raw);

    if (!Number.isFinite(number)) {
      return null;
    }

    const bounds = BOUNDS[key];
    const min = bounds ? bounds[0] : 0;
    const max = bounds ? bounds[1] : 1000000;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function normalizeField(target, key, raw) {
    const canonical = FIELD_ALIASES[key] || key;
    if (canonical === "scanMode") {
      const mode = normalizeScanMode(raw);
      if (mode) {
        target.scanMode = mode;
      }
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS, canonical)) {
      return;
    }
    const value = clampValue(canonical, raw);
    if (value !== null) {
      target[canonical] = value;
    }
  }

  function readPersisted() {
    const output = {};
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return output;
      }
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return output;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") {
        return output;
      }
      Object.keys(parsed).forEach((key) => normalizeField(output, key, parsed[key]));
    } catch (error) {
      // Ignore broken or unavailable storage; defaults still work.
    }
    return output;
  }

  function readWindowConfig() {
    const output = {};
    try {
      if (typeof window === "undefined") {
        return output;
      }
      const source = window.REPO_ANALYZER_CONFIG;
      if (!source || typeof source !== "object") {
        return output;
      }
      Object.keys(source).forEach((key) => normalizeField(output, key, source[key]));
    } catch (error) {
      // Ignore malformed global configuration.
    }
    return output;
  }

  function readQueryConfig() {
    const output = {};
    try {
      if (typeof window === "undefined" || !window.location || !window.location.search) {
        return output;
      }
      const params = new URLSearchParams(window.location.search);
      Object.keys(QUERY_PARAMS).forEach((param) => {
        if (!params.has(param)) {
          return;
        }
        const canonical = QUERY_PARAMS[param];
        normalizeField(output, canonical, params.get(param));
      });
    } catch (error) {
      // Ignore URL parsing errors.
    }
    return output;
  }

  function normalizeOverrides(overrides) {
    const output = {};
    if (!overrides || typeof overrides !== "object") {
      return output;
    }
    Object.keys(overrides).forEach((key) => normalizeField(output, key, overrides[key]));
    return output;
  }

  function resolve(overrides) {
    const layers = [
      readPersisted(),
      readWindowConfig(),
      readQueryConfig(),
      normalizeOverrides(overrides),
    ];
    const merged = Object.assign({}, DEFAULTS);
    let mode = DEFAULT_MODE;
    let modeLayer = -1;
    let maxFilesLayer = -1;

    layers.forEach((layer, layerIndex) => {
      if (Object.prototype.hasOwnProperty.call(layer, "scanMode")) {
        mode = layer.scanMode;
        modeLayer = layerIndex;
      }
      Object.keys(layer).forEach((key) => {
        if (key === "scanMode") {
          return;
        }
        if (Object.prototype.hasOwnProperty.call(DEFAULTS, key)) {
          merged[key] = layer[key];
          if (key === "maxFiles") {
            maxFilesLayer = layerIndex;
          }
        }
      });
    });

    // A scan mode chosen at a higher priority than an explicit maxFiles value
    // determines the file limit. An explicit maxFiles at the same or higher
    // priority is kept (for power users and existing URL overrides).
    if (modeLayer >= maxFilesLayer) {
      merged.maxFiles = SCAN_MODES[mode].maxFiles;
    }

    merged.scanMode = mode;
    return Object.freeze(merged);
  }

  function saveSettings(settings) {
    const normalized = normalizeOverrides(settings);
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch (error) {
      // Persisting settings is optional.
    }
    return normalized;
  }

  function clearSettings() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (error) {
      // Ignore storage errors.
    }
    return resolve();
  }

  function codeLimits(config) {
    const resolved = config && typeof config === "object" ? config : resolve();
    return Object.freeze({
      MAX_FILES: resolved.maxFiles,
      MAX_FILE_BYTES: resolved.maxFileBytes,
      MAX_FILE_CHARS: resolved.maxFileBytes,
      MAX_TOTAL_CHARS: resolved.maxTotalChars,
      MAX_FINDINGS: resolved.maxFindings,
      MAX_FINDINGS_PER_RULE: resolved.maxFindingsPerRule,
    });
  }

  window.RepoConfig = Object.freeze({
    STORAGE_KEY,
    SCAN_MODES,
    DEFAULT_MODE,
    DEFAULTS,
    FIELD_ALIASES,
    normalizeScanMode,
    modeLabel,
    modeMaxFiles,
    modeForMaxFiles,
    resolve,
    saveSettings,
    clearSettings,
    codeLimits,
    readPersisted,
  });
})();
