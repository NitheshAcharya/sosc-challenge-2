"use strict";

/*
  OpenSource Buddy — Repository Analyzer: scan configuration
  ---------------------------------------------------------
  Central place for configurable scan limits. Defaults keep scans bounded
  while covering substantially more files than the old tiny sample. Values
  can be overridden (in increasing priority) by:
    * values saved in localStorage by window.RepoConfig.saveSettings()
    * window.REPO_ANALYZER_CONFIG
    * URL query parameters such as ?raMaxFiles=200&raConcurrency=4
    * options.config passed to RepoCollect.collectReport()

  No network, DOM or repository code is touched here.
*/

(function () {
  const STORAGE_KEY = "opensource-buddy:repository-analyzer:scan-limits";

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
      Object.keys(parsed).forEach((key) => {
        const canonical = FIELD_ALIASES[key] || key;
        if (!Object.prototype.hasOwnProperty.call(DEFAULTS, canonical)) {
          return;
        }
        const value = clampValue(canonical, parsed[key]);
        if (value !== null) {
          output[canonical] = value;
        }
      });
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
      Object.keys(source).forEach((key) => {
        const canonical = FIELD_ALIASES[key] || key;
        if (!Object.prototype.hasOwnProperty.call(DEFAULTS, canonical)) {
          return;
        }
        const value = clampValue(canonical, source[key]);
        if (value !== null) {
          output[canonical] = value;
        }
      });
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
        const value = clampValue(canonical, params.get(param));
        if (value !== null) {
          output[canonical] = value;
        }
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
    Object.keys(overrides).forEach((key) => {
      const canonical = FIELD_ALIASES[key] || key;
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, canonical)) {
        return;
      }
      const value = clampValue(canonical, overrides[key]);
      if (value !== null) {
        output[canonical] = value;
      }
    });
    return output;
  }

  function resolve(overrides) {
    return Object.freeze(Object.assign(
      {},
      DEFAULTS,
      readPersisted(),
      readWindowConfig(),
      readQueryConfig(),
      normalizeOverrides(overrides)
    ));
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
    DEFAULTS,
    FIELD_ALIASES,
    resolve,
    saveSettings,
    clearSettings,
    codeLimits,
    readPersisted,
  });
})();
