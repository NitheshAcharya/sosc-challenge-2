"use strict";

/*
  OpenSource Buddy — Repository Analyzer: report export
  -----------------------------------------------------
  Builds clean JSON and Markdown exports from real analyzer results. Raw
  source text, raw config contents, API response payloads and optional AI
  conversation data are never included. Strings are passed through secret
  redaction before export as a second line of defence.
*/

(function () {
  function redactDeep(value) {
    const utils = window.RepoCodeUtils;
    if (utils && typeof utils.redactDeep === "function") {
      return utils.redactDeep(value);
    }
    return value;
  }

  function cleanString(value, max) {
    const text = value === null || value === undefined ? "" : String(value);
    return max && text.length > max ? `${text.slice(0, max - 3)}...` : text;
  }

  function formatDuration(ms) {
    const value = Math.max(0, Number(ms) || 0);
    if (value < 1000) return `${value} ms`;
    const seconds = Math.round(value / 100) / 10;
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    const rest = Math.round(seconds - minutes * 60);
    return `${minutes} min ${rest} s`;
  }

  function normalizeFindingForExport(finding) {
    if (!finding || typeof finding !== "object") return null;
    return {
      title: cleanString(finding.title, 300),
      filePath: cleanString(finding.path || finding.filePath, 400),
      fileName: cleanString(finding.fileName, 200),
      line: Number.isFinite(Number(finding.line)) && Number(finding.line) > 0 ? Number(finding.line) : null,
      column: Number.isFinite(Number(finding.column)) && Number(finding.column) > 0 ? Number(finding.column) : null,
      language: cleanString(finding.language, 40),
      category: cleanString(finding.category, 60),
      severity: cleanString(finding.severity, 30),
      legacySeverity: cleanString(finding.severityKey || finding.legacySeverity, 20),
      rule: cleanString(finding.rule, 120),
      message: cleanString(finding.message, 1200),
      codeEvidence: cleanString(finding.evidence || finding.codeEvidence, 1200),
      beginnerExplanation: cleanString(finding.beginnerExplanation || finding.explanation, 1500),
      whyItMatters: cleanString(finding.whyItMatters, 1000),
      suggestedCorrection: cleanString(finding.suggestedCorrection || finding.suggestion, 1500),
      confidence: cleanString(finding.confidence || "medium", 20),
      classification: cleanString(finding.classification, 40),
      classificationLabel: cleanString(finding.classificationLabel, 80),
      reviewStatus: cleanString(finding.reviewStatus, 30),
      reviewLabel: cleanString(finding.reviewLabel, 60),
      confirmed: Boolean(finding.confirmed),
      detectionMethod: cleanString(finding.detectionMethod, 300),
    };
  }

  function buildExportData(report) {
    if (!report || typeof report !== "object") {
      throw new Error("No analysis report is available to export.");
    }

    const repo = report.repo || {};
    const parsed = report.parsed || {};
    const metrics = report.metrics || {};
    const summary = report.scanSummary || (report.staticAnalysis && report.staticAnalysis.scanSummary) || {};
    const analysis = report.staticAnalysis || {};
    const readme = report.readme || {};
    const architecture = report.architecture || {};
    const dependencyReview = report.dependencyReview || (report.config && report.config.dependencyReview) || null;
    const finder = report.contributionFinder || null;
    const skippedReasons = Array.isArray(summary.reasons)
      ? summary.reasons.map((reason) => ({
          source: reason.source === "analysis" ? "analysis" : "selection",
          reason: reason.label || reason.key || "skipped",
          key: reason.key || "",
          count: Number(reason.count) || 0,
          sampleFiles: Array.isArray(reason.samples) ? reason.samples.slice(0, 25) : [],
        }))
      : [];
    const failedFiles = Array.isArray(summary.failedSamples)
      ? summary.failedSamples.slice(0, 100).map((item) => ({
          path: item.path || "",
          status: item.status === null || item.status === undefined ? null : Number(item.status),
          reason: item.reason || "",
          message: cleanString(item.message, 300),
        }))
      : [];

    const payload = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      tool: "OpenSource Buddy Repository Analyzer",
      repository: {
        fullName: cleanString(repo.full_name || `${parsed.owner || ""}/${parsed.repo || ""}`, 240),
        url: cleanString(repo.html_url || parsed.repoPageUrl || "", 400),
        description: cleanString(repo.description || "", 1200),
        defaultBranch: cleanString(repo.default_branch || "", 200),
        primaryLanguage: cleanString(repo.language || "", 80),
        license: cleanString(report.licenseName || "Not detected", 120),
        stars: Number(repo.stargazers_count) || 0,
        forks: Number(repo.forks_count) || 0,
        openItems: Number(repo.open_issues_count) || 0,
        topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 20) : [],
        purpose: cleanString(report.purpose || "", 3000),
        readme: {
          present: Boolean(readme.present),
          path: cleanString(readme.path || "", 240),
          wordCount: Number(readme.wordCount) || 0,
          missingSections: Array.isArray(readme.missing)
            ? readme.missing.map((section) => section.label || section.key)
            : [],
        },
      },
      scan: {
        mode: metrics.scanMode || summary.scanMode || "",
        modeLabel: metrics.scanModeLabel || summary.scanModeLabel || "",
        durationMs: Number(metrics.scanDurationMs) || 0,
        durationLabel: formatDuration(metrics.scanDurationMs),
        retryCount: Number(metrics.retryCount) || 0,
        stats: {
          discovered: Number(metrics.discovered) || 0,
          supportedSourceFiles: Number(metrics.supported) || 0,
          selectedForAnalysis: Number(metrics.selected) || 0,
          analysed: Number(metrics.analyzed) || 0,
          skipped: Number(metrics.skipped) || 0,
          failed: Number(metrics.failed) || 0,
          coveragePercent: Number(metrics.coveragePercent) || 0,
        },
        coverageFormula:
          metrics.coverageFormula ||
          "Coverage = Successfully analysed files / Supported files selected for analysis \u00d7 100",
        coverageNote:
          metrics.coverageNote ||
          "Coverage is processing coverage of the selected supported source files, not bug-detection accuracy.",
        limitsAreUpperBounds: true,
        limitsNote:
          metrics.limitsNote ||
          "Scan limits are upper bounds, not guarantees: exclusions, size limits, total character limits and download failures can reduce what is analysed.",
        limits: summary.limits || {},
        tree: summary.tree || {},
        languagesDetected: Array.isArray(metrics.languagesDetected) ? metrics.languagesDetected : [],
        languagesAnalyzed: Array.isArray(metrics.codeLanguagesAnalyzed) ? metrics.codeLanguagesAnalyzed : [],
        findingsBySeverity: metrics.findingsBySeverity || {},
        warnings: Array.isArray(report.warnings) ? report.warnings.slice(0, 50) : [],
      },
      findings: (Array.isArray(report.findings) ? report.findings : [])
        .map(normalizeFindingForExport)
        .filter(Boolean),
      codeFindings: (Array.isArray(analysis.findings) ? analysis.findings : [])
        .map(normalizeFindingForExport)
        .filter(Boolean),
      skippedFiles: {
        note:
          "Skips are grouped by reason. Sample file paths are listed up to the analyzer's sample limit; failed downloads are listed separately.",
        groups: skippedReasons,
        failedDownloads: failedFiles,
      },
      architecture: {
        available: Boolean(architecture.available),
        summary: cleanString(architecture.summary || "", 4000),
        entryPoints: (Array.isArray(architecture.entryPoints) ? architecture.entryPoints : []).slice(0, 20),
        routes: (Array.isArray(architecture.routes) ? architecture.routes : []).slice(0, 80),
        modules: (Array.isArray(architecture.modules) ? architecture.modules : []).slice(0, 30),
        missingReferences: (Array.isArray(architecture.missingReferences) ? architecture.missingReferences : []).slice(0, 50),
        localDependencies: (Array.isArray(architecture.localDependencies) ? architecture.localDependencies : []).slice(0, 100),
        configFiles: (Array.isArray(architecture.configFiles) ? architecture.configFiles : []).slice(0, 40),
        limitations: cleanString(architecture.limitations || "", 800),
      },
      dependencyReview: dependencyReview
        ? {
            ecosystems: Array.isArray(dependencyReview.ecosystems) ? dependencyReview.ecosystems : [],
            manifests: Array.isArray(dependencyReview.manifests) ? dependencyReview.manifests : [],
            declaredCount: Number(dependencyReview.declaredCount) || 0,
            missingDependencies: Array.isArray(dependencyReview.missingDependencies)
              ? dependencyReview.missingDependencies.slice(0, 50)
              : [],
            suspiciousConfig: Array.isArray(dependencyReview.suspiciousConfig)
              ? dependencyReview.suspiciousConfig.slice(0, 30)
              : [],
            envVarsReferenced: Array.isArray(dependencyReview.envVarsReferenced)
              ? dependencyReview.envVarsReferenced.slice(0, 30)
              : [],
            missingEnvExample: Boolean(dependencyReview.missingEnvExample),
            outdatedDependencies: Array.isArray(dependencyReview.outdatedDependencies)
              ? dependencyReview.outdatedDependencies
              : [],
            outdatedCheck: cleanString(dependencyReview.outdatedCheck || "", 500),
          }
        : null,
      contributionOpportunities: finder
        ? {
            note: cleanString(finder.note || "", 600),
            githubIssues: {
              available: Boolean(finder.githubIssues && finder.githubIssues.available),
              failed: Boolean(finder.githubIssues && finder.githubIssues.failed),
              disabled: Boolean(finder.githubIssues && finder.githubIssues.disabled),
              sampleCount: Number(finder.githubIssues && finder.githubIssues.sampleCount) || 0,
              goodFirstIssueCount: Number(finder.githubIssues && finder.githubIssues.goodFirstIssueCount) || 0,
              helpWantedCount: Number(finder.githubIssues && finder.githubIssues.helpWantedCount) || 0,
              items: (finder.githubIssues && Array.isArray(finder.githubIssues.items)
                ? finder.githubIssues.items
                : []
              ).slice(0, 100),
            },
            inferredOpportunities: Array.isArray(finder.inferredOpportunities)
              ? finder.inferredOpportunities
              : [],
            manualReviewAreas: Array.isArray(finder.manualReviewAreas)
              ? finder.manualReviewAreas
              : [],
          }
        : null,
    };

    return redactDeep(payload);
  }

  function toJson(report, space) {
    return JSON.stringify(buildExportData(report), null, space === undefined ? 2 : space);
  }

  function escapeMarkdown(value) {
    return cleanString(value, 5000).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  }

  function markdownList(items) {
    if (!Array.isArray(items) || items.length === 0) return "- None recorded";
    return items.map((item) => `- ${escapeMarkdown(item)}`).join("\n");
  }

  function toMarkdown(report) {
    const data = buildExportData(report);
    const lines = [];
    const repo = data.repository;
    const scan = data.scan;
    const stats = scan.stats;

    lines.push(`# Repository Analysis: ${repo.fullName}`);
    lines.push("");
    lines.push(`Generated: ${data.generatedAt}`);
    lines.push("");
    lines.push("## Repository information");
    lines.push("");
    lines.push(`- **Repository:** ${repo.fullName}`);
    if (repo.url) lines.push(`- **URL:** ${repo.url}`);
    lines.push(`- **Description:** ${repo.description || "None set"}`);
    lines.push(`- **Default branch:** ${repo.defaultBranch || "Unknown"}`);
    lines.push(`- **Primary language:** ${repo.primaryLanguage || "Unknown"}`);
    lines.push(`- **License:** ${repo.license}`);
    if (repo.purpose) {
      lines.push("");
      lines.push("### Purpose summary");
      lines.push("");
      lines.push(repo.purpose);
    }

    lines.push("");
    lines.push("## Scan statistics");
    lines.push("");
    lines.push(`- **Scan mode:** ${scan.modeLabel || scan.mode || "Default"}`);
    lines.push(`- **Scan duration:** ${scan.durationLabel}${scan.retryCount ? ` (after ${scan.retryCount} retry pass(es))` : ""}`);
    lines.push(`- **Total discovered files:** ${stats.discovered}`);
    lines.push(`- **Supported source files:** ${stats.supportedSourceFiles}`);
    lines.push(`- **Selected for analysis:** ${stats.selectedForAnalysis}`);
    lines.push(`- **Successfully analysed:** ${stats.analysed}`);
    lines.push(`- **Skipped:** ${stats.skipped}`);
    lines.push(`- **Failed downloads:** ${stats.failed}`);
    lines.push(`- **Coverage:** ${stats.coveragePercent}%`);
    lines.push(`- **Coverage formula:** ${scan.coverageFormula}`);
    lines.push(`- **Coverage note:** ${scan.coverageNote}`);
    lines.push(`- **Limits note:** ${scan.limitsNote}`);
    lines.push(`- **Languages detected:** ${(scan.languagesDetected || []).join(", ") || "None detected"}`);
    lines.push(`- **Languages analysed by built-in checks:** ${(scan.languagesAnalyzed || []).join(", ") || "None"}`);
    const sev = scan.findingsBySeverity || {};
    lines.push(
      `- **Code findings by severity:** Critical ${sev.Critical || 0}, High ${sev.High || 0}, Medium ${sev.Medium || 0}, Low ${sev.Low || 0}, Informational ${sev.Informational || 0} (total ${sev.total || 0})`
    );

    lines.push("");
    lines.push("## Report-level findings");
    lines.push("");
    if (!data.findings.length) {
      lines.push("No report-level findings were recorded.");
    } else {
      data.findings.forEach((finding, index) => {
        lines.push(`### ${index + 1}. [${finding.severity}] ${finding.title}`);
        lines.push("");
        lines.push(`- **Category:** ${finding.category}`);
        if (finding.filePath) lines.push(`- **File:** ${finding.filePath}${finding.line ? `:${finding.line}` : ""}`);
        lines.push(`- **Confidence:** ${finding.confidence}`);
        lines.push(`- **Review status:** ${finding.reviewLabel || finding.reviewStatus}`);
        lines.push(`- **Evidence:** ${finding.codeEvidence}`);
        lines.push(`- **Why it matters:** ${finding.whyItMatters}`);
        lines.push(`- **Suggested correction:** ${finding.suggestedCorrection}`);
        lines.push("");
      });
    }

    lines.push("");
    lines.push("## Code-level findings");
    lines.push("");
    if (!data.codeFindings.length) {
      lines.push("No code-level findings were recorded by the built-in checks.");
    } else {
      data.codeFindings.forEach((finding, index) => {
        lines.push(`### ${index + 1}. [${finding.severity}] ${finding.title}`);
        lines.push("");
        lines.push(`- **Category:** ${finding.category}${finding.classificationLabel ? ` / ${finding.classificationLabel}` : ""}`);
        lines.push(`- **File:** ${finding.filePath}${finding.line ? `:${finding.line}` : ""}`);
        lines.push(`- **Language:** ${finding.language || "Unknown"}`);
        lines.push(`- **Confidence:** ${finding.confidence}`);
        lines.push(`- **Review status:** ${finding.reviewLabel || finding.reviewStatus}${finding.confirmed ? " (confirmed by rule)" : " (manual review)"}`);
        lines.push(`- **Detection method:** ${finding.detectionMethod}`);
        lines.push(`- **Code evidence:** \`${escapeMarkdown(finding.codeEvidence)}\``);
        lines.push(`- **Beginner explanation:** ${finding.beginnerExplanation}`);
        lines.push(`- **Why it matters:** ${finding.whyItMatters}`);
        lines.push(`- **Suggested correction:** ${finding.suggestedCorrection}`);
        lines.push("");
      });
    }

    lines.push("");
    lines.push("## Skipped files and failed downloads");
    lines.push("");
    lines.push(data.skippedFiles.note);
    lines.push("");
    if (!data.skippedFiles.groups.length && !data.skippedFiles.failedDownloads.length) {
      lines.push("No skipped or failed files were recorded.");
    } else {
      data.skippedFiles.groups.forEach((group) => {
        lines.push(
          `- **${group.reason}** (${group.source}): ${group.count} file(s)${
            group.sampleFiles.length ? ` — examples: ${group.sampleFiles.join(", ")}` : ""
          }`
        );
      });
      if (data.skippedFiles.failedDownloads.length) {
        lines.push("");
        lines.push("### Failed downloads");
        data.skippedFiles.failedDownloads.forEach((item) => {
          lines.push(`- ${item.path}${item.status ? ` (HTTP ${item.status})` : ""}: ${item.message || item.reason}`);
        });
      }
    }

    lines.push("");
    lines.push("## Architecture map");
    lines.push("");
    lines.push(data.architecture.summary || "Architecture mapping was not available.");
    lines.push("");
    if (data.architecture.entryPoints.length) {
      lines.push("### Likely entry points");
      data.architecture.entryPoints.forEach((entry) => {
        lines.push(`- ${entry.path} — ${entry.reason}${entry.evidence ? ` (${entry.evidence})` : ""}`);
      });
      lines.push("");
    }
    if (data.architecture.routes.length) {
      lines.push("### Route-like definitions");
      data.architecture.routes.forEach((route) => {
        lines.push(`- ${route.method || "ROUTE"} ${route.route || ""} — ${route.path}${route.line ? `:${route.line}` : ""}`);
      });
      lines.push("");
    }
    if (data.architecture.missingReferences.length) {
      lines.push("### Unresolved local references (manual verification)");
      data.architecture.missingReferences.forEach((item) => {
        lines.push(`- ${item.path}:${item.line} -> ${item.specifier}`);
      });
      lines.push("");
    }
    if (data.architecture.limitations) {
      lines.push(`Limitation: ${data.architecture.limitations}`);
    }

    lines.push("");
    lines.push("## Dependency and configuration review");
    lines.push("");
    if (!data.dependencyReview) {
      lines.push("No dependency review data was available.");
    } else {
      lines.push(`- **Ecosystems:** ${(data.dependencyReview.ecosystems || []).join(", ") || "None identified"}`);
      lines.push(`- **Outdated dependency check:** ${data.dependencyReview.outdatedCheck}`);
      if (data.dependencyReview.manifests.length) {
        lines.push("");
        lines.push("### Manifests parsed");
        data.dependencyReview.manifests.forEach((item) => {
          lines.push(`- ${item.path} (${item.ecosystem}): ${item.detail}`);
        });
      }
      if (data.dependencyReview.missingDependencies.length) {
        lines.push("");
        lines.push("### Possible missing dependency declarations (manual verification)");
        data.dependencyReview.missingDependencies.forEach((item) => {
          lines.push(`- ${item.name} — ${item.evidence} (manifest checked: ${item.manifest})`);
        });
      }
      if (data.dependencyReview.suspiciousConfig.length) {
        lines.push("");
        lines.push("### Suspicious configuration patterns (redacted evidence)");
        data.dependencyReview.suspiciousConfig.forEach((item) => {
          lines.push(`- ${item.path}:${item.line} — ${item.message} — \`${escapeMarkdown(item.evidence)}\``);
        });
      }
      if (data.dependencyReview.missingEnvExample) {
        lines.push("");
        lines.push("No .env.example/.sample/.template file was found for referenced environment variables.");
      }
    }

    lines.push("");
    lines.push("## Contribution opportunities");
    lines.push("");
    if (!data.contributionOpportunities) {
      lines.push("No contribution finder data was available.");
    } else {
      const opps = data.contributionOpportunities;
      lines.push(opps.note);
      lines.push("");
      lines.push("### Existing GitHub issues (real API data)");
      const gh = opps.githubIssues;
      lines.push(
        `Available: ${gh.available ? "yes" : "no"}; sample issues: ${gh.sampleCount}; good first issue label: ${gh.goodFirstIssueCount}; help wanted label: ${gh.helpWantedCount}.`
      );
      if (gh.items.length) {
        gh.items.forEach((issue) => {
          const labels = issue.labels && issue.labels.length ? ` [${issue.labels.join(", ")}]` : "";
          lines.push(`- #${issue.number} ${issue.title}${labels}${issue.url ? ` — ${issue.url}` : ""}`);
        });
      } else {
        lines.push("- No open issues were returned in the fetched sample.");
      }
      lines.push("");
      lines.push("### Inferred opportunities (not GitHub issues; manual verification needed)");
      if (!opps.inferredOpportunities.length) {
        lines.push("- No evidence-backed inferred opportunities were generated.");
      } else {
        opps.inferredOpportunities.forEach((item) => {
          lines.push(`#### ${item.title}`);
          lines.push(`- **Type:** ${item.kind} / ${item.category}`);
          lines.push(`- **Evidence:** ${item.evidence}`);
          if (item.path) lines.push(`- **Location:** ${item.path}${item.line ? `:${item.line}` : ""}`);
          lines.push(`- **Beginner-friendly (inferred):** ${item.beginnerFriendly ? "usually a good first review, verify with maintainers" : "not necessarily beginner-friendly"}`);
          lines.push(`- **Confidence:** ${item.confidence}`);
          lines.push(`- **Skills that help:** ${(item.skillsRequired || []).join(", ") || "Basic programming"}`);
          lines.push("- **First steps:**");
          (item.firstSteps || []).forEach((step) => lines.push(`  - ${step}`));
          lines.push("");
        });
      }
    }

    lines.push("");
    lines.push("## Warnings and limitations");
    lines.push("");
    lines.push(markdownList(scan.warnings));
    lines.push("");
    lines.push(
      "This export contains rules-based analysis results only. Built-in checks are not full compilers, linters or security audits, and coverage describes processing coverage, not bug-detection accuracy."
    );
    lines.push("");

    return lines.join("\n");
  }

  function suggestedFileName(report, extension) {
    const repo = (report && report.repo) || {};
    const parsed = (report && report.parsed) || {};
    const name = String(repo.full_name || `${parsed.owner || "repository"}-${parsed.repo || "analysis"}`)
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "repository-analysis";
    return `${name}-analysis.${extension}`;
  }

  window.RepoExport = Object.freeze({
    buildExportData,
    toJson,
    toMarkdown,
    formatDuration,
    suggestedFileName,
  });
})();
