/* ==========================================================================
   OpenSource Buddy - Git Learning Guide practice simulator
   A small, self-contained Git model that runs entirely in the browser.
   It never touches the operating system, a real shell or a real repository.
   ========================================================================== */
(function () {
  "use strict";

  const AUTHOR = "Learner <learner@example.com>";
  const HOME_ROOT = "/home/learner";
  const DEFAULT_BRANCH = "main";
  const ERR_NOT_REPO =
    "fatal: not a git repository (or any of the parent directories): .git";

  const README_HELLO = "# Hello World\n\nA tiny practice repository for learning Git.\n";
  const INDEX_HELLO =
    '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>Hello, World!</h1>\n  </body>\n</html>\n';

  const README_PORTFOLIO = "# Demo Portfolio\n\nA practice project for Git exercises.\n";
  const INDEX_PORTFOLIO =
    '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>Demo Portfolio</h1>\n  </body>\n</html>\n';
  const ABOUT_PORTFOLIO =
    '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>About this portfolio</h1>\n  </body>\n</html>\n';

  const REMOTE_CATALOG = {
    "octocat/hello-world": {
      url: "https://github.com/octocat/Hello-World.git",
      folder: "Hello-World",
      defaultBranch: "main",
      branchCount: 1,
      commits: [
        { message: "Initial commit", files: { "README.md": README_HELLO } },
        {
          message: "Add greeting page",
          files: { "README.md": README_HELLO, "index.html": INDEX_HELLO },
        },
      ],
    },
    "opensource-buddy/demo-portfolio": {
      url: "https://github.com/opensource-buddy/demo-portfolio.git",
      folder: "demo-portfolio",
      defaultBranch: "main",
      branchCount: 1,
      commits: [
        { message: "Initial commit", files: { "README.md": README_PORTFOLIO } },
        {
          message: "Add homepage",
          files: { "README.md": README_PORTFOLIO, "index.html": INDEX_PORTFOLIO },
        },
        {
          message: "Add about page",
          files: {
            "README.md": README_PORTFOLIO,
            "index.html": INDEX_PORTFOLIO,
            "about.html": ABOUT_PORTFOLIO,
          },
        },
        {
          message: "Update README",
          files: {
            "README.md": "# Demo Portfolio\n\nA small portfolio site used for Git practice.\n",
            "index.html": INDEX_PORTFOLIO,
            "about.html": ABOUT_PORTFOLIO,
          },
        },
      ],
    },
    "learner/community-site": {
      url: "https://github.com/learner/community-site.git",
      folder: "community-site",
      defaultBranch: "main",
      branchCount: 1,
      commits: [
        {
          message: "Initial commit",
          files: {
            "README.md":
              "# Community Site\n\nA friendly open-source documentation site.\n\nWelcom to our first-time contributor guide!\n",
          },
        },
        {
          message: "Add contributing guide",
          files: {
            "README.md":
              "# Community Site\n\nA friendly open-source documentation site.\n\nWelcom to our first-time contributor guide!\n",
            "CONTRIBUTING.md":
              "# Contributing\n\n1. Fork this repository\n2. Create a branch\n3. Commit your fix and open a pull request\n",
          },
        },
      ],
    },
  };

  /* ----------------------------------------------------------------------
     Small utilities
     ---------------------------------------------------------------------- */
  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function cloneFiles(files) {
    return Object.assign({}, files || {});
  }

  function plural(count, word) {
    return count === 1 ? word : word + "s";
  }

  function short(hash) {
    return String(hash || "").slice(0, 7);
  }

  function hashText(text) {
    let h1 = 0x811c9dc5;
    let h2 = 0x1b873593;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (code + i * 31), 2246822519) >>> 0;
    }
    const mixed = (h1 ^ (h2 >>> 1)) >>> 0;
    return mixed.toString(16).padStart(8, "0");
  }

  function makeHash(message, parents, seq, filesRaw) {
    let seed = `${message}|${parents.join(",")}|${seq}|${filesRaw}`;
    let out = "";
    for (let i = 0; i < 5; i++) {
      seed = hashText(seed + ":" + i);
      out += seed;
    }
    return out.slice(0, 40);
  }

  function formatDate(seq) {
    const minutes = 5 + (seq % 50);
    const hour = 9 + Math.floor((5 + seq) / 60);
    const mm = String(minutes % 60).padStart(2, "0");
    return `Mon Dec 28 ${String(hour).padStart(2, "0")}:${mm}:00 2026 +0000`;
  }

  function absPath(state) {
    if (state.cwd.startsWith("~")) {
      return HOME_ROOT + state.cwd.slice(1);
    }
    return state.cwd;
  }

  function lineCount(text) {
    if (typeof text !== "string" || text.length === 0) {
      return 0;
    }
    return text.split("\n").length;
  }

  /* ----------------------------------------------------------------------
     State creation and low-level commit helpers
     ---------------------------------------------------------------------- */
  function createState(overrides) {
    const opts = overrides || {};
    const remote = opts.remote
      ? {
          name: opts.remote.name || "origin",
          url: opts.remote.url || "",
          branches: Object.assign({}, opts.remote.branches || {}),
        }
      : null;
    return {
      cwd: opts.cwd || "~/projects/my-project",
      initialized: Boolean(opts.initialized),
      objects: {},
      seq: 0,
      branches: opts.branches ? Object.assign({}, opts.branches) : {},
      currentBranch: opts.currentBranch || null,
      working: cloneFiles(opts.working),
      staged: cloneFiles(opts.staged),
      remote,
      remoteTracking: Object.assign({}, opts.remoteTracking || {}),
    };
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function makeCommit(state, options) {
    const parents = (options.parents || []).slice();
    const files = cloneFiles(options.files);
    state.seq += 1;
    const seq = state.seq;
    const filesRaw = JSON.stringify(
      Object.keys(files)
        .sort()
        .map((name) => [name, files[name]])
    );
    const hash = makeHash(options.message, parents, seq, filesRaw);
    const commit = {
      hash,
      message: options.message,
      parents,
      files,
      seq,
      author: options.author || AUTHOR,
      date: options.date || formatDate(seq),
    };
    state.objects[hash] = commit;
    if (options.branch !== null && options.branch !== undefined) {
      state.branches[options.branch] = hash;
    }
    return commit;
  }

  function headRef(state) {
    if (!state.currentBranch) {
      return null;
    }
    return hasOwn(state.branches, state.currentBranch)
      ? state.branches[state.currentBranch] || null
      : null;
  }

  function reachable(state, ref) {
    const seen = new Set();
    const stack = ref ? [ref] : [];
    while (stack.length) {
      const hash = stack.pop();
      if (!hash || seen.has(hash) || !hasOwn(state.objects, hash)) {
        continue;
      }
      seen.add(hash);
      const commit = state.objects[hash];
      commit.parents.forEach((parent) => stack.push(parent));
    }
    return seen;
  }

  function reachableOrdered(state, ref) {
    const seen = reachable(state, ref);
    return Array.from(seen)
      .map((hash) => state.objects[hash])
      .filter(Boolean)
      .sort((a, b) => b.seq - a.seq);
  }

  function findMergeBase(state, refA, refB) {
    const reachA = reachable(state, refA);
    const reachB = reachable(state, refB);
    let best = null;
    reachA.forEach((hash) => {
      if (reachB.has(hash)) {
        const commit = state.objects[hash];
        if (!best || commit.seq > best.seq) {
          best = commit;
        }
      }
    });
    return best ? best.hash : null;
  }

  /* ----------------------------------------------------------------------
     Status and tracking helpers
     ---------------------------------------------------------------------- */
  function statusEntries(state) {
    const ref = headRef(state);
    const head = ref && hasOwn(state.objects, ref) ? state.objects[ref].files : {};
    const names = new Set([
      ...Object.keys(head),
      ...Object.keys(state.staged),
      ...Object.keys(state.working),
    ]);
    const entries = [];

    names.forEach((name) => {
      const inHead = hasOwn(head, name);
      const inStaged = hasOwn(state.staged, name);
      const inWorking = hasOwn(state.working, name);

      if (!inStaged && !inHead) {
        if (inWorking) {
          entries.push({ name, x: "?", y: "?", untracked: true });
        }
        return;
      }

      let x = " ";
      if (!inStaged) {
        x = "D";
      } else if (!inHead) {
        x = "A";
      } else if (state.staged[name] !== head[name]) {
        x = "M";
      }

      let y = " ";
      if (inStaged) {
        if (!inWorking) {
          y = "D";
        } else if (state.working[name] !== state.staged[name]) {
          y = "M";
        }
      }

      if (x === " " && y === " ") {
        return;
      }
      entries.push({ name, x, y, untracked: false });
    });

    entries.sort((a, b) => a.name.localeCompare(b.name));
    return entries;
  }

  function collectUntracked(state) {
    const out = {};
    Object.keys(state.working).forEach((name) => {
      if (!hasOwn(state.staged, name)) {
        out[name] = state.working[name];
      }
    });
    return out;
  }

  function trackingInfo(state) {
    if (!state.remote || !state.currentBranch) {
      return null;
    }
    const branch = state.currentBranch;
    if (!hasOwn(state.remoteTracking, branch)) {
      return null;
    }
    const local = hasOwn(state.branches, branch) ? state.branches[branch] : null;
    const remote = state.remoteTracking[branch] || null;
    if (!local && !remote) {
      return null;
    }
    const name = `${state.remote.name}/${branch}`;
    if (local === remote) {
      return { state: "up-to-date", ahead: 0, behind: 0, remoteName: name, branch };
    }
    const localReach = reachable(state, local);
    const remoteReach = reachable(state, remote);
    let ahead = 0;
    let behind = 0;
    localReach.forEach((hash) => {
      if (!remoteReach.has(hash)) {
        ahead += 1;
      }
    });
    remoteReach.forEach((hash) => {
      if (!localReach.has(hash)) {
        behind += 1;
      }
    });
    let kind = "diverged";
    if (ahead > 0 && behind === 0) {
      kind = "ahead";
    } else if (behind > 0 && ahead === 0) {
      kind = "behind";
    }
    return { state: kind, ahead, behind, remoteName: name, branch };
  }

  function actionLabel(code) {
    if (code === "A") {
      return "new file:   ";
    }
    if (code === "D") {
      return "deleted:    ";
    }
    return "modified:   ";
  }

  function statusLong(state) {
    const lines = [`On branch ${state.currentBranch}`];
    const info = trackingInfo(state);
    if (info) {
      const remoteName = info.remoteName;
      if (info.state === "up-to-date") {
        lines.push(`Your branch is up to date with '${remoteName}'.`);
      } else if (info.state === "ahead") {
        lines.push(
          `Your branch is ahead of '${remoteName}' by ${info.ahead} ${plural(
            info.ahead,
            "commit"
          )}.`
        );
        lines.push('  (use "git push" to publish your local commits)');
      } else if (info.state === "behind") {
        lines.push(
          `Your branch is behind '${remoteName}' by ${info.behind} ${plural(
            info.behind,
            "commit"
          )}, and can be fast-forwarded.`
        );
        lines.push('  (use "git pull" to update your local branch)');
      } else {
        lines.push(`Your branch and '${remoteName}' have diverged,`);
        lines.push(
          `and have ${info.ahead} and ${info.behind} different commits each, respectively.`
        );
        lines.push(
          '  (use "git pull" if you want to integrate the remote branch with yours)'
        );
      }
    }

    const entries = statusEntries(state);
    const hasHead = Boolean(headRef(state));
    if (!hasHead) {
      lines.push("", "No commits yet");
    }

    const staged = entries.filter((entry) => !entry.untracked && entry.x !== " ");
    const unstaged = entries.filter((entry) => !entry.untracked && entry.y !== " ");
    const untracked = entries.filter((entry) => entry.untracked);

    if (staged.length) {
      lines.push(
        "",
        "Changes to be committed:",
        '  (use "git restore --staged <file>..." to unstage)'
      );
      staged.forEach((entry) => {
        lines.push(`\t${actionLabel(entry.x)}${entry.name}`);
      });
    }

    if (unstaged.length) {
      lines.push(
        "",
        "Changes not staged for commit:",
        '  (use "git add <file>..." to update what will be committed)'
      );
      unstaged.forEach((entry) => {
        lines.push(`\t${actionLabel(entry.y)}${entry.name}`);
      });
    }

    if (untracked.length) {
      lines.push(
        "",
        "Untracked files:",
        '  (use "git add <file>..." to include in what will be committed)'
      );
      untracked.forEach((entry) => {
        lines.push(`\t${entry.name}`);
      });
    }

    if (!staged.length && !unstaged.length && !untracked.length) {
      lines.push(
        "",
        hasHead
          ? "nothing to commit, working tree clean"
          : 'nothing to commit (create/copy files and use "git add" to track)'
      );
    } else if (!staged.length) {
      lines.push(
        "",
        untracked.length && !unstaged.length
          ? 'nothing added to commit but untracked files present (use "git add" to track)'
          : 'no changes added to commit (use "git add" and/or "git commit -a")'
      );
    }

    return lines.join("\n");
  }

  function statusShort(state) {
    const entries = statusEntries(state);
    return entries
      .map((entry) =>
        entry.untracked ? `?? ${entry.name}` : `${entry.x}${entry.y} ${entry.name}`
      )
      .join("\n");
  }

  function diffStats(oldFiles, newFiles) {
    const names = new Set([...Object.keys(oldFiles), ...Object.keys(newFiles)]);
    const statLines = [];
    const modeLines = [];
    let insertions = 0;
    let deletions = 0;
    let changedCount = 0;

    Array.from(names)
      .sort()
      .forEach((name) => {
        const hasOld = hasOwn(oldFiles, name);
        const hasNew = hasOwn(newFiles, name);
        if (hasOld && hasNew && oldFiles[name] === newFiles[name]) {
          return;
        }
        changedCount += 1;
        if (!hasOld) {
          const count = Math.max(1, lineCount(newFiles[name]));
          insertions += count;
          statLines.push(
            ` ${name} | ${count} ${"+".repeat(Math.min(count, 20))}`
          );
          modeLines.push(` create mode 100644 ${name}`);
        } else if (!hasNew) {
          const count = Math.max(1, lineCount(oldFiles[name]));
          deletions += count;
          statLines.push(
            ` ${name} | ${count} ${"-".repeat(Math.min(count, 20))}`
          );
          modeLines.push(` delete mode 100644 ${name}`);
        } else {
          const newCount = Math.max(1, lineCount(newFiles[name]));
          const oldCount = Math.max(1, lineCount(oldFiles[name]));
          const delta = newCount - oldCount;
          insertions += Math.max(1, delta);
          if (delta < 0) {
            deletions += Math.abs(delta);
          }
          const marks =
            "+".repeat(Math.min(Math.max(1, delta > 0 ? delta : 1), 20)) +
            (delta < 0 ? "-".repeat(Math.min(Math.abs(delta), 20)) : "");
          statLines.push(` ${name} | ${Math.max(newCount, oldCount)} ${marks}`);
        }
      });

    let summaryLine = "";
    if (changedCount > 0) {
      summaryLine = `${changedCount} ${plural(changedCount, "file")} changed`;
      if (insertions > 0) {
        summaryLine += `, ${insertions} ${plural(insertions, "insertion")}(+)`;
      }
      if (deletions > 0) {
        summaryLine += `, ${deletions} ${plural(deletions, "deletion")}(-)`;
      }
    }
    return { statLines, modeLines, summaryLine, changedCount };
  }

  /* ----------------------------------------------------------------------
     Command parsing
     ---------------------------------------------------------------------- */
  function tokenize(input) {
    const tokens = [];
    const text = String(input == null ? "" : input).trim();
    let current = "";
    let quote = null;
    let hasToken = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (
          ch === "\\" &&
          quote === '"' &&
          i + 1 < text.length &&
          (text[i + 1] === '"' || text[i + 1] === "\\")
        ) {
          current += text[i + 1];
          i += 1;
        } else if (ch === quote) {
          quote = null;
        } else {
          current += ch;
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        hasToken = true;
      } else if (/\s/.test(ch)) {
        if (hasToken) {
          tokens.push(current);
          current = "";
          hasToken = false;
        }
      } else {
        current += ch;
        hasToken = true;
      }
    }

    if (quote) {
      return { error: "fatal: unterminated quote in command." };
    }
    if (hasToken) {
      tokens.push(current);
    }
    return { tokens };
  }

  function result(command, ok, output, changed) {
    return {
      command: command || null,
      ok: Boolean(ok),
      output: output || "",
      changed: Boolean(changed),
    };
  }

  function requireRepo(state, command) {
    if (!state.initialized) {
      return result(command, false, ERR_NOT_REPO, false);
    }
    return null;
  }

  function validateBranchName(name) {
    if (
      !name ||
      name.length > 60 ||
      !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name) ||
      name.includes("..") ||
      name.includes("//") ||
      name.endsWith("/") ||
      name.endsWith(".") ||
      name.endsWith(".lock") ||
      name.startsWith("-") ||
      name === "HEAD"
    ) {
      return `fatal: '${name || ""}' is not a valid branch name.\nUse letters, numbers, dots, dashes or slashes, for example: feature/login`;
    }
    return null;
  }

  /* ----------------------------------------------------------------------
     Commands
     ---------------------------------------------------------------------- */
  function cmdInit(state, args) {
    const flags = args.filter((arg) => arg.startsWith("-"));
    const folders = args.filter((arg) => !arg.startsWith("-"));
    if (flags.length) {
      return result(
        "init",
        false,
        `error: unknown option '${flags[0]}'.\nUsage: git init [folder-name]`,
        false
      );
    }
    if (folders.length > 1) {
      return result(
        "init",
        false,
        "usage: git init [folder-name]",
        false
      );
    }
    const folder = folders[0] || null;
    if (
      folder &&
      (!/^[A-Za-z0-9._-]+$/.test(folder) || folder === "." || folder === "..")
    ) {
      return result(
        "init",
        false,
        `fatal: '${folder}' is not a valid folder name in this simulator.`,
        false
      );
    }

    if (state.initialized) {
      if (folder && !state.cwd.endsWith("/" + folder)) {
        return result(
          "init",
          false,
          `fatal: this folder is already a Git repository (${state.cwd}).\nhint: Run git status to check where you are instead of creating a nested repository.`,
          false
        );
      }
      return result(
        "init",
        true,
        `Reinitialized existing Git repository in ${absPath(state)}/.git/`,
        false
      );
    }

    if (folder) {
      state.cwd = state.cwd.replace(/\/+$/, "") + "/" + folder;
      state.working = {};
    }
    state.initialized = true;
    state.objects = {};
    state.seq = 0;
    state.branches = { [DEFAULT_BRANCH]: null };
    state.currentBranch = DEFAULT_BRANCH;
    state.staged = {};
    state.remote = null;
    state.remoteTracking = {};
    return result(
      "init",
      true,
      `Initialized empty Git repository in ${absPath(state)}/.git/`,
      true
    );
  }

  function cmdStatus(state, args) {
    const repoError = requireRepo(state, "status");
    if (repoError) {
      return repoError;
    }
    if (args.length) {
      const flag = args[0];
      if ((flag === "--short" || flag === "-s") && args.length === 1) {
        return result("status", true, statusShort(state), false);
      }
      return result(
        "status",
        false,
        `error: unsupported option '${flag}' for git status in this simulator.\nTry: git status or git status --short`,
        false
      );
    }
    return result("status", true, statusLong(state), false);
  }

  function cmdAdd(state, args) {
    const repoError = requireRepo(state, "add");
    if (repoError) {
      return repoError;
    }
    if (!args.length) {
      return result(
        "add",
        false,
        "Nothing specified, nothing added.\nhint: Maybe you wanted to say 'git add .'?",
        false
      );
    }

    const flags = args.filter(
      (arg) => arg.startsWith("-") && arg !== "-A" && arg !== "--all"
    );
    if (flags.length) {
      return result(
        "add",
        false,
        `error: unknown switch '${flags[0]}' for git add.\nTry: git add <file> or git add .`,
        false
      );
    }

    const stageAll = args.some(
      (arg) => arg === "." || arg === "./" || arg === "-A" || arg === "--all"
    );
    if (stageAll) {
      const before = JSON.stringify(state.staged);
      const beforeKeys = Object.keys(state.staged);
      state.staged = cloneFiles(state.working);
      const changed =
        before !== JSON.stringify(state.staged) ||
        beforeKeys.length !== Object.keys(state.staged).length;
      return result("add", true, "", changed);
    }

    const names = args.map((arg) => arg.replace(/^\.\//, ""));
    for (const name of names) {
      if (!hasOwn(state.working, name) && !hasOwn(state.staged, name)) {
        return result(
          "add",
          false,
          `fatal: pathspec '${name}' did not match any files`,
          false
        );
      }
    }

    let changed = false;
    names.forEach((name) => {
      if (hasOwn(state.working, name)) {
        if (state.staged[name] !== state.working[name]) {
          changed = true;
        }
        state.staged[name] = state.working[name];
      } else if (hasOwn(state.staged, name)) {
        delete state.staged[name];
        changed = true;
      }
    });
    return result("add", true, "", changed);
  }

  function cmdCommit(state, args) {
    const repoError = requireRepo(state, "commit");
    if (repoError) {
      return repoError;
    }

    let message = null;
    let index = 0;
    while (index < args.length) {
      const arg = args[index];
      if (arg === "-m" || arg === "--message") {
        if (index + 1 >= args.length) {
          return result("commit", false, "error: switch 'm' requires a value", false);
        }
        message = args[index + 1];
        index += 2;
      } else if (arg.startsWith("--message=")) {
        message = arg.slice("--message=".length);
        index += 1;
      } else if (arg.startsWith("-m") && arg.length > 2) {
        message = arg.slice(2);
        index += 1;
      } else {
        return result(
          "commit",
          false,
          `error: unsupported argument '${arg}' for git commit in this simulator.\nUse: git commit -m "short message"`,
          false
        );
      }
    }

    if (message === null) {
      return result(
        "commit",
        false,
        'fatal: no commit message provided.\nUse: git commit -m "short message"',
        false
      );
    }
    message = message.trim();
    if (!message) {
      return result(
        "commit",
        false,
        "Aborting commit due to empty commit message.",
        false
      );
    }

    const entries = statusEntries(state);
    const staged = entries.filter((entry) => !entry.untracked && entry.x !== " ");
    if (!staged.length) {
      const unstaged = entries.filter(
        (entry) => !entry.untracked && entry.y !== " "
      );
      const untracked = entries.filter((entry) => entry.untracked);
      const lines = [`On branch ${state.currentBranch}`];
      if (!headRef(state)) {
        lines.push("No commits yet");
      }
      if (unstaged.length) {
        lines.push(
          "",
          "Changes not staged for commit:",
          '  (use "git add <file>..." to update what will be committed)'
        );
        unstaged.forEach((entry) => {
          lines.push(`\t${actionLabel(entry.y)}${entry.name}`);
        });
      }
      if (untracked.length) {
        lines.push(
          "",
          "Untracked files:",
          '  (use "git add <file>..." to include in what will be committed)'
        );
        untracked.forEach((entry) => {
          lines.push(`\t${entry.name}`);
        });
      }
      lines.push("");
      if (untracked.length && !unstaged.length) {
        lines.push(
          'nothing added to commit but untracked files present (use "git add" to track)'
        );
      } else if (unstaged.length) {
        lines.push(
          'no changes added to commit (use "git add" and/or "git commit -a")'
        );
      } else {
        lines.push("nothing to commit, working tree clean");
      }
      return result("commit", false, lines.join("\n"), false);
    }

    const parentRef = headRef(state);
    const parents = parentRef ? [parentRef] : [];
    const oldFiles = parentRef ? state.objects[parentRef].files : {};
    const newFiles = cloneFiles(state.staged);
    const commit = makeCommit(state, {
      message,
      files: newFiles,
      parents,
      branch: state.currentBranch,
    });
    const diff = diffStats(oldFiles, newFiles);
    let output = `[${state.currentBranch}${
      parents.length ? "" : " (root-commit)"
    } ${short(commit.hash)}] ${message}`;
    if (diff.statLines.length) {
      output += "\n" + diff.statLines.join("\n");
      output += "\n" + diff.summaryLine;
      if (diff.modeLines.length) {
        output += "\n" + diff.modeLines.join("\n");
      }
    }
    return result("commit", true, output, true);
  }

  function cmdLog(state, args) {
    const repoError = requireRepo(state, "log");
    if (repoError) {
      return repoError;
    }
    let oneline = false;
    let graph = false;
    for (const arg of args) {
      if (arg === "--oneline") {
        oneline = true;
      } else if (arg === "--graph") {
        graph = true;
      } else if (arg === "--decorate") {
        // Accepted for familiarity; decorations are not drawn in this simulator.
      } else {
        return result(
          "log",
          false,
          `error: unsupported option '${arg}' for git log in this simulator.\nTry: git log, git log --oneline or git log --oneline --graph`,
          false
        );
      }
    }
    const start = headRef(state);
    if (!start) {
      return result(
        "log",
        false,
        `fatal: your current branch '${state.currentBranch}' does not have any commits yet`,
        false
      );
    }
    const commits = reachableOrdered(state, start);
    if (oneline) {
      const lines = commits.map((commit) =>
        graph
          ? `* ${short(commit.hash)} ${commit.message}`
          : `${short(commit.hash)} ${commit.message}`
      );
      return result("log", true, lines.join("\n"), false);
    }
    const blocks = commits.map((commit) => {
      const lines = [`commit ${commit.hash}`];
      if (commit.parents.length > 1) {
        lines.push(`Merge: ${commit.parents.map(short).join(" ")}`);
      }
      lines.push(`Author: ${commit.author}`);
      lines.push(`Date:   ${commit.date}`);
      lines.push("");
      lines.push(`    ${commit.message}`);
      return lines.join("\n");
    });
    return result("log", true, blocks.join("\n\n"), false);
  }

  function cmdBranch(state, args) {
    const repoError = requireRepo(state, "branch");
    if (repoError) {
      return repoError;
    }
    if (!args.length) {
      const names = Object.keys(state.branches).sort();
      if (!names.length || !names.some((name) => state.branches[name])) {
        return result("branch", true, "", false);
      }
      const lines = names.map(
        (name) => `${name === state.currentBranch ? "*" : " "} ${name}`
      );
      return result("branch", true, lines.join("\n"), false);
    }
    const flags = args.filter((arg) => arg.startsWith("-"));
    if (flags.length) {
      return result(
        "branch",
        false,
        `error: '${flags[0]}' is not supported in this practice simulator.\nTry: git branch or git branch <new-branch-name>`,
        false
      );
    }
    if (args.length > 1) {
      return result(
        "branch",
        false,
        "fatal: too many arguments for git branch.\nTry: git branch <new-branch-name>",
        false
      );
    }
    const name = args[0];
    const invalid = validateBranchName(name);
    if (invalid) {
      return result("branch", false, invalid, false);
    }
    if (hasOwn(state.branches, name)) {
      return result(
        "branch",
        false,
        `fatal: a branch named '${name}' already exists.`,
        false
      );
    }
    const head = headRef(state);
    if (!head) {
      return result(
        "branch",
        false,
        `fatal: Not a valid object name: '${state.currentBranch}'.\nhint: Make your first commit before creating a branch.`,
        false
      );
    }
    state.branches[name] = head;
    return result(
      "branch",
      true,
      `Branch '${name}' created at ${short(head)}. You are still on '${state.currentBranch}'.`,
      true
    );
  }

  function cmdSwitch(state, args, alias) {
    const repoError = requireRepo(state, alias);
    if (repoError) {
      return repoError;
    }
    let create = false;
    let name = null;
    for (const arg of args) {
      if (
        arg === "-c" ||
        arg === "-C" ||
        arg === "-b" ||
        arg === "-B" ||
        arg === "--create"
      ) {
        create = true;
      } else if (arg.startsWith("-")) {
        return result(
          alias,
          false,
          `error: unsupported option '${arg}' for git ${alias} in this simulator.`,
          false
        );
      } else if (name === null) {
        name = arg;
      } else {
        return result(
          alias,
          false,
          "fatal: only one branch name is supported here.",
          false
        );
      }
    }
    if (!name) {
      return result(
        alias,
        false,
        `fatal: missing branch name.\nUsage: git ${alias} <branch-name>  or  git ${
          alias === "switch" ? "switch -c" : "checkout -b"
        } <new-branch-name>`,
        false
      );
    }
    const invalid = validateBranchName(name);
    if (invalid) {
      return result(alias, false, invalid, false);
    }

    if (create) {
      if (hasOwn(state.branches, name)) {
        return result(
          alias,
          false,
          `fatal: a branch named '${name}' already exists.`,
          false
        );
      }
      const head = headRef(state);
      if (!head) {
        return result(
          alias,
          false,
          "fatal: You are on a branch yet to be born.\nhint: Make your first commit before creating a branch.",
          false
        );
      }
      state.branches[name] = head;
      state.currentBranch = name;
      return result(alias, true, `Switched to a new branch '${name}'`, true);
    }

    if (!hasOwn(state.branches, name) || !state.branches[name]) {
      if (alias === "checkout" && hasOwn(state.working, name)) {
        return result(
          alias,
          false,
          `error: checking out individual files is not supported in this simulator.\nUse: git checkout <branch-name>`,
          false
        );
      }
      return result(alias, false, `fatal: invalid reference: ${name}`, false);
    }
    if (name === state.currentBranch) {
      return result(alias, true, `Already on '${name}'`, false);
    }
    const dirty = statusEntries(state).some((entry) => !entry.untracked);
    if (dirty) {
      return result(
        alias,
        false,
        "error: Your local changes would be overwritten by checkout.\nPlease commit your changes before switching branches.",
        false
      );
    }
    const targetFiles = cloneFiles(state.objects[state.branches[name]].files);
    const untracked = collectUntracked(state);
    const collision = Object.keys(untracked).find((file) =>
      hasOwn(targetFiles, file)
    );
    if (collision) {
      return result(
        alias,
        false,
        `error: The following untracked working tree file would be overwritten by checkout: ${collision}\nPlease move or remove it before switching branches.`,
        false
      );
    }
    state.currentBranch = name;
    state.staged = cloneFiles(targetFiles);
    state.working = Object.assign({}, targetFiles, untracked);
    return result(alias, true, `Switched to branch '${name}'`, true);
  }

  function integrateTarget(state, targetRef, mergeMessage) {
    const current = state.currentBranch;
    const head = headRef(state);
    const untracked = collectUntracked(state);

    if (reachable(state, head).has(targetRef)) {
      return { ok: true, output: "", changed: false, already: true };
    }

    if (reachable(state, targetRef).has(head)) {
      const newFiles = cloneFiles(state.objects[targetRef].files);
      const collision = Object.keys(untracked).find((file) =>
        hasOwn(newFiles, file)
      );
      if (collision) {
        return {
          ok: false,
          changed: false,
          output: `error: The following untracked working tree file would be overwritten by merge: ${collision}\nPlease move or remove it before merging.`,
        };
      }
      const oldFiles = state.objects[head].files;
      state.staged = cloneFiles(newFiles);
      state.working = Object.assign({}, newFiles, untracked);
      state.branches[current] = targetRef;
      const diff = diffStats(oldFiles, newFiles);
      let output = `Updating ${short(head)}..${short(targetRef)}\nFast-forward`;
      if (diff.statLines.length) {
        output += "\n" + diff.statLines.join("\n");
        output += "\n" + diff.summaryLine;
        if (diff.modeLines.length) {
          output += "\n" + diff.modeLines.join("\n");
        }
      }
      return { ok: true, output, changed: true };
    }

    const baseRef = findMergeBase(state, head, targetRef);
    if (!baseRef) {
      return {
        ok: false,
        changed: false,
        output: "fatal: refusing to merge unrelated histories",
      };
    }
    const baseFiles = state.objects[baseRef].files;
    const ourFiles = state.objects[head].files;
    const theirFiles = state.objects[targetRef].files;
    const names = new Set([
      ...Object.keys(baseFiles),
      ...Object.keys(ourFiles),
      ...Object.keys(theirFiles),
    ]);
    const merged = {};
    const conflicts = [];

    names.forEach((name) => {
      const base = hasOwn(baseFiles, name) ? baseFiles[name] : undefined;
      const ours = hasOwn(ourFiles, name) ? ourFiles[name] : undefined;
      const theirs = hasOwn(theirFiles, name) ? theirFiles[name] : undefined;
      if (ours === theirs) {
        if (ours !== undefined) {
          merged[name] = ours;
        }
        return;
      }
      if (theirs === base) {
        if (ours !== undefined) {
          merged[name] = ours;
        }
        return;
      }
      if (ours === base) {
        if (theirs !== undefined) {
          merged[name] = theirs;
        }
        return;
      }
      conflicts.push(name);
    });

    if (conflicts.length) {
      const lines = [];
      conflicts.forEach((name) => {
        lines.push(`Auto-merging ${name}`);
        lines.push(`CONFLICT (content): Merge conflict in ${name}`);
      });
      lines.push(
        "Automatic merge failed; fix conflicts and then commit the result."
      );
      lines.push(
        "(Practice simulator: the merge was stopped and your repository was left unchanged.)"
      );
      return { ok: false, changed: false, output: lines.join("\n") };
    }

    const collision = Object.keys(untracked).find((file) =>
      hasOwn(merged, file)
    );
    if (collision) {
      return {
        ok: false,
        changed: false,
        output: `error: The following untracked working tree file would be overwritten by merge: ${collision}\nPlease move or remove it before merging.`,
      };
    }

    const commit = makeCommit(state, {
      message: mergeMessage,
      files: merged,
      parents: [head, targetRef],
      branch: current,
    });
    state.staged = cloneFiles(merged);
    state.working = Object.assign({}, merged, untracked);
    const diff = diffStats(ourFiles, merged);
    let output = "Merge made by the 'ort' strategy.";
    if (diff.statLines.length) {
      output += "\n" + diff.statLines.join("\n");
      output += "\n" + diff.summaryLine;
      if (diff.modeLines.length) {
        output += "\n" + diff.modeLines.join("\n");
      }
    }
    output += `\n[${current} ${short(commit.hash)}] ${mergeMessage}`;
    return { ok: true, output, changed: true };
  }

  function cmdMerge(state, args) {
    const repoError = requireRepo(state, "merge");
    if (repoError) {
      return repoError;
    }
    const flags = args.filter((arg) => arg.startsWith("-"));
    if (flags.length) {
      return result(
        "merge",
        false,
        `error: option '${flags[0]}' is not supported in this practice simulator.\nTry: git merge <branch-name>`,
        false
      );
    }
    if (args.length !== 1) {
      return result(
        "merge",
        false,
        "fatal: No branch specified.\nUsage: git merge <branch-name>",
        false
      );
    }
    const targetName = args[0];
    const current = state.currentBranch;
    const head = headRef(state);
    if (!head) {
      return result(
        "merge",
        false,
        `fatal: No commits yet on '${current}'.`,
        false
      );
    }
    if (targetName === current) {
      return result("merge", true, "Already up to date.", false);
    }
    if (!hasOwn(state.branches, targetName) || !state.branches[targetName]) {
      return result(
        "merge",
        false,
        `merge: ${targetName} - not something we can merge`,
        false
      );
    }
    const targetRef = state.branches[targetName];
    if (reachable(state, head).has(targetRef)) {
      return result("merge", true, "Already up to date.", false);
    }
    const dirty = statusEntries(state).some((entry) => !entry.untracked);
    if (dirty) {
      return result(
        "merge",
        false,
        "error: Your local changes would be overwritten by merge.\nPlease commit your changes before merging.",
        false
      );
    }
    const merged = integrateTarget(
      state,
      targetRef,
      `Merge branch '${targetName}' into ${current}`
    );
    return result("merge", merged.ok, merged.output, merged.changed);
  }

  function cmdPush(state, args) {
    const repoError = requireRepo(state, "push");
    if (repoError) {
      return repoError;
    }
    const positional = [];
    for (const arg of args) {
      if (arg === "-u" || arg === "--set-upstream") {
        continue;
      }
      if (arg.startsWith("-")) {
        return result(
          "push",
          false,
          `error: unsupported option '${arg}' for git push in this simulator.\nTry: git push or git push origin ${state.currentBranch}`,
          false
        );
      }
      positional.push(arg);
    }
    if (positional.length > 2) {
      return result(
        "push",
        false,
        "fatal: too many arguments.\nUsage: git push [origin] [branch]",
        false
      );
    }
    const remoteName = positional[0] || "origin";
    const branch =
      positional[1] || state.currentBranch || DEFAULT_BRANCH;

    if (remoteName !== "origin" || !state.remote) {
      return result(
        "push",
        false,
        `fatal: '${remoteName}' does not appear to be a git repository\nfatal: Could not read from remote repository.\nhint: This simulated repository has no remote named '${remoteName}'. Exercises that need a remote start with origin connected.`,
        false
      );
    }
    if (!hasOwn(state.branches, branch) || !state.branches[branch]) {
      return result(
        "push",
        false,
        `error: src refspec ${branch} does not match any\nerror: failed to push some refs to '${state.remote.url}'`,
        false
      );
    }
    const localRef = state.branches[branch];
    const remoteRef = hasOwn(state.remote.branches, branch)
      ? state.remote.branches[branch]
      : null;

    if (remoteRef === localRef) {
      state.remoteTracking[branch] = localRef;
      return result("push", true, "Everything up-to-date", false);
    }
    if (remoteRef && !reachable(state, localRef).has(remoteRef)) {
      return result(
        "push",
        false,
        `To ${state.remote.url}\n ! [rejected]        ${branch} -> ${branch} (fetch first)\nerror: failed to push some refs to '${state.remote.url}'\nhint: Updates were rejected because the remote contains work that you do not have locally.\nhint: Run 'git pull' first to integrate the remote changes, then push again.`,
        false
      );
    }

    state.remote.branches[branch] = localRef;
    state.remoteTracking[branch] = localRef;
    const localReach = reachable(state, localRef);
    const remoteReach = remoteRef ? reachable(state, remoteRef) : new Set();
    let count = 0;
    localReach.forEach((hash) => {
      if (!remoteReach.has(hash)) {
        count += 1;
      }
    });
    if (count === 0) {
      count = 1;
    }
    const bytes = 180 + count * 96;
    const rangeLine = remoteRef
      ? `   ${short(remoteRef)}..${short(localRef)}  ${branch} -> ${branch}`
      : ` * [new branch]      ${branch} -> ${branch}`;
    const output = [
      `Enumerating objects: ${count}, done.`,
      `Counting objects: 100% (${count}/${count}), done.`,
      `Writing objects: 100% (${count}/${count}), ${bytes} bytes | ${bytes}.00 KiB/s, done.`,
      `To ${state.remote.url}`,
      rangeLine,
    ].join("\n");
    return result("push", true, output, true);
  }

  function cmdPull(state, args) {
    const repoError = requireRepo(state, "pull");
    if (repoError) {
      return repoError;
    }
    const positional = [];
    for (const arg of args) {
      if (arg.startsWith("-")) {
        return result(
          "pull",
          false,
          `error: option '${arg}' is not supported in this practice simulator.\nTry: git pull or git pull origin ${state.currentBranch}`,
          false
        );
      }
      positional.push(arg);
    }
    if (positional.length > 2) {
      return result(
        "pull",
        false,
        "fatal: too many arguments.\nUsage: git pull [origin] [current-branch]",
        false
      );
    }
    const remoteName = positional[0] || "origin";
    const branch = positional[1] || state.currentBranch || DEFAULT_BRANCH;

    if (remoteName !== "origin" || !state.remote) {
      return result(
        "pull",
        false,
        `fatal: '${remoteName}' does not appear to be a git repository\nfatal: Could not read from remote repository.\nhint: This simulated repository has no remote named '${remoteName}'. Exercises that need a remote start with origin connected.`,
        false
      );
    }
    if (branch !== state.currentBranch) {
      return result(
        "pull",
        false,
        `fatal: this simulator pulls into the branch you are on (${state.currentBranch}).\nhint: Run 'git pull' or 'git pull origin ${state.currentBranch}', or switch branches first.`,
        false
      );
    }
    const localRef = state.branches[branch];
    if (!localRef) {
      return result(
        "pull",
        false,
        `fatal: your current branch '${branch}' does not have any commits yet`,
        false
      );
    }
    const remoteRef = hasOwn(state.remote.branches, branch)
      ? state.remote.branches[branch]
      : null;
    if (!remoteRef) {
      return result(
        "pull",
        false,
        `fatal: couldn't find remote ref ${branch}`,
        false
      );
    }

    const oldTracking = hasOwn(state.remoteTracking, branch)
      ? state.remoteTracking[branch]
      : null;
    const needsIntegration = !reachable(state, localRef).has(remoteRef);
    const dirty = statusEntries(state).some((entry) => !entry.untracked);
    if (needsIntegration && dirty) {
      return result(
        "pull",
        false,
        "error: Your local changes would be overwritten by merge.\nhint: Commit your changes before running git pull.",
        false
      );
    }

    const fetchLines = [];
    const fetchChanged = oldTracking !== remoteRef;
    if (fetchChanged) {
      const remoteReach = reachable(state, remoteRef);
      const oldReach = oldTracking ? reachable(state, oldTracking) : new Set();
      let count = 0;
      remoteReach.forEach((hash) => {
        if (!oldReach.has(hash)) {
          count += 1;
        }
      });
      if (count === 0) {
        count = 1;
      }
      fetchLines.push(`remote: Enumerating objects: ${count}, done.`);
      fetchLines.push(`remote: Counting objects: 100% (${count}/${count}), done.`);
      fetchLines.push(
        `remote: Compressing objects: 100% (${count}/${count}), done.`
      );
      fetchLines.push(
        `remote: Total ${count} (delta 0), reused 0 (delta 0), pack-reused 0`
      );
      fetchLines.push(`Unpacking objects: 100% (${count}/${count}), done.`);
      fetchLines.push(`From ${state.remote.url}`);
      fetchLines.push(
        oldTracking
          ? `   ${short(oldTracking)}..${short(remoteRef)}  ${branch} -> origin/${branch}`
          : ` * [new branch]      ${branch} -> origin/${branch}`
      );
    }
    state.remoteTracking[branch] = remoteRef;

    if (!needsIntegration) {
      const output = fetchLines.concat(["Already up to date."]).join("\n");
      return result("pull", true, output, fetchChanged);
    }

    const merged = integrateTarget(
      state,
      remoteRef,
      `Merge remote-tracking branch 'origin/${branch}' into ${state.currentBranch}`
    );
    const outputLines = fetchLines.slice();
    if (merged.output) {
      outputLines.push(merged.output);
    }
    return result(
      "pull",
      merged.ok,
      outputLines.join("\n"),
      fetchChanged || merged.changed
    );
  }

  function normalizeRemoteKey(url) {
    let value = String(url || "").trim().toLowerCase();
    value = value
      .replace(/^https?:\/\//, "")
      .replace(/^git@github\.com:/, "")
      .replace(/^github\.com\//, "");
    value = value.replace(/\/+$/, "").replace(/\.git$/, "");
    return value;
  }

  function buildCloneState(entry, parentCwd, folder) {
    const cwd = parentCwd.replace(/\/+$/, "") + "/" + folder;
    const clone = createState({ cwd });
    clone.initialized = true;
    clone.currentBranch = entry.defaultBranch;
    clone.branches = { [entry.defaultBranch]: null };
    let parent = null;
    entry.commits.forEach((spec) => {
      parent = makeCommit(clone, {
        message: spec.message,
        files: cloneFiles(spec.files),
        parents: parent ? [parent.hash] : [],
        branch: entry.defaultBranch,
      });
    });
    const head = clone.branches[entry.defaultBranch];
    const files = cloneFiles(clone.objects[head].files);
    clone.working = cloneFiles(files);
    clone.staged = cloneFiles(files);
    clone.remote = {
      name: "origin",
      url: entry.url,
      branches: Object.assign({}, clone.branches),
    };
    clone.remoteTracking = Object.assign({}, clone.branches);
    return clone;
  }

  function cmdClone(state, args) {
    const flags = args.filter((arg) => arg.startsWith("-"));
    if (flags.length) {
      return result(
        "clone",
        false,
        `error: unsupported option '${flags[0]}' for git clone in this simulator.`,
        false
      );
    }
    if (!args.length) {
      return result(
        "clone",
        false,
        "fatal: You must specify a repository to clone.\nUsage: git clone <repository-url> [folder-name]",
        false
      );
    }
    if (args.length > 2) {
      return result(
        "clone",
        false,
        "fatal: too many arguments.\nUsage: git clone <repository-url> [folder-name]",
        false
      );
    }
    const url = args[0];
    const folderArg = args[1] || null;
    if (
      folderArg &&
      (!/^[A-Za-z0-9._-]+$/.test(folderArg) ||
        folderArg === "." ||
        folderArg === "..")
    ) {
      return result(
        "clone",
        false,
        `fatal: '${folderArg}' is not a valid folder name.`,
        false
      );
    }
    const key = normalizeRemoteKey(url);
    const entry = REMOTE_CATALOG[key];
    if (!entry) {
      const list = Object.keys(REMOTE_CATALOG)
        .map((name) => `  ${REMOTE_CATALOG[name].url}`)
        .join("\n");
      return result(
        "clone",
        false,
        `fatal: repository '${url}' does not exist in this simulator.\nSimulated remotes you can clone:\n${list}`,
        false
      );
    }
    if (state.initialized) {
      return result(
        "clone",
        false,
        `fatal: destination path '${
          folderArg || entry.folder
        }' already exists and is not an empty directory.\nhint: Run git clone from an empty folder outside an existing repository.`,
        false
      );
    }

    const folder = folderArg || entry.folder;
    const cloned = buildCloneState(entry, state.cwd, folder);
    Object.keys(state).forEach((key) => {
      delete state[key];
    });
    Object.assign(state, cloned);

    const total = entry.commits.length;
    const count = total * 2 + 2;
    const size = 12 + total * 5;
    const output = [
      `Cloning into '${folder}'...`,
      `remote: Enumerating objects: ${count}, done.`,
      `remote: Counting objects: 100% (${count}/${count}), done.`,
      `remote: Compressing objects: 100% (${count - 1}/${count}), done.`,
      `Receiving objects: 100% (${count}/${count}), ${size}.00 KiB | ${size}.00 KiB/s, done.`,
      `Resolving deltas: 100% (${total}/${total}), done.`,
    ].join("\n");
    return result("clone", true, output, true);
  }

  function cmdHelp() {
    return result(
      "help",
      true,
      [
        "Practice terminal commands (all simulated):",
        "  git init                 create a repository in the current folder",
        "  git status               show staged, unstaged and untracked files",
        "  git add <file> | .       move changes into the Staging Area",
        '  git commit -m "message"  save staged changes as a new commit',
        "  git push                 upload local commits to origin",
        "  git pull                 download and integrate commits from origin",
        "  git clone <url> [folder] copy a simulated remote repository",
        "  git branch [name]        list branches or create a branch",
        "  git switch <name>        switch branches (git checkout works too)",
        "  git merge <name>         merge a branch into the current branch",
        "  git log [--oneline]      show commit history",
        "",
        "Type a command and press Enter. Nothing runs on your real computer.",
      ].join("\n"),
      false
    );
  }

  /* ----------------------------------------------------------------------
     Public API
     ---------------------------------------------------------------------- */
  const KNOWN_COMMANDS = [
    "init",
    "status",
    "add",
    "commit",
    "push",
    "pull",
    "clone",
    "branch",
    "switch",
    "checkout",
    "merge",
    "log",
    "help",
  ];

  function editDistance(a, b) {
    const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 0; i <= a.length; i++) dp[i][0] = i;
    for (let j = 0; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[a.length][b.length];
  }

  function suggestCommand(word) {
    const target = String(word || "").toLowerCase();
    if (!target) return "";
    let best = "";
    let bestDist = 3;
    KNOWN_COMMANDS.forEach((cmd) => {
      const d = editDistance(target, cmd);
      if (d < bestDist) {
        bestDist = d;
        best = cmd;
      }
    });
    return best;
  }

  function splitCommandSequence(rawInput) {
    const text = String(rawInput == null ? "" : rawInput);
    const segments = [];
    let current = "";
    let quote = null;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        current += ch;
        if (ch === "\\" && quote === '"' && i + 1 < text.length) {
          current += text[i + 1];
          i += 1;
        } else if (ch === quote) {
          quote = null;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
        continue;
      }
      if (ch === "&" && text[i + 1] === "&") {
        segments.push({ cmd: current.trim(), op: "&&" });
        current = "";
        i += 1;
        continue;
      }
      if (ch === ";") {
        segments.push({ cmd: current.trim(), op: ";" });
        current = "";
        continue;
      }
      current += ch;
    }

    if (current.trim()) {
      segments.push({ cmd: current.trim(), op: null });
    }
    return segments.filter((seg) => seg.cmd.length > 0);
  }

  function runSingle(state, rawInput) {
    const input = String(rawInput == null ? "" : rawInput).trim();
    if (!input) {
      return result(null, false, "", false);
    }
    const parsed = tokenize(input);
    if (parsed.error) {
      return result(null, false, parsed.error, false);
    }
    const tokens = parsed.tokens;
    if (!tokens.length) {
      return result(null, false, "", false);
    }
    if (tokens[0].toLowerCase() !== "git") {
      return result(
        null,
        false,
        'This practice terminal only understands Git commands.\nType a command that starts with "git", for example: git status\nHint: Type "git help" to see all supported commands.',
        false
      );
    }
    if (tokens.length === 1) {
      return result(
        null,
        false,
        "usage: git <command> [<args>]\nType: git help",
        false
      );
    }
    const commandWord = tokens[1].toLowerCase();
    const args = tokens.slice(2);
    switch (commandWord) {
      case "init":
        return cmdInit(state, args);
      case "status":
        return cmdStatus(state, args);
      case "add":
        return cmdAdd(state, args);
      case "commit":
        return cmdCommit(state, args);
      case "log":
        return cmdLog(state, args);
      case "branch":
        return cmdBranch(state, args);
      case "switch":
        return cmdSwitch(state, args, "switch");
      case "checkout":
        return cmdSwitch(state, args, "checkout");
      case "merge":
        return cmdMerge(state, args);
      case "push":
        return cmdPush(state, args);
      case "pull":
        return cmdPull(state, args);
      case "clone":
        return cmdClone(state, args);
      case "help":
        return cmdHelp();
      default: {
        const suggestion = suggestCommand(commandWord);
        const hint = suggestion ? `\nDid you mean 'git ${suggestion}'?` : "";
        return result(
          commandWord,
          false,
          `git: '${tokens[1]}' is not a git command. See 'git help'.${hint}\nSimulator commands: init, status, add, commit, push, pull, clone, branch, switch, merge, log.`,
          false
        );
      }
    }
  }

  function run(state, rawInput) {
    const input = String(rawInput == null ? "" : rawInput).trim();
    if (!input) {
      return result(null, false, "", false);
    }
    const segments = splitCommandSequence(input);
    if (segments.length <= 1) {
      return runSingle(state, input);
    }

    const steps = [];
    const outputs = [];
    let allOk = true;
    let anyChanged = false;
    let lastCommand = null;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const stepRes = runSingle(state, seg.cmd);
      stepRes.input = seg.cmd;
      steps.push(stepRes);
      lastCommand = stepRes.command || lastCommand;
      if (stepRes.changed) {
        anyChanged = true;
      }
      outputs.push(`$ ${seg.cmd}` + (stepRes.output ? `\n${stepRes.output}` : ""));
      if (!stepRes.ok) {
        allOk = false;
        if (seg.op === "&&" && i < segments.length - 1) {
          outputs.push("Stopped because the previous command failed (&&).");
          break;
        }
      }
    }

    return {
      command: lastCommand,
      ok: allOk,
      output: outputs.join("\n"),
      changed: anyChanged,
      steps,
    };
  }

  window.GitSimulator = Object.freeze({
    createState,
    cloneState,
    run,
    splitCommandSequence,
    makeCommit,
    headRef,
    statusEntries,
    trackingInfo,
    short,
    reachable,
    remotes: REMOTE_CATALOG,
  });
})();
