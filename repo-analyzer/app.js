"use strict";

/*
  OpenSource Buddy — Repository Analyzer: dashboard controller
  ------------------------------------------------------------
  Connects the form, loading/error states and the five dashboard tabs
  (Overview, Codebase Explorer, Issues & Bugs, Contribution Opportunities,
  Project Health) to the data layer in repo-analyzer/collect.js.

  Exposes window.RepositoryAnalyzer.init(). window.IssueExplainer is kept
  as a compatibility alias for the previous tool name.
*/

(function () {
  let initialized = false;
  let state = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function collectElements() {
    return {
      app: byId("issue-explainer-app"),
      form: byId("issue-form"),
      input: byId("issue-url"),
      submit: byId("issue-submit"),
      submitLabel: byId("issue-submit-label"),
      error: byId("issue-error"),
      loading: byId("issue-loading"),
      loadingTitle: byId("issue-loading-title"),
      loadingDetail: byId("issue-loading-detail"),
      placeholder: byId("issue-placeholder"),
      results: byId("issue-results"),
      liveRegion: byId("issue-live-region"),

      repoName: byId("ra-repo-name"),
      repoFullname: byId("ra-repo-fullname"),
      repoLink: byId("ra-repo-link"),
      repoDescription: byId("ra-repo-description"),
      stars: byId("ra-stars"),
      forks: byId("ra-forks"),
      openCount: byId("ra-open-count"),
      branchBadge: byId("ra-branch-badge"),
      modeNote: byId("ra-mode-note"),
      rate: byId("ra-rate"),
      notice: byId("ra-notice"),
      noticeList: byId("ra-notice-list"),

      tabs: Array.from(document.querySelectorAll("[data-ra-tab]")),
      panels: {
        overview: byId("ra-panel-overview"),
        codebase: byId("ra-panel-codebase"),
        issues: byId("ra-panel-issues"),
        contributions: byId("ra-panel-contributions"),
        health: byId("ra-panel-health"),
      },

      purpose: byId("ra-purpose"),
      factOwner: byId("ra-fact-owner"),
      factStars: byId("ra-fact-stars"),
      factForks: byId("ra-fact-forks"),
      factOpen: byId("ra-fact-open"),
      factBranch: byId("ra-fact-branch"),
      factLicense: byId("ra-fact-license"),
      factCreated: byId("ra-fact-created"),
      factUpdated: byId("ra-fact-updated"),
      factSize: byId("ra-fact-size"),
      factHomepage: byId("ra-fact-homepage"),
      factTopics: byId("ra-fact-topics"),
      overviewLanguages: byId("ra-overview-languages"),
      overviewImportant: byId("ra-overview-important"),
      coverageSummary: byId("ra-coverage-summary"),
      coverageTools: byId("ra-coverage-tools"),
      coverageLanguages: byId("ra-coverage-languages"),
      coverageLimits: byId("ra-coverage-limits"),
      scanDiscovered: byId("ra-scan-discovered"),
      scanSupported: byId("ra-scan-supported"),
      scanSelected: byId("ra-scan-selected"),
      scanAnalyzed: byId("ra-scan-analyzed"),
      scanSkipped: byId("ra-scan-skipped"),
      scanFailed: byId("ra-scan-failed"),
      scanCoverage: byId("ra-scan-coverage"),
      scanCoverageNote: byId("ra-scan-coverage-note"),
      scanReasons: byId("ra-scan-reasons"),
      scanFailures: byId("ra-scan-failures"),

      treeMeta: byId("ra-tree-meta"),
      tree: byId("ra-tree"),
      importantFiles: byId("ra-important-files"),
      languages: byId("ra-languages"),
      readmePath: byId("ra-readme-path"),
      readmeLink: byId("ra-readme-link"),
      readmeContent: byId("ra-readme-content"),
      readmeEmpty: byId("ra-readme-empty"),
      fileDetails: byId("ra-file-details"),

      issuesSummary: byId("ra-issues-summary"),
      issuesNotice: byId("ra-issues-notice"),
      issuesEmpty: byId("ra-issues-empty"),
      issuesList: byId("ra-issues-list"),
      confirmedList: byId("ra-confirmed-list"),
      possibleList: byId("ra-possible-list"),
      possibleEmpty: byId("ra-possible-empty"),
      todoSummary: byId("ra-todo-summary"),
      todoList: byId("ra-todo-list"),
      codeClassSummary: byId("ra-code-class-summary"),
      codeSummary: byId("ra-code-summary"),
      codeNotice: byId("ra-code-notice"),
      codeToolbar: byId("ra-code-toolbar"),
      codeFilters: byId("ra-code-filters"),
      codeLanguageFilter: byId("ra-code-language-filter"),
      codeFileFilter: byId("ra-code-file-filter"),
      codeClassFilter: byId("ra-code-class-filter"),
      codeEmpty: byId("ra-code-empty"),
      codeList: byId("ra-code-list"),

      oppsMeta: byId("ra-opps-meta"),
      oppsList: byId("ra-opps-list"),
      oppsEmpty: byId("ra-opps-empty"),
      starterSection: byId("ra-starter-section"),
      starterList: byId("ra-starter-list"),

      assistantEmpty: byId("ra-assistant-empty"),
      assistantEmptyTitle: byId("ra-assistant-empty-title"),
      assistantEmptyText: byId("ra-assistant-empty-text"),
      assistantBody: byId("ra-assistant-body"),
      assistantType: byId("ra-assistant-type"),
      issueTitle: byId("issue-title"),
      issueState: byId("issue-state"),
      issueRepoLink: byId("issue-repo-link"),
      issueRepoText: byId("issue-repo-text"),
      issueAuthor: byId("issue-author"),
      issueLabels: byId("issue-labels"),
      issueDescription: byId("issue-description"),
      issueOpenLink: byId("issue-open-link"),
      explainProblem: byId("explain-problem"),
      explainWhy: byId("explain-why"),
      explainSkills: byId("explain-skills"),
      explainSteps: byId("explain-steps"),
      explainApproach: byId("explain-approach"),
      explainRelevantFiles: byId("explain-relevant-files"),
      explainRelevantNote: byId("explain-relevant-note"),
      explainTerms: byId("explain-terms"),
      explainTermsList: byId("explain-terms-list"),

      healthStatus: {},
      healthSummary: {},
      healthList: {},
      healthMethodData: byId("ra-health-method-data"),
    };
  }

  const HEALTH_KEYS = ["docs", "issues", "contributions", "structure", "improvements"];

  function collectHealthElements(elements) {
    HEALTH_KEYS.forEach((key) => {
      elements.healthStatus[key] = byId(`ra-health-${key}-status`);
      elements.healthSummary[key] = byId(`ra-health-${key}-summary`);
      elements.healthList[key] = byId(`ra-health-${key}-list`);
    });
  }

  /* ----------------------------------------------------------------------
     Tabs
     ---------------------------------------------------------------------- */
  const TAB_NAMES = ["overview", "codebase", "issues", "contributions", "health"];

  function setActiveTab(name) {
    if (!state || !TAB_NAMES.includes(name)) {
      return;
    }

    state.activeTab = name;

    state.elements.tabs.forEach((tab) => {
      const tabName = tab.dataset.raTab;
      const isActive = tabName === name;
      tab.setAttribute("aria-selected", String(isActive));
      tab.tabIndex = isActive ? 0 : -1;
      tab.classList.toggle("is-active", isActive);
    });

    TAB_NAMES.forEach((tabName) => {
      const panel = state.elements.panels[tabName];
      if (panel) {
        panel.hidden = tabName !== name;
      }
    });
  }

  function handleTabKeydown(event) {
    const tab = event.target.closest("[data-ra-tab]");

    if (!tab) {
      return;
    }

    const currentIndex = TAB_NAMES.indexOf(tab.dataset.raTab);
    let nextIndex = currentIndex;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % TAB_NAMES.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + TAB_NAMES.length) % TAB_NAMES.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TAB_NAMES.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextName = TAB_NAMES[nextIndex];
    setActiveTab(nextName);

    const nextTab = state.elements.tabs.find((item) => item.dataset.raTab === nextName);
    if (nextTab) {
      nextTab.focus();
    }
  }

  /* ----------------------------------------------------------------------
     Codebase Explorer interactions
     ---------------------------------------------------------------------- */
  function openFile(path, options) {
    if (!state || !state.report || !path) {
      return;
    }

    const opts = options || {};

    if (opts.switchTab !== false) {
      setActiveTab("codebase");
    }

    // Expand parent folders so the file is visible in the tree.
    const parts = path.split("/");
    const tree = state.elements.tree;

    for (let index = 1; index < parts.length; index += 1) {
      const prefix = parts.slice(0, index).join("/");
      const folderButton = tree.querySelector(
        `[data-tree-toggle][data-tree-path="${window.CSS && CSS.escape ? CSS.escape(prefix) : prefix.replace(/"/g, '\\"')}"]`
      );

      if (folderButton && folderButton.getAttribute("aria-expanded") !== "true") {
        if (typeof window.RepoRender.toggleFolder === "function") {
          window.RepoRender.toggleFolder(folderButton);
        }
      }
    }

    window.RepoRender.renderFileDetails(state.report, path, state.elements);
    window.RepoRender.markSelectedFile(state.elements, path);

    const treeFile = tree.querySelector("[data-file-path].is-selected");

    if (treeFile && typeof treeFile.scrollIntoView === "function") {
      if (opts.scroll) {
        treeFile.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function selectIssue(number, options) {
    if (!state || !state.report) {
      return;
    }

    const opts = options || {};
    const issues = state.report.issues.all;
    const issue =
      issues.find((item) => item.number === number) ||
      (state.report.issueDetail && state.report.issueDetail.number === number
        ? state.report.issueDetail
        : null);

    if (!issue) {
      return;
    }

    state.selectedIssueNumber = number;
    window.RepoRender.renderAssistant(state.report, issue, state.elements);

    state.elements.oppsList.querySelectorAll(".ra-opp-button").forEach((button) => {
      const selected = Number(button.dataset.issueNumber) === number;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });

    if (opts.switchTab !== false) {
      setActiveTab("contributions");
    }
  }

  function onResultsClick(event) {
    if (!state || !state.report) {
      return;
    }

    const toggle = event.target.closest("[data-tree-toggle]");

    if (toggle) {
      window.RepoRender.toggleFolder(toggle);
      return;
    }

    const oppButton = event.target.closest(".ra-opp-button");

    if (oppButton) {
      const number = Number(oppButton.dataset.issueNumber);
      selectIssue(number, { switchTab: false });
      return;
    }

    const filterButton = event.target.closest("[data-code-filter]");

    if (filterButton && state.elements.codeFilters && state.elements.codeFilters.contains(filterButton)) {
      state.codeFilter.severity = filterButton.dataset.codeFilter || "all";
      window.RepoRender.renderCodeFindings(state.report, state.elements, state.codeFilter);
      return;
    }

    const classButton = event.target.closest("[data-code-class-filter]");

    if (classButton) {
      const next = classButton.dataset.codeClassFilter || "all";
      state.codeFilter.classification =
        state.codeFilter.classification === next ? "all" : next;
      if (state.elements.codeClassFilter) {
        state.elements.codeClassFilter.value = state.codeFilter.classification;
      }
      window.RepoRender.renderCodeFindings(state.report, state.elements, state.codeFilter);
      return;
    }

    const openButton = event.target.closest("[data-open-file]");

    if (openButton) {
      openFile(openButton.dataset.openFile, { scroll: true });
      return;
    }

    const treeFile = event.target.closest(".ra-tree-file");

    if (treeFile && treeFile.dataset.filePath) {
      window.RepoRender.renderFileDetails(state.report, treeFile.dataset.filePath, state.elements);
      window.RepoRender.markSelectedFile(state.elements, treeFile.dataset.filePath);
    }
  }

  function onResultsChange(event) {
    if (!state || !state.report || !event.target) {
      return;
    }

    const select = event.target.closest("[data-code-select]");

    if (!select) {
      return;
    }

    const key = select.dataset.codeSelect;
    if (key !== "language" && key !== "file" && key !== "classification") {
      return;
    }

    state.codeFilter[key] = select.value || "all";
    window.RepoRender.renderCodeFindings(state.report, state.elements, state.codeFilter);
  }

  function onResultsKeydown(event) {
    if (event.key === "Enter" || event.key === " ") {
      const treeFile = event.target.closest && event.target.closest(".ra-tree-file");

      if (treeFile && event.target === treeFile) {
        event.preventDefault();
        treeFile.click();
      }
    }
  }

  /* ----------------------------------------------------------------------
     Loading / error helpers
     ---------------------------------------------------------------------- */
  function setLoading(visible, title, detail) {
    const el = state.elements;

    if (visible) {
      if (title) el.loadingTitle.textContent = title;
      if (detail) el.loadingDetail.textContent = detail;
      el.loading.hidden = false;
    } else {
      el.loading.hidden = true;
    }

    el.submit.disabled = Boolean(visible);
    el.submit.classList.toggle("is-loading", Boolean(visible));
    el.app.classList.toggle("is-busy", Boolean(visible));
    el.app.setAttribute("aria-busy", String(Boolean(visible)));
  }

  function showError(message) {
    const el = state.elements;
    el.error.textContent = message;
    el.error.hidden = false;
    el.liveRegion.textContent = message;
  }

  function clearError() {
    const el = state.elements;
    el.error.textContent = "";
    el.error.hidden = true;
    el.input.removeAttribute("aria-invalid");
  }

  function mergeIssueDetailIntoReport(report) {
    const detail = report.issueDetail;

    if (!detail) {
      return;
    }

    const issues = report.issues;

    if (!issues.all.some((issue) => issue.number === detail.number)) {
      issues.all.unshift(detail);
    }

    const hasGfi = window.RepoAnalysis.hasLabel(detail, "good first issue");
    const hasHelp = window.RepoAnalysis.hasLabel(detail, "help wanted");

    if (hasGfi && !issues.goodFirst.some((issue) => issue.number === detail.number)) {
      issues.goodFirst.unshift(detail);
    }

    if (hasHelp && !issues.helpWanted.some((issue) => issue.number === detail.number)) {
      issues.helpWanted.unshift(detail);
    }
  }

  function renderReport(report, parsed) {
    const el = state.elements;
    const selectedNumber =
      parsed.kind === "issue" && report.issueDetail ? report.issueDetail.number : null;

    state.report = report;
    state.parsed = parsed;
    state.selectedIssueNumber = selectedNumber;
    state.codeFilter = {
      severity: "all",
      language: "all",
      file: "all",
      classification: "all",
    };

    window.RepoRender.renderHeader(report, el);
    window.RepoRender.renderOverview(report, el);
    if (typeof window.RepoRender.renderScanSummary === "function") {
      window.RepoRender.renderScanSummary(report, el);
    }
    if (typeof window.RepoRender.renderCoverage === "function") {
      window.RepoRender.renderCoverage(report, el);
    }
    window.RepoRender.renderTree(report, el);
    window.RepoRender.renderTreeMeta(report, el);
    window.RepoRender.renderImportantButtons(report, el);
    window.RepoRender.renderLanguages(report, el);
    window.RepoRender.renderReadme(report, el);
    window.RepoRender.renderEmptyFileDetails(el);
    window.RepoRender.renderIssues(report, el, state.codeFilter);
    window.RepoRender.renderOpportunities(report, el, selectedNumber);
    window.RepoRender.renderHealth(report, el);

    if (window.RepoAIAssistant && typeof window.RepoAIAssistant.setReport === "function") {
      window.RepoAIAssistant.setReport(report);
    }

    if (selectedNumber) {
      const issue =
        report.issues.all.find((item) => item.number === selectedNumber) || report.issueDetail;
      window.RepoRender.renderAssistant(report, issue, el);
    } else if (report.issues.all.length > 0) {
      const first =
        report.issues.goodFirst[0] || report.issues.helpWanted[0] || report.issues.all[0];
      // Pre-select the first issue in the assistant, but let the visitor
      // choose when to open the Contribution Opportunities tab.
      window.RepoRender.renderAssistant(report, first, el);
    } else {
      window.RepoRender.renderAssistantEmpty(el);
    }

    el.placeholder.hidden = true;
    el.results.hidden = false;
    setActiveTab(parsed.kind === "issue" ? "contributions" : "overview");
  }

  /* ----------------------------------------------------------------------
     Submit handling
     ---------------------------------------------------------------------- */
  async function analyze(rawValue) {
    const el = state.elements;
    const parsed = window.RepoGitHub.parseGitHubUrl(rawValue);

    if (parsed.error) {
      if (state.controller) {
        state.controller.abort();
        state.controller = null;
      }

      setLoading(false);
      el.input.setAttribute("aria-invalid", "true");
      showError(parsed.error);
      el.results.hidden = true;
      el.placeholder.hidden = false;
      el.submitLabel.textContent = "Analyze Repository";
      return;
    }

    if (state.controller) {
      state.controller.abort();
    }

    const controller = new AbortController();
    state.controller = controller;
    clearError();
    if (window.RepoAIAssistant && typeof window.RepoAIAssistant.reset === "function") {
      window.RepoAIAssistant.reset();
    }
    setLoading(
      true,
      "Fetching repository data from GitHub…",
      `Reading public information for ${parsed.owner}/${parsed.repo}.`
    );

    try {
      const report = await window.RepoCollect.collectReport(parsed, {
        signal: controller.signal,
        onProgress: (title, detail) => {
          if (!controller.signal.aborted) {
            setLoading(true, title, detail);
          }
        },
      });

      if (controller.signal.aborted || state.controller !== controller) {
        return;
      }

      mergeIssueDetailIntoReport(report);
      renderReport(report, parsed);
      setLoading(false);

      const issueText =
        parsed.kind === "issue" && report.issueDetail
          ? ` Loaded issue #${report.issueDetail.number} into the Contribution Assistant.`
          : "";
      el.liveRegion.textContent = `Analysis ready for ${report.repo.full_name || `${parsed.owner}/${parsed.repo}`}.${issueText}`;
      el.submitLabel.textContent = "Analyze Repository";
    } catch (error) {
      if (error && error.name === "AbortError") {
        return;
      }

      if (state.controller !== controller) {
        return;
      }

      setLoading(false);
      const message =
        error && error.userMessage
          ? error.userMessage
          : "Something went wrong while analyzing this link. Check your connection and try again.";
      showError(message);
      el.results.hidden = true;
      el.placeholder.hidden = false;
      el.submitLabel.textContent = "Analyze Repository";
    }
  }

  function onSubmit(event) {
    event.preventDefault();

    if (!state) {
      return;
    }

    const value = state.elements.input.value;
    analyze(value);
  }

  function init() {
    if (initialized) {
      return;
    }

    const app = byId("issue-explainer-app");

    if (!app) {
      return;
    }

    const elements = collectElements();
    collectHealthElements(elements);

    state = {
      elements,
      report: null,
      parsed: null,
      activeTab: "overview",
      selectedIssueNumber: null,
      codeFilter: {
        severity: "all",
        language: "all",
        file: "all",
        classification: "all",
      },
      controller: null,
    };

    elements.form.addEventListener("submit", onSubmit);

    if (elements.tabs.length > 0) {
      elements.tabs.forEach((tab) => {
        tab.addEventListener("click", () => setActiveTab(tab.dataset.raTab));
        tab.addEventListener("keydown", handleTabKeydown);
      });
    }

    elements.results.addEventListener("click", onResultsClick);
    elements.results.addEventListener("change", onResultsChange);
    elements.results.addEventListener("keydown", onResultsKeydown);

    if (window.RepoAIAssistant && typeof window.RepoAIAssistant.init === "function") {
      window.RepoAIAssistant.init();
    }

    setActiveTab("overview");
    initialized = true;
  }

  window.RepositoryAnalyzer = Object.freeze({
    init,
    analyze,
    parseGitHubUrl: (value) => window.RepoGitHub.parseGitHubUrl(value),
  });

  // Compatibility with the old Issue Explainer API name.
  window.IssueExplainer = window.RepositoryAnalyzer;
})();
