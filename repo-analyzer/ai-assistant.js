"use strict";

/*
  OpenSource Buddy - Repository Analyzer: optional AI Repository Assistant
  -----------------------------------------------------------------------
  Cloud-only assistant UI. It sends a bounded summary of the deterministic
  analyzer report to the local backend (/api/assistant), which calls Groq
  Cloud. GROQ_API_KEY never appears in this file or in the browser.
  Repository code is never executed or modified.

  Exposes window.RepoAIAssistant.
*/

(function () {
  const STATUS_TIMEOUT_MS = 6000;
  const REQUEST_TIMEOUT_MS = 75000;
  const MAX_QUESTION_CHARS = 1000;
  const HISTORY_LIMIT = 6;
  const CONTEXT_FINDING_LIMIT = 16;
  const CONTEXT_LIST_LIMIT = 8;

  const TASKS = Object.freeze({
    overview: {
      label: "Explain this repository",
      question:
        "Explain this repository in beginner-friendly terms: what it appears to be for, the main languages and important files, and what I should look at first.",
    },
    findings: {
      label: "Explain detected code findings",
      question:
        "Explain the detected code findings: why each one occurs, how I should investigate it, and how to fix or verify it.",
    },
    contribute: {
      label: "Suggest contribution steps",
      question:
        "Based on this analysis, what are realistic contribution steps for a beginner, and what evidence supports each one?",
    },
  });

  const HEALTH_AREAS = [
    ["docs", "Documentation"],
    ["issues", "Existing issues"],
    ["contributions", "Contribution opportunities"],
    ["structure", "Project structure"],
    ["improvements", "Potential improvement areas"],
  ];

  const SEVERITY_RANK = { error: 0, warning: 1, info: 2 };

  let elements = null;
  let initialized = false;
  let currentReport = null;
  let currentContext = null;
  let history = [];
  let busy = false;
  let available = false;
  let statusChecked = false;
  let requestSeq = 0;
  let statusSeq = 0;
  let pendingController = null;
  let statusController = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function clip(value, maxChars) {
    if (typeof value !== "string") {
      return "";
    }

    let text = value.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim();
    if (window.RepoCodeUtils && typeof window.RepoCodeUtils.redactSensitiveText === "function") {
      text = window.RepoCodeUtils.redactSensitiveText(text);
    }

    if (text.length <= maxChars) {
      return text;
    }

    return `${text.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`;
  }

  function safeNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback || 0;
  }

  function prioritizeFindings(list) {
    const rankOf = (finding) => {
      if (!finding) return 1;
      const legacy = finding.severityKey || finding.legacySeverity;
      if (legacy && SEVERITY_RANK[legacy] !== undefined) return SEVERITY_RANK[legacy];
      if (SEVERITY_RANK[finding.severity] !== undefined) return SEVERITY_RANK[finding.severity];
      const raw = String(finding.severity || "").toLowerCase();
      if (raw === "critical" || raw === "high" || raw === "error") return 0;
      if (raw === "low" || raw === "informational" || raw === "info") return 2;
      return 1;
    };
    return (Array.isArray(list) ? list : [])
      .map((finding, index) => ({ finding, index }))
      .sort((left, right) => {
        const leftRank = rankOf(left.finding);
        const rightRank = rankOf(right.finding);
        return leftRank - rightRank || left.index - right.index;
      })
      .map((entry) => entry.finding);
  }

  function labelNames(labels) {
    if (!Array.isArray(labels)) {
      return [];
    }

    return labels
      .map((label) => {
        if (typeof label === "string") return clip(label, 40);
        if (label && typeof label.name === "string") return clip(label.name, 40);
        return "";
      })
      .filter(Boolean)
      .slice(0, 6);
  }

  /* ----------------------------------------------------------------------
     Bounded context built only from real analyzer results
     ---------------------------------------------------------------------- */
  function buildContext(report) {
    if (!report || typeof report !== "object") {
      return null;
    }

    const repo = report.repo || {};
    const parsed = report.parsed || {};
    const issueDetail = report.issueDetail || null;
    const readme = report.readme || {};
    const config = report.config || {};
    const issues = report.issues || {};
    const todo = report.todo || {};
    const analysis = report.staticAnalysis || {};
    const counts = analysis.counts || {};
    const healthSource = report.health || {};

    const fallbackFullName =
      parsed.owner && parsed.repo ? `${parsed.owner}/${parsed.repo}` : "";
    const fullName = clip(repo.full_name || fallbackFullName, 200);

    const languageList = (Array.isArray(report.languageList) ? report.languageList : [])
      .slice(0, CONTEXT_LIST_LIMIT)
      .map((language) => ({
        name: clip(language.name, 80),
        percent: safeNumber(language.percent, 0),
        estimated: language.estimated === true || language.estimatedFromFiles === true,
      }))
      .filter((language) => language.name);

    const importantFiles = (Array.isArray(report.importantFiles) ? report.importantFiles : [])
      .slice(0, CONTEXT_LIST_LIMIT)
      .map((file) => ({
        path: clip(file.path, 240),
        label: clip(file.label, 100),
        purpose: clip(file.purpose, 360),
      }))
      .filter((file) => file.path);

    const readmeInput = {
      present: readme.present === true,
      path: clip(readme.path, 240),
      wordCount: safeNumber(readme.wordCount, 0),
      intro: clip(readme.intro, 900),
      foundSections: (Array.isArray(readme.sections) ? readme.sections : [])
        .filter((section) => section && section.found)
        .map((section) => clip(section.label, 80))
        .filter(Boolean)
        .slice(0, CONTEXT_LIST_LIMIT),
      missingSections: (Array.isArray(readme.missing) ? readme.missing : [])
        .map((section) => clip(section && section.label, 80))
        .filter(Boolean)
        .slice(0, CONTEXT_LIST_LIMIT),
      hasLicense: readme.hasLicense === true,
    };

    const configInput = {
      manifests: (Array.isArray(config.manifests) ? config.manifests : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((item) => clip(item, 240))
        .filter(Boolean),
      lockfiles: (Array.isArray(config.lockfiles) ? config.lockfiles : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((item) => clip(item, 240))
        .filter(Boolean),
      tests: {
        count: safeNumber(config.tests && config.tests.count, 0),
        sample: (config.tests && Array.isArray(config.tests.sample) ? config.tests.sample : [])
          .slice(0, 5)
          .map((item) => clip(item, 240))
          .filter(Boolean),
      },
      ciWorkflows: (Array.isArray(config.ciWorkflows) ? config.ciWorkflows : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((item) => clip(item, 240))
        .filter(Boolean),
      gitignore: clip(config.gitignore, 240),
      envFiles: (Array.isArray(config.envFiles) ? config.envFiles : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((item) => clip(item, 240))
        .filter(Boolean),
      // Report-level concerns are included once in possibleConcerns below.
      concerns: [],
    };

    let issueStatus = "Open issues loaded from the GitHub sample.";
    if (issues.failed) {
      issueStatus = `Issues request failed: ${clip(issues.errorMessage, 180) || "unavailable"}`;
    } else if (issues.disabled) {
      issueStatus = "Issues are disabled for this repository.";
    } else if (!Array.isArray(issues.all) || issues.all.length === 0) {
      issueStatus = "No open issues were returned in the fetched sample.";
    }

    const seenIssues = new Set();
    const issueSample = [];

    function addIssue(issue) {
      if (!issue || issueSample.length >= CONTEXT_LIST_LIMIT) {
        return;
      }

      const number = Number(issue.number);
      if (!Number.isFinite(number) || seenIssues.has(number)) {
        return;
      }

      seenIssues.add(number);
      issueSample.push({
        number: Math.round(number),
        title: clip(issue.title, 180),
        state: clip(issue.state || "open", 20),
        labels: labelNames(issue.labels),
        author: clip(issue.author, 80),
        excerpt: clip(issue.body, 400),
      });
    }

    if (issueDetail) {
      addIssue(issueDetail);
    }
    (Array.isArray(issues.all) ? issues.all : []).forEach(addIssue);

    const issueInput = {
      status: issueStatus,
      totalOpenCount: safeNumber(issues.totalOpenCount, 0),
      sampleCount: Array.isArray(issues.all) ? issues.all.length : 0,
      goodFirstCount: Array.isArray(issues.goodFirst) ? issues.goodFirst.length : 0,
      helpWantedCount: Array.isArray(issues.helpWanted) ? issues.helpWanted.length : 0,
      sample: issueSample,
    };

    const todoInput = {
      markerCount: Array.isArray(todo.markers) ? todo.markers.length : 0,
      scannedCount: safeNumber(todo.scannedCount, 0),
      totalSourceFiles: safeNumber(todo.totalSourceFiles, 0),
      markers: (Array.isArray(todo.markers) ? todo.markers : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((marker) => ({
          path: clip(marker.path, 240),
          line: safeNumber(marker.line, 0),
          marker: clip(marker.marker, 20),
          text: clip(marker.text, 240),
        }))
        .filter((marker) => marker.path),
    };

    const rawFindings = Array.isArray(analysis.findings)
      ? analysis.findings
      : Array.isArray(report.codeFindings)
        ? report.codeFindings
        : [];

    const codeFindings = prioritizeFindings(rawFindings)
      .slice(0, CONTEXT_FINDING_LIMIT)
      .map((finding) => {
        const legacy = (() => {
          if (window.RepoCodeUtils && typeof window.RepoCodeUtils.severityKeyFor === "function") {
            return window.RepoCodeUtils.severityKeyFor(finding);
          }
          const candidate =
            finding.severityKey && ["error", "warning", "info"].indexOf(finding.severityKey) !== -1
              ? finding.severityKey
              : finding.legacySeverity;
          if (candidate === "error" || candidate === "warning" || candidate === "info") {
            return candidate;
          }
          const raw = String(finding.severity || "warning").toLowerCase();
          return raw === "error" || raw === "info" ? raw : "warning";
        })();
        const level =
          window.RepoCodeUtils && typeof window.RepoCodeUtils.normalizeSeverity === "function"
            ? window.RepoCodeUtils.normalizeSeverity(finding.severity)
            : clip(finding.severity || "Medium", 20);
        return {
          path: clip(finding.path || finding.filePath, 240),
          line: safeNumber(finding.line, 0) || null,
          severity: legacy,
          severityLevel: clip(level, 20),
          classification: clip(finding.classification, 60),
          classificationLabel: clip(finding.classificationLabel, 80),
          title: clip(finding.title, 180),
          message: clip(finding.message, 500),
          evidence: clip(finding.evidence, 300),
          beginnerExplanation: clip(finding.beginnerExplanation || finding.explanation, 500),
          whyItMatters: clip(finding.whyItMatters, 400),
          suggestion: clip(finding.suggestion, 400),
          suggestedCorrection: clip(finding.suggestedCorrection || finding.suggestion, 400),
          confidence: clip(finding.confidence || "medium", 20),
          reviewStatus: clip(finding.reviewStatus || "", 30),
          reviewLabel: clip(finding.reviewLabel || "", 60),
        };
      })
      .filter((finding) => finding.path || finding.title);

    const scanSummary = report.scanSummary || analysis.scanSummary || {};
    const metrics = report.metrics || {};
    const staticInput = {
      available: analysis.available === true,
      treeAvailable: report.treeAvailable === true,
      collectionFailed: analysis.collectionFailed === true,
      filesAnalyzed: safeNumber(analysis.filesAnalyzed, 0),
      filesSelected: safeNumber(scanSummary.selected, safeNumber(analysis.filesSelected, 0)),
      totalSourceFiles: safeNumber(analysis.totalSourceFiles, 0),
      limitReached: analysis.limitReached === true,
      truncated: analysis.truncated === true,
      rateLimited: analysis.rateLimited === true,
      totalBeforeCaps: safeNumber(analysis.totalBeforeCaps, safeNumber(counts.total, 0)),
      coveragePercent: safeNumber(scanSummary.coveragePercent, 0),
      coverageFormula: clip(
        scanSummary.coverageFormula ||
        "Coverage = Successfully analysed files / Supported files selected for analysis × 100",
        200
      ),
      coverageNote: clip(
        scanSummary.coverageNote ||
        "Coverage is processing coverage of the selected supported source files, not bug-detection accuracy.",
        240
      ),
      severityCounts: {
        Critical: safeNumber(analysis.severityCounts && analysis.severityCounts.Critical, 0),
        High: safeNumber(analysis.severityCounts && analysis.severityCounts.High, 0),
        Medium: safeNumber(analysis.severityCounts && analysis.severityCounts.Medium, 0),
        Low: safeNumber(analysis.severityCounts && analysis.severityCounts.Low, 0),
        Informational: safeNumber(analysis.severityCounts && analysis.severityCounts.Informational, 0),
      },
      counts: {
        error: safeNumber(counts.error, 0),
        warning: safeNumber(counts.warning, 0),
        info: safeNumber(counts.info, 0),
        total: safeNumber(counts.total, rawFindings.length),
      },
    };

    const scanInput = {
      mode: clip(scanSummary.scanModeLabel || metrics.scanModeLabel || "", 80),
      durationMs: safeNumber(
        scanSummary.durationMs !== undefined ? scanSummary.durationMs : report.scanDurationMs,
        0
      ),
      retryCount: safeNumber(report.retryCount, 0),
      discovered: safeNumber(scanSummary.discovered, 0),
      supported: safeNumber(scanSummary.supported, 0),
      selected: safeNumber(scanSummary.selected, 0),
      analyzed: safeNumber(scanSummary.analyzed, 0),
      skipped: safeNumber(scanSummary.skipped, 0),
      failed: safeNumber(scanSummary.failed, 0),
      coveragePercent: safeNumber(scanSummary.coveragePercent, 0),
      coverageFormula: staticInput.coverageFormula,
      coverageNote: staticInput.coverageNote,
      limitsAreUpperBounds: true,
      limits: {
        maxFiles: safeNumber(scanSummary.limits && scanSummary.limits.maxFiles, 0),
        maxFileBytes: safeNumber(scanSummary.limits && scanSummary.limits.maxFileBytes, 0),
        maxTotalChars: safeNumber(scanSummary.limits && scanSummary.limits.maxTotalChars, 0),
      },
      skippedReasons: (Array.isArray(scanSummary.reasons) ? scanSummary.reasons : [])
        .slice(0, 8)
        .map((reason) => ({
          reason: clip(reason && reason.label, 120),
          source: clip(reason && reason.source, 20),
          count: safeNumber(reason && reason.count, 0),
          sampleFiles: (Array.isArray(reason && reason.samples) ? reason.samples : [])
            .slice(0, 3)
            .map((item) => clip(item, 240))
            .filter(Boolean),
        }))
        .filter((reason) => reason.reason),
      failedSamples: (Array.isArray(scanSummary.failedSamples) ? scanSummary.failedSamples : [])
        .slice(0, 8)
        .map((item) => ({
          path: clip(item && item.path, 240),
          status: safeNumber(item && item.status, 0),
          reason: clip(item && (item.reason || item.message), 200),
        }))
        .filter((item) => item.path),
      tree: {
        mode: clip(scanSummary.tree && scanSummary.tree.mode, 80),
        truncated: Boolean(scanSummary.tree && scanSummary.tree.truncated),
        entryLimitReached: Boolean(scanSummary.tree && scanSummary.tree.entryLimitReached),
      },
    };

    const arch = report.architecture || {};
    const architectureInput = {
      available: arch.available === true,
      summary: clip(arch.summary, 1800),
      entryPoints: (Array.isArray(arch.entryPoints) ? arch.entryPoints : [])
        .slice(0, 8)
        .map((item) => ({
          path: clip(item && item.path, 240),
          reason: clip(item && item.reason, 160),
          evidence: clip(item && item.evidence, 160),
        }))
        .filter((item) => item.path),
      routes: (Array.isArray(arch.routes) ? arch.routes : [])
        .slice(0, 12)
        .map((item) => ({
          path: clip(item && item.path, 240),
          line: safeNumber(item && item.line, 0) || null,
          method: clip(item && item.method, 20),
          route: clip(item && item.route, 160),
        }))
        .filter((item) => item.route || item.path),
      modules: (Array.isArray(arch.modules) ? arch.modules : [])
        .slice(0, 10)
        .map((item) => ({
          path: clip(item && item.path, 240),
          role: clip(item && item.role, 80),
          summary: clip(item && item.summary, 200),
        }))
        .filter((item) => item.path),
      localDependencies: (Array.isArray(arch.localDependencies) ? arch.localDependencies : [])
        .slice(0, 12)
        .map((item) => ({
          from: clip(item && item.from, 240),
          to: clip(item && item.to, 240),
          line: safeNumber(item && item.line, 0) || null,
        }))
        .filter((item) => item.from && item.to),
      missingReferences: (Array.isArray(arch.missingReferences) ? arch.missingReferences : [])
        .slice(0, 8)
        .map((item) => ({
          path: clip(item && item.path, 240),
          line: safeNumber(item && item.line, 0) || null,
          specifier: clip(item && item.specifier, 200),
        }))
        .filter((item) => item.path || item.specifier),
      limitations: clip(arch.limitations, 400),
    };

    const dep = report.dependencyReview || config.dependencyReview || {};
    const dependencyInput = {
      available: Boolean(report.dependencyReview || config.dependencyReview),
      ecosystems: (Array.isArray(dep.ecosystems) ? dep.ecosystems : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((item) => clip(item, 60))
        .filter(Boolean),
      manifests: (Array.isArray(dep.manifests) ? dep.manifests : [])
        .slice(0, CONTEXT_LIST_LIMIT)
        .map((item) => ({
          path: clip(item && item.path, 240),
          ecosystem: clip(item && item.ecosystem, 60),
          detail: clip(item && item.detail, 240),
        }))
        .filter((item) => item.path),
      declaredCount: safeNumber(dep.declaredCount, 0),
      missingDependencies: (Array.isArray(dep.missingDependencies) ? dep.missingDependencies : [])
        .slice(0, 8)
        .map((item) => ({
          name: clip(item && item.name, 120),
          path: clip(item && item.path, 240),
          line: safeNumber(item && item.line, 0) || null,
          evidence: clip(item && item.evidence, 240),
          manifest: clip(item && item.manifest, 120),
        }))
        .filter((item) => item.name),
      suspiciousConfig: (Array.isArray(dep.suspiciousConfig) ? dep.suspiciousConfig : [])
        .slice(0, 8)
        .map((item) => ({
          path: clip(item && item.path, 240),
          line: safeNumber(item && item.line, 0) || null,
          message: clip(item && item.message, 200),
          evidence: clip(item && item.evidence, 200),
        }))
        .filter((item) => item.path || item.message),
      envVarsReferenced: (Array.isArray(dep.envVarsReferenced) ? dep.envVarsReferenced : [])
        .slice(0, 12)
        .map((item) => clip(typeof item === "string" ? item : item && item.name, 100))
        .filter(Boolean),
      missingEnvExample: dep.missingEnvExample === true,
      outdatedDependencies: (Array.isArray(dep.outdatedDependencies) ? dep.outdatedDependencies : [])
        .slice(0, 5)
        .map((item) =>
          typeof item === "string"
            ? clip(item, 160)
            : clip(`${(item && item.name) || "dependency"} ${(item && item.current) || ""} -> ${(item && item.latest) || ""}`, 160)
        )
        .filter(Boolean),
      outdatedCheck: clip(
        dep.outdatedCheck ||
        "Outdated versions were not checked against a package registry; no dependency is claimed to be outdated.",
        300
      ),
    };

    const finder = report.contributionFinder || {};
    const inferredOpportunities = (
      Array.isArray(finder.inferredOpportunities) ? finder.inferredOpportunities : []
    )
      .slice(0, CONTEXT_LIST_LIMIT)
      .map((item) => ({
        title: clip(item && item.title, 180),
        kind: clip(item && item.kind, 40),
        category: clip(item && item.category, 40),
        detail: clip(item && item.detail, 400),
        evidence: clip(item && item.evidence, 300),
        path: clip(item && item.path, 240),
        line: safeNumber(item && item.line, 0) || null,
        beginnerFriendly: item && item.beginnerFriendly === true,
        confidence: clip(item && item.confidence, 20),
        requiresManualReview: !(item && item.requiresManualReview === false),
        skillsRequired: (Array.isArray(item && item.skillsRequired) ? item.skillsRequired : [])
          .slice(0, 6)
          .map((skill) => clip(skill, 80))
          .filter(Boolean),
        firstSteps: (Array.isArray(item && item.firstSteps) ? item.firstSteps : [])
          .slice(0, 4)
          .map((step) => clip(step, 220))
          .filter(Boolean),
      }))
      .filter((item) => item.title);

    const confirmedFindings = (Array.isArray(report.findings) ? report.findings : [])
      .filter((finding) => finding && finding.tone !== "possible")
      .slice(0, CONTEXT_LIST_LIMIT)
      .map((finding) => ({
        category: clip(finding.category, 40),
        tone: clip(finding.tone, 20),
        classificationLabel: clip(finding.classificationLabel, 80),
        title: clip(finding.title, 180),
        detail: clip(finding.detail, 500),
      }))
      .filter((finding) => finding.title);

    const possibleConcerns = (Array.isArray(report.concerns) ? report.concerns : [])
      .slice(0, 6)
      .map((concern) => ({
        category: clip(concern.category, 40),
        title: clip(concern.title, 180),
        detail: clip(concern.detail, 500),
        verify: clip(concern.verify, 300),
      }))
      .filter((concern) => concern.title);

    const health = [];
    HEALTH_AREAS.forEach(([key, label]) => {
      const item = healthSource[key];
      if (!item || typeof item !== "object") {
        return;
      }
      health.push({
        area: label,
        status: clip(item.status, 100),
        summary: clip(item.summary, 320),
        points: (Array.isArray(item.points) ? item.points : [])
          .slice(0, 3)
          .map((point) => clip(point, 180))
          .filter(Boolean),
      });
    });

    const starterTasks = (Array.isArray(report.starterTasks) ? report.starterTasks : [])
      .slice(0, 6)
      .map((task) => ({
        title: clip(task.title, 180),
        detail: clip(task.detail, 360),
        tab: clip(task.tab, 30),
      }))
      .filter((task) => task.title);

    return {
      repository: {
        fullName,
        url: clip(repo.html_url, 300),
        description: clip(repo.description, 600),
        primaryLanguage: clip(repo.language, 80),
        license: clip(report.licenseName, 100),
        defaultBranch: clip(repo.default_branch, 120),
        stars: safeNumber(repo.stargazers_count, 0),
        forks: safeNumber(repo.forks_count, 0),
        openItems: safeNumber(repo.open_issues_count, 0),
        topics: (Array.isArray(repo.topics) ? repo.topics : [])
          .slice(0, CONTEXT_LIST_LIMIT)
          .map((topic) => clip(topic, 60))
          .filter(Boolean),
        purpose: clip(report.purpose, 1800),
      },
      languages: languageList,
      importantFiles,
      readme: readmeInput,
      config: configInput,
      issues: issueInput,
      todo: todoInput,
      staticAnalysis: staticInput,
      confirmedFindings,
      possibleConcerns,
      codeFindings,
      scan: scanInput,
      architecture: architectureInput,
      dependencyReview: dependencyInput,
      inferredOpportunities,
      inferredOpportunitiesNote: clip(finder.note, 500),
      health,
      starterTasks,
      warnings: (Array.isArray(report.warnings) ? report.warnings : [])
        .slice(0, 5)
        .map((warning) => clip(warning, 300))
        .filter(Boolean),
    };
  }

  /* ----------------------------------------------------------------------
     DOM helpers
     ---------------------------------------------------------------------- */
  function collectElements() {
    const card = byId("ra-ai-assistant");
    if (!card) {
      return null;
    }

    return {
      card,
      workspace: byId("ra-workspace"),
      sidebar: byId("ra-ai-sidebar"),
      resizer: byId("ra-ai-resizer"),
      toggle: byId("ra-ai-toggle"),
      collapse: byId("ra-ai-collapse"),
      thread: byId("ra-ai-thread"),
      form: byId("ra-ai-form"),
      question: byId("ra-ai-question"),
      ask: byId("ra-ai-ask"),
      clear: byId("ra-ai-clear"),
      prompts: Array.from(card.querySelectorAll("[data-ra-ai-task]")),
      log: byId("ra-ai-log"),
      empty: byId("ra-ai-empty"),
      loading: byId("ra-ai-loading"),
      error: byId("ra-ai-error"),
      status: byId("ra-ai-status"),
    };
  }

  function setStatus(text, tone) {
    if (!elements || !elements.status) {
      return;
    }

    elements.status.textContent = text;
    elements.status.classList.remove("is-ready", "is-unavailable", "is-checking");

    if (tone) {
      elements.status.classList.add(`is-${tone}`);
    }
  }

  function setError(message) {
    if (!elements || !elements.error) {
      return;
    }

    elements.error.textContent = message || "";
    elements.error.hidden = !message;
  }

  function updateControls() {
    if (!elements) {
      return;
    }

    const ready = Boolean(currentReport && currentContext && available && statusChecked);
    const hasLog = elements.log.childElementCount > 0;

    elements.question.disabled = busy || !currentReport;
    elements.ask.disabled = busy || !ready;
    elements.clear.disabled = busy;
    elements.prompts.forEach((button) => {
      button.disabled = busy || !ready;
    });

    elements.clear.hidden = !hasLog;
    elements.empty.hidden = hasLog;
    elements.log.hidden = !hasLog;
    elements.loading.hidden = !busy;
    elements.card.setAttribute("aria-busy", String(busy));
  }

  function setBusy(next) {
    busy = Boolean(next);
    updateControls();
  }

  function appendMessage(role, content) {
    if (!elements) {
      return;
    }

    const message = document.createElement("div");
    message.className = `ra-ai-message ra-ai-message--${role}`;

    const roleLabel = document.createElement("span");
    roleLabel.className = "ra-ai-role";
    roleLabel.textContent = role === "user" ? "You" : "Assistant";
    message.appendChild(roleLabel);

    const body = document.createElement("div");
    body.className = "ra-ai-message-body";

    if (role === "assistant") {
      body.classList.add("ra-markdown");
      if (window.RepoMarkdown && typeof window.RepoMarkdown.renderMarkdown === "function") {
        window.RepoMarkdown.renderMarkdown(body, content, {});
      } else {
        body.textContent = content;
      }
    } else {
      const paragraph = document.createElement("p");
      paragraph.textContent = content;
      body.appendChild(paragraph);
    }

    message.appendChild(body);
    elements.log.appendChild(message);
    elements.log.hidden = false;
    elements.empty.hidden = true;
    updateControls();
    if (elements.thread) {
      elements.thread.scrollTop = elements.thread.scrollHeight;
    } else {
      elements.log.scrollTop = elements.log.scrollHeight;
    }
  }

  function abortPendingRequest() {
    if (pendingController) {
      try {
        pendingController.abort();
      } catch (error) {
        /* ignore */
      }
      pendingController = null;
    }
  }

  function clearConversation() {
    if (!elements) {
      return;
    }

    abortPendingRequest();
    requestSeq += 1;
    busy = false;
    history = [];
    elements.log.replaceChildren();
    setError("");
    updateControls();
  }

  /* ----------------------------------------------------------------------
     Backend status
     ---------------------------------------------------------------------- */
  async function checkStatus() {
    if (!elements) {
      return;
    }

    if (statusController) {
      try {
        statusController.abort();
      } catch (error) {
        /* ignore */
      }
    }

    const controller = new AbortController();
    const seq = ++statusSeq;
    statusController = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STATUS_TIMEOUT_MS);
    let failureMessage = "";

    available = false;
    statusChecked = false;
    setStatus("Checking AI Assistant availability...", "checking");
    updateControls();

    try {
      const response = await fetch("/api/assistant/status", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });

      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }

      if (seq !== statusSeq) {
        return;
      }

      if (!response.ok || !data || data.ok !== true) {
        failureMessage =
          (data && data.error && typeof data.error.message === "string" && data.error.message) ||
          `The AI backend returned HTTP ${response.status}.`;
        throw new Error(failureMessage);
      }

      statusChecked = true;

      if (data.available === true && data.configured === true) {
        available = true;
        setStatus(
          typeof data.message === "string" && data.message
            ? data.message
            : `Connected to the cloud assistant${data.model ? ` (${data.model})` : ""}.`,
          "ready"
        );
      } else {
        available = false;
        setStatus(
          typeof data.message === "string" && data.message
            ? data.message
            : "AI Assistant is not configured on this server. Set GROQ_API_KEY in your deployment environment variables (or local .env file) and restart or redeploy. The built-in Repository Analyzer still works without AI.",
          "unavailable"
        );
      }
    } catch (error) {
      if (seq !== statusSeq) {
        return;
      }

      statusChecked = true;
      available = false;

      const isLocalHost =
        window.location.protocol === "file:" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.hostname === "localhost";

      if (timedOut) {
        setStatus(
          isLocalHost
            ? "The local AI backend did not respond in time. Make sure it is running with node server/server.js and open this page at http://127.0.0.1:4173/repository-analyzer.html. The built-in analyzer still works without AI."
            : "The AI backend did not respond in time. Please try again in a moment. The built-in analyzer still works without AI.",
          "unavailable"
        );
      } else if (failureMessage) {
        setStatus(failureMessage, "unavailable");
      } else {
        setStatus(
          isLocalHost
            ? "The local AI backend is not reachable. Start it with node server/server.js and open this page at http://127.0.0.1:4173/repository-analyzer.html. The built-in analyzer still works without AI."
            : "The AI backend is not reachable right now. If this site is deployed on Vercel, check your deployment and GROQ_API_KEY environment variable. The built-in analyzer still works without AI.",
          "unavailable"
        );
      }
    } finally {
      clearTimeout(timer);
      if (statusController === controller) {
        statusController = null;
      }
      if (seq === statusSeq) {
        updateControls();
      }
    }
  }

  /* ----------------------------------------------------------------------
     Asking the assistant
     ---------------------------------------------------------------------- */
  async function sendRequest(payload, userText) {
    if (!elements || busy) {
      return;
    }

    const seq = ++requestSeq;
    const controller = new AbortController();
    pendingController = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    setError("");
    setBusy(true);
    appendMessage("user", userText);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }

      if (!response.ok || !data || data.ok !== true) {
        const failure = new Error(
          (data && data.error && typeof data.error.message === "string" && data.error.message) ||
          `The AI backend returned HTTP ${response.status}. The built-in analyzer results above are still valid.`
        );
        failure.code = data && data.error && data.error.code;
        failure.userMessage = true;
        throw failure;
      }

      if (typeof data.answer !== "string" || !data.answer.trim()) {
        const failure = new Error(
          "The assistant returned an empty answer. Try again, or use the deterministic analyzer results above."
        );
        failure.code = "bad_response";
        failure.userMessage = true;
        throw failure;
      }

      if (seq !== requestSeq) {
        return;
      }

      const answer = data.answer.trim();
      appendMessage("assistant", answer);

      history.push({ role: "user", content: clip(userText, 1500) });
      history.push({ role: "assistant", content: clip(answer, 1500) });
      history = history.slice(-HISTORY_LIMIT);
    } catch (error) {
      if (seq !== requestSeq) {
        return;
      }

      if (error && error.name === "AbortError" && !timedOut) {
        return;
      }

      let message;

      if (timedOut) {
        message =
          "The AI request took too long. Try again, or use the deterministic analyzer results above.";
      } else if (error && error.userMessage && error.message) {
        message = error.message;
      } else {
        message =
          "Could not reach the AI backend. Please try again in a moment. The built-in analyzer results above are still valid.";
      }

      setError(message);

      if (
        error &&
        (error.code === "not_configured" ||
          error.code === "invalid_token" ||
          error.code === "permission_denied" ||
          error.code === "model_unavailable")
      ) {
        available = false;
        setStatus(
          "AI Assistant is unavailable until the backend configuration is fixed. The built-in analyzer still works without AI.",
          "unavailable"
        );
      }
    } finally {
      clearTimeout(timer);
      if (seq === requestSeq) {
        if (pendingController === controller) {
          pendingController = null;
        }
        setBusy(false);
      }
    }
  }

  function askTask(taskName) {
    if (!elements || busy) {
      return;
    }

    const task = TASKS[taskName];
    if (!task) {
      return;
    }

    if (!currentReport || !currentContext) {
      setError("Analyze a repository before asking the assistant.");
      return;
    }

    if (!available || !statusChecked) {
      setError(
        "The AI Assistant is currently unavailable. Check the status message above; the built-in analyzer still works without AI."
      );
      return;
    }

    const context = buildContext(currentReport) || currentContext;
    sendRequest(
      {
        task: taskName,
        question: task.question,
        context,
        history: history.slice(-HISTORY_LIMIT),
      },
      task.question
    );
  }

  function askQuestion(rawValue) {
    if (!elements || busy) {
      return;
    }

    const question = clip(
      typeof rawValue === "string" ? rawValue : elements.question.value,
      MAX_QUESTION_CHARS
    );

    if (!question) {
      setError("Type a question about this repository first.");
      elements.question.focus();
      return;
    }

    if (!currentReport || !currentContext) {
      setError("Analyze a repository before asking the assistant.");
      return;
    }

    if (!available || !statusChecked) {
      setError(
        "The AI Assistant is currently unavailable. Check the status message above; the built-in analyzer still works without AI."
      );
      return;
    }

    const rawLength = String(typeof rawValue === "string" ? rawValue : elements.question.value).trim()
      .length;
    if (rawLength > MAX_QUESTION_CHARS) {
      setError(`Keep the question to ${MAX_QUESTION_CHARS} characters or fewer.`);
      return;
    }

    elements.question.value = "";
    const context = buildContext(currentReport) || currentContext;
    sendRequest(
      {
        task: "ask",
        question,
        context,
        history: history.slice(-HISTORY_LIMIT),
      },
      question
    );
  }

  /* ----------------------------------------------------------------------
     Public lifecycle
     ---------------------------------------------------------------------- */
  function setReport(report) {
    if (!elements) {
      return;
    }

    abortPendingRequest();
    requestSeq += 1;
    busy = false;
    history = [];
    currentReport = report || null;
    currentContext = buildContext(report);
    elements.log.replaceChildren();
    setError("");
    updateControls();

    // If the first status check ran before the page reached the backend (for
    // example over file://), allow the panel to recover when a report loads.
    if (!available) {
      checkStatus();
    }
  }

  function reset() {
    if (!elements) {
      return;
    }

    abortPendingRequest();
    requestSeq += 1;
    busy = false;
    currentReport = null;
    currentContext = null;
    history = [];
    elements.log.replaceChildren();
    setError("");
    updateControls();
  }

  function onFormSubmit(event) {
    event.preventDefault();
    askQuestion();
  }

  function onCardClick(event) {
    const prompt = event.target.closest("[data-ra-ai-task]");

    if (prompt && elements.card.contains(prompt)) {
      askTask(prompt.dataset.raAiTask);
    }
  }

  function onClearClick() {
    clearConversation();
    if (elements && elements.question && !elements.question.disabled) {
      elements.question.focus();
    }
  }

  /* ----------------------------------------------------------------------
     Resizable / collapsible right sidebar controls
     ---------------------------------------------------------------------- */
  const SIDEBAR_STORAGE_KEY = "opensource-buddy:repository-analyzer:ai-sidebar";
  const DEFAULT_SIDEBAR_WIDTH = 380;
  const MIN_SIDEBAR_WIDTH = 280;
  const MAX_SIDEBAR_WIDTH = 640;
  const MIN_MAIN_WIDTH = 380;

  let sidebarWidth = DEFAULT_SIDEBAR_WIDTH;
  let sidebarCollapsed = false;

  function readSidebarPrefs() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Number.isFinite(Number(parsed.width))) {
        sidebarWidth = Number(parsed.width);
      }
      if (parsed && typeof parsed.collapsed === "boolean") {
        sidebarCollapsed = parsed.collapsed;
      }
    } catch (error) {
      /* ignore unavailable storage */
    }
  }

  function saveSidebarPrefs() {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(
          SIDEBAR_STORAGE_KEY,
          JSON.stringify({ width: sidebarWidth, collapsed: sidebarCollapsed })
        );
      }
    } catch (error) {
      /* ignore unavailable storage */
    }
  }

  function clampSidebarWidth(value) {
    let max = MAX_SIDEBAR_WIDTH;
    if (elements && elements.workspace) {
      const rect = elements.workspace.getBoundingClientRect();
      if (rect.width > 0) {
        const byRatio = Math.floor(rect.width * 0.52);
        const byMain = Math.floor(rect.width - MIN_MAIN_WIDTH - 14);
        max = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, byRatio, byMain));
      }
    }
    return Math.max(MIN_SIDEBAR_WIDTH, Math.min(max, Math.round(value)));
  }

  function applySidebarWidth(width, persist) {
    sidebarWidth = clampSidebarWidth(width);
    if (elements && elements.workspace) {
      elements.workspace.style.setProperty("--ra-ai-width", `${sidebarWidth}px`);
    }
    if (elements && elements.resizer) {
      elements.resizer.setAttribute("aria-valuenow", String(sidebarWidth));
    }
    if (persist) {
      saveSidebarPrefs();
    }
  }

  function setSidebarCollapsed(collapsed, persist) {
    sidebarCollapsed = Boolean(collapsed);
    if (elements && elements.workspace) {
      elements.workspace.classList.toggle("is-ai-collapsed", sidebarCollapsed);
    }
    if (elements && elements.toggle) {
      elements.toggle.setAttribute("aria-expanded", String(!sidebarCollapsed));
      elements.toggle.textContent = sidebarCollapsed ? "Show AI Assistant" : "Hide AI Assistant";
    }
    if (persist) {
      saveSidebarPrefs();
    }
  }

  function initSidebarControls() {
    if (!elements || !elements.workspace) {
      return;
    }

    readSidebarPrefs();
    applySidebarWidth(sidebarWidth, false);
    setSidebarCollapsed(sidebarCollapsed, false);

    if (elements.toggle) {
      elements.toggle.addEventListener("click", () => {
        setSidebarCollapsed(!sidebarCollapsed, true);
        if (!sidebarCollapsed && elements.question && !elements.question.disabled) {
          elements.question.focus();
        }
      });
    }

    if (elements.collapse) {
      elements.collapse.addEventListener("click", () => {
        setSidebarCollapsed(true, true);
        if (elements.toggle) {
          elements.toggle.focus();
        }
      });
    }

    if (elements.resizer) {
      let dragging = false;
      let startX = 0;
      let startWidth = sidebarWidth;

      elements.resizer.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 && event.pointerType === "mouse") {
          return;
        }
        dragging = true;
        startX = event.clientX;
        startWidth = sidebarWidth;
        elements.workspace.classList.add("is-resizing");
        if (typeof elements.resizer.setPointerCapture === "function") {
          try {
            elements.resizer.setPointerCapture(event.pointerId);
          } catch (error) {
            /* ignore */
          }
        }
        event.preventDefault();
      });

      elements.resizer.addEventListener("pointermove", (event) => {
        if (!dragging) return;
        const delta = startX - event.clientX;
        applySidebarWidth(startWidth + delta, false);
      });

      const stopDrag = (event) => {
        if (!dragging) return;
        dragging = false;
        elements.workspace.classList.remove("is-resizing");
        if (typeof elements.resizer.releasePointerCapture === "function" && event) {
          try {
            elements.resizer.releasePointerCapture(event.pointerId);
          } catch (error) {
            /* ignore */
          }
        }
        saveSidebarPrefs();
      };

      elements.resizer.addEventListener("pointerup", stopDrag);
      elements.resizer.addEventListener("pointercancel", stopDrag);

      elements.resizer.addEventListener("dblclick", () => {
        applySidebarWidth(DEFAULT_SIDEBAR_WIDTH, true);
      });

      elements.resizer.addEventListener("keydown", (event) => {
        const step = event.shiftKey ? 40 : 16;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          applySidebarWidth(sidebarWidth + step, true);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          applySidebarWidth(sidebarWidth - step, true);
        } else if (event.key === "Home") {
          event.preventDefault();
          applySidebarWidth(MIN_SIDEBAR_WIDTH, true);
        } else if (event.key === "End") {
          event.preventDefault();
          applySidebarWidth(MAX_SIDEBAR_WIDTH, true);
        }
      });
    }

    if (elements.question) {
      elements.question.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          askQuestion();
        }
      });
    }

    window.addEventListener("resize", () => {
      if (!sidebarCollapsed && elements && elements.workspace) {
        applySidebarWidth(sidebarWidth, false);
      }
    });
  }

  function init() {
    if (initialized) {
      return;
    }

    elements = collectElements();
    if (!elements) {
      return;
    }

    elements.form.addEventListener("submit", onFormSubmit);
    elements.card.addEventListener("click", onCardClick);
    elements.clear.addEventListener("click", onClearClick);
    initSidebarControls();
    updateControls();
    initialized = true;
    checkStatus();
  }

  window.RepoAIAssistant = Object.freeze({
    init,
    setReport,
    reset,
    checkStatus,
    clearConversation,
    buildContext,
    askTask,
    askQuestion,
    getState: () => ({
      busy,
      available,
      statusChecked,
      hasReport: Boolean(currentReport),
      historyLength: history.length,
    }),
  });
})();
