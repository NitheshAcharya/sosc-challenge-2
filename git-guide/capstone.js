/* ==========================================================================
   OpenSource Buddy - Git Learning Guide: Open-Source Contribution Capstone
   Interactive 7-step simulation:
     1. Fork   2. Clone   3. Branch   4. Change   5. Commit   6. Push   7. PR
   Runs 100% locally in the browser using window.GitSimulator.
   ========================================================================== */
(function () {
  "use strict";

  const Sim = window.GitSimulator;
  if (!Sim) {
    return;
  }

  const FORK_URL = "https://github.com/learner/community-site.git";
  const ORIGINAL_README =
    "# Community Site\n\nA friendly open-source documentation site.\n\nWelcom to our first-time contributor guide!\n";
  const FIXED_README =
    "# Community Site\n\nA friendly open-source documentation site.\n\nWelcome to our first-time contributor guide!\n";

  const STEPS = [
    {
      key: "fork",
      title: "1. Fork the repository",
      description:
        "Make your own copy of opensource-buddy/community-site under your GitHub account (learner/community-site). You cannot push directly to someone else's repo.",
      hint: "Click the Fork repository button below.",
      cmd: "",
    },
    {
      key: "clone",
      title: "2. Clone your fork",
      description:
        "Download your fork to your computer so you can edit files and run Git commands locally.",
      hint: `Run: git clone ${FORK_URL}`,
      cmd: `git clone ${FORK_URL}`,
    },
    {
      key: "branch",
      title: "3. Create a feature branch",
      description:
        "Never edit main directly for a pull request. Create and switch to a branch named fix/readme-typo.",
      hint: "Run: git switch -c fix/readme-typo",
      cmd: "git switch -c fix/readme-typo",
    },
    {
      key: "change",
      title: "4. Make your change",
      description:
        "Fix the typo in README.md ('Welcom' → 'Welcome') and save the file to your Working Directory.",
      hint: "Click Apply README fix (or edit the text and click Save README.md).",
      cmd: "",
    },
    {
      key: "commit",
      title: "5. Stage and commit",
      description:
        "Stage README.md and save a snapshot with a clear commit message explaining what you fixed.",
      hint: 'Run: git add README.md && git commit -m "Fix typo in README"',
      cmd: 'git add README.md && git commit -m "Fix typo in README"',
    },
    {
      key: "push",
      title: "6. Push your branch",
      description:
        "Upload your new branch from your computer to your fork on GitHub (origin).",
      hint: "Run: git push -u origin fix/readme-typo",
      cmd: "git push -u origin fix/readme-typo",
    },
    {
      key: "pr",
      title: "7. Open a Pull Request",
      description:
        "Ask the maintainers of opensource-buddy/community-site to review and merge your branch into main.",
      hint: "Review the PR title and description below, then click Open Pull Request.",
      cmd: "",
    },
  ];

  let capState = null;
  let refs = null;
  let initialized = false;

  function freshState() {
    return {
      repo: Sim.createState({ cwd: "~/projects", working: {} }),
      forked: false,
      cloned: false,
      branched: false,
      branchName: "",
      changed: false,
      committed: false,
      pushed: false,
      prOpened: false,
      prTitle: "Fix typo in README.md",
      prBody:
        "Fixes a small spelling mistake ('Welcom' -> 'Welcome') in the welcome line of README.md.",
      log: [],
      feedback: "Start at Step 1 by forking opensource-buddy/community-site.",
      feedbackTone: "idle",
    };
  }

  function stepDone(key) {
    if (key === "fork") return capState.forked;
    if (key === "clone") return capState.cloned;
    if (key === "branch") return capState.branched;
    if (key === "change") return capState.changed;
    if (key === "commit") return capState.committed;
    if (key === "push") return capState.pushed;
    if (key === "pr") return capState.prOpened;
    return false;
  }

  function currentStepIndex() {
    for (let i = 0; i < STEPS.length; i++) {
      if (!stepDone(STEPS[i].key)) {
        return i;
      }
    }
    return STEPS.length - 1;
  }

  function completedCount() {
    return STEPS.filter((s) => stepDone(s.key)).length;
  }

  function setFeedback(tone, text) {
    capState.feedbackTone = tone;
    capState.feedback = text;
  }

  function logLine(kind, text) {
    capState.log.push({ kind, text });
    if (capState.log.length > 40) {
      capState.log = capState.log.slice(-40);
    }
  }

  function syncCompletion() {
    if (
      capState.prOpened &&
      window.GitLearningPractice &&
      typeof window.GitLearningPractice.setCapstoneCompleted === "function"
    ) {
      window.GitLearningPractice.setCapstoneCompleted(true);
    }
  }

  function evaluateRepoState() {
    const r = capState.repo;
    if (r.initialized && r.remote && /community-site/i.test(r.remote.url)) {
      capState.cloned = true;
    }
    if (capState.cloned && r.currentBranch && r.currentBranch !== "main") {
      capState.branched = true;
      capState.branchName = r.currentBranch;
    }
    const readmeText = r.working && r.working["README.md"];
    if (capState.cloned && typeof readmeText === "string" && readmeText !== ORIGINAL_README) {
      capState.changed = true;
    }
    if (capState.branched && capState.changed) {
      const head = Sim.headRef(r);
      const commit = head ? r.objects[head] : null;
      if (
        commit &&
        commit.files &&
        commit.files["README.md"] &&
        commit.files["README.md"] !== ORIGINAL_README
      ) {
        capState.committed = true;
      }
    }
    if (capState.committed && r.remote && capState.branchName) {
      const remoteHash = r.remote.branches[capState.branchName];
      const localHash = r.branches[capState.branchName];
      if (remoteHash && localHash && remoteHash === localHash) {
        capState.pushed = true;
      }
    }
  }

  function doFork() {
    if (capState.forked) {
      setFeedback("success", "Fork already created at learner/community-site.");
      render();
      return;
    }
    capState.forked = true;
    logLine("meta", "Forked opensource-buddy/community-site -> learner/community-site (simulated).");
    setFeedback("success", "Fork created! Now clone your fork using the terminal below.");
    render();
  }

  function applyReadmeEdit(customText) {
    if (!capState.cloned) {
      setFeedback("error", "Clone your fork first (Step 2) before editing README.md.");
      render();
      return;
    }
    const nextText = typeof customText === "string" ? customText : FIXED_README;
    if (nextText === ORIGINAL_README) {
      setFeedback("error", "Make a real change in README.md (for example fix 'Welcom' to 'Welcome').");
      render();
      return;
    }
    capState.repo.working["README.md"] = nextText;
    capState.changed = true;
    logLine("meta", "Saved edit to README.md in the Working Directory.");
    setFeedback(
      "success",
      "README.md updated! Next, stage and commit your change in the terminal."
    );
    render();
  }

  function runTerminal(raw) {
    const input = String(raw || "").trim();
    if (!input) {
      return;
    }
    if (/^(clear|cls)$/i.test(input)) {
      capState.log = [];
      refs.input.value = "";
      render();
      return;
    }
    if (!capState.forked && /git\s+clone/i.test(input)) {
      logLine("cmd", `$ ${input}`);
      logLine("err", "Fork opensource-buddy/community-site first (Step 1) before cloning your fork.");
      setFeedback("error", "Click Fork repository in Step 1 first.");
      refs.input.value = "";
      render();
      return;
    }

    logLine("cmd", `$ ${input}`);
    const res = Sim.run(capState.repo, input);
    if (res.output) {
      logLine(res.ok ? "out" : "err", res.output);
    }
    evaluateRepoState();

    if (!res.ok) {
      setFeedback("error", "Command failed — read the simulated output and try again.");
    } else if (capState.pushed && !capState.prOpened) {
      setFeedback("success", "Branch pushed! Now open your Pull Request in Step 7 below.");
    } else if (capState.committed && !capState.pushed) {
      setFeedback(
        "success",
        `Committed on ${capState.branchName}! Push your branch with: git push -u origin ${capState.branchName}`
      );
    } else if (capState.branched && !capState.changed) {
      setFeedback("success", `Switched to ${capState.branchName}! Now edit README.md in Step 4.`);
    } else if (capState.cloned && !capState.branched) {
      setFeedback("success", "Fork cloned! Create a branch with: git switch -c fix/readme-typo");
    } else {
      setFeedback("success", "Command ran cleanly.");
    }
    refs.input.value = "";
    render();
  }

  function openPullRequest() {
    if (!capState.pushed) {
      setFeedback("error", "Complete Steps 1–6 (fork through push) before opening the Pull Request.");
      render();
      return;
    }
    const title = refs.prTitle ? refs.prTitle.value.trim() : capState.prTitle;
    const body = refs.prBody ? refs.prBody.value.trim() : capState.prBody;
    if (!title) {
      setFeedback("error", "Give your Pull Request a short, clear title.");
      render();
      return;
    }
    capState.prTitle = title;
    capState.prBody = body;
    capState.prOpened = true;
    logLine(
      "meta",
      `Opened simulated PR #42: "${title}" (learner:${capState.branchName || "fix/readme-typo"} -> opensource-buddy:main).`
    );
    setFeedback(
      "success",
      "Pull Request #42 opened! You completed the full open-source contribution workflow — progress saved."
    );
    syncCompletion();
    render();
  }

  function reset() {
    capState = freshState();
    if (refs && refs.editor) {
      refs.editor.value = ORIGINAL_README;
    }
    if (refs && refs.prTitle) {
      refs.prTitle.value = capState.prTitle;
    }
    if (refs && refs.prBody) {
      refs.prBody.value = capState.prBody;
    }
    if (initialized) {
      render();
    }
  }

  function renderSteps() {
    refs.steps.replaceChildren();
    const activeIdx = currentStepIndex();
    STEPS.forEach((step, idx) => {
      const done = stepDone(step.key);
      const isCurrent = !capState.prOpened && idx === activeIdx;
      const li = document.createElement("li");
      li.className = `lgc-step${done ? " is-done" : ""}${isCurrent ? " is-current" : ""}`;

      const badge = document.createElement("span");
      badge.className = "lgc-step-badge";
      badge.textContent = done ? "✓" : String(idx + 1);
      badge.setAttribute("aria-hidden", "true");

      const body = document.createElement("div");
      body.className = "lgc-step-body";
      const title = document.createElement("strong");
      title.textContent = step.title.replace(/^\d+\.\s*/, "");
      const desc = document.createElement("p");
      desc.textContent = step.description;
      body.appendChild(title);
      body.appendChild(desc);

      if (step.cmd) {
        const hintBtn = document.createElement("button");
        hintBtn.type = "button";
        hintBtn.className = "lgc-cmd-chip";
        hintBtn.textContent = `Use: ${step.cmd}`;
        hintBtn.addEventListener("click", () => {
          refs.input.value = step.cmd;
          refs.input.focus();
        });
        body.appendChild(hintBtn);
      }

      li.appendChild(badge);
      li.appendChild(body);
      refs.steps.appendChild(li);
    });
  }

  function render() {
    if (!initialized || !refs) {
      return;
    }
    renderSteps();
    const done = completedCount();
    refs.progress.textContent = `${done} / ${STEPS.length} steps complete`;
    refs.progressBar.style.width = `${Math.round((done / STEPS.length) * 100)}%`;
    refs.progressTrack.setAttribute("aria-valuenow", String(done));

    refs.feedback.className = `lgc-feedback is-${capState.feedbackTone}`;
    refs.feedback.textContent = capState.feedback;

    refs.forkBtn.disabled = capState.forked;
    refs.forkBtn.textContent = capState.forked
      ? "Forked as learner/community-site ✓"
      : "Fork opensource-buddy/community-site";

    const canEdit = capState.cloned && !capState.committed;
    refs.editor.disabled = !canEdit;
    refs.saveEditBtn.disabled = !canEdit;
    refs.autoFixBtn.disabled = !canEdit;

    if (capState.cloned && refs.diff) {
      refs.diff.textContent = capState.changed
        ? "- Welcom to our first-time contributor guide!\n+ Welcome to our first-time contributor guide!"
        : "No edits saved yet. Change 'Welcom' to 'Welcome' in README.md.";
    } else if (refs.diff) {
      refs.diff.textContent = "Clone your fork first to inspect README.md.";
    }

    refs.prSubmitBtn.disabled = !capState.pushed || capState.prOpened;
    refs.prTitle.disabled = !capState.pushed || capState.prOpened;
    refs.prBody.disabled = !capState.pushed || capState.prOpened;
    refs.prPreview.hidden = !capState.prOpened;
    if (capState.prOpened) {
      refs.prPreviewTitle.textContent = `PR #42: ${capState.prTitle}`;
      refs.prPreviewMeta.textContent = `Status: Open · learner:${
        capState.branchName || "fix/readme-typo"
      } → opensource-buddy:main · Simulated checks: 3 / 3 passed`;
      refs.prPreviewBody.textContent = capState.prBody || "(No description provided.)";
    }

    refs.log.replaceChildren();
    if (capState.log.length === 0) {
      const empty = document.createElement("div");
      empty.className = "lgp-term-line is-meta";
      empty.textContent = "Capstone terminal ready. Start by clicking Fork above.";
      refs.log.appendChild(empty);
    } else {
      capState.log.forEach((entry) => {
        const line = document.createElement("div");
        line.className = `lgp-term-line is-${entry.kind === "cmd" ? "command" : entry.kind === "err" ? "error" : entry.kind === "meta" ? "meta" : "output"}`;
        line.textContent = entry.text;
        refs.log.appendChild(line);
      });
    }
    refs.log.scrollTop = refs.log.scrollHeight;
  }

  function init() {
    if (initialized) {
      return;
    }
    const root = document.getElementById("lg-capstone");
    if (!root) {
      return;
    }
    const byId = (id) => document.getElementById(id);
    refs = {
      root,
      steps: byId("lgc-steps"),
      progress: byId("lgc-progress"),
      progressTrack: byId("lgc-progress-track"),
      progressBar: byId("lgc-progress-fill"),
      feedback: byId("lgc-feedback"),
      forkBtn: byId("lgc-fork-btn"),
      editor: byId("lgc-readme-editor"),
      autoFixBtn: byId("lgc-auto-fix-btn"),
      saveEditBtn: byId("lgc-save-edit-btn"),
      diff: byId("lgc-diff"),
      form: byId("lgc-term-form"),
      input: byId("lgc-term-input"),
      log: byId("lgc-term-output"),
      prTitle: byId("lgc-pr-title"),
      prBody: byId("lgc-pr-body"),
      prSubmitBtn: byId("lgc-pr-submit"),
      prPreview: byId("lgc-pr-preview"),
      prPreviewTitle: byId("lgc-pr-preview-title"),
      prPreviewMeta: byId("lgc-pr-preview-meta"),
      prPreviewBody: byId("lgc-pr-preview-body"),
      resetBtn: byId("lgc-reset-btn"),
    };

    if (Object.keys(refs).some((k) => !refs[k])) {
      return;
    }

    capState = freshState();
    refs.editor.value = ORIGINAL_README;
    refs.prTitle.value = capState.prTitle;
    refs.prBody.value = capState.prBody;

    refs.forkBtn.addEventListener("click", doFork);
    refs.autoFixBtn.addEventListener("click", () => {
      refs.editor.value = FIXED_README;
      applyReadmeEdit(FIXED_README);
    });
    refs.saveEditBtn.addEventListener("click", () => applyReadmeEdit(refs.editor.value));
    refs.form.addEventListener("submit", (event) => {
      event.preventDefault();
      runTerminal(refs.input.value);
    });
    refs.prSubmitBtn.addEventListener("click", openPullRequest);
    refs.resetBtn.addEventListener("click", reset);

    // If user previously finished the capstone, show a welcoming state badge.
    if (
      window.GitLearningPractice &&
      typeof window.GitLearningPractice.getCapstoneCompleted === "function" &&
      window.GitLearningPractice.getCapstoneCompleted()
    ) {
      setFeedback(
        "success",
        "You already completed this simulation before! Feel free to run through it again or reset."
      );
    }

    initialized = true;
    render();
  }

  window.GitCapstone = Object.freeze({ init, reset, STEPS });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
