"use strict";

/*
  OpenSource Buddy — GitHub Repository Analyzer: URL parser + API client
  ----------------------------------------------------------------------
  Uses only the public GitHub REST API (https://api.github.com) and public
  raw file content (https://raw.githubusercontent.com). No API key, no paid
  API and no AI service are used.

  This module does not touch the page. It only parses GitHub links and
  fetches public data. It exposes one frozen global:

      window.RepoGitHub = {
        parseGitHubUrl,
        fetchRepository,
        fetchLanguages,
        fetchReadme,
        fetchTree,
        fetchIssues,
        fetchIssue,
        fetchRawFile,
        filterIssues,
        resetRateTracking,
        getRateSnapshot,
      };
*/

(function () {
  const API_ROOT = "https://api.github.com";
  const RAW_ROOT = "https://raw.githubusercontent.com";
  const MAX_README_CHARS = 80000;
  const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
  const NUMBER_PATTERN = /^[1-9][0-9]{0,9}$/;

  const FALLBACK_CONFIG = Object.freeze({
    fetchConcurrency: 4,
    fetchBatchSize: 16,
    maxTreeRequests: 24,
    maxTreeEntries: 100000,
    maxIssuePages: 5,
    maxLabelPages: 3,
    issuePerPage: 50,
    retryRawFetch: 1,
  });

  /* Read scan limits from the shared configuration when it is available. */
  function resolveConfig(overrides) {
    if (window.RepoConfig && typeof window.RepoConfig.resolve === "function") {
      try {
        return window.RepoConfig.resolve(overrides || {});
      } catch (error) {
        // Fall through to the local bounded defaults.
      }
    }
    return Object.assign({}, FALLBACK_CONFIG, overrides && typeof overrides === "object" ? overrides : {});
  }

  function createAbortError() {
    const error = new Error("Aborted");
    error.name = "AbortError";
    return error;
  }

  function waitForRetry(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        reject(createAbortError());
        return;
      }
      const timer = setTimeout(() => {
        if (signal && typeof signal.removeEventListener === "function") {
          signal.removeEventListener("abort", onAbort);
        }
        resolve();
      }, ms);
      function onAbort() {
        clearTimeout(timer);
        reject(createAbortError());
      }
      if (signal && typeof signal.addEventListener === "function") {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    });
  }

  /* In-memory snapshot of GitHub's rate-limit headers (core resource). */
  const rate = {
    observed: false,
    limit: null,
    remaining: null,
    resetSeconds: null,
    resetMs: null,
  };

  function createUserError(message, kind, status) {
    const error = new Error(message);
    error.userMessage = message;
    error.isUserError = true;

    if (kind) {
      error.kind = kind;
    }

    if (status) {
      error.status = status;
    }

    return error;
  }

  /* ----------------------------------------------------------------------
     Reading GitHub URLs
     ---------------------------------------------------------------------- */
  function parseGitHubUrl(rawValue) {
    const value = typeof rawValue === "string" ? rawValue.trim() : "";

    if (!value) {
      return {
        error:
          "Enter a public GitHub repository or issue URL first, for example https://github.com/owner/repo.",
      };
    }

    if (/\s/.test(value)) {
      return {
        error:
          "That does not look like a valid URL. Use a link like https://github.com/owner/repo.",
      };
    }

    let candidate = value;

    if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
      candidate = `https://${candidate}`;
    }

    let url;

    try {
      url = new URL(candidate);
    } catch (error) {
      return {
        error:
          "That does not look like a valid URL. Use a link like https://github.com/owner/repo.",
      };
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return {
        error: "Use a GitHub web link that starts with https://github.com/.",
      };
    }

    if (url.username || url.password || url.port) {
      return {
        error:
          "Use a standard GitHub link without a username, password, or custom port.",
      };
    }

    const host = url.hostname.toLowerCase();

    if (host !== "github.com" && host !== "www.github.com") {
      return {
        error:
          "Only public GitHub links are supported. The address must be on github.com.",
      };
    }

    let segments;

    try {
      segments = url.pathname
        .split("/")
        .filter(Boolean)
        .map((segment) => decodeURIComponent(segment));
    } catch (error) {
      return {
        error:
          "That GitHub URL contains invalid characters. Use a link like https://github.com/owner/repo.",
      };
    }

    if (segments.length === 0) {
      return {
        error:
          "That link points to GitHub's home page. Paste a repository URL like https://github.com/owner/repo.",
      };
    }

    if (segments.length === 1) {
      const profileName = segments[0].replace(/^@/, "");

      return {
        error:
          `That link points to a GitHub profile${profileName ? ` (@${profileName})` : ""}, not a repository. ` +
          "Paste a repository URL like https://github.com/owner/repo.",
        kind: "profile",
      };
    }

    let owner = segments[0];
    let repo = segments[1];

    if (repo.toLowerCase().endsWith(".git") && repo.length > 4) {
      repo = repo.slice(0, -4);
    }

    if (
      !OWNER_PATTERN.test(owner) ||
      !REPO_PATTERN.test(repo) ||
      repo === "." ||
      repo === ".."
    ) {
      return {
        error:
          "Check the owner and repository name in the link. Example: https://github.com/owner/repo.",
      };
    }

    const canonicalRepoUrl = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const apiBase = `${API_ROOT}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const third = segments.length >= 3 ? segments[2].toLowerCase() : "";
    const fourth = segments.length >= 4 ? segments[3] : "";

    if (third === "issues" && fourth) {
      if (!NUMBER_PATTERN.test(fourth)) {
        return {
          error:
            "The issue number in that link is not valid. Example: https://github.com/owner/repo/issues/123.",
        };
      }

      const issueNumber = Number(fourth);

      if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) {
        return {
          error:
            "The issue number in that link is not valid. Example: https://github.com/owner/repo/issues/123.",
        };
      }

      return {
        kind: "issue",
        owner,
        repo,
        issueNumber,
        pageUrl: `${canonicalRepoUrl}/issues/${issueNumber}`,
        repoPageUrl: canonicalRepoUrl,
        apiBase,
        issueApiUrl: `${apiBase}/issues/${issueNumber}`,
      };
    }

    if ((third === "pull" || third === "pulls") && fourth && NUMBER_PATTERN.test(fourth)) {
      return {
        error:
          "That link points to a pull request, which is a proposed code change rather than a repository or issue. " +
          `To analyze this project, paste its repository URL instead: ${canonicalRepoUrl}.`,
        kind: "pull-request",
        owner,
        repo,
        repoPageUrl: canonicalRepoUrl,
      };
    }

    if (third === "pull" && fourth && !NUMBER_PATTERN.test(fourth)) {
      return {
        error:
          "The pull request number in that link is not valid. Paste the repository URL like " +
          `${canonicalRepoUrl} instead.`,
        kind: "pull-request",
        owner,
        repo,
        repoPageUrl: canonicalRepoUrl,
      };
    }

    let note = "";

    if (segments.length > 2) {
      note = `The link points inside ${owner}/${repo}. The whole repository will be analyzed instead.`;
    }

    return {
      kind: "repository",
      owner,
      repo,
      pageUrl: canonicalRepoUrl,
      repoPageUrl: canonicalRepoUrl,
      apiBase,
      note,
    };
  }

  /* ----------------------------------------------------------------------
     Rate limit helpers
     ---------------------------------------------------------------------- */
  function resetRateTracking() {
    rate.observed = false;
    rate.limit = null;
    rate.remaining = null;
    rate.resetSeconds = null;
    rate.resetMs = null;
  }

  function getRateSnapshot() {
    return {
      observed: rate.observed,
      limit: rate.limit,
      remaining: rate.remaining,
      resetSeconds: rate.resetSeconds,
      resetMs: rate.resetMs,
    };
  }

  function updateRateTracking(response) {
    const remainingHeader = response.headers.get("x-ratelimit-remaining");

    if (remainingHeader === null) {
      return;
    }

    const remaining = Number(remainingHeader);
    const limitHeader = response.headers.get("x-ratelimit-limit");
    const resetHeader = response.headers.get("x-ratelimit-reset");

    if (!Number.isFinite(remaining)) {
      return;
    }

    const limit = limitHeader !== null ? Number(limitHeader) : rate.limit;
    const resetSeconds = resetHeader !== null ? Number(resetHeader) : rate.resetSeconds;
    const resetMs =
      Number.isFinite(resetSeconds) && resetSeconds > 0 ? resetSeconds * 1000 : rate.resetMs;

    if (rate.observed && rate.resetMs === resetMs && rate.remaining !== null) {
      // Parallel responses can arrive out of order. The smallest value is the
      // most up-to-date count for the current rate-limit window.
      rate.remaining = Math.min(rate.remaining, remaining);
    } else {
      rate.remaining = remaining;
    }

    rate.observed = true;
    rate.limit = Number.isFinite(limit) ? limit : rate.limit;
    rate.resetSeconds = Number.isFinite(resetSeconds) ? resetSeconds : rate.resetSeconds;
    rate.resetMs = resetMs;
  }

  function formatResetTime(response) {
    let resetMs = null;
    const resetHeader = response.headers.get("x-ratelimit-reset");
    const retryAfter = response.headers.get("retry-after");

    if (resetHeader !== null && Number.isFinite(Number(resetHeader))) {
      resetMs = Number(resetHeader) * 1000;
    } else if (retryAfter !== null && Number.isFinite(Number(retryAfter))) {
      resetMs = Date.now() + Number(retryAfter) * 1000;
    }

    if (resetMs && resetMs > Date.now()) {
      const resetTime = new Date(resetMs).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      return resetTime;
    }

    return "";
  }

  function describeHttpError(response, data, context) {
    const message = data && typeof data.message === "string" ? data.message : "";
    const status = response.status;
    const label = context || "data";

    if (status === 404) {
      if (context === "issue") {
        return createUserError(
          "We could not find that issue. Check that the repository and issue number are correct, and that the repository is public.",
          "not-found",
          404
        );
      }

      if (context === "repository") {
        return createUserError(
          "We could not find that repository. It may be private, deleted, renamed, or the URL may be wrong. Check that the repository is public and that the owner and name are spelled correctly.",
          "not-found",
          404
        );
      }

      return createUserError(
        `GitHub could not find the ${label} for this repository (HTTP 404).`,
        "not-found",
        404
      );
    }

    if (status === 410) {
      return createUserError(
        "Issues are not available for this repository (GitHub returned HTTP 410).",
        "issues-disabled",
        410
      );
    }

    if (status === 401) {
      return createUserError(
        "GitHub refused this request (HTTP 401). The repository may be private.",
        "forbidden",
        401
      );
    }

    if (status === 403 || status === 429) {
      const remaining = response.headers.get("x-ratelimit-remaining");
      const isRateLimit =
        status === 429 ||
        remaining === "0" ||
        /rate limit/i.test(message) ||
        /abuse/i.test(message) ||
        /secondary/i.test(message);

      if (isRateLimit) {
        const resetTime = formatResetTime(response);

        return createUserError(
          resetTime
            ? `GitHub's public API rate limit has been reached. Please try again after ${resetTime}.`
            : "GitHub's public API rate limit has been reached. Please wait a few minutes and try again.",
          "rate-limit",
          status
        );
      }

      return createUserError(
        `GitHub refused the request for ${label} (HTTP 403). The repository may be private, or GitHub may be limiting requests right now.`,
        "forbidden",
        status
      );
    }

    if (status === 451) {
      return createUserError(
        "GitHub could not provide this repository for legal reasons (HTTP 451).",
        "http",
        451
      );
    }

    return createUserError(
      `GitHub returned an error (HTTP ${status}) while loading the ${label}. Please try again in a moment.`,
      "http",
      status
    );
  }

  /* ----------------------------------------------------------------------
     Core API request helper
     ---------------------------------------------------------------------- */
  async function apiRequest(url, options) {
    const opts = options || {};
    const context = opts.context || "data";

    let response;

    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/vnd.github+json",
        },
        signal: opts.signal,
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw error;
      }

      throw createUserError(
        "We could not reach GitHub. Check your internet connection and try again.",
        "network"
      );
    }

    updateRateTracking(response);

    let data = null;

    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      if (opts.allow404 && response.status === 404) {
        return { notFound: true, status: 404, data, response };
      }

      throw describeHttpError(response, data, context);
    }

    return { notFound: false, status: response.status, data, response };
  }

  function decodeBase64Utf8(encoded) {
    if (typeof encoded !== "string" || !encoded) {
      return "";
    }

    const cleaned = encoded.replace(/[\r\n\s]/g, "");

    try {
      const binary = window.atob(cleaned);
      const bytes = new Uint8Array(binary.length);

      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }

      return new TextDecoder("utf-8").decode(bytes);
    } catch (error) {
      return "";
    }
  }

  /* ----------------------------------------------------------------------
     Repository endpoints
     ---------------------------------------------------------------------- */
  async function fetchRepository(parsed, signal) {
    const result = await apiRequest(parsed.apiBase, {
      signal,
      context: "repository",
    });
    const data = result.data;

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      typeof data.full_name !== "string"
    ) {
      throw createUserError(
        "GitHub sent repository data in an unexpected format. Please try again.",
        "format"
      );
    }

    if (data.private === true) {
      throw createUserError(
        "That repository is private, so its contents cannot be analyzed with public GitHub data.",
        "not-found"
      );
    }

    return data;
  }

  async function fetchLanguages(parsed, signal) {
    const result = await apiRequest(`${parsed.apiBase}/languages`, {
      signal,
      context: "languages",
    });
    const data = result.data;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return {};
    }

    const cleaned = {};
    const entries = Object.entries(data).slice(0, 30);

    entries.forEach(([name, bytes]) => {
      if (typeof name === "string" && name && Number.isFinite(Number(bytes)) && Number(bytes) > 0) {
        cleaned[name] = Number(bytes);
      }
    });

    return cleaned;
  }

  async function fetchReadme(parsed, signal) {
    const result = await apiRequest(`${parsed.apiBase}/readme`, {
      signal,
      context: "README",
      allow404: true,
    });

    if (result.notFound) {
      return { present: false };
    }

    const data = result.data;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { present: false };
    }

    let text = "";

    if (typeof data.content === "string" && data.content) {
      text = data.encoding === "base64" || data.encoding === undefined
        ? decodeBase64Utf8(data.content)
        : data.content;
    } else if (typeof data.download_url === "string") {
      try {
        const rawResponse = await fetch(data.download_url, { signal });
        if (rawResponse.ok) {
          text = await rawResponse.text();
        }
      } catch (error) {
        if (error && error.name === "AbortError") {
          throw error;
        }
      }
    }

    const truncated = text.length > MAX_README_CHARS;

    return {
      present: true,
      path: typeof data.path === "string" ? data.path : "README.md",
      htmlUrl:
        typeof data.html_url === "string"
          ? data.html_url
          : `${parsed.repoPageUrl}/blob/${encodeURIComponent("HEAD")}/${encodeURIComponent(data.path || "README.md")}`,
      size: Number.isFinite(Number(data.size)) ? Number(data.size) : text.length,
      text: truncated ? text.slice(0, MAX_README_CHARS) : text,
      truncated,
    };
  }

  function normalizeTreeItem(item, prefix) {
    if (
      !item ||
      typeof item.path !== "string" ||
      (item.type !== "blob" && item.type !== "tree")
    ) {
      return null;
    }

    const rawPath = item.path.replace(/^\/+|\/+$/g, "");
    if (!rawPath) {
      return null;
    }

    const fullPath = prefix ? `${prefix}/${rawPath}` : rawPath;

    return {
      path: fullPath,
      type: item.type === "tree" ? "tree" : "file",
      size: item.type === "blob" && Number.isFinite(Number(item.size)) ? Number(item.size) : null,
      sha: typeof item.sha === "string" ? item.sha : "",
    };
  }

  function validateTreeData(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.tree)) {
      throw createUserError(
        "GitHub sent file tree data in an unexpected format. Please try again.",
        "format"
      );
    }
  }

  /*
    Discover repository files with GitHub's recursive Git Trees endpoint.
    GitHub does not paginate the tree endpoint, but it can mark a large
    recursive response as truncated. In that case walk the tree one directory
    at a time (bounded by maxTreeRequests / maxTreeEntries) so nested folders
    are still discovered and partial coverage is reported honestly.
  */
  async function fetchTree(parsed, branch, signal, options) {
    const opts = options || {};
    const overrides = Object.assign({}, opts.config || {});
    if (opts.maxTreeRequests !== undefined) overrides.maxTreeRequests = opts.maxTreeRequests;
    if (opts.maxTreeEntries !== undefined) overrides.maxTreeEntries = opts.maxTreeEntries;
    const config = resolveConfig(overrides);
    const maxTreeRequests = Math.max(1, Number(config.maxTreeRequests) || FALLBACK_CONFIG.maxTreeRequests);
    const maxTreeEntries = Math.max(100, Number(config.maxTreeEntries) || FALLBACK_CONFIG.maxTreeEntries);
    const ref = encodeURIComponent(branch || "HEAD");

    const result = await apiRequest(
      `${parsed.apiBase}/git/trees/${ref}?recursive=1`,
      { signal, context: "file tree" }
    );
    const data = result.data;
    validateTreeData(data);

    const entries = [];
    const seen = new Map();
    let entryLimitReached = false;

    function addEntry(entry) {
      if (!entry) return false;
      const key = `${entry.type}:${entry.path}`;
      if (seen.has(key)) return false;
      if (entries.length >= maxTreeEntries) {
        entryLimitReached = true;
        return false;
      }
      seen.set(key, entry);
      entries.push(entry);
      return true;
    }

    data.tree.forEach((item) => {
      if (entryLimitReached) return;
      addEntry(normalizeTreeItem(item, ""));
    });

    const recursiveTruncated = data.truncated === true;
    let treeRequests = 1;
    let treeErrors = 0;
    let treeRateLimited = false;
    let treeMode = "recursive";

    if (!recursiveTruncated || entryLimitReached) {
      return {
        entries,
        truncated: recursiveTruncated || entryLimitReached,
        treeRequests,
        treeMode,
        treeErrors,
        treeRateLimited,
        entryLimitReached,
      };
    }

    // Directory-by-directory fallback for truncated recursive trees.
    treeMode = "recursive+directory-walk";
    let complete = false;
    let rootFailed = false;

    if (treeRequests < maxTreeRequests && !entryLimitReached) {
      const queue = [{ sha: branch || "HEAD", path: "" }];
      const queuedShas = new Set([String(branch || "HEAD")]);
      let queueIndex = 0;
      let stopped = false;
      let rootWalked = false;

      while (queueIndex < queue.length && treeRequests < maxTreeRequests && !stopped && !entryLimitReached) {
        const current = queue[queueIndex];
        queueIndex += 1;

        let treeResult;
        try {
          treeResult = await apiRequest(
            `${parsed.apiBase}/git/trees/${encodeURIComponent(current.sha)}`,
            { signal, context: "file tree" }
          );
        } catch (error) {
          if (error && error.name === "AbortError") {
            throw error;
          }
          treeErrors += 1;
          if (current.path === "") {
            rootFailed = true;
          }
          if (error && error.kind === "rate-limit") {
            treeRateLimited = true;
            stopped = true;
          }
          continue;
        }

        treeRequests += 1;
        const directoryData = treeResult.data;
        if (!directoryData || typeof directoryData !== "object" || !Array.isArray(directoryData.tree)) {
          treeErrors += 1;
          continue;
        }
        if (current.path === "") {
          rootWalked = true;
        }

        for (let index = 0; index < directoryData.tree.length; index += 1) {
          const entry = normalizeTreeItem(directoryData.tree[index], current.path);
          if (!entry) continue;
          addEntry(entry);
          if (entryLimitReached) {
            stopped = true;
            break;
          }
          if (entry.type === "tree") {
            const raw = directoryData.tree[index];
            const sha = raw && typeof raw.sha === "string" ? raw.sha : "";
            if (sha && !queuedShas.has(sha)) {
              queuedShas.add(sha);
              queue.push({ sha, path: entry.path });
            }
          }
        }
      }

      if (
        rootWalked &&
        !rootFailed &&
        !stopped &&
        !entryLimitReached &&
        treeErrors === 0 &&
        queueIndex >= queue.length
      ) {
        complete = true;
      }
    }

    return {
      entries,
      truncated: !complete,
      treeRequests,
      treeMode: complete ? treeMode : "recursive+partial-directory-walk",
      treeErrors,
      treeRateLimited,
      entryLimitReached,
    };
  }

  function normalizeIssue(rawIssue, parsed) {
    if (!rawIssue || typeof rawIssue !== "object") {
      return null;
    }

    const number = Number(rawIssue.number);

    if (!Number.isSafeInteger(number) || number < 1) {
      return null;
    }

    return {
      number,
      title:
        typeof rawIssue.title === "string" && rawIssue.title.trim()
          ? rawIssue.title.replace(/\s+/g, " ").trim()
          : "Untitled issue",
      state: String(rawIssue.state || "open").toLowerCase() === "closed" ? "closed" : "open",
      body: typeof rawIssue.body === "string" ? rawIssue.body.replace(/\r\n?/g, "\n") : "",
      author:
        rawIssue.user && typeof rawIssue.user.login === "string"
          ? rawIssue.user.login.trim()
          : "",
      labels: Array.isArray(rawIssue.labels)
        ? rawIssue.labels
            .map((label) => {
              if (typeof label === "string") {
                return { name: label.trim(), color: "" };
              }

              if (label && typeof label.name === "string") {
                return {
                  name: label.name.trim(),
                  color:
                    typeof label.color === "string"
                      ? label.color.replace(/^#/, "").trim()
                      : "",
                };
              }

              return null;
            })
            .filter((label) => label && label.name)
            .slice(0, 20)
        : [],
      comments: Number.isFinite(Number(rawIssue.comments)) ? Number(rawIssue.comments) : 0,
      updatedAt: typeof rawIssue.updated_at === "string" ? rawIssue.updated_at : "",
      createdAt: typeof rawIssue.created_at === "string" ? rawIssue.created_at : "",
      htmlUrl:
        typeof rawIssue.html_url === "string" && rawIssue.html_url
          ? rawIssue.html_url
          : `${parsed.repoPageUrl}/issues/${number}`,
      isPullRequest: Boolean(rawIssue.pull_request),
    };
  }

  function nextPageUrl(response) {
    if (!response || !response.headers || typeof response.headers.get !== "function") {
      return "";
    }

    const header = response.headers.get("link");

    if (!header) {
      return "";
    }

    const match = /<([^>]+)>;\s*rel="next"/i.exec(header);

    if (!match) {
      return "";
    }

    try {
      const next = new URL(match[1], API_ROOT);
      // Only follow GitHub API links; never follow a next link to another host.
      if (next.protocol !== "https:" || next.hostname.toLowerCase() !== "api.github.com") {
        return "";
      }
      return next.toString();
    } catch (error) {
      return "";
    }
  }

  /* Returns { issues, unavailable, reason, truncated, partial, errorMessage, pagesFetched }.
     Pull requests are filtered out. Follows GitHub's Link rel="next" pagination
     for a configurable, bounded number of pages. If a later page fails, earlier
     pages are kept and the result is marked partial. */
  async function fetchIssues(parsed, options) {
    const opts = options || {};
    const config = resolveConfig(opts.config || {});
    const params = new URLSearchParams();
    params.set("state", "open");
    params.set("per_page", String(opts.perPage || config.issuePerPage || 30));
    params.set("sort", "updated");
    params.set("direction", "desc");

    if (opts.labels) {
      params.set("labels", opts.labels);
    }

    const configuredPages = opts.labels ? config.maxLabelPages : config.maxIssuePages;
    const maxPages = Math.max(
      1,
      Math.min(20, Number(opts.maxPages) || Number(configuredPages) || 2)
    );
    const collected = [];
    let url = `${parsed.apiBase}/issues?${params.toString()}`;
    let pagesFetched = 0;
    let truncated = false;
    let partial = false;
    let errorMessage = "";

    while (url && pagesFetched < maxPages) {
      let result;

      try {
        result = await apiRequest(url, {
          signal: opts.signal,
          context: "issues",
        });
      } catch (error) {
        if (error && error.name === "AbortError") {
          throw error;
        }

        if (error && error.kind === "issues-disabled" && pagesFetched === 0) {
          return {
            issues: [],
            unavailable: true,
            reason: "disabled",
            pagesFetched,
            truncated: false,
            partial: false,
            errorMessage: "",
          };
        }

        if (pagesFetched > 0) {
          partial = true;
          errorMessage =
            error && error.userMessage
              ? error.userMessage
              : "A later page of issues could not be loaded.";
          break;
        }

        throw error;
      }

      const data = result.data;

      if (!Array.isArray(data)) {
        if (pagesFetched > 0) {
          partial = true;
          errorMessage = "GitHub sent issue data in an unexpected format on a later page.";
          break;
        }
        throw createUserError(
          "GitHub sent issue data in an unexpected format. Please try again.",
          "format"
        );
      }

      pagesFetched += 1;

      data.forEach((rawIssue) => {
        const issue = normalizeIssue(rawIssue, parsed);
        if (issue && !issue.isPullRequest) {
          collected.push(issue);
        }
      });

      const next = nextPageUrl(result.response);

      if (next && pagesFetched >= maxPages) {
        truncated = true;
        break;
      }

      url = next;
    }

    const seen = new Set();
    const issues = collected.filter((issue) => {
      if (seen.has(issue.number)) return false;
      seen.add(issue.number);
      return true;
    });

    return {
      issues,
      unavailable: false,
      reason: "",
      pagesFetched,
      truncated,
      partial,
      errorMessage,
    };
  }

  async function fetchIssue(parsed, issueNumber, signal) {
    const result = await apiRequest(`${parsed.apiBase}/issues/${issueNumber}`, {
      signal,
      context: "issue",
    });
    const data = result.data;

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw createUserError(
        "GitHub sent issue data in an unexpected format. Please try again.",
        "format"
      );
    }

    if (data.pull_request) {
      throw createUserError(
        "That link points to a pull request, not an issue. Paste a repository URL or a GitHub issue URL that uses /issues/ instead.",
        "pull-request"
      );
    }

    if (typeof data.title !== "string") {
      throw createUserError(
        "GitHub sent issue data in an unexpected format. Please try again.",
        "format"
      );
    }

    return normalizeIssue(data, parsed);
  }

  /* ----------------------------------------------------------------------
     Raw source content (does not use the REST API quota)
     ---------------------------------------------------------------------- */
  function encodePath(value) {
    return String(value)
      .split("/")
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join("/");
  }

  function buildRawFileUrl(parsed, branch, filePath) {
    return (
      `${RAW_ROOT}/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/` +
      `${encodePath(branch || "HEAD")}/${encodePath(filePath)}`
    );
  }

  async function fetchRawFile(parsed, branch, filePath, signal, options) {
    const opts = options || {};
    const retries = Math.max(0, Math.min(3, Number.isFinite(Number(opts.retries)) ? Number(opts.retries) : 0));
    const url = buildRawFileUrl(parsed, branch, filePath);
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (signal && signal.aborted) {
        throw createAbortError();
      }

      let response;

      try {
        response = await fetch(url, {
          method: "GET",
          headers: { Accept: "text/plain" },
          signal,
        });
      } catch (error) {
        if (error && error.name === "AbortError") {
          throw error;
        }

        lastError = createUserError(
          "Could not download the file from GitHub's raw content host.",
          "network"
        );

        if (attempt < retries) {
          await waitForRetry(120 * (attempt + 1), signal);
          continue;
        }
        throw lastError;
      }

      if (!response.ok) {
        let body = "";
        try {
          body = await response.text();
        } catch (error) {
          body = "";
        }

        const isRateLimit =
          response.status === 429 ||
          response.status === 403 ||
          /rate limit|abuse/i.test(body || "");
        const message = `GitHub returned HTTP ${response.status} for this file.`;
        lastError = createUserError(
          message,
          isRateLimit ? "rate-limit" : response.status === 404 ? "not-found" : "http",
          response.status
        );
        lastError.rateLimited = isRateLimit;
        lastError.path = filePath;
        lastError.retryAfter = response.headers.get("retry-after") || "";

        const retryable = response.status >= 500 && response.status <= 599;
        if (retryable && attempt < retries) {
          await waitForRetry(150 * (attempt + 1), signal);
          continue;
        }
        throw lastError;
      }

      return response.text();
    }

    throw lastError || createUserError(
      "Could not download the file from GitHub's raw content host.",
      "network"
    );
  }

  /*
    Download a list of raw files in bounded batches with a small concurrency
    pool and optional per-file retries. Results are handed to onBatch() after
    each batch and are not retained by this module, keeping browser memory
    bounded by one batch plus whatever the caller chooses to keep.
  */
  async function fetchRawFiles(parsed, branch, requests, options) {
    const opts = options || {};
    const config = resolveConfig(opts.config || {});
    const concurrency = Math.max(
      1,
      Math.min(12, Number(opts.concurrency) || Number(config.fetchConcurrency) || 4)
    );
    const batchSize = Math.max(
      1,
      Math.min(100, Number(opts.batchSize) || Number(config.fetchBatchSize) || 16)
    );
    const retries = Number.isFinite(Number(opts.retries))
      ? Math.max(0, Math.min(3, Number(opts.retries)))
      : Math.max(0, Math.min(3, Number(config.retryRawFetch) || 0));
    const list = Array.isArray(requests) ? requests.slice() : [];
    const onBatch = typeof opts.onBatch === "function" ? opts.onBatch : null;
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
    const summary = {
      total: list.length,
      completed: 0,
      succeeded: 0,
      failed: 0,
      rateLimited: 0,
      unavailable: 0,
      batches: 0,
    };

    for (let start = 0; start < list.length; start += batchSize) {
      if (opts.signal && opts.signal.aborted) {
        throw createAbortError();
      }

      const batch = list.slice(start, start + batchSize);
      const results = new Array(batch.length);
      let cursor = 0;

      async function worker() {
        while (cursor < batch.length) {
          const index = cursor;
          cursor += 1;
          const rawItem = batch[index];
          const request =
            rawItem && typeof rawItem === "object" ? rawItem : { path: String(rawItem || "") };

          try {
            const text = await fetchRawFile(parsed, branch, request.path, opts.signal, { retries });
            results[index] = { request, path: request.path, ok: true, text };
            summary.succeeded += 1;
          } catch (error) {
            if (error && error.name === "AbortError") {
              throw error;
            }
            const failure = error || createUserError("The file could not be downloaded.", "http");
            results[index] = { request, path: request.path, ok: false, error: failure };
            summary.failed += 1;
            if (
              failure.kind === "rate-limit" ||
              failure.rateLimited ||
              failure.status === 403 ||
              failure.status === 429
            ) {
              summary.rateLimited += 1;
            }
            if (failure.status === 404) {
              summary.unavailable += 1;
            }
          }

          summary.completed += 1;
          if (onProgress) {
            onProgress({
              completed: summary.completed,
              total: summary.total,
              path: request.path,
            });
          }
        }
      }

      const workers = [];
      const workerCount = Math.min(concurrency, batch.length);
      for (let index = 0; index < workerCount; index += 1) {
        workers.push(worker());
      }
      await Promise.all(workers);
      summary.batches += 1;
      if (onBatch) {
        onBatch(results, {
          batchIndex: start / batchSize,
          completed: summary.completed,
          total: summary.total,
        });
      }
    }

    return summary;
  }

  function filterIssues(issues, filterName) {
    if (!Array.isArray(issues)) {
      return [];
    }

    if (filterName === "good-first-issue") {
      return issues.filter((issue) =>
        issue.labels.some((label) => label.name.toLowerCase() === "good first issue")
      );
    }

    if (filterName === "help-wanted") {
      return issues.filter((issue) =>
        issue.labels.some((label) => label.name.toLowerCase() === "help wanted")
      );
    }

    return issues.slice();
  }

  window.RepoGitHub = Object.freeze({
    parseGitHubUrl,
    fetchRepository,
    fetchLanguages,
    fetchReadme,
    fetchTree,
    fetchIssues,
    fetchIssue,
    fetchRawFile,
    fetchRawFiles,
    filterIssues,
    normalizeIssue,
    buildRawFileUrl,
    resetRateTracking,
    getRateSnapshot,
  });
})();
