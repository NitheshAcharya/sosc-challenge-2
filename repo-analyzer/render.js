"use strict";

/*
  OpenSource Buddy — Repository Analyzer: dashboard rendering (part 1)
  --------------------------------------------------------------------
  Overview, repository header, codebase explorer, file details, README,
  languages and health cards. All API/README text is written with
  textContent or DOM builders — never as HTML.
*/

(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const nodeStore = new Map();

  function el(tagName, className, text) {
    const element = document.createElement(tagName);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  function makeIcon(name) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", `ra-icon ra-icon--${name}`);

    const paths = {
      chevron: ["m9 6 6 6-6 6"],
      folder: [
        "M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2h7.2a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z",
      ],
      file: ["M7 3.5h6.5L18 8v12.5H7V3.5Z", "M13.2 3.8V8.3H17.6"],
      external: ["M7 17 17 7", "M8 7h9v9"],
      star: ["m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.6-5 2.6 1-5.6-4.1-4 5.6-.8L12 3.8Z"],
    };

    (paths[name] || paths.file).forEach((d) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });

    return svg;
  }

  function encodePath(value, keepSlash) {
    return String(value || "")
      .split("/")
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join(keepSlash === false ? "" : "/");
  }

  function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toLocaleString("en-US") : "0";
  }

  function setText(element, text) {
    if (element) {
      element.textContent = text;
    }
  }

  function clear(element) {
    if (element) {
      element.replaceChildren();
    }
  }

  function buildBlobUrl(report, path) {
    const repo = report.repo || {};
    const base =
      typeof repo.html_url === "string" && repo.html_url
        ? repo.html_url
        : report.parsed.repoPageUrl;
    const branch = repo.default_branch || "main";
    return `${base}/blob/${encodePath(branch)}/${encodePath(path)}`;
  }

  function safeWebUrl(value) {
    const text = typeof value === "string" ? value.trim() : "";
    if (/^https?:\/\//i.test(text)) {
      return text;
    }
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(text)) {
      return `https://${text}`;
    }
    return "";
  }

  /* ----------------------------------------------------------------------
     Header, notices and overview
     ---------------------------------------------------------------------- */
  function renderHeader(report, elements) {
    const repo = report.repo || {};
    const fullName = repo.full_name || `${report.parsed.owner}/${report.parsed.repo}`;

    setText(elements.repoName, repo.name || report.parsed.repo);
    setText(elements.repoFullname, fullName);

    if (elements.repoLink) {
      elements.repoLink.href =
        typeof repo.html_url === "string" && repo.html_url
          ? repo.html_url
          : report.parsed.repoPageUrl;
      elements.repoLink.target = "_blank";
      elements.repoLink.rel = "noopener noreferrer";
    }

    const description =
      typeof repo.description === "string" && repo.description.trim()
        ? repo.description.replace(/\s+/g, " ").trim()
        : "No description was set for this repository on GitHub.";
    setText(elements.repoDescription, description);
    elements.repoDescription.classList.toggle(
      "is-empty",
      !(typeof repo.description === "string" && repo.description.trim())
    );

    setText(elements.stars, formatNumber(repo.stargazers_count));
    setText(elements.forks, formatNumber(repo.forks_count));
    setText(elements.openCount, formatNumber(repo.open_issues_count));
    setText(elements.branchBadge, `Branch: ${repo.default_branch || "unknown"}`);

    if (report.kind === "issue") {
      const issueNumber = report.parsed.issueNumber;
      const prefix = `Issue link detected \u2014 analyzing ${fullName} and loading issue #${issueNumber} into the Contribution Assistant.`;
      setText(elements.modeNote, report.parsed.note ? `${prefix} ${report.parsed.note}` : prefix);
    } else {
      const prefix = "Repository link detected \u2014 analyzing the whole repository.";
      setText(elements.modeNote, report.parsed.note ? report.parsed.note : prefix);
    }

    const rate = report.rate;

    if (
      rate &&
      rate.observed &&
      rate.remaining !== null &&
      rate.limit !== null &&
      Number.isFinite(Number(rate.remaining)) &&
      Number.isFinite(Number(rate.limit))
    ) {
      let text = `GitHub API quota: ${rate.remaining} of ${rate.limit} requests remaining this hour.`;

      if (rate.remaining <= 0 && rate.resetMs) {
        const resetTime = new Date(rate.resetMs).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        text = `GitHub API quota: 0 of ${rate.limit} requests remaining this hour. It resets around ${resetTime}.`;
      }

      setText(elements.rate, text);
      elements.rate.hidden = false;
    } else {
      setText(elements.rate, "");
      elements.rate.hidden = true;
    }

    clear(elements.noticeList);

    if (report.warnings.length > 0) {
      report.warnings.forEach((warning) => {
        elements.noticeList.appendChild(el("li", "", warning));
      });
      elements.notice.hidden = false;
    } else {
      elements.notice.hidden = true;
    }
  }

  function renderOverview(report, elements) {
    const repo = report.repo || {};
    const parsed = report.parsed;

    setText(elements.purpose, report.purpose);

    setText(elements.factOwner, report.ownerLogin || parsed.owner);
    setText(elements.factStars, formatNumber(repo.stargazers_count));
    setText(elements.factForks, formatNumber(repo.forks_count));
    setText(
      elements.factOpen,
      `${formatNumber(repo.open_issues_count)} open item(s) (includes pull requests)`
    );
    setText(elements.factBranch, repo.default_branch || "Unknown");
    setText(elements.factLicense, report.licenseName || "Not detected");
    setText(elements.factCreated, window.RepoAnalysis.formatDate(repo.created_at) || "Unknown");
    setText(elements.factUpdated, window.RepoAnalysis.formatDate(repo.updated_at) || "Unknown");
    setText(
      elements.factSize,
      repo.size !== undefined && repo.size !== null
        ? window.RepoAnalysis.formatBytes(Number(repo.size) * 1024) || "Unknown"
        : "Unknown"
    );

    clear(elements.factHomepage);
    const homepageUrl = safeWebUrl(repo.homepage);

    if (homepageUrl) {
      const link = el("a", "ra-inline-link");
      link.href = homepageUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = repo.homepage.trim();
      elements.factHomepage.appendChild(link);
    } else {
      elements.factHomepage.textContent = "None listed";
    }

    const topics = Array.isArray(repo.topics)
      ? repo.topics.filter((topic) => typeof topic === "string" && topic.trim()).slice(0, 10)
      : [];
    setText(elements.factTopics, topics.length > 0 ? topics.join(", ") : "None listed");

    clear(elements.overviewLanguages);

    if (report.languageList.length === 0) {
      elements.overviewLanguages.appendChild(
        el("p", "ra-empty-inline", "Language breakdown was not available from GitHub.")
      );
    } else {
      report.languageList.forEach((language) => {
        const chip = el(
          "span",
          "ra-lang-chip",
          language.estimatedFromFiles
            ? `${language.name} ${language.percent}% (est. from files)`
            : language.estimated
              ? `${language.name} (primary)`
              : `${language.name} ${language.percent}%`
        );
        chip.style.setProperty("--lang-share", `${Math.max(4, Math.min(100, language.percent))}%`);
        elements.overviewLanguages.appendChild(chip);
      });
    }

    clear(elements.overviewImportant);

    if (report.importantFiles.length === 0) {
      elements.overviewImportant.appendChild(
        el(
          "li",
          "ra-empty-inline",
          report.treeAvailable
            ? "No important files were identified from the visible file names."
            : "The file tree was not loaded, so important files could not be listed."
        )
      );
    } else {
      report.importantFiles.slice(0, 6).forEach((file) => {
        const item = el("li", "ra-overview-file");
        const button = el("button", "ra-overview-file-button");
        button.type = "button";
        button.dataset.filePath = file.path;
        button.dataset.openFile = "true";
        button.appendChild(el("span", "ra-file-name", file.path));
        button.appendChild(el("span", "ra-file-purpose", file.purpose));
        item.appendChild(button);
        elements.overviewImportant.appendChild(item);
      });
    }
  }

  /* ----------------------------------------------------------------------
     Analysis coverage and tool reporting
     ---------------------------------------------------------------------- */
  function formatDuration(ms) {
    if (window.RepoExport && typeof window.RepoExport.formatDuration === "function") {
      return window.RepoExport.formatDuration(ms);
    }
    const value = Math.max(0, Number(ms) || 0);
    if (value < 1000) return `${value} ms`;
    const seconds = Math.round(value / 100) / 10;
    return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  }

  function renderDashboard(report, elements) {
    if (!elements || !elements.dashRepo) {
      return;
    }
    const metrics = report.metrics || {};
    const summary = report.scanSummary || {};
    const repo = report.repo || {};
    const parsed = report.parsed || {};
    const severity = metrics.findingsBySeverity || {};
    const repoName =
      metrics.repository ||
      repo.full_name ||
      (parsed.owner && parsed.repo ? `${parsed.owner}/${parsed.repo}` : "Unknown");
    const modeLabel =
      metrics.scanModeLabel ||
      summary.scanModeLabel ||
      (window.RepoConfig && typeof window.RepoConfig.modeLabel === "function"
        ? window.RepoConfig.modeLabel(metrics.scanMode || summary.scanMode)
        : "");
    setText(elements.dashRepo, repoName);
    setText(elements.dashBranch, metrics.defaultBranch || repo.default_branch || "Unknown");
    setText(elements.dashMode, modeLabel || "Quick Scan");
    setText(
      elements.dashDuration,
      formatDuration(
        metrics.scanDurationMs !== undefined ? metrics.scanDurationMs : report.scanDurationMs
      )
    );
    setText(elements.dashDiscovered, formatNumber(metrics.discovered || summary.discovered || 0));
    setText(elements.dashSupported, formatNumber(metrics.supported || summary.supported || 0));
    setText(elements.dashSelected, formatNumber(metrics.selected || summary.selected || 0));
    setText(elements.dashAnalyzed, formatNumber(metrics.analyzed || summary.analyzed || 0));
    setText(elements.dashSkipped, formatNumber(metrics.skipped || summary.skipped || 0));
    setText(elements.dashFailed, formatNumber(metrics.failed || summary.failed || 0));
    const coverage =
      metrics.coveragePercent !== undefined
        ? Number(metrics.coveragePercent) || 0
        : Number(summary.coveragePercent) || 0;
    setText(elements.dashCoverage, `${coverage}%`);
    const languages = Array.isArray(metrics.languagesDetected)
      ? metrics.languagesDetected
      : (report.languageList || []).map((language) => language.name).filter(Boolean);
    setText(elements.dashLanguages, languages.length ? languages.join(", ") : "None detected");
    setText(
      elements.dashSeverity,
      `Critical ${Number(severity.Critical) || 0} · High ${Number(severity.High) || 0} · Medium ${
        Number(severity.Medium) || 0
      } · Low ${Number(severity.Low) || 0} · Informational ${Number(severity.Informational) || 0} (total ${
        Number(severity.total) || 0
      })`
    );
    setText(
      elements.dashCoverageNote,
      `Coverage = Successfully analysed files / Supported files selected for analysis × 100 (${formatNumber(
        metrics.analyzed || summary.analyzed || 0
      )} / ${formatNumber(
        metrics.selected || summary.selected || 0
      )} × 100 = ${coverage}%). Coverage is processing coverage, not bug-detection accuracy. Scan mode limits are upper bounds, not guarantees.`
    );
  }

  function renderScanSummary(report, elements) {
    if (!elements || !elements.scanDiscovered) {
      return;
    }

    const analysis = report.staticAnalysis || null;
    const summary =
      (report && report.scanSummary) ||
      (analysis && analysis.scanSummary) ||
      null;

    if (!summary) {
      setText(elements.scanCoverageNote, "Repository scan summary is unavailable for this run.");
      ["scanDiscovered", "scanSupported", "scanSelected", "scanAnalyzed", "scanSkipped", "scanFailed", "scanCoverage"].forEach((key) => {
        if (elements[key]) setText(elements[key], "0");
      });
      clear(elements.scanReasons);
      clear(elements.scanFailures);
      elements.scanReasons.appendChild(el("li", "ra-empty-inline", "No scan summary data was produced."));
      return;
    }

    setText(elements.scanDiscovered, formatNumber(summary.discovered || 0));
    setText(elements.scanSupported, formatNumber(summary.supported || 0));
    if (elements.scanSelected) setText(elements.scanSelected, formatNumber(summary.selected || 0));
    setText(elements.scanAnalyzed, formatNumber(summary.analyzed || 0));
    setText(elements.scanSkipped, formatNumber(summary.skipped || 0));
    setText(elements.scanFailed, formatNumber(summary.failed || 0));
    setText(elements.scanCoverage, `${summary.coveragePercent || 0}%`);
    if (elements.scanDuration) {
      const durationMs =
        summary.durationMs !== undefined
          ? summary.durationMs
          : report.scanDurationMs !== undefined
          ? report.scanDurationMs
          : report.metrics && report.metrics.scanDurationMs;
      setText(elements.scanDuration, formatDuration(durationMs));
    }

    const lim = summary.limits || {};
    const tree = summary.tree || {};
    const modeLabel =
      summary.scanModeLabel ||
      (window.RepoConfig && typeof window.RepoConfig.modeLabel === "function"
        ? window.RepoConfig.modeLabel(summary.scanMode)
        : "") ||
      "";
    let note =
      `${formatNumber(summary.analyzed || 0)} of ${formatNumber(
        summary.selected || 0
      )} selected supported source file(s) analyzed (${summary.coveragePercent || 0}% of selected supported source files; ${formatNumber(
        summary.supported || 0
      )} supported source files exist in the tree; ${summary.discoveredCoveragePercent || 0}% of all discovered files). ` +
      `Coverage = Successfully analysed files / Supported files selected for analysis × 100. Coverage is processing coverage, not bug-detection accuracy. ` +
      `${modeLabel ? `Scan mode: ${modeLabel}. ` : ""}Scan limits are upper bounds, not guarantees: ${lim.maxFiles || 0} files, ${Math.round(
        (lim.maxFileBytes || 0) / 1000
      )} KB per file, ${Math.round((lim.maxTotalChars || 0) / 1000)}K total characters.`;
    if (tree.mode) {
      note += ` File tree discovery: ${tree.mode}, ${tree.entries || 0} entries, ${tree.requests || 0} request(s)${tree.errors ? `, ${tree.errors} error(s)` : ""}${tree.truncated ? ", truncated so coverage may be partial" : ""}${tree.entryLimitReached ? ", entry limit reached" : ""}${tree.rateLimited ? ", rate limit hit during directory walk" : ""}.`;
    }
    if (report.treeAvailable === false) {
      note = "The repository file tree was not available, so no files were discovered or analyzed.";
    }
    setText(elements.scanCoverageNote, note);

    clear(elements.scanReasons);
    const reasons = Array.isArray(summary.reasons) ? summary.reasons : [];
    if (reasons.length === 0) {
      elements.scanReasons.appendChild(
        el("li", "ra-empty-inline", "No skipped files recorded for the selected source files.")
      );
    } else {
      reasons.forEach((reason) => {
        const samples = Array.isArray(reason.samples) ? reason.samples.slice(0, 4) : [];
        const sampleText = samples.length > 0
          ? ` For example: ${samples.join(", ")}${reason.samples.length > samples.length ? ", ..." : ""}`
          : "";
        elements.scanReasons.appendChild(
          el(
            "li",
            "ra-coverage-limitation",
            `Skipped - ${reason.label || reason.key} (${reason.source === "analysis" ? "analysis" : "selection"}): ${formatNumber(reason.count)} file(s).${sampleText}`
          )
        );
      });
    }

    clear(elements.scanFailures);
    const failureReasons = Array.isArray(summary.failureReasons) ? summary.failureReasons : [];
    const failedSamples = Array.isArray(summary.failedSamples) ? summary.failedSamples : [];
    if (failureReasons.length === 0 && failedSamples.length === 0) {
      elements.scanFailures.appendChild(
        el("li", "ra-empty-inline", "No download failures were recorded.")
      );
    } else {
      failureReasons.forEach((reason) => {
        elements.scanFailures.appendChild(
          el(
            "li",
            "ra-coverage-limitation",
            `Download failure - ${reason.label || reason.key}: ${formatNumber(reason.count)} file(s).`
          )
        );
      });
      failedSamples.slice(0, 10).forEach((item) => {
        const status = item.status ? ` (HTTP ${item.status})` : "";
        const detail = String(item.message || item.reason || "could not be downloaded").replace(/\.+$/, "");
        elements.scanFailures.appendChild(
          el(
            "li",
            "ra-coverage-limitation",
            `Failed file - ${item.path}${status}: ${detail}.`
          )
        );
      });
    }
  }

  function renderCoverage(report, elements) {
    if (!elements || !elements.coverageSummary) {
      return;
    }

    const analysis = report.staticAnalysis || null;
    const skipped = (analysis && analysis.skipped) || {};
    const summary =
      (report && report.scanSummary) ||
      (analysis && analysis.scanSummary) ||
      null;

    if (!analysis) {
      setText(elements.coverageSummary, "Code-level coverage information is unavailable for this run.");
      clear(elements.coverageTools);
      clear(elements.coverageLanguages);
      clear(elements.coverageLimits);
      elements.coverageLimits.appendChild(
        el("li", "", "No static analysis result was produced, so no language tools were executed.")
      );
      return;
    }

    const parts = [];
    if (!report.treeAvailable) {
      parts.push("The repository file tree was not available, so source-file discovery and language coverage are unavailable.");
    } else if (analysis.collectionFailed) {
      parts.push("Source files could not be collected for this run, so no language analyzers were executed.");
    } else {
      const selected = summary
        ? summary.selected
        : analysis.filesSelected || analysis.totalSourceFiles || analysis.filesAnalyzed;
      const coveragePercent = summary
        ? summary.coveragePercent
        : selected > 0
        ? Math.round((analysis.filesAnalyzed / selected) * 1000) / 10
        : 0;
      const lim = (summary && summary.limits) || {
        maxFiles: analysis.fileLimit,
        maxFileBytes: analysis.fileBytesLimit || 200000,
        maxTotalChars: analysis.charsLimit,
      };
      parts.push(
        `Inspected ${formatNumber(analysis.filesAnalyzed)} of ${formatNumber(
          selected
        )} selected supported source file(s) (${coveragePercent}% analysis coverage; coverage is processing coverage, not bug-detection accuracy)`
      );
      if (summary) {
        parts.push(
          `Repository scan: ${formatNumber(summary.discovered)} file(s) discovered, ${formatNumber(summary.selected)} selected, ${formatNumber(summary.analyzed)} analyzed, ${formatNumber(summary.skipped)} skipped, ${formatNumber(summary.failed)} failed to download`
        );
      }
      parts.push(
        `${formatNumber(analysis.totalChars || 0)} characters analyzed (limits: ${lim.maxFiles} files, ${Math.round((lim.maxFileBytes || 0) / 1000)} KB/file, ${Math.round((lim.maxTotalChars || 0) / 1000)}K characters total per run)`
      );
      parts.push(
        `Checked ${formatNumber(report.todo ? report.todo.scannedCount : 0)} source file(s) for TODO/FIXME markers`
      );
    }
    parts.push("AI explanations: off by default - findings are deterministic; only the optional AI Repository Assistant sends a compact summary of these results to Groq Cloud when you click Ask");
    setText(elements.coverageSummary, `${parts.join(". ")}.`);

    /* Tools actually executed (built-in browser analyzers only). */
    clear(elements.coverageTools);
    const tools = Array.isArray(analysis.toolsExecuted) ? analysis.toolsExecuted : [];
    if (tools.length === 0) {
      elements.coverageTools.appendChild(
        el(
          "li",
          "ra-empty-inline",
          analysis.collectionFailed || !report.treeAvailable
            ? "No analyzers were executed because source files were unavailable."
            : "No supported source files were analyzed, so no language analyzer ran."
        )
      );
    } else {
      tools.forEach((tool) => {
        const item = el("li", "ra-coverage-tool");
        const title = el("strong", "ra-coverage-tool-name", `${tool.label} — ${tool.tool}`);
        item.appendChild(title);
        item.appendChild(
          el(
            "span",
            "ra-coverage-tool-meta",
            `${tool.filesChecked} file(s) checked. External tool not executed: ${tool.externalTool}.`
          )
        );
        elements.coverageTools.appendChild(item);
      });
    }

    /* Language coverage table. */
    clear(elements.coverageLanguages);
    const coverage = Array.isArray(analysis.coverageByLanguage) ? analysis.coverageByLanguage : [];
    if (coverage.length === 0) {
      const row = el("tr", "");
      const cell = el("td", "ra-empty-inline", "No supported language files were detected in the repository tree.");
      cell.colSpan = 4;
      row.appendChild(cell);
      elements.coverageLanguages.appendChild(row);
    } else {
      coverage.forEach((entry) => {
        const row = el("tr", "");
        row.dataset.language = entry.language || "";
        row.appendChild(el("td", "", entry.label || entry.language || "Unknown"));
        row.appendChild(el("td", "", formatNumber(entry.filesDetected || 0)));
        row.appendChild(el("td", "", formatNumber(entry.filesChecked || 0)));
        row.appendChild(
          el(
            "td",
            "",
            entry.filesChecked > 0
              ? "Basic built-in checks only (not a full parser or linter)"
              : "Not analyzed in this run"
          )
        );
        elements.coverageLanguages.appendChild(row);
      });
    }

    /* Skipped files, unsupported extensions and honest limitations. */
    clear(elements.coverageLimits);
    const skippedParts = [];
    if (skipped.excluded > 0) skippedParts.push(`${skipped.excluded} in excluded/vendor/build/generated folders`);
    if (skipped.minified > 0) skippedParts.push(`${skipped.minified} minified or generated`);
    if (skipped.oversize > 0) skippedParts.push(`${skipped.oversize} over the per-file size limit`);
    if (skipped.empty > 0) skippedParts.push(`${skipped.empty} empty`);
    if (skipped.fileLimit > 0) skippedParts.push(`${skipped.fileLimit} over the file-count limit`);
    if (skipped.charLimit > 0) skippedParts.push(`${skipped.charLimit} over the character limit`);
    if (skipped.totalLimit > 0 && !skipped.fileLimit && !skipped.charLimit) skippedParts.push(`${skipped.totalLimit} over the file/character limit`);
    if (skipped.binary > 0) skippedParts.push(`${skipped.binary} binary`);
    if (skipped.unsupported > 0) skippedParts.push(`${skipped.unsupported} unsupported language`);
    if (skipped.nonSource > 0) skippedParts.push(`${skipped.nonSource} non-source file`);
    if (skipped.unavailable > 0) skippedParts.push(`${skipped.unavailable} unavailable`);
    if (skipped.failedFetch > 0) skippedParts.push(`${skipped.failedFetch} failed to download`);
    if (skipped.rateLimited > 0) skippedParts.push(`${skipped.rateLimited} rate-limited or access-restricted`);
    if (skipped.unverified > 0) skippedParts.push(`${skipped.unverified} not verified in the repository tree`);

    const skipItem = el(
      "li",
      "",
      skippedParts.length > 0
        ? `Skipped or failed files (with reasons): ${skippedParts.join(", ")}.`
        : "Skipped files: none recorded for the selected source files."
    );
    elements.coverageLimits.appendChild(skipItem);

    if (summary && Array.isArray(summary.reasons)) {
      summary.reasons.forEach((reason) => {
        const samplePaths = Array.isArray(reason.samples) && reason.samples.length > 0
          ? ` (for example: ${reason.samples.slice(0, 3).join(", ")}${reason.samples.length > 3 ? ", ..." : ""})`
          : "";
        elements.coverageLimits.appendChild(
          el(
            "li",
            "ra-coverage-limitation",
            `Skip reason - ${reason.label || reason.key}: ${formatNumber(reason.count)} file(s)${samplePaths}.`
          )
        );
      });
    }

    if (summary && Array.isArray(summary.failureReasons)) {
      summary.failureReasons.forEach((reason) => {
        elements.coverageLimits.appendChild(
          el(
            "li",
            "ra-coverage-limitation",
            `Download failure - ${reason.label || reason.key}: ${formatNumber(reason.count)} file(s).`
          )
        );
      });
    }

    const unsupported = Array.isArray(analysis.unsupportedExtensions)
      ? analysis.unsupportedExtensions
      : [];
    if (unsupported.length > 0) {
      const listed = unsupported
        .slice(0, 8)
        .map((item) => `.${item.extension} (${item.count})`)
        .join(", ");
      elements.coverageLimits.appendChild(
        el(
          "li",
          "",
          `Unsupported file types not analyzed (${formatNumber(analysis.unsupportedFileCount || 0)} files outside the supported extensions): ${listed}${unsupported.length > 8 ? ", …" : ""}.`
        )
      );
    } else {
      elements.coverageLimits.appendChild(
        el("li", "", "Unsupported file types: no files outside the supported source extensions were detected in the tree.")
      );
    }

    const checked = coverage.filter((entry) => entry.filesChecked > 0);
    checked.slice(0, 11).forEach((entry) => {
      elements.coverageLimits.appendChild(
        el("li", "ra-coverage-limitation", `${entry.label} coverage limitation: ${entry.limitation}`)
      );
    });

    elements.coverageLimits.appendChild(
      el(
        "li",
        "",
        "External compilers, linters and validators (for example Ruff, ESLint, tsc, javac, gcc/clang, PHP lint, go vet, ruby -c, RuboCop) are not executed in this browser-only build, so languages marked as checked are only lightly analyzed."
      )
    );

    if (analysis.analyzerErrors > 0) {
      elements.coverageLimits.appendChild(
        el(
          "li",
          "",
          `${analysis.analyzerErrors} analyzer error(s) occurred on unexpected input; other files were still processed.`
        )
      );
    }
  }

  /* ----------------------------------------------------------------------
     Architecture map and dependency/config review
     ---------------------------------------------------------------------- */
  function appendEmpty(list, text) {
    if (!list) return;
    if (list.childElementCount === 0) {
      list.appendChild(el("li", "ra-empty-inline", text));
    }
  }

  function renderArchitecture(report, elements) {
    if (!elements || !elements.architectureSummary) {
      return;
    }
    const arch = report.architecture || {};
    const summary =
      arch.summary ||
      "Architecture mapping was not available for this run because no supported source text was analysed.";
    setText(elements.architectureSummary, summary);

    clear(elements.architectureEntries);
    (Array.isArray(arch.entryPoints) ? arch.entryPoints : []).slice(0, 12).forEach((entry) => {
      const item = el("li", "ra-architecture-item");
      item.appendChild(el("strong", "", entry.path || "Unknown file"));
      item.appendChild(
        el(
          "span",
          "ra-architecture-meta",
          ` — ${entry.reason || "entry point"}${entry.evidence ? ` (${entry.evidence})` : ""}${entry.line ? ` · line ${entry.line}` : ""}`
        )
      );
      elements.architectureEntries.appendChild(item);
    });
    appendEmpty(elements.architectureEntries, "No entry points were identified from the analysed files.");

    clear(elements.architectureRoutes);
    (Array.isArray(arch.routes) ? arch.routes : []).slice(0, 30).forEach((route) => {
      const item = el("li", "ra-architecture-item");
      item.appendChild(
        el(
          "strong",
          "",
          `${route.method || "ROUTE"} ${route.route || route.path || ""}`
        )
      );
      item.appendChild(
        el(
          "span",
          "ra-architecture-meta",
          ` — ${route.path || "unknown file"}${route.line ? `:${route.line}` : ""}`
        )
      );
      elements.architectureRoutes.appendChild(item);
    });
    appendEmpty(elements.architectureRoutes, "No route-like definitions were detected.");

    clear(elements.architectureModules);
    const modules = Array.isArray(arch.modules) ? arch.modules : [];
    const edges = Array.isArray(arch.localDependencies) ? arch.localDependencies : [];
    const inferredBy = arch.importedBy && typeof arch.importedBy === "object" ? arch.importedBy : {};
    modules.slice(0, 16).forEach((mod) => {
      const item = el("li", "ra-architecture-item");
      const path = mod.path || mod.module || "Unknown module";
      item.appendChild(el("strong", "", path));
      const importedByList = Array.isArray(inferredBy[path]) ? inferredBy[path] : [];
      item.appendChild(
        el(
          "span",
          "ra-architecture-meta",
          ` — ${mod.role || "module"}${mod.summary ? `: ${mod.summary}` : ""}${
            importedByList.length ? ` · imported by ${importedByList.slice(0, 4).join(", ")}${importedByList.length > 4 ? ", …" : ""}` : ""
          }`
        )
      );
      elements.architectureModules.appendChild(item);
    });
    edges.slice(0, 12).forEach((edge) => {
      const item = el("li", "ra-architecture-item ra-architecture-edge");
      item.appendChild(
        el(
          "span",
          "",
          `${edge.from}:${edge.line || "?"} imports ${edge.specifier || edge.to} → ${edge.to}`
        )
      );
      elements.architectureModules.appendChild(item);
    });
    if (modules.length === 0 && edges.length === 0) {
      elements.architectureModules.appendChild(
        el("li", "ra-empty-inline", "No local module relationships were confirmed from import statements.")
      );
    } else if (modules.length === 0) {
      // still show an explanatory line if only edges exist
    }

    clear(elements.architectureMissing);
    const missing = Array.isArray(arch.missingReferences) ? arch.missingReferences : [];
    missing.slice(0, 20).forEach((item) => {
      elements.architectureMissing.appendChild(
        el(
          "li",
          "ra-architecture-item",
          `${item.path || "unknown file"}${item.line ? `:${item.line}` : ""} → ${item.specifier || "unresolved reference"}`
        )
      );
    });
    appendEmpty(
      elements.architectureMissing,
      "No unresolved local import or include references were detected in the analysed files."
    );

    setText(
      elements.architectureLimitations,
      arch.limitations ||
        "Architecture mapping is conservative: external packages are not resolved, build aliases may be omitted, and relationships are only reported when an import statement or manifest field supports them."
    );
  }

  function renderDependencyReview(report, elements) {
    if (!elements || !elements.dependencyManifests) {
      return;
    }
    const dep =
      report.dependencyReview ||
      (report.config && report.config.dependencyReview) ||
      null;
    if (!dep) {
      const message = "Dependency review data was not available for this run.";
      clear(elements.dependencyManifests);
      elements.dependencyManifests.appendChild(el("li", "ra-empty-inline", message));
      clear(elements.dependencyMissing);
      elements.dependencyMissing.appendChild(el("li", "ra-empty-inline", "No data."));
      clear(elements.dependencySuspicious);
      elements.dependencySuspicious.appendChild(el("li", "ra-empty-inline", "No data."));
      clear(elements.dependencyEnv);
      elements.dependencyEnv.appendChild(el("li", "ra-empty-inline", "No data."));
      setText(elements.dependencyOutdated, "");
      return;
    }

    clear(elements.dependencyManifests);
    (Array.isArray(dep.manifests) ? dep.manifests : []).forEach((item) => {
      elements.dependencyManifests.appendChild(
        el(
          "li",
          "ra-dependency-item",
          `${item.path || "manifest"} (${item.ecosystem || "unknown ecosystem"}): ${item.detail || "parsed"}`
        )
      );
    });
    appendEmpty(
      elements.dependencyManifests,
      "No supported dependency manifests (package.json, requirements.txt, pyproject.toml, pom.xml, Cargo.toml, go.mod, composer.json, Gemfile) were found."
    );

    clear(elements.dependencyMissing);
    (Array.isArray(dep.missingDependencies) ? dep.missingDependencies : []).forEach((item) => {
      elements.dependencyMissing.appendChild(
        el(
          "li",
          "ra-dependency-item",
          `${item.name || "dependency"} — observed at ${item.evidence || `${item.path || "unknown"}:${item.line || "?"}`}; no matching declaration found in ${item.manifest || "the manifest list"}. This may be a transitive dependency, workspace package or real omission, so verify manually.`
        )
      );
    });
    appendEmpty(
      elements.dependencyMissing,
      "No possible undeclared dependencies were flagged by the conservative import-vs-manifest comparison."
    );

    clear(elements.dependencySuspicious);
    (Array.isArray(dep.suspiciousConfig) ? dep.suspiciousConfig : []).forEach((item) => {
      elements.dependencySuspicious.appendChild(
        el(
          "li",
          "ra-dependency-item",
          `${item.path || "config"}${item.line ? `:${item.line}` : ""} — ${item.message || "Suspicious configuration pattern"} Evidence (redacted): ${item.evidence || "(redacted)"}`
        )
      );
    });
    appendEmpty(
      elements.dependencySuspicious,
      "No suspicious hardcoded-secret or dangerous configuration patterns were flagged in the scanned config text."
    );

    clear(elements.dependencyEnv);
    const envVars = Array.isArray(dep.envVarsReferenced) ? dep.envVarsReferenced : [];
    if (envVars.length > 0) {
      const sample = envVars.slice(0, 12).map((item) => {
        const name = typeof item === "string" ? item : item.name || "";
        const where = item && item.path ? ` (${item.path}${item.line ? `:${item.line}` : ""})` : "";
        return `${name}${where}`;
      });
      elements.dependencyEnv.appendChild(
        el("li", "ra-dependency-item", `Referenced environment variables (names only): ${sample.join(", ")}${envVars.length > 12 ? ", …" : ""}.`)
      );
    } else {
      elements.dependencyEnv.appendChild(
        el("li", "ra-empty-inline", "No environment variable references were detected in scanned files and config text.")
      );
    }
    elements.dependencyEnv.appendChild(
      el(
        "li",
        "ra-dependency-item",
        dep.missingEnvExample
          ? "No .env.example, .env.sample or .env.template file was found in the tree even though environment variables are referenced. Manual verification is recommended."
          : "An environment example/template file was found, or no environment variables needed documenting."
      )
    );

    const outdated = Array.isArray(dep.outdatedDependencies) ? dep.outdatedDependencies : [];
    let outdatedText =
      dep.outdatedCheck ||
      "Outdated dependency versions were not checked against a package registry, so no dependency is claimed to be outdated.";
    if (outdated.length > 0) {
      outdatedText += ` Verified outdated entries: ${outdated
        .slice(0, 8)
        .map((item) => (typeof item === "string" ? item : `${item.name || "dependency"} ${item.current || ""} → ${item.latest || ""}`))
        .join(", ")}.`;
    }
    setText(elements.dependencyOutdated, outdatedText);
  }

  /* ----------------------------------------------------------------------
     Codebase explorer
     ---------------------------------------------------------------------- */
  function createFileButton(node, info, report) {
    const button = el("button", "ra-tree-file");
    button.type = "button";
    button.dataset.filePath = node.path;

    if (node.important) {
      button.classList.add("is-important");
    }

    button.appendChild(makeIcon("file"));
    button.appendChild(el("span", "ra-tree-name", node.name));

    if (node.important) {
      const star = el("span", "ra-tree-star");
      star.setAttribute("aria-hidden", "true");
      star.title = "Important file";
      star.textContent = "\u2605";
      button.appendChild(star);
    }

    if (node.size !== null && node.size !== undefined) {
      button.appendChild(el("span", "ra-tree-size", window.RepoAnalysis.formatBytes(node.size)));
    }

    const infoValue = info || node.info;
    if (infoValue && infoValue.label) {
      button.title = `${infoValue.label}: ${infoValue.purpose}`;
    }

    return button;
  }

  function buildTreeChildren(nodes, report) {
    const list = document.createDocumentFragment();

    nodes.forEach((node) => {
      const item = el("li", "ra-tree-item");

      if (node.type === "tree") {
        const toggle = el("button", "ra-tree-toggle");
        toggle.type = "button";
        toggle.dataset.treeToggle = "true";
        toggle.setAttribute("aria-expanded", "false");
        toggle.dataset.treePath = node.path;
        toggle.appendChild(makeIcon("chevron"));
        toggle.appendChild(makeIcon("folder"));
        toggle.appendChild(el("span", "ra-tree-name", node.name));
        toggle.appendChild(el("span", "ra-tree-count", String(node.children.length)));

        const children = el("ul", "ra-tree-children");
        children.hidden = true;
        children.setAttribute("role", "group");

        nodeStore.set(toggle, node);
        item.appendChild(toggle);
        item.appendChild(children);
        item.classList.add("ra-tree-item--folder");
      } else {
        item.appendChild(createFileButton(node, node.info, report));
      }

      list.appendChild(item);
    });

    return list;
  }

  function renderTree(report, elements) {
    clear(elements.tree);
    nodeStore.clear();

    const structure = report.treeStructure;

    if (!report.treeAvailable) {
      elements.tree.appendChild(
        el(
          "p",
          "ra-empty-state",
          "The file tree could not be loaded from GitHub, so folder browsing is unavailable."
        )
      );
      return;
    }

    const roots = structure.root ? structure.root.children : [];

    if (roots.length === 0) {
      elements.tree.appendChild(
        el("p", "ra-empty-state", "The repository file tree is empty.")
      );
      return;
    }

    const list = el("ul", "ra-tree-root");
    list.appendChild(buildTreeChildren(roots, report));
    elements.tree.appendChild(list);
  }

  function toggleFolder(button) {
    const node = nodeStore.get(button);

    if (!node) {
      return;
    }

    const children = button.nextElementSibling;

    if (!children) {
      return;
    }

    const expanding = button.getAttribute("aria-expanded") !== "true";

    if (expanding && children.childElementCount === 0) {
      children.appendChild(buildTreeChildren(node.children || [], null));
    }

    children.hidden = !expanding;
    button.setAttribute("aria-expanded", String(expanding));
  }

  function renderTreeMeta(report, elements) {
    const structure = report.treeStructure;

    if (!report.treeAvailable) {
      setText(
        elements.treeMeta,
        "File tree unavailable: GitHub did not return the repository tree. Explorer, TODO scan and code-level static checks are limited."
      );
      return;
    }

    const parts = [
      `${formatNumber(structure.totalFiles)} file(s)`,
      `${formatNumber(structure.totalDirs)} folder(s)`,
      `showing ${formatNumber(structure.shownNodes)} entries`,
    ];

    if (structure.limited) {
      parts.push(
        `explorer capped at ${structure.maxNodes || window.RepoAnalysis.LIMITS.MAX_TREE_NODES} entries and ${structure.maxChildrenPerDir || window.RepoAnalysis.LIMITS.MAX_CHILDREN_PER_DIR} items per folder`
      );
    }

    if (report.treeTruncated) {
      parts.push("GitHub marked the recursive tree as truncated");
    }

    setText(elements.treeMeta, `${parts.join(" \u00b7 ")}.`);
  }

  function renderImportantButtons(report, elements) {
    clear(elements.importantFiles);

    if (report.importantFiles.length === 0) {
      elements.importantFiles.appendChild(
        el("p", "ra-empty-state", "No important files were identified from the visible file names.")
      );
      return;
    }

    report.importantFiles.forEach((file) => {
      const button = el("button", "ra-important-button");
      button.type = "button";
      button.dataset.filePath = file.path;
      button.dataset.openFile = "true";

      const top = el("span", "ra-important-top");
      top.appendChild(el("span", "ra-file-name", file.path));
      top.appendChild(el("span", "ra-important-label", file.label));

      button.appendChild(top);
      button.appendChild(el("span", "ra-file-purpose", file.purpose));
      elements.importantFiles.appendChild(button);
    });
  }

  function renderLanguages(report, elements) {
    clear(elements.languages);

    if (report.languageList.length === 0) {
      elements.languages.appendChild(
        el("p", "ra-empty-state", "GitHub did not return a language breakdown for this repository.")
      );
      return;
    }

    report.languageList.forEach((language) => {
      const row = el("div", "ra-language-row");
      const top = el("div", "ra-language-top");
      top.appendChild(el("span", "ra-language-name", language.name));
      top.appendChild(
        el(
          "span",
          "ra-language-percent",
          language.estimatedFromFiles
            ? `${language.percent}% (from file counts)`
            : language.estimated
              ? "primary language"
              : `${language.percent}%`
        )
      );
      row.appendChild(top);

      const track = el("div", "ra-language-track");
      const bar = el("span", "ra-language-bar");
      bar.style.width = `${language.estimated && !language.estimatedFromFiles ? 100 : Math.max(2, Math.min(100, language.percent))}%`;
      track.appendChild(bar);
      row.appendChild(track);

      if (language.bytes > 0) {
        row.appendChild(
          el("span", "ra-language-bytes", `${window.RepoAnalysis.formatBytes(language.bytes)} of code`)
        );
      }

      elements.languages.appendChild(row);
    });

    if (report.languageList.some((language) => language.estimatedFromFiles)) {
      elements.languages.appendChild(
        el(
          "p",
          "ra-empty-inline",
          "Estimated from source-file extensions because GitHub did not return a language byte breakdown."
        )
      );
    } else if (report.languageList.some((language) => language.estimated)) {
      elements.languages.appendChild(
        el(
          "p",
          "ra-empty-inline",
          "GitHub reported the primary language but did not return a byte breakdown."
        )
      );
    }
  }

  function renderReadme(report, elements) {
    const readme = report.readme;
    clear(elements.readmeContent);
    setText(elements.readmeEmpty, "");

    if (!readme.present) {
      setText(elements.readmePath, "README not found");
      if (elements.readmeLink) {
        elements.readmeLink.hidden = true;
      }
      elements.readmeEmpty.textContent =
        "No README file was found by the GitHub API for this repository.";
      elements.readmeEmpty.hidden = false;
      elements.readmeContent.hidden = true;
      return;
    }

    setText(elements.readmePath, readme.path);

    if (elements.readmeLink) {
      elements.readmeLink.href = readme.htmlUrl || buildBlobUrl(report, readme.path);
      elements.readmeLink.target = "_blank";
      elements.readmeLink.rel = "noopener noreferrer";
      elements.readmeLink.hidden = false;
    }

    if (readme.unreadable) {
      elements.readmeEmpty.textContent = `A README exists at ${readme.path}, but its text was empty or too large to display here. Open it on GitHub to read it.`;
      elements.readmeEmpty.hidden = false;
      elements.readmeContent.hidden = true;
      return;
    }

    elements.readmeEmpty.hidden = true;
    elements.readmeContent.hidden = false;

    window.RepoMarkdown.renderMarkdown(
      elements.readmeContent,
      report.readmeResult.text || "",
      {
        owner: report.parsed.owner,
        repo: report.parsed.repo,
        branch: (report.repo && report.repo.default_branch) || "main",
      }
    );

    if (report.readmeResult.truncated || readme.truncated) {
      elements.readmeContent.appendChild(
        el(
          "p",
          "ra-md-note",
          "This README is very large, so only the beginning is shown here. Open it on GitHub to read the rest."
        )
      );
    }
  }

  function renderEmptyFileDetails(elements) {
    clear(elements.fileDetails);
    const wrap = el("div", "ra-file-placeholder");
    wrap.appendChild(el("p", "detail-label", "File details"));
    wrap.appendChild(
      el(
        "p",
        "ra-empty-state",
        "Select a file from the explorer, the important files list, a TODO marker or a code-level finding to see its plain-English purpose and any static analysis findings."
      )
    );
    elements.fileDetails.appendChild(wrap);
  }

  function renderFileDetails(report, path, elements) {
    clear(elements.fileDetails);

    const info = window.RepoAnalysis.getFileInfo(path);
    const entry = (report.context.treeEntries || []).find(
      (item) => item.type === "file" && item.path === path
    );
    const important = report.importantFiles.find((file) => file.path === path);
    const size =
      entry && entry.size !== null && entry.size !== undefined
        ? entry.size
        : important && important.size
        ? important.size
        : null;

    const wrap = el("div", "ra-file-detail-body");
    wrap.appendChild(el("p", "detail-label", "File details"));
    wrap.appendChild(el("h4", "ra-file-path", path));

    const tags = el("div", "ra-tag-row");
    tags.appendChild(el("span", "ra-tag ra-tag--neutral", info.label));

    if (important || info.important) {
      tags.appendChild(el("span", "ra-tag ra-tag--good", "Important file"));
    }

    if (size !== null) {
      tags.appendChild(
        el("span", "ra-tag ra-tag--neutral", window.RepoAnalysis.formatBytes(size) || "")
      );
    }

    wrap.appendChild(tags);
    wrap.appendChild(el("p", "ra-file-purpose", important ? important.purpose : info.purpose));

    const markers = report.todo.markers.filter((marker) => marker.path === path);

    if (markers.length > 0) {
      const markerBox = el("div", "ra-file-markers");
      markerBox.appendChild(el("p", "detail-label", "TODO / FIXME markers in this file"));
      const list = el("ul", "ra-todo-list");

      markers.forEach((marker) => {
        const item = el("li", "ra-todo-item");
        item.appendChild(el("span", "ra-marker-badge", marker.marker));
        item.appendChild(
          el("span", "ra-todo-text", `Line ${marker.line}: ${marker.text}`)
        );
        list.appendChild(item);
      });

      markerBox.appendChild(list);
      wrap.appendChild(markerBox);
    }

    const fileAnalysis =
      report.staticAnalysis && report.staticAnalysis.perFile
        ? report.staticAnalysis.perFile[path]
        : null;

    if (fileAnalysis && Array.isArray(fileAnalysis.findings) && fileAnalysis.findings.length > 0) {
      const box = el("div", "ra-file-code-findings");
      box.appendChild(
        el(
          "p",
          "detail-label",
          `Static analysis findings in this file (${fileAnalysis.count})`
        )
      );
      const list = el("ul", "ra-code-mini-list");
      const severityLabels = { error: "Error", warning: "Warning", info: "Info" };

      fileAnalysis.findings.slice(0, 20).forEach((finding) => {
        const severity = finding.severity === "error" || finding.severity === "info"
          ? finding.severity
          : "warning";
        const item = el("li", "ra-code-mini");

        const head = el("div", "ra-code-mini-head");
        head.appendChild(
          el("span", `ra-sev ra-sev--${severity}`, severityLabels[severity])
        );
        head.appendChild(
          el(
            "span",
            "ra-code-mini-location",
            finding.line
              ? `Line ${finding.line}${finding.column ? `, column ${finding.column}` : ""}`
              : "File-level finding"
          )
        );
        item.appendChild(head);
        item.appendChild(el("strong", "ra-code-mini-title", finding.title || "Code finding"));

        const evidence = el("pre", "ra-code-evidence");
        evidence.appendChild(el("code", "", finding.evidence || ""));
        item.appendChild(evidence);

        if (Array.isArray(finding.context) && finding.context.length > 0) {
          const firstLine = finding.context[0].line;
          const lastLine = finding.context[finding.context.length - 1].line;
          const details = el("details", "ra-code-context");
          details.appendChild(
            el(
              "summary",
              "ra-code-context-summary",
              `Inspect source context around line ${finding.line || firstLine} (lines ${firstLine}\u2013${lastLine})`
            )
          );
          const pre = el("pre", "ra-code-context-pre");
          pre.setAttribute("tabindex", "0");
          const codeBlock = el("code", "ra-code-context-code");
          finding.context.forEach((row) => {
            const line = el("span", `ra-context-line${row.target ? " is-target" : ""}`);
            line.appendChild(el("span", "ra-context-line-no", String(row.line).padStart(4, " ")));
            line.appendChild(el("span", "ra-context-line-text", row.text || ""));
            codeBlock.appendChild(line);
          });
          pre.appendChild(codeBlock);
          details.appendChild(pre);
          item.appendChild(details);
        }

        if (finding.message) {
          item.appendChild(el("p", "ra-code-mini-message", finding.message));
        }
        if (finding.suggestion) {
          item.appendChild(
            el("p", "ra-code-mini-suggestion", `Suggestion: ${finding.suggestion}`)
          );
        }
        if (finding.classificationLabel) {
          item.appendChild(
            el("p", "ra-code-meta", `Category: ${finding.classificationLabel}${finding.detectionMethod ? ` · Detection: ${finding.detectionMethod}` : ""}`)
          );
        }

        list.appendChild(item);
      });

      if (fileAnalysis.findings.length > 20) {
        list.appendChild(
          el(
            "li",
            "ra-empty-inline",
            `Showing 20 of ${fileAnalysis.findings.length} findings. Open the Issues & Bugs tab for the full list.`
          )
        );
      }

      box.appendChild(list);
      wrap.appendChild(box);
    } else if (
      report.staticAnalysis &&
      Array.isArray(report.staticAnalysis.analyzedFiles) &&
      report.staticAnalysis.analyzedFiles.some((item) => item.path === path)
    ) {
      wrap.appendChild(
        el(
          "p",
          "ra-file-static-ok",
          "Built-in static checks inspected this file and reported no issues."
        )
      );
    }

    const actions = el("div", "ra-file-actions");
    const link = el("a", "ra-link-button");
    link.href = buildBlobUrl(report, path);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.appendChild(el("span", "", "Open on GitHub"));
    link.appendChild(makeIcon("external"));
    actions.appendChild(link);
    wrap.appendChild(actions);

    wrap.appendChild(
      el(
        "p",
        "ra-file-note",
        "A small sample of source files is downloaded as plain text for the built-in static checks and TODO scan. Repository code is never executed. Open the file on GitHub to read the full source."
      )
    );

    elements.fileDetails.appendChild(wrap);
  }

  function markSelectedFile(elements, path) {
    if (!elements.results) {
      return;
    }

    elements.results.querySelectorAll("[data-file-path]").forEach((button) => {
      const selected = button.dataset.filePath === path;
      button.classList.toggle("is-selected", selected);

      if (selected) {
        button.setAttribute("aria-current", "true");
      } else {
        button.removeAttribute("aria-current");
      }
    });
  }

  /* ----------------------------------------------------------------------
     Health cards
     ---------------------------------------------------------------------- */
  const HEALTH_KEYS = ["docs", "issues", "contributions", "structure", "improvements"];

  function renderHealth(report, elements) {
    HEALTH_KEYS.forEach((key) => {
      const data = report.health[key] || {
        status: "Limited data",
        tone: "muted",
        summary: "",
        points: [],
      };
      const status = elements.healthStatus[key];
      const summary = elements.healthSummary[key];
      const list = elements.healthList[key];

      if (status) {
        status.textContent = data.status;
        status.className = `ra-status-tag ra-status-tag--${data.tone || "neutral"}`;
      }

      setText(summary, data.summary);
      clear(list);

      (data.points || []).forEach((point) => {
        list.appendChild(el("li", "", point));
      });

      if (!list.childElementCount) {
        list.appendChild(el("li", "ra-empty-inline", "No details were available."));
      }
    });

    const structure = report.treeStructure;
    const dataLine = [
      "This run checked: repository metadata",
      report.readme.present ? `README (${report.readme.path})` : "README (not found)",
      report.treeAvailable
        ? `${formatNumber(structure.totalFiles)} file tree entries`
        : "no file tree",
      `${report.issues.all.length} open issue(s) in the fetched sample`,
      report.treeAvailable
        ? `${report.todo.scannedCount} scanned source file(s), ${report.staticAnalysis ? report.staticAnalysis.filesAnalyzed : 0} analyzed by built-in static checks`
        : "no source scan",
    ].join(", ");

    setText(
      elements.healthMethodData,
      `${dataLine}. No numeric score is calculated, and missing data is reported as \u201cLimited data\u201d instead of being guessed.`
    );
  }

  window.RepoRender = Object.assign(window.RepoRender || {}, {
    el,
    makeIcon,
    clear,
    setText,
    formatNumber,
    encodePath,
    buildBlobUrl,
    renderHeader,
    renderOverview,
    renderDashboard,
    renderScanSummary,
    renderCoverage,
    renderArchitecture,
    renderDependencyReview,
    renderTree,
    renderTreeMeta,
    toggleFolder,
    renderImportantButtons,
    renderLanguages,
    renderReadme,
    renderEmptyFileDetails,
    renderFileDetails,
    markSelectedFile,
    renderHealth,
  });
})();
