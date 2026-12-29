"use strict";

/*
  OpenSource Buddy — Repository Analyzer: dashboard rendering (part 2)
  --------------------------------------------------------------------
  Issues & Bugs tab and the Contribution Assistant. All text comes from
  GitHub or this app's rule-based helpers and is inserted as text nodes.
*/

(function () {
  const el = window.RepoRender.el;
  const clear = window.RepoRender.clear;
  const setText = window.RepoRender.setText;

  const CATEGORY_LABELS = {
    docs: "Documentation",
    license: "License",
    issues: "Issues",
    contribution: "Contribution",
    code: "Code markers",
    dependency: "Dependencies",
    testing: "Testing",
    automation: "Automation",
    configuration: "Configuration",
    security: "Security",
    syntax: "Syntax",
    correctness: "Correctness",
    maintainability: "Maintainability",
    accessibility: "Accessibility",
    resources: "Resources",
    validation: "Validation",
    structure: "Structure",
    "error-handling": "Error handling",
    analysis: "Analysis",
  };

  const SEVERITY_LABELS = {
    error: "Error",
    warning: "Warning",
    info: "Info",
  };

  const CODE_FILTERS = ["all", "error", "warning", "info"];
  const SEVERITY_LEVELS = ["Critical", "High", "Medium", "Low", "Informational"];

  function severityKeyOf(finding) {
    if (window.RepoCodeUtils && typeof window.RepoCodeUtils.severityKeyFor === "function") {
      return window.RepoCodeUtils.severityKeyFor(finding);
    }
    if (finding && (finding.severityKey === "error" || finding.severityKey === "warning" || finding.severityKey === "info")) {
      return finding.severityKey;
    }
    const raw = String((finding && finding.severity) || "warning").toLowerCase();
    return raw === "error" || raw === "info" ? raw : "warning";
  }

  function severityLevelOf(finding) {
    if (window.RepoCodeUtils && typeof window.RepoCodeUtils.normalizeSeverity === "function") {
      return window.RepoCodeUtils.normalizeSeverity(finding && finding.severity);
    }
    const raw = String((finding && finding.severity) || "medium").toLowerCase();
    if (raw === "critical") return "Critical";
    if (raw === "high" || raw === "error") return "High";
    if (raw === "low") return "Low";
    if (raw === "informational" || raw === "info") return "Informational";
    return "Medium";
  }

  const CLASSIFICATION_LABELS = {
    "confirmed-error": "Confirmed error",
    "potential-bug": "Potential bug",
    "security-concern": "Security concern",
    "code-quality": "Code quality suggestion",
    documentation: "Documentation improvement",
  };

  const CLASSIFICATION_KEYS = [
    "confirmed-error",
    "potential-bug",
    "security-concern",
    "code-quality",
    "documentation",
  ];

  const DEFAULT_CODE_FILTERS = Object.freeze({
    severity: "all",
    level: "all",
    language: "all",
    file: "all",
    classification: "all",
  });

  function normalizeCodeFilters(filter) {
    if (typeof filter === "string") {
      return {
        severity: SEVERITY_FILTERS_SAFE(filter),
        level: "all",
        language: "all",
        file: "all",
        classification: "all",
      };
    }
    const source = filter && typeof filter === "object" ? filter : {};
    return {
      severity: SEVERITY_FILTERS_SAFE(source.severity),
      level:
        typeof source.level === "string" &&
        (source.level === "all" || SEVERITY_LEVELS.indexOf(source.level) !== -1)
          ? source.level
          : "all",
      language: typeof source.language === "string" && source.language ? source.language : "all",
      file: typeof source.file === "string" && source.file ? source.file : "all",
      classification:
        typeof source.classification === "string" &&
        (source.classification === "all" ||
          CLASSIFICATION_KEYS.indexOf(source.classification) !== -1)
          ? source.classification
          : "all",
    };
  }

  function classificationFor(finding) {
    const direct = finding && finding.classification;
    if (direct && CLASSIFICATION_LABELS[direct]) return direct;
    const severity = finding && finding.severity;
    const category = String((finding && finding.category) || "").toLowerCase();
    if (category === "security") return "security-concern";
    if (category === "docs" || category === "license" || category === "documentation") {
      return "documentation";
    }
    if (severity === "error") return "confirmed-error";
    if (["maintainability", "accessibility", "resources", "structure", "performance", "analysis", "style"].indexOf(category) !== -1) {
      return "code-quality";
    }
    return "potential-bug";
  }

  function languageLabelFor(language) {
    if (window.RepoCodeUtils && typeof window.RepoCodeUtils.languageLabel === "function") {
      return window.RepoCodeUtils.languageLabel(language);
    }
    return String(language || "Source code");
  }

  function describeSkipped(skipped) {
    const data = skipped || {};
    const parts = [];
    if (data.excluded > 0) parts.push(`${data.excluded} in excluded/vendor/build folders`);
    if (data.minified > 0) parts.push(`${data.minified} minified or generated`);
    if (data.oversize > 0) parts.push(`${data.oversize} over the per-file size limit`);
    if (data.empty > 0) parts.push(`${data.empty} empty`);
    if (data.binary > 0) parts.push(`${data.binary} binary`);
    if (data.unsupported > 0) parts.push(`${data.unsupported} unsupported language`);
    if (data.nonSource > 0) parts.push(`${data.nonSource} non-source file`);
    if (data.fileLimit > 0) parts.push(`${data.fileLimit} over the file-count limit`);
    if (data.charLimit > 0) parts.push(`${data.charLimit} over the character limit`);
    if (data.totalLimit > 0 && !data.fileLimit && !data.charLimit) parts.push(`${data.totalLimit} over the total limit`);
    if (data.unavailable > 0) parts.push(`${data.unavailable} unavailable`);
    if (data.failedFetch > 0) parts.push(`${data.failedFetch} failed to download`);
    if (data.rateLimited > 0) parts.push(`${data.rateLimited} rate-limited`);
    if (data.unverified > 0) parts.push(`${data.unverified} not found in the repository tree`);
    return parts.join(", ");
  }

  function makeStat(label, value, hint, tone) {
    const card = el("div", `ra-stat-card${tone ? ` ra-stat-card--${tone}` : ""}`);
    card.appendChild(el("span", "ra-stat-label", label));
    card.appendChild(el("strong", "ra-stat-value", String(value)));
    if (hint) {
      card.appendChild(el("span", "ra-stat-hint", hint));
    }
    return card;
  }

  function buildFindingItem(finding, toneClass) {
    const item = el("li", `ra-finding ${toneClass || ""}`.trim());
    const marker = el("span", `ra-finding-mark ra-finding-mark--${finding.tone || "info"}`);
    marker.setAttribute("aria-hidden", "true");
    item.appendChild(marker);

    const body = el("div", "ra-finding-body");
    const titleRow = el("div", "ra-finding-title-row");
    titleRow.appendChild(el("strong", "ra-finding-title", finding.title));
    const category = CATEGORY_LABELS[finding.category] || "Check";
    titleRow.appendChild(el("span", "ra-finding-category", category));
    if (finding.classificationLabel) {
      titleRow.appendChild(el("span", "ra-finding-class", finding.classificationLabel));
    }
    body.appendChild(titleRow);
    body.appendChild(el("p", "ra-finding-detail", finding.detail));
    item.appendChild(body);
    return item;
  }

  function renderCodeFindings(report, elements, filter) {
    if (!elements || !elements.codeList) {
      return;
    }

    const analysis = report.staticAnalysis;
    const activeFilters = normalizeCodeFilters(filter);

    if (!analysis) {
      setText(elements.codeSummary, "Code-level checks were not available for this run.");
      if (elements.codeNotice) {
        elements.codeNotice.hidden = true;
      }
      if (elements.codeToolbar) {
        elements.codeToolbar.hidden = true;
      }
      if (elements.codeEmpty) {
        elements.codeEmpty.hidden = false;
        elements.codeEmpty.textContent = "Code-level checks were not available for this run.";
      }
      clear(elements.codeList);
      elements.codeList.hidden = true;
      return;
    }

    const counts = analysis.counts || { error: 0, warning: 0, info: 0, total: 0 };
    const findings = Array.isArray(analysis.findings) ? analysis.findings : [];
    const skipped = analysis.skipped || {};
    const classificationCounts = Object.assign(
      {
        "confirmed-error": 0,
        "potential-bug": 0,
        "security-concern": 0,
        "code-quality": 0,
        documentation: 0,
      },
      analysis.classificationCounts || {}
    );
    if (!analysis.classificationCounts) {
      findings.forEach((finding) => {
        const key = classificationFor(finding);
        classificationCounts[key] = (classificationCounts[key] || 0) + 1;
      });
    }

    /* Summary line */
    let summary = "";

    if (!report.treeAvailable) {
      summary = "Code-level static analysis was skipped because the file tree was not loaded.";
    } else if (analysis.collectionFailed) {
      summary = "Code-level static analysis could not collect source files for this run.";
    } else if (analysis.totalSourceFiles === 0) {
      summary = "No supported source files were found. Built-in checks look at .py, .js, .ts, .java, .c, .cpp, .html, .htm, .css, .php, .go and .rb files.";
    } else {
      const scanSummary = analysis.scanSummary || null;
      const supportedCount = scanSummary
        ? scanSummary.supported
        : analysis.totalSourceFiles;
      const selectedCount = scanSummary
        ? scanSummary.selected
        : analysis.filesSelected || supportedCount;
      const coveragePercent = scanSummary
        ? scanSummary.coveragePercent
        : selectedCount > 0
        ? Math.round((analysis.filesAnalyzed / selectedCount) * 1000) / 10
        : 0;
      const lim = (scanSummary && scanSummary.limits) || {
        maxFiles: analysis.fileLimit,
        maxFileBytes: analysis.fileBytesLimit || 200000,
        maxTotalChars: analysis.charsLimit,
      };

      summary =
        `Analyzed ${analysis.filesAnalyzed} of ${selectedCount} selected supported source file(s) (${coveragePercent}% coverage of selected files; ${supportedCount} supported in tree)` +
        ` (limits are upper bounds, not guarantees: ${lim.maxFiles} files, ${Math.round((lim.maxFileBytes || 0) / 1000)} KB/file, ${Math.round((lim.maxTotalChars || 0) / 1000)}K characters per run). ` +
        `Found ${counts.error} error(s), ${counts.warning} warning(s) and ${counts.info} info item(s): ` +
        `${classificationCounts["confirmed-error"]} confirmed error(s), ` +
        `${classificationCounts["potential-bug"]} potential bug(s), ` +
        `${classificationCounts["security-concern"]} security concern(s), ` +
        `${classificationCounts["code-quality"]} code quality suggestion(s) and ` +
        `${classificationCounts.documentation} documentation improvement(s). ` +
        "Language coverage is shown in the Overview tab; external compilers and linters were not executed.";

      if (scanSummary) {
        summary +=
          ` Repository scan summary: ${scanSummary.discovered} file(s) discovered, ` +
          `${scanSummary.supported} supported, ${scanSummary.selected} selected, ${scanSummary.analyzed} analyzed, ` +
          `${scanSummary.skipped} skipped, ${scanSummary.failed} failed to download.`;
      }
      summary +=
        " Coverage = Successfully analysed files / Supported files selected for analysis × 100; it measures processing coverage, not bug-detection accuracy.";

      if (analysis.truncated) {
        summary += ` Showing ${findings.length} of ${analysis.totalBeforeCaps} matched finding(s).`;
      }

      const skippedText = describeSkipped(skipped);
      if (skippedText) {
        summary += ` Skipped or failed source files: ${skippedText}.`;
      }

      if (analysis.languages && analysis.languages.length > 0) {
        summary +=
          " Languages checked: " +
          analysis.languages.map((item) => `${item.label} (${item.files})`).join(", ") +
          ".";
      }
    }

    setText(elements.codeSummary, summary);

    /* Notice for partial or unavailable results */
    if (elements.codeNotice) {
      let notice = "";
      if (!report.treeAvailable) {
        notice = "Static analysis needs the repository file tree, which was not available in this run.";
      } else if (analysis.collectionFailed) {
        notice = "No source files could be selected and downloaded for static checks, so no code-level findings are available.";
      } else if (analysis.skipped && analysis.skipped.failedFetch > 0) {
        const failedTotal = analysis.skipped.failedFetch;
        notice =
          `${failedTotal} selected source file(s) could not be read from GitHub's raw content host` +
          `${analysis.rateLimited ? " (a rate limit or access restriction was reported)" : ""}, so the code-level findings above are partial.`;
        if (analysis.scanSummary) {
          notice += ` Analysis coverage is ${analysis.scanSummary.coveragePercent}% of ${analysis.scanSummary.selected} selected supported source file(s).`;
        }
      } else if (analysis.rateLimited) {
        notice =
          "Some selected source files were not downloaded because GitHub's raw content host reported a rate limit or access restriction, so these findings are partial.";
      } else if (analysis.truncated) {
        notice =
          `The findings list is capped (maximum ${findings.length} shown, per-rule limits applied), so some lower-priority findings may not be listed.`;
      }
      if (notice) {
        elements.codeNotice.textContent = notice;
        elements.codeNotice.hidden = false;
      } else {
        elements.codeNotice.hidden = true;
        elements.codeNotice.textContent = "";
      }
    }

    /* Classification summary (five requested finding categories). */
    if (elements.codeClassSummary) {
      clear(elements.codeClassSummary);
      CLASSIFICATION_KEYS.forEach((key) => {
        const count = Number(classificationCounts[key]) || 0;
        const active = activeFilters.classification === key;
        const button = el("button", `ra-code-class-chip${active ? " is-active" : ""}`);
        button.type = "button";
        button.dataset.codeClassFilter = key;
        button.setAttribute("aria-pressed", String(active));
        button.appendChild(el("span", "ra-code-class-name", CLASSIFICATION_LABELS[key]));
        button.appendChild(el("strong", "ra-code-class-count", String(count)));
        button.disabled = count === 0;
        elements.codeClassSummary.appendChild(button);
      });
    }

    /* Filters */
    if (elements.codeFilters) {
      CODE_FILTERS.forEach((key) => {
        const button = elements.codeFilters.querySelector(`[data-code-filter="${key}"]`);
        if (!button) return;
        const active = key === activeFilters.severity;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
        const countEl = button.querySelector(".ra-code-filter-count");
        if (countEl) {
          countEl.textContent = String(
            key === "all" ? counts.total : Number(counts[key]) || 0
          );
        }
      });
    }

    const toolbarVisible = report.treeAvailable && !analysis.collectionFailed && findings.length > 0;
    if (elements.codeToolbar) {
      elements.codeToolbar.hidden = !toolbarVisible;
    }

    /* Populate language / file / finding-category selects from the actual findings. */
    const languageCounts = {};
    const fileCounts = {};
    findings.forEach((finding) => {
      const lang = finding.language || "unknown";
      languageCounts[lang] = (languageCounts[lang] || 0) + 1;
      const path = finding.path || "(unknown file)";
      fileCounts[path] = (fileCounts[path] || 0) + 1;
    });

    if (elements.codeLanguageFilter) {
      const select = elements.codeLanguageFilter;
      const previous = activeFilters.language;
      clear(select);
      const allOption = el("option", "", "All languages");
      allOption.value = "all";
      select.appendChild(allOption);
      Object.keys(languageCounts)
        .sort((a, b) => languageLabelFor(a).localeCompare(languageLabelFor(b)))
        .forEach((language) => {
          const option = el(
            "option",
            "",
            `${languageLabelFor(language)} (${languageCounts[language]})`
          );
          option.value = language;
          select.appendChild(option);
        });
      select.value = previous !== "all" && languageCounts[previous] ? previous : "all";
    }

    if (elements.codeFileFilter) {
      const select = elements.codeFileFilter;
      const previous = activeFilters.file;
      clear(select);
      const allOption = el("option", "", "All files");
      allOption.value = "all";
      select.appendChild(allOption);
      Object.keys(fileCounts)
        .sort((a, b) => a.localeCompare(b))
        .forEach((path) => {
          const option = el("option", "", `${path} (${fileCounts[path]})`);
          option.value = path;
          select.appendChild(option);
        });
      select.value = previous !== "all" && fileCounts[previous] ? previous : "all";
    }

    if (elements.codeClassFilter) {
      const select = elements.codeClassFilter;
      Array.from(select.options || []).forEach((option) => {
        if (option.value === "all") {
          option.textContent = `All categories (${findings.length})`;
        } else if (CLASSIFICATION_LABELS[option.value]) {
          const count = Number(classificationCounts[option.value]) || 0;
          option.textContent = `${CLASSIFICATION_LABELS[option.value]} (${count})`;
        }
      });
      select.value = activeFilters.classification;
    }

    if (elements.codeLevelFilter) {
      const select = elements.codeLevelFilter;
      const levelCounts = { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0 };
      findings.forEach((finding) => {
        const level = severityLevelOf(finding);
        levelCounts[level] = (levelCounts[level] || 0) + 1;
      });
      Array.from(select.options || []).forEach((option) => {
        if (option.value === "all") {
          option.textContent = `All severity levels (${findings.length})`;
        } else if (levelCounts[option.value] !== undefined) {
          option.textContent = `${option.value} (${levelCounts[option.value]})`;
        }
      });
      select.value = activeFilters.level;
    }

    clear(elements.codeList);

    const visibleFindings = findings.filter((finding) => {
      if (activeFilters.severity !== "all" && severityKeyOf(finding) !== activeFilters.severity) {
        return false;
      }
      if (activeFilters.level !== "all" && severityLevelOf(finding) !== activeFilters.level) {
        return false;
      }
      if (activeFilters.language !== "all" && (finding.language || "unknown") !== activeFilters.language) {
        return false;
      }
      if (activeFilters.file !== "all" && finding.path !== activeFilters.file) {
        return false;
      }
      if (
        activeFilters.classification !== "all" &&
        classificationFor(finding) !== activeFilters.classification
      ) {
        return false;
      }
      return true;
    });

    if (findings.length === 0) {
      elements.codeList.hidden = true;
      if (elements.codeEmpty) {
        elements.codeEmpty.hidden = false;
        if (!report.treeAvailable) {
          elements.codeEmpty.textContent =
            "Code-level checks were skipped because the file tree was not loaded.";
        } else if (analysis.collectionFailed) {
          elements.codeEmpty.textContent =
            "No source files could be collected for static checks in this run.";
        } else if (analysis.totalSourceFiles === 0) {
          elements.codeEmpty.textContent =
            "No supported source files were found in the repository tree.";
        } else if (analysis.filesAnalyzed === 0) {
          elements.codeEmpty.textContent =
            "None of the selected source files could be analyzed (they may have been skipped as too large, binary or unavailable).";
        } else {
          elements.codeEmpty.textContent =
            `No issues were found by the built-in static checks in ${analysis.filesAnalyzed} analyzed source file(s). Passing these checks does not prove the code is free of defects.`;
        }
      }
      return;
    }

    if (visibleFindings.length === 0) {
      elements.codeList.hidden = true;
      if (elements.codeEmpty) {
        elements.codeEmpty.hidden = false;
        elements.codeEmpty.textContent =
          activeFilters.severity === "all" &&
          activeFilters.level === "all" &&
          activeFilters.language === "all" &&
          activeFilters.file === "all" &&
          activeFilters.classification === "all"
            ? "No code-level findings were recorded for this run."
            : "No findings match the selected severity, severity level, language, file and finding-category filters. Choose All in the filters to see the other findings.";
      }
      return;
    }

    if (elements.codeEmpty) {
      elements.codeEmpty.hidden = true;
      elements.codeEmpty.textContent = "";
    }
    elements.codeList.hidden = false;

    visibleFindings.forEach((finding) => {
      const severity = severityKeyOf(finding);
      const severityLevel = severityLevelOf(finding);
      const classification = classificationFor(finding);
      const item = el("li", "ra-code-item");
      item.dataset.severity = severity;
      item.dataset.level = severityLevel;
      item.dataset.rule = finding.rule || "";
      item.dataset.language = finding.language || "";
      item.dataset.path = finding.path || "";
      item.dataset.classification = classification;

      const head = el("div", "ra-code-item-head");
      head.appendChild(el("span", `ra-sev ra-sev--${severity}`, SEVERITY_LABELS[severity]));
      head.appendChild(
        el(
          "span",
          `ra-level-badge ra-level-badge--${severityLevel.toLowerCase()}`,
          `${severityLevel} · ${finding.confidence || "medium"} confidence`
        )
      );
      head.appendChild(
        el("span", `ra-class-badge ra-class-badge--${classification}`, CLASSIFICATION_LABELS[classification])
      );
      head.appendChild(
        el("span", "ra-tag ra-tag--neutral", languageLabelFor(finding.language))
      );
      head.appendChild(
        el("span", "ra-tag ra-tag--neutral", CATEGORY_LABELS[finding.category] || finding.category || "Check")
      );
      head.appendChild(el("code", "ra-code-rule", finding.rule || "rule"));
      item.appendChild(head);

      item.appendChild(el("h4", "ra-code-title", finding.title || "Code finding"));

      const locationButton = el("button", "ra-code-location");
      locationButton.type = "button";
      locationButton.dataset.openFile = finding.path;
      locationButton.dataset.openTab = "codebase";
      locationButton.title = "Show this file in the Codebase Explorer";
      const locationText = finding.line
        ? `${finding.path}:${finding.line}${finding.column ? `:${finding.column}` : ""}`
        : finding.path;
      locationButton.textContent = locationText;
      locationButton.setAttribute(
        "aria-label",
        finding.line
          ? `Open ${finding.fileName || finding.path} at line ${finding.line} in the Codebase Explorer`
          : `Open ${finding.fileName || finding.path} in the Codebase Explorer`
      );

      const locationRow = el("div", "ra-code-location-row");
      locationRow.appendChild(el("span", "ra-code-file-label", "File"));
      locationRow.appendChild(locationButton);
      item.appendChild(locationRow);

      const evidenceLabel = el("div", "ra-code-evidence-label");
      evidenceLabel.appendChild(
        el(
          "span",
          "detail-label",
          finding.line
            ? `Evidence — line ${finding.line}${finding.column ? `, column ${finding.column}` : ""}`
            : "Evidence"
        )
      );
      evidenceLabel.appendChild(
        el("span", "ra-code-file-name", finding.fileName || finding.path)
      );
      item.appendChild(evidenceLabel);

      const evidence = el("pre", "ra-code-evidence");
      const code = el("code", "", finding.evidence || "(no source line available)");
      evidence.appendChild(code);
      item.appendChild(evidence);

      item.appendChild(el("p", "ra-code-message", finding.message || ""));

      if (finding.beginnerExplanation) {
        const explanation = el("p", "ra-code-explanation");
        explanation.appendChild(el("strong", "", "What this means: "));
        explanation.appendChild(document.createTextNode(finding.beginnerExplanation));
        item.appendChild(explanation);
      }
      if (finding.whyItMatters) {
        const why = el("p", "ra-code-why");
        why.appendChild(el("strong", "", "Why it matters: "));
        why.appendChild(document.createTextNode(finding.whyItMatters));
        item.appendChild(why);
      }

      if (Array.isArray(finding.context) && finding.context.length > 0) {
        const firstLine = finding.context[0].line;
        const lastLine = finding.context[finding.context.length - 1].line;
        const details = el("details", "ra-code-context");
        const summary = el(
          "summary",
          "ra-code-context-summary",
          `Inspect source context around line ${finding.line || firstLine} (lines ${firstLine}\u2013${lastLine})`
        );
        details.appendChild(summary);
        const pre = el("pre", "ra-code-context-pre");
        pre.setAttribute("tabindex", "0");
        const code = el("code", "ra-code-context-code");
        finding.context.forEach((row) => {
          const line = el(
            "span",
            `ra-context-line${row.target ? " is-target" : ""}`
          );
          line.appendChild(
            el("span", "ra-context-line-no", String(row.line).padStart(4, " "))
          );
          line.appendChild(el("span", "ra-context-line-text", row.text || ""));
          if (row.target) {
            line.setAttribute("aria-current", "true");
          }
          code.appendChild(line);
        });
        pre.appendChild(code);
        details.appendChild(pre);
        item.appendChild(details);
      }

      if (finding.suggestion) {
        const suggestion = el("p", "ra-code-suggestion");
        suggestion.appendChild(el("strong", "", "Suggestion: "));
        suggestion.appendChild(document.createTextNode(finding.suggestion));
        item.appendChild(suggestion);
      }
      if (
        finding.suggestedCorrection &&
        finding.suggestedCorrection !== finding.suggestion
      ) {
        const correction = el("p", "ra-code-correction");
        correction.appendChild(el("strong", "", "Suggested correction: "));
        correction.appendChild(document.createTextNode(finding.suggestedCorrection));
        item.appendChild(correction);
      }

      const metaParts = [];
      if (finding.line) {
        metaParts.push(
          `Line ${finding.line}${finding.column ? `, column ${finding.column}` : ""}`
        );
      } else {
        metaParts.push("File-level finding");
      }
      metaParts.push(`confidence: ${finding.confidence || "medium"}`);
      metaParts.push(`file: ${finding.fileName || finding.path}`);
      item.appendChild(el("p", "ra-code-meta", metaParts.join(" \u00b7 ")));
      item.appendChild(
        el(
          "p",
          "ra-code-review",
          `Severity: ${severityLevel} · Review status: ${
            finding.reviewLabel ||
            (finding.confirmed ? "Confirmed by rule" : "Manual review needed")
          } · Category: ${CATEGORY_LABELS[finding.category] || finding.category || "Check"}`
        )
      );
      if (finding.detectionMethod) {
        item.appendChild(
          el("p", "ra-code-detection", `Detection method: ${finding.detectionMethod}`)
        );
      }
      if (finding.verifiedInTree) {
        item.appendChild(
          el("p", "ra-code-verified", "Verified against the repository file tree and fetched source text.")
        );
      }

      elements.codeList.appendChild(item);
    });
  }

  function SEVERITY_FILTERS_SAFE(value) {
    return CODE_FILTERS.indexOf(value) !== -1 ? value : "all";
  }

  /* ----------------------------------------------------------------------
     Issues & Bugs tab
     ---------------------------------------------------------------------- */
  function renderIssues(report, elements, filter) {
    const issues = report.issues;
    const todo = report.todo;
    const analysis = report.staticAnalysis;
    const codeCounts = analysis && analysis.counts
      ? analysis.counts
      : { error: 0, warning: 0, info: 0, total: 0 };

    clear(elements.issuesSummary);
    elements.issuesSummary.appendChild(
      makeStat(
        "Open issues in sample",
        issues.all.length,
        issues.failed
          ? "Issues request failed"
          : issues.disabled
          ? "Issues are disabled"
          : `Fetched up to ${issues.sampleLimit}; pull requests excluded`
      )
    );
    elements.issuesSummary.appendChild(
      makeStat("Good first issue", issues.goodFirst.length, "Open issues with that label in the sample", "good")
    );
    elements.issuesSummary.appendChild(
      makeStat("Help wanted", issues.helpWanted.length, "Open issues with that label in the sample", "good")
    );
    elements.issuesSummary.appendChild(
      makeStat(
        "TODO / FIXME markers",
        todo.markers.length,
        report.treeAvailable
          ? `Found in ${todo.scannedCount} scanned source file(s)`
          : "Scan skipped: no file tree",
        todo.markers.length > 0 ? "warn" : ""
      )
    );
    elements.issuesSummary.appendChild(
      makeStat(
        "Code-level findings",
        codeCounts.total,
        !report.treeAvailable
          ? "Skipped: no file tree"
          : analysis && analysis.filesAnalyzed > 0
          ? `${codeCounts.error} error(s), ${codeCounts.warning} warning(s) in ${analysis.filesAnalyzed} analyzed file(s)`
          : analysis && analysis.totalSourceFiles === 0
          ? "No supported source files found"
          : "Source sample unavailable",
        codeCounts.error > 0 || codeCounts.warning > 0 ? "warn" : ""
      )
    );

    if (issues.failed) {
      elements.issuesNotice.textContent =
        `Open issues could not be loaded. ${issues.errorMessage || "GitHub did not return issue data."} The confirmed findings below cover only the data that was loaded.`;
      elements.issuesNotice.hidden = false;
    } else if (issues.disabled) {
      elements.issuesNotice.textContent =
        "Issues are turned off for this repository (GitHub returned HTTP 410). Issue-based findings and contribution opportunities are unavailable.";
      elements.issuesNotice.hidden = false;
    } else if (issues.all.length === 0) {
      elements.issuesNotice.textContent =
        "No open issues were returned by GitHub. The repository may have no open issues right now. GitHub's open count can include pull requests, so the two numbers can differ.";
      elements.issuesNotice.hidden = false;
    } else {
      elements.issuesNotice.hidden = true;
      elements.issuesNotice.textContent = "";
    }

    if (issues.all.length === 0) {
      elements.issuesEmpty.hidden = false;
      elements.issuesEmpty.textContent = issues.failed
        ? "No issue list is available for this run. The findings below still show what could be checked from README, license, file tree and scanned files."
        : "No open issues were returned in the fetched sample, so there are no issue titles to list here. The findings below come from documentation, configuration and source marker checks.";
      elements.issuesList.hidden = true;
      clear(elements.issuesList);
    } else {
      elements.issuesEmpty.hidden = true;
      elements.issuesList.hidden = false;
      clear(elements.issuesList);

      issues.all.forEach((issue) => {
        const item = el("li", "ra-issue-list-item");
        const top = el("div", "ra-issue-list-top");
        const number = el("span", "ra-issue-number", `#${issue.number}`);
        top.appendChild(number);
        top.appendChild(el("strong", "ra-issue-list-title", issue.title));

        const labels = el("div", "ra-issue-label-row");
        issue.labels.slice(0, 5).forEach((label) => {
          const lower = label.name.toLowerCase();
          const tone =
            lower === "good first issue" || lower === "help wanted" ? "good" : "neutral";
          labels.appendChild(el("span", `ra-tag ra-tag--${tone}`, label.name));
        });

        const link = el("a", "ra-inline-link");
        link.href = issue.htmlUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "View on GitHub";

        item.appendChild(top);
        if (issue.labels.length > 0) {
          item.appendChild(labels);
        }
        item.appendChild(link);
        elements.issuesList.appendChild(item);
      });
    }

    clear(elements.confirmedList);
    const confirmed = report.findings.filter((finding) => finding.tone !== "possible");
    confirmed.forEach((finding) => {
      elements.confirmedList.appendChild(buildFindingItem(finding));
    });
    if (confirmed.length === 0) {
      elements.confirmedList.appendChild(
        el("li", "ra-empty-inline", "No confirmed findings were recorded for this run.")
      );
    }

    clear(elements.possibleList);
    report.concerns.forEach((concern) => {
      const item = el("li", "ra-finding ra-finding--possible");
      item.appendChild(el("span", "ra-finding-mark ra-finding-mark--possible"));
      const body = el("div", "ra-finding-body");
      const titleRow = el("div", "ra-finding-title-row");
      titleRow.appendChild(el("strong", "ra-finding-title", concern.title));
      titleRow.appendChild(
        el("span", "ra-finding-category", CATEGORY_LABELS[concern.category] || "Possible concern")
      );
      body.appendChild(titleRow);
      body.appendChild(el("p", "ra-finding-detail", concern.detail));
      body.appendChild(el("p", "ra-finding-verify", concern.verify));
      item.appendChild(body);
      elements.possibleList.appendChild(item);
    });

    if (report.concerns.length === 0) {
      elements.possibleEmpty.hidden = false;
      elements.possibleEmpty.textContent = report.treeAvailable
        ? "No possible configuration or dependency concerns were flagged by the file-name and file-content checks."
        : "Possible configuration and dependency concerns could not be checked because the file tree was not loaded.";
    } else {
      elements.possibleEmpty.hidden = true;
    }

    /* TODO / FIXME list */
    const scanText = !report.treeAvailable
      ? "TODO/FIXME scanning was skipped because the file tree was not loaded."
      : `Scanned ${todo.scannedCount} of ${todo.totalSourceFiles} source file(s)` +
        ` (limit ${todo.limit}${todo.limitReached ? ", more files exist" : ""})` +
        `${todo.failedCount > 0 ? `; ${todo.failedCount} file(s) could not be read` : ""}. ` +
        "Markers are unfinished-work notes, not confirmed bugs.";
    setText(elements.todoSummary, scanText);

    clear(elements.todoList);

    if (todo.markers.length === 0) {
      elements.todoList.appendChild(
        el(
          "li",
          "ra-empty-inline",
          report.treeAvailable
            ? "No TODO or FIXME markers were found in the scanned files. This does not prove the codebase has no unfinished work."
            : "No scan was performed."
        )
      );
    } else {
      todo.markers.forEach((marker) => {
        const item = el("li", "ra-todo-item");

        if (marker.likelyMention === undefined) {
          // normal marker
        }

        const button = el("button", "ra-todo-file");
        button.type = "button";
        button.dataset.openFile = marker.path;
        button.dataset.openTab = "codebase";
        button.title = "Show this file in the Codebase Explorer";
        button.appendChild(el("span", "ra-marker-badge", marker.marker));
        button.appendChild(el("span", "ra-todo-path", `${marker.path}:${marker.line}`));

        item.appendChild(button);
        item.appendChild(el("span", "ra-todo-text", marker.text));
        elements.todoList.appendChild(item);
      });
    }

    renderCodeFindings(report, elements, filter);
  }

  /* ----------------------------------------------------------------------
     Contribution Opportunities tab
     ---------------------------------------------------------------------- */
  function renderOpportunities(report, elements, selectedNumber) {
    const issues = report.issues;
    clear(elements.oppsList);

    const ordered = window.RepoAnalysis.mergeIssues([
      issues.goodFirst,
      issues.helpWanted,
      issues.all,
    ]);

    if (issues.failed || issues.disabled) {
      setText(
        elements.oppsMeta,
        issues.failed
          ? "Open issues could not be loaded, so only starter tasks from repository checks are available."
          : "Issues are disabled for this repository, so only starter tasks from repository checks are available."
      );
      elements.oppsList.hidden = true;
      elements.oppsEmpty.hidden = false;
      elements.oppsEmpty.textContent = issues.failed
        ? "GitHub did not return the issue list for this run. Check the Issues & Bugs tab for the error and try again later."
        : "This repository has its issues feature turned off. You can still use the starter tasks below as ideas for improvements.";
    } else if (ordered.length === 0) {
      setText(
        elements.oppsMeta,
        "No open issues were returned for this repository, so here are starting points derived from the repository checks instead."
      );
      elements.oppsList.hidden = true;
      clear(elements.oppsList);
      elements.oppsEmpty.hidden = false;
      elements.oppsEmpty.textContent =
        "No good first issue, help wanted, or other open issues were returned. Starter tasks below come from documentation gaps, TODO/FIXME markers and checks.";
    } else {
      const gfiCount = issues.goodFirst.length;
      const helpCount = issues.helpWanted.length;
      setText(
        elements.oppsMeta,
        `${ordered.length} open issue(s) available: ${gfiCount} labelled “good first issue”, ${helpCount} labelled “help wanted”. Select an issue to see a beginner-friendly breakdown and possibly relevant files.`
      );
      elements.oppsList.hidden = false;
      elements.oppsEmpty.hidden = true;

      ordered.forEach((issue) => {
        const isGfi = window.RepoAnalysis.hasLabel(issue, "good first issue");
        const isHelp = window.RepoAnalysis.hasLabel(issue, "help wanted");
        const button = el("button", "ra-opp-button");
        button.type = "button";
        button.dataset.issueNumber = String(issue.number);
        button.setAttribute("aria-pressed", String(issue.number === selectedNumber));

        if (issue.number === selectedNumber) {
          button.classList.add("is-selected");
        }

        const top = el("span", "ra-opp-top");
        top.appendChild(el("span", "ra-issue-number", `#${issue.number}`));
        if (isGfi) {
          top.appendChild(el("span", "ra-tag ra-tag--good", "Good first issue"));
        } else if (isHelp) {
          top.appendChild(el("span", "ra-tag ra-tag--good", "Help wanted"));
        } else {
          top.appendChild(el("span", "ra-tag ra-tag--neutral", "Open issue"));
        }

        button.appendChild(top);
        button.appendChild(el("span", "ra-opp-title", issue.title));

        const labelNames = issue.labels.slice(0, 4).map((label) => label.name);
        if (labelNames.length > 0) {
          button.appendChild(el("span", "ra-opp-labels", labelNames.join(" · ")));
        }

        elements.oppsList.appendChild(button);
      });
    }

    /* Starter tasks */
    if (report.starterTasks.length > 0) {
      elements.starterSection.hidden = false;
      clear(elements.starterList);

      report.starterTasks.forEach((task) => {
        const item = el("li", "ra-starter-item");
        item.appendChild(el("strong", "ra-starter-title", task.title));
        item.appendChild(el("p", "ra-starter-detail", task.detail));
        elements.starterList.appendChild(item);
      });
    } else {
      elements.starterSection.hidden = true;
      clear(elements.starterList);
    }
  }

  function renderInferredOpportunities(report, elements) {
    if (!elements || !elements.inferredList || !elements.inferredSection) {
      return;
    }
    const finder = report.contributionFinder || null;
    const opportunities = finder && Array.isArray(finder.inferredOpportunities)
      ? finder.inferredOpportunities
      : [];
    if (!finder || opportunities.length === 0) {
      elements.inferredSection.hidden = true;
      clear(elements.inferredList);
      setText(elements.inferredMeta, "");
      return;
    }
    elements.inferredSection.hidden = false;
    setText(
      elements.inferredMeta,
      `${opportunities.length} inferred opportunity item(s). These are NOT GitHub issues: each comes from evidence in this analysis and needs manual verification. GitHub issues and their real labels are listed separately above.`
    );
    clear(elements.inferredList);
    opportunities.forEach((item) => {
      const li = el("li", "ra-inferred-item");
      const head = el("div", "ra-inferred-head");
      head.appendChild(el("strong", "ra-inferred-title", item.title || "Inferred opportunity"));
      head.appendChild(
        el(
          "span",
          "ra-tag ra-tag--neutral",
          item.kind === "manual-review" ? "Manual review area" : item.kind || "Opportunity"
        )
      );
      if (item.beginnerFriendly) {
        head.appendChild(el("span", "ra-tag ra-tag--good", "Beginner-friendly (inferred)"));
      }
      li.appendChild(head);
      if (item.detail) li.appendChild(el("p", "ra-inferred-detail", item.detail));
      if (item.evidence) {
        const evidence = el("p", "ra-inferred-evidence");
        evidence.appendChild(el("strong", "", "Evidence: "));
        evidence.appendChild(document.createTextNode(item.evidence));
        li.appendChild(evidence);
      }
      if (item.path) {
        const location = el("p", "ra-inferred-location");
        location.appendChild(el("strong", "", "Location: "));
        location.appendChild(
          document.createTextNode(`${item.path}${item.line ? `:${item.line}` : ""}`)
        );
        li.appendChild(location);
      }
      li.appendChild(
        el(
          "p",
          "ra-inferred-meta",
          `Confidence: ${item.confidence || "medium"} · ${item.requiresManualReview === false ? "Confirmed by rule" : "Manual review needed"} · Source: inferred from analyzer evidence (not a GitHub issue)`
        )
      );
      if (Array.isArray(item.skillsRequired) && item.skillsRequired.length > 0) {
        const skills = el("p", "ra-inferred-skills");
        skills.appendChild(el("strong", "", "Skills that help: "));
        skills.appendChild(document.createTextNode(item.skillsRequired.join(", ")));
        li.appendChild(skills);
      }
      if (Array.isArray(item.firstSteps) && item.firstSteps.length > 0) {
        const steps = el("ol", "ra-inferred-steps");
        item.firstSteps.slice(0, 5).forEach((step) => {
          steps.appendChild(el("li", "", step));
        });
        li.appendChild(steps);
      }
      elements.inferredList.appendChild(li);
    });
  }

  /* ----------------------------------------------------------------------
     Contribution Assistant (one selected issue)
     ---------------------------------------------------------------------- */
  const TYPE_LABELS = {
    bug: "Looks like a bug report",
    feature: "Looks like a feature request",
    docs: "Looks like a documentation issue",
    question: "Looks like a question",
    security: "Security-related issue",
    general: "General issue",
  };

  function renderAssistantEmpty(elements, message, title) {
    setText(
      elements.assistantEmptyTitle,
      title || "Select an issue to explore how to contribute"
    );
    setText(
      elements.assistantEmptyText,
      message ||
        "Pick an issue from the list. You will see what it means, why it matters, skills that help, investigation steps, a beginner approach and possibly relevant files."
    );
    elements.assistantEmpty.hidden = false;
    elements.assistantBody.hidden = true;
  }

  function renderAssistant(report, issue, elements) {
    if (!issue) {
      renderAssistantEmpty(elements);
      return;
    }

    const analysis = window.RepoAnalysis.analyzeIssueForRepo(issue, report.context);
    const labels = issue.labels;

    elements.assistantEmpty.hidden = true;
    elements.assistantBody.hidden = false;

    setText(elements.issueTitle, issue.title);

    if (elements.issueState) {
      elements.issueState.textContent = issue.state === "closed" ? "Closed" : "Open";
      elements.issueState.className = `ra-issue-state is-${issue.state === "closed" ? "closed" : "open"}`;
    }

    if (elements.issueRepoLink) {
      elements.issueRepoLink.href = issue.htmlUrl;
      elements.issueRepoLink.target = "_blank";
      elements.issueRepoLink.rel = "noopener noreferrer";
    }

    setText(
      elements.issueRepoText,
      `#${issue.number} in ${report.repo.full_name || `${report.parsed.owner}/${report.parsed.repo}`}`
    );
    setText(elements.issueAuthor, issue.author ? `@${issue.author}` : "unknown");

    if (elements.issueOpenLink) {
      elements.issueOpenLink.href = issue.htmlUrl;
      elements.issueOpenLink.target = "_blank";
      elements.issueOpenLink.rel = "noopener noreferrer";
    }

    clear(elements.issueLabels);
    if (labels.length === 0) {
      elements.issueLabels.appendChild(el("li", "ra-empty-inline", "No labels"));
    } else {
      labels.forEach((label) => {
        const lower = label.name.toLowerCase();
        const tone = lower === "good first issue" || lower === "help wanted" ? "good" : "neutral";
        elements.issueLabels.appendChild(el("li", `ra-tag ra-tag--${tone}`, label.name));
      });
    }

    elements.issueDescription.replaceChildren();
    if (analysis.hasDescription) {
      const pre = el("pre", "ra-issue-description-text", analysis.body);
      elements.issueDescription.appendChild(pre);
    } else {
      elements.issueDescription.appendChild(
        el(
          "p",
          "ra-empty-inline",
          "This issue has no description text. The title is the only information available from GitHub."
        )
      );
    }

    setText(elements.assistantType, TYPE_LABELS[analysis.type] || TYPE_LABELS.general);
    setText(elements.explainProblem, analysis.meaning);
    setText(elements.explainWhy, analysis.why);

    clear(elements.explainSkills);
    analysis.skills.forEach((skill) => {
      elements.explainSkills.appendChild(el("li", "", skill));
    });

    clear(elements.explainSteps);
    analysis.steps.forEach((step) => {
      elements.explainSteps.appendChild(el("li", "", step));
    });

    clear(elements.explainApproach);
    analysis.approach.forEach((tip) => {
      elements.explainApproach.appendChild(el("li", "", tip));
    });

    clear(elements.explainRelevantFiles);
    analysis.relevantFiles.forEach((file) => {
      const item = el("li", "ra-relevant-item");
      const button = el("button", "ra-relevant-file");
      button.type = "button";
      button.dataset.openFile = file.path;
      button.dataset.openTab = "codebase";
      button.title = "Show this file in the Codebase Explorer";
      button.appendChild(el("span", "ra-relevant-path", file.path));
      item.appendChild(button);
      item.appendChild(el("span", "ra-relevant-reason", file.reason));
      elements.explainRelevantFiles.appendChild(item);
    });

    if (analysis.relevantFiles.length === 0) {
      elements.explainRelevantFiles.appendChild(
        el("li", "ra-empty-inline", "No files could be suggested for this issue.")
      );
    }

    setText(elements.explainRelevantNote, analysis.relevantNote);

    clear(elements.explainTermsList);

    if (analysis.terms.length === 0) {
      elements.explainTerms.hidden = true;
    } else {
      elements.explainTerms.hidden = false;
      analysis.terms.forEach((term) => {
        const dt = el("dt", "ra-term-name", term.term);
        const dd = el("dd", "ra-term-meaning", term.meaning);
        elements.explainTermsList.appendChild(dt);
        elements.explainTermsList.appendChild(dd);
      });
    }
  }

  window.RepoRender = Object.assign(window.RepoRender || {}, {
    renderIssues,
    renderCodeFindings,
    renderOpportunities,
    renderInferredOpportunities,
    renderAssistant,
    renderAssistantEmpty,
  });
})();
