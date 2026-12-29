/* ==========================================================================
   OpenSource Buddy - Git Learning Guide practice platform
   Adds lesson notes, a simulated terminal with 30 exercises across three
   levels, progress saved in localStorage and a command summary.
   Everything here is browser-only. No real shell or Git installation is used.
   ========================================================================== */
(function () {
  "use strict";

  const Sim = window.GitSimulator;
  if (!Sim) {
    return;
  }

  const STORAGE_KEY = "osb-git-guide-progress-v1";
  const LEVEL_ORDER = ["beginner", "practice", "challenge"];

  const LEVELS = {
    beginner: {
      label: "Beginner",
      note: "Beginner: every step is guided. Each exercise has three hints, and the last hint shows the exact command.",
    },
    practice: {
      label: "Intermediate",
      note: "Intermediate: short tasks with fewer hints. You get two nudges — try to recall the command yourself.",
    },
    challenge: {
      label: "Advanced",
      note: "Advanced: independent multi-command sequences with one strategy hint. Chain commands with && or run them step by step.",
    },
  };

  const STAGES = [
    { id: 1, title: "Stage 1: Git fundamentals", lessons: ["init", "status", "log"] },
    { id: 2, title: "Stage 2: Basic Git commands", lessons: ["add", "commit"] },
    { id: 3, title: "Stage 3: Branching and merging", lessons: ["branch", "merge"] },
    { id: 4, title: "Stage 4: GitHub collaboration", lessons: ["clone", "pull", "push"] },
    { id: 5, title: "Stage 5: Open-source workflow", capstone: true },
  ];

  const COMMANDS = [
    { id: "init", command: "git init", label: "Start a repository" },
    { id: "status", command: "git status", label: "Check changes" },
    { id: "add", command: "git add", label: "Stage a change" },
    { id: "commit", command: "git commit", label: "Save a snapshot" },
    { id: "push", command: "git push", label: "Upload commits" },
    { id: "pull", command: "git pull", label: "Download and integrate" },
    { id: "clone", command: "git clone", label: "Copy a repository" },
    { id: "branch", command: "git branch", label: "Create a branch" },
    { id: "merge", command: "git merge", label: "Combine work" },
    { id: "log", command: "git log", label: "View history" },
  ];
  const COMMAND_IDS = new Set(COMMANDS.map((item) => item.id));

  const LESSON_NOTES = {
    init: {
      why: "Git cannot track or save changes until it knows which folder is the project. Initializing creates the hidden .git database that stores the project's history.",
      when: "Use git init once when you start a brand-new project and want Git to begin tracking it. Do not run it again for every change.",
      expected: "Initialized empty Git repository in /home/learner/projects/my-project/.git/",
      task: "Initialize Git inside the my-project folder.",
    },
    status: {
      why: "You need a quick, reliable way to see what changed before choosing what to stage or commit. Without it, it is easy to commit the wrong files or forget an untracked file.",
      when: "Run git status often: after editing files, after git add, before git commit, and before switching branches or pushing.",
      expected:
        "On branch main\nChanges to be committed:\n\tmodified:   README.md\nChanges not staged for commit:\n\tmodified:   styles.css\nUntracked files:\n\tapp.js",
      task: "Run git status and find the staged, unstaged and untracked files.",
    },
    add: {
      why: "A commit should contain only the changes that belong together. Staging lets you choose which changes go into the next snapshot.",
      when: "Use git add after editing files and before git commit — for one file (git add index.html) or everything at once (git add .).",
      expected:
        "git add prints nothing when it succeeds. Then git status lists the file under Changes to be committed.",
      task: "Stage index.html so it is ready for the next commit.",
    },
    commit: {
      why: "A commit is a saved snapshot of your staged work with a message explaining why it changed. It is the point you can return to later.",
      when: "Use git commit after staging a related set of changes, with a short message that describes what changed and why.",
      expected:
        "[main 3f2a1b9] first commit\n 1 file changed, 3 insertions(+)\n create mode 100644 index.html",
      task: 'Commit the staged file with the message "first commit".',
    },
    push: {
      why: "Commits only live on your computer until you push them. Pushing shares your saved work with teammates and backs it up on the remote.",
      when: "Use git push after making one or more commits when you want origin (for example GitHub) to receive them. Pull first if the remote has newer work.",
      expected:
        "To https://github.com/learner/portfolio.git\n   a1b2c3d..d4e5f6a  main -> main",
      task: "Push your new local commit to origin.",
    },
    pull: {
      why: "Teammates may push new commits while you work. Pulling downloads those commits and integrates them into the branch you are on.",
      when: "Use git pull before starting work and before pushing, so your local branch includes the latest remote changes.",
      expected:
        "Updating a1b2c3d..d4e5f6a\nFast-forward\n faq.html | 5 +++++\n 1 file changed, 5 insertions(+)",
      task: "Pull the teammate's new commit from origin into main.",
    },
    clone: {
      why: "You need a local copy of an existing project before you can work on it. Cloning downloads the full history and sets up the origin connection once.",
      when: "Use git clone the first time you work on a remote project. After that, use git pull to get new changes instead of cloning again.",
      expected:
        "Cloning into 'Hello-World'...\nremote: Enumerating objects: 6, done.\nReceiving objects: 100% (6/6), 22.00 KiB | 22.00 KiB/s, done.",
      task: "Clone https://github.com/octocat/Hello-World.git into a new folder.",
    },
    branch: {
      why: "Branches let you try new work without changing the stable version on main. Each branch is its own movable pointer to a commit.",
      when: "Use git branch feature to create a branch at the current commit. Add git switch feature (or use git switch -c feature) when you want to start working on it.",
      expected: "* main\n  feature",
      task: "Create a branch called feature without leaving main.",
    },
    merge: {
      why: "Work done on a branch needs to come back into the main line. Merging combines another branch's commits into the branch you are on.",
      when: "Use git merge feature while you are on main (or another receiving branch) after the feature work is committed.",
      expected:
        "Updating a1b2c3d..d4e5f6a\nFast-forward\n index.html | 4 ++++\n 1 file changed, 4 insertions(+)",
      task: "Merge the feature branch into main.",
    },
    log: {
      why: "History helps you see what changed, when and why. The log follows each commit back to its parent so you can review the project's story.",
      when: "Use git log when you want to review saved commits. Add --oneline for one compact line per commit, or --oneline --graph for a simple branch view.",
      expected:
        "3f2a1b9 first commit\n2b3c4d5 Add homepage\n1a2b3c4 Initial commit",
      task: "Show the commit history on main.",
    },
  };

  const FILES = {
    indexOld:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>My Portfolio</h1>\n  </body>\n</html>\n',
    indexNew:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>My Portfolio</h1>\n    <p>Welcome to my site.</p>\n  </body>\n</html>\n',
    readmeOld: "# My Project\n\nA small site for learning Git.\n",
    readmeNew: "# My Project\n\nA small site for learning Git, step by step.\n",
    readmeSearch: "# My Portfolio\n\nIncludes a search page.\n",
    styleOld: "body {\n  font-family: sans-serif;\n}\n",
    styleNew: "body {\n  font-family: sans-serif;\n  color: #11271c;\n}\n",
    appJs: 'console.log("Hello from app.js");\n',
    appJsNew: 'console.log("Hello from the updated app.js");\n',
    notes: "Remember to add a contact page.\n",
    todo: "- buy milk\n- practise git\n",
    aboutOld:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>About</h1>\n  </body>\n</html>\n',
    aboutNew:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>About</h1>\n    <p>This site is built while learning Git.</p>\n  </body>\n</html>\n',
    about:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>About</h1>\n  </body>\n</html>\n',
    contact:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>Contact</h1>\n  </body>\n</html>\n',
    pricing:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>Pricing</h1>\n  </body>\n</html>\n',
    feature:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>New feature</h1>\n  </body>\n</html>\n',
    search:
      '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>Search</h1>\n  </body>\n</html>\n',
    faq: '<!DOCTYPE html>\n<html lang="en">\n  <body>\n    <h1>FAQ</h1>\n    <p>Answers to common questions.</p>\n  </body>\n</html>\n',
    changelog: "# Changelog\n\n## v0.2\n- Added a changelog\n",
    localNotes: "Local notes that are not pushed yet.\n",
  };

  /* ----------------------------------------------------------------------
     Scenario helpers (build starting states with the simulator itself)
     ---------------------------------------------------------------------- */
  function blank(cwd, working) {
    return Sim.createState({ cwd, working: working || {} });
  }

  function initFolder(cwd, working) {
    const state = blank(cwd, working);
    Sim.run(state, "git init");
    return state;
  }

  function stageAndCommit(state, message) {
    Sim.run(state, "git add .");
    return Sim.run(state, 'git commit -m "' + message + '"');
  }

  function repoOneCommit(cwd, files, message) {
    const state = initFolder(cwd, files);
    stageAndCommit(state, message || "Initial commit");
    return state;
  }

  function withOrigin(state, options) {
    const opts = options || {};
    const branches = Object.assign({}, opts.branches || state.branches);
    const tracking = Object.assign({}, opts.tracking || branches);
    state.remote = {
      name: "origin",
      url: opts.url || "https://github.com/learner/practice-repo.git",
      branches: Object.assign({}, branches),
    };
    state.remoteTracking = tracking;
    return state;
  }

  function addRemoteCommit(state, branch, message, files) {
    const old = state.remote.branches[branch];
    const commit = Sim.makeCommit(state, {
      message,
      files,
      parents: old ? [old] : [],
      branch: null,
    });
    state.remote.branches[branch] = commit.hash;
    return commit;
  }

  function isClean(state) {
    return Sim.statusEntries(state).length === 0;
  }

  function headOf(state) {
    return Sim.headRef(state);
  }

  function entriesByName(state) {
    const map = {};
    Sim.statusEntries(state).forEach((entry) => {
      map[entry.name] = entry;
    });
    return map;
  }

  /* ----------------------------------------------------------------------
     Exercises: 3 levels x 10 lessons. Every goal checks real simulator state
     (and, for read-only commands, the output of the command that was run).
     ---------------------------------------------------------------------- */
  const EXERCISES = [
    /* ============================ BEGINNER ============================ */
    {
      id: "beginner:init",
      level: "beginner",
      lessonId: "init",
      command: "git init",
      title: "Initialize a repository",
      task: "Turn this ordinary folder into a Git repository.",
      startingState: "my-project contains index.html. Git is not initialized.",
      expected:
        "Git reports an empty repository on branch main, and index.html becomes an untracked file.",
      hints: [
        "Type git init and press Enter.",
        "You do not need a folder name because you are already inside my-project.",
        "Command: git init",
      ],
      setup: function () {
        return blank("~/projects/my-project", { "index.html": FILES.indexOld });
      },
      check: function (state) {
        if (!state.initialized) {
          return {
            ok: false,
            message:
              "Not yet — this folder is still an ordinary folder. Run git init to create the repository.",
          };
        }
        if (state.currentBranch !== "main") {
          return {
            ok: false,
            message: "The repository should start on branch main.",
          };
        }
        if (state.working["index.html"] !== FILES.indexOld) {
          return {
            ok: false,
            message:
              "Initializing should keep index.html in the folder as an untracked file.",
          };
        }
        return {
          ok: true,
          message:
            "Git created the hidden .git folder, switched to branch main, and index.html is now untracked.",
        };
      },
    },
    {
      id: "beginner:status",
      level: "beginner",
      lessonId: "status",
      command: "git status",
      title: "Read a status report",
      task: "Check what Git currently sees without changing anything. Run the status command once.",
      startingState:
        "app.js is staged, README.md has unstaged edits, and notes.txt is untracked.",
      expected:
        "A report on branch main: app.js under changes to be committed, README.md under changes not staged, notes.txt under untracked files.",
      hints: [
        "Use the command that reports the current state of the project.",
        "You do not need any options: type git status.",
        "Command: git status",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        state.working["app.js"] = FILES.appJs;
        Sim.run(state, "git add app.js");
        state.working["README.md"] = FILES.readmeNew;
        state.working["notes.txt"] = FILES.notes;
        return state;
      },
      check: function (state, ctx) {
        const statusRuns = ctx.runs.filter(
          (run) => run.ok && run.command === "status"
        );
        if (!statusRuns.length) {
          return {
            ok: false,
            message:
              "Not yet — run the read-only command that reports staged, unstaged and untracked files: git status.",
          };
        }
        const last = statusRuns[statusRuns.length - 1].output;
        const complete =
          /Changes to be committed:[\s\S]*new file:\s+app\.js/.test(last) &&
          /Changes not staged for commit:[\s\S]*modified:\s+README\.md/.test(
            last
          ) &&
          /Untracked files:[\s\S]*notes\.txt/.test(last);
        if (!complete) {
          return {
            ok: false,
            message:
              "A status report was printed, but it should list app.js as staged, README.md as modified, and notes.txt as untracked. Reset and run git status on the starting state.",
          };
        }
        return {
          ok: true,
          message:
            "git status listed app.js as staged, README.md as modified (unstaged) and notes.txt as untracked — without changing the repository.",
        };
      },
    },
    {
      id: "beginner:add",
      level: "beginner",
      lessonId: "add",
      command: "git add",
      title: "Stage one modified file",
      task: "Stage the modified index.html so it moves to the Staging Area. Leave styles.css untracked.",
      startingState:
        "index.html has unstaged edits and styles.css is a new untracked file.",
      expected:
        "index.html is staged as modified; styles.css stays untracked and the latest commit is unchanged.",
      hints: [
        "Use git add followed by the file name.",
        "Type git add index.html — do not use git add . because that would also stage styles.css.",
        "Command: git add index.html",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        state.working["index.html"] = FILES.indexNew;
        state.working["styles.css"] = FILES.styleOld;
        return state;
      },
      check: function (state, ctx) {
        const headUnchanged = state.branches.main === ctx.start.branches.main;
        const stagedIndex = state.staged["index.html"] === FILES.indexNew;
        const stylesUntracked =
          !Object.prototype.hasOwnProperty.call(state.staged, "styles.css") &&
          state.working["styles.css"] === FILES.styleOld;
        if (!headUnchanged) {
          return {
            ok: false,
            message:
              "This task only asks you to stage index.html, not commit it. Reset the exercise and try again.",
          };
        }
        if (stagedIndex && stylesUntracked) {
          return {
            ok: true,
            message:
              "index.html is staged and waiting for the next commit, while styles.css is still untracked.",
          };
        }
        if (stagedIndex && !stylesUntracked) {
          return {
            ok: false,
            message:
              "You staged index.html, but styles.css was staged too. Reset the exercise and stage only index.html.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — the new version of index.html is not in the Staging Area. Stage just that file by name: git add index.html.",
        };
      },
    },
    {
      id: "beginner:commit",
      level: "beginner",
      lessonId: "commit",
      command: "git commit",
      title: "Make your first commit",
      task: 'Save the staged index.html as a new commit with the message "first commit".',
      startingState:
        "A new repository with no commits yet. index.html is staged and README.md is untracked.",
      expected:
        "A root commit with the message first commit contains only index.html; README.md stays untracked.",
      hints: [
        "Use git commit with the -m flag and put the message in quotes.",
        'The exact command has double quotes: git commit -m "first commit".',
        'Command: git commit -m "first commit"',
      ],
      setup: function () {
        const state = initFolder("~/projects/my-project", {
          "index.html": FILES.indexOld,
          "README.md": FILES.readmeOld,
        });
        Sim.run(state, "git add index.html");
        return state;
      },
      check: function (state) {
        const head = headOf(state);
        if (!head) {
          return {
            ok: false,
            message:
              'No commit yet. The staged file is ready — save it with git commit -m "first commit".',
          };
        }
        const commit = state.objects[head];
        if (commit.message !== "first commit") {
          return {
            ok: false,
            message:
              'A commit was created, but its message was "' +
              commit.message +
              '" instead of "first commit". Reset the exercise and try again with the exact message.',
          };
        }
        const files = commit.files;
        const filesOk =
          Object.keys(files).length === 1 &&
          files["index.html"] === FILES.indexOld;
        if (!filesOk) {
          return {
            ok: false,
            message:
              "The commit should contain only the staged index.html, not README.md.",
          };
        }
        if (Object.prototype.hasOwnProperty.call(state.staged, "README.md")) {
          return {
            ok: false,
            message:
              "README.md should stay untracked outside the commit. Reset and commit only the staged index.html.",
          };
        }
        return {
          ok: true,
          message:
            'Commit "' +
            commit.message +
            '" saved index.html on main. README.md stays untracked until you stage and commit it.',
        };
      },
    },
    {
      id: "beginner:push",
      level: "beginner",
      lessonId: "push",
      command: "git push",
      title: "Push a new commit",
      task: "Upload your new local commit to origin so local main and origin/main match.",
      startingState:
        "Local main has one commit that origin/main does not have yet. origin is connected.",
      expected:
        "origin/main points at the same latest commit as local main, and the push output shows main -> main.",
      hints: [
        "Use the command that sends commits to the remote.",
        "Type git push (or git push origin main).",
        "Command: git push",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        withOrigin(state, {
          url: "https://github.com/learner/portfolio.git",
        });
        state.working["contact.html"] = FILES.contact;
        stageAndCommit(state, "Add contact page");
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        if (head && state.remote && state.remote.branches.main === head) {
          return {
            ok: true,
            message:
              "git push uploaded the new commit to origin/main, so local main and origin/main both point to " +
              Sim.short(head) +
              ".",
          };
        }
        if (
          state.remote &&
          state.remote.branches.main === ctx.start.remote.branches.main
        ) {
          return {
            ok: false,
            message:
              "Not yet — the new commit exists only on your computer. Send commits to origin with git push.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — local main and origin/main are not in sync. Upload your commit with git push.",
        };
      },
    },
    {
      id: "beginner:pull",
      level: "beginner",
      lessonId: "pull",
      command: "git pull",
      title: "Pull a teammate's commit",
      task: "Download and integrate the teammate's new commit from origin into your local main.",
      startingState:
        "Local main is missing one commit called Update FAQ that exists on origin/main.",
      expected:
        "Local main moves forward to include Update FAQ, faq.html appears in the Working Directory, and local main matches origin/main.",
      hints: [
        "Use the command that downloads and merges remote commits.",
        "Type git pull (or git pull origin main).",
        "Command: git pull",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        withOrigin(state, {
          url: "https://github.com/learner/portfolio.git",
        });
        addRemoteCommit(state, "main", "Update FAQ", {
          "index.html": FILES.indexOld,
          "README.md": FILES.readmeOld,
          "faq.html": FILES.faq,
        });
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        const remoteHead = state.remote.branches.main;
        if (head === remoteHead && head !== ctx.start.branches.main) {
          if (
            !Object.prototype.hasOwnProperty.call(state.working, "faq.html")
          ) {
            return {
              ok: false,
              message:
                "The commit was integrated, but faq.html is missing from the Working Directory.",
            };
          }
          return {
            ok: true,
            message:
              "git pull downloaded the teammate's commit and fast-forwarded main. faq.html is now in your Working Directory and local main matches origin/main.",
          };
        }
        if (head === ctx.start.branches.main) {
          if (
            ctx.runs.some((run) => run.command === "push" && !run.ok)
          ) {
            return {
              ok: false,
              message:
                "That push was rejected because origin/main has a commit you do not have. Download and integrate it with git pull instead.",
            };
          }
          return {
            ok: false,
            message:
              "Not yet — your local main is still behind origin/main. Bring the new commit in with git pull.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — local main should include the teammate's Update FAQ commit. Try git pull.",
        };
      },
    },
    {
      id: "beginner:clone",
      level: "beginner",
      lessonId: "clone",
      command: "git clone",
      title: "Clone a repository",
      task: "Clone the repository at https://github.com/octocat/Hello-World.git into a new folder.",
      startingState:
        "An empty projects folder with no repository. The Hello-World repository exists only on the simulated remote.",
      expected:
        "A new Hello-World folder with the full history on main, origin connected, and README.md plus index.html in the Working Directory.",
      hints: [
        "Use git clone followed by the repository URL.",
        "The URL is https://github.com/octocat/Hello-World.git — no folder name is needed.",
        "Command: git clone https://github.com/octocat/Hello-World.git",
      ],
      setup: function () {
        return blank("~/projects", {});
      },
      check: function (state) {
        if (!state.initialized || !state.remote) {
          return {
            ok: false,
            message:
              "No repository yet. Copy the remote repository into a new folder with git clone <url>.",
          };
        }
        const urlOk = /hello-world/i.test(state.remote.url);
        const commits = Sim.reachable(state, headOf(state));
        if (
          urlOk &&
          commits.size >= 2 &&
          Object.prototype.hasOwnProperty.call(state.working, "index.html") &&
          Object.prototype.hasOwnProperty.call(state.working, "README.md")
        ) {
          return {
            ok: true,
            message:
              "git clone created " +
              state.cwd.split("/").pop() +
              "/ with the full history, origin connected, and the latest files checked out on main.",
          };
        }
        if (!urlOk) {
          return {
            ok: false,
            message:
              "That cloned a different repository. This task asks for https://github.com/octocat/Hello-World.git. Reset and try again.",
          };
        }
        return {
          ok: false,
          message:
            "The clone is missing part of the history or files. Reset and run git clone https://github.com/octocat/Hello-World.git.",
        };
      },
    },
    {
      id: "beginner:branch",
      level: "beginner",
      lessonId: "branch",
      command: "git branch",
      title: "Create a branch without switching",
      task: "Create a new branch called feature without switching to it.",
      startingState:
        "main has two commits and a clean working tree. Only main exists.",
      expected:
        "Branches main and feature both point at the latest commit, and you are still on main (HEAD stays on main).",
      hints: [
        "Use git branch followed by the new branch name.",
        "Type git branch feature.",
        "Command: git branch feature",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexNew;
        stageAndCommit(state, "Add homepage");
        return state;
      },
      check: function (state) {
        const mainHead = state.branches.main;
        if (!Object.prototype.hasOwnProperty.call(state.branches, "feature")) {
          return {
            ok: false,
            message:
              "No branch named feature exists yet. Create it with git branch feature.",
          };
        }
        if (state.branches.feature !== mainHead) {
          return {
            ok: false,
            message:
              "feature exists, but it should point at the latest main commit. Reset and try again.",
          };
        }
        if (state.currentBranch !== "main") {
          return {
            ok: false,
            message:
              "feature was created, but you are now on feature. This task asks you to stay on main — reset and use git branch feature.",
          };
        }
        return {
          ok: true,
          message:
            "main and feature both point at " +
            Sim.short(mainHead) +
            ", and you are still on main.",
        };
      },
    },
    {
      id: "beginner:merge",
      level: "beginner",
      lessonId: "merge",
      command: "git merge",
      title: "Merge a feature branch",
      task: "Merge the feature branch into your current branch (main).",
      startingState:
        "You are on main. feature has one extra commit that adds feature.html; main has not moved since the branch was created.",
      expected:
        "main includes the Add feature page commit, feature.html is in the Working Directory, and you are still on main.",
      hints: [
        "You are already on main, so use git merge with the branch name.",
        "Type git merge feature.",
        "Command: git merge feature",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        Sim.run(state, "git switch -c feature");
        state.working["feature.html"] = FILES.feature;
        stageAndCommit(state, "Add feature page");
        Sim.run(state, "git switch main");
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        const featureHead = state.branches.feature;
        if (state.currentBranch !== "main") {
          return {
            ok: false,
            message:
              "You are on feature. Switch back to main (git switch main), then merge feature into main.",
          };
        }
        if (
          head === featureHead &&
          state.objects[head].message === "Add feature page" &&
          Object.prototype.hasOwnProperty.call(state.working, "feature.html")
        ) {
          return {
            ok: true,
            message:
              "main fast-forwarded to include the feature commit, and feature.html is now in your Working Directory on main.",
          };
        }
        if (head !== ctx.start.branches.main) {
          return {
            ok: false,
            message:
              "main moved, but it does not include the feature commit yet. Check git merge feature.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — main is still missing the feature work. You are on main, so run git merge feature.",
        };
      },
    },
    {
      id: "beginner:log",
      level: "beginner",
      lessonId: "log",
      command: "git log",
      title: "View commit history",
      task: "Show the commit history on your current branch.",
      startingState:
        "main has three commits: Initial commit, Add homepage and Update README. The working tree is clean.",
      expected:
        "The history lists all three commits with Update README first and Initial commit last; nothing in the repository changes.",
      hints: [
        "Use the command that prints commit history.",
        "Type git log (the shorter git log --oneline works too).",
        "Command: git log",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        state.working["README.md"] = FILES.readmeNew;
        stageAndCommit(state, "Update README");
        return state;
      },
      check: function (state, ctx) {
        const logRuns = ctx.runs.filter(
          (run) => run.ok && run.command === "log"
        );
        if (!logRuns.length) {
          return {
            ok: false,
            message:
              "Not yet — nothing has printed the history. Use git log (git log --oneline also works).",
          };
        }
        const out = logRuns[logRuns.length - 1].output;
        const first = out.indexOf("Update README");
        const second = out.indexOf("Add homepage");
        const third = out.indexOf("Initial commit");
        if (first >= 0 && second > first && third > second) {
          return {
            ok: true,
            message:
              "git log printed all three commits newest first: Update README, Add homepage, Initial commit. History is read-only.",
          };
        }
        return {
          ok: false,
          message:
            "The log output does not show the full history newest first. Make sure you are on main and run git log.",
        };
      },
    },

    /* ============================ PRACTICE ============================ */
    {
      id: "practice:init",
      level: "practice",
      lessonId: "init",
      command: "git init",
      title: "Start tracking an existing folder",
      task: "Start tracking this existing folder with Git.",
      startingState:
        "recipe-box already has index.html, style.css and app.js. Git is not initialized.",
      expected:
        "recipe-box becomes a Git repository on main and all three files stay in place, untracked and ready to stage.",
      hints: [
        "One short command turns the current folder into a repository.",
        "Command: git init",
      ],
      setup: function () {
        return blank("~/projects/recipe-box", {
          "index.html": FILES.indexOld,
          "style.css": FILES.styleOld,
          "app.js": FILES.appJs,
        });
      },
      check: function (state) {
        if (!state.initialized) {
          return {
            ok: false,
            message:
              "Not yet — this folder is not a Git repository. One command starts tracking it: git init.",
          };
        }
        const names = Object.keys(state.working).sort();
        if (
          names.join(",") !== "app.js,index.html,style.css" ||
          state.working["index.html"] !== FILES.indexOld ||
          state.working["style.css"] !== FILES.styleOld ||
          state.working["app.js"] !== FILES.appJs
        ) {
          return {
            ok: false,
            message:
              "Initializing should keep all three existing files untouched. Reset and try again.",
          };
        }
        if (Object.keys(state.staged).length > 0) {
          return {
            ok: false,
            message:
              "The repository is initialized, but this task only asks you to start tracking — no staging or commits are needed. Reset and just run git init.",
          };
        }
        return {
          ok: true,
          message:
            "recipe-box is now a Git repository on main, and all three existing files are ready to be tracked.",
        };
      },
    },
    {
      id: "practice:status",
      level: "practice",
      lessonId: "status",
      command: "git status",
      title: "Find every kind of change",
      task: "Find out which change is staged, which change is unstaged, and which file is untracked.",
      startingState:
        "README.md has staged edits, styles.css has newer unstaged edits, and app.js is untracked.",
      expected:
        "README.md under changes to be committed, styles.css under changes not staged, and app.js under untracked files.",
      hints: [
        "Use the read-only command that reports the project state.",
        "Command: git status",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          {
            "index.html": FILES.indexOld,
            "styles.css": FILES.styleOld,
            "README.md": FILES.readmeOld,
          },
          "Add homepage"
        );
        state.working["README.md"] = FILES.readmeNew;
        Sim.run(state, "git add README.md");
        state.working["styles.css"] = FILES.styleNew;
        state.working["app.js"] = FILES.appJs;
        return state;
      },
      check: function (state, ctx) {
        const statusRuns = ctx.runs.filter(
          (run) => run.ok && run.command === "status"
        );
        if (!statusRuns.length) {
          return {
            ok: false,
            message:
              "Not yet — use the read-only command that reports what Git sees: git status.",
          };
        }
        const out = statusRuns[statusRuns.length - 1].output;
        const allOk =
          /Changes to be committed:[\s\S]*modified:\s+README\.md/.test(out) &&
          /Changes not staged for commit:[\s\S]*modified:\s+styles\.css/.test(
            out
          ) &&
          /Untracked files:[\s\S]*app\.js/.test(out);
        if (!allOk) {
          return {
            ok: false,
            message:
              "The report is missing one of the three groups. Reset and run git status again without changing any files.",
          };
        }
        return {
          ok: true,
          message:
            "README.md is staged, styles.css is modified but unstaged, and app.js is untracked. git status itself changed nothing.",
        };
      },
    },
    {
      id: "practice:add",
      level: "practice",
      lessonId: "add",
      command: "git add",
      title: "Stage everything at once",
      task: "Stage every change in this folder at once — including the new app.js.",
      startingState:
        "index.html and README.md have unstaged edits, and app.js is a new untracked file.",
      expected:
        "All three files are staged: index.html and README.md as modified, app.js as a new file. Nothing unstaged or untracked is left.",
      hints: [
        "The dot (.) means everything in the current folder.",
        "Command: git add .",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          {
            "index.html": FILES.indexOld,
            "README.md": FILES.readmeOld,
            "styles.css": FILES.styleOld,
          },
          "Add homepage"
        );
        state.working["index.html"] = FILES.indexNew;
        state.working["README.md"] = FILES.readmeNew;
        state.working["app.js"] = FILES.appJs;
        return state;
      },
      check: function (state, ctx) {
        if (state.branches.main !== ctx.start.branches.main) {
          return {
            ok: false,
            message:
              "You committed the changes; this task only asks you to stage them. Reset the exercise and try again.",
          };
        }
        const entries = Sim.statusEntries(state);
        const working = state.working;
        const staged = state.staged;
        const allStaged =
          Object.keys(working).every((name) => staged[name] === working[name]) &&
          Object.keys(staged).length === Object.keys(working).length &&
          staged["app.js"] === FILES.appJs;
        if (allStaged && entries.every((entry) => entry.y === " ")) {
          return {
            ok: true,
            message:
              "git add . staged the new app.js and both modified files, leaving nothing unstaged or untracked.",
          };
        }
        if (Object.prototype.hasOwnProperty.call(staged, "app.js")) {
          return {
            ok: false,
            message:
              "app.js is staged, but some modified files are not staged yet. Stage everything at once with git add .",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — app.js is still untracked and your edits are not staged. Use git add . to stage every change at once.",
        };
      },
    },
    {
      id: "practice:commit",
      level: "practice",
      lessonId: "commit",
      command: "git commit",
      title: "Commit staged files with a message",
      task: 'Save the staged files in one commit with the message "Build homepage layout".',
      startingState:
        "A new repository with no commits yet. index.html and styles.css are staged.",
      expected:
        'A root commit with the exact message "Build homepage layout" contains both files, and the working tree is clean.',
      hints: [
        "Use -m and wrap the message in double quotes.",
        'Command: git commit -m "Build homepage layout"',
      ],
      setup: function () {
        const state = initFolder("~/projects/portfolio", {
          "index.html": FILES.indexNew,
          "styles.css": FILES.styleOld,
        });
        Sim.run(state, "git add .");
        return state;
      },
      check: function (state) {
        const head = headOf(state);
        if (!head) {
          return {
            ok: false,
            message:
              'Not yet — the files are staged but no commit was created. Use git commit -m "Build homepage layout".',
          };
        }
        const commit = state.objects[head];
        if (commit.message !== "Build homepage layout") {
          return {
            ok: false,
            message:
              'The commit message was "' +
              commit.message +
              '" — this task needs exactly "Build homepage layout". Reset and try again.',
          };
        }
        const filesOk =
          Object.keys(commit.files).length === 2 &&
          commit.files["index.html"] === FILES.indexNew &&
          commit.files["styles.css"] === FILES.styleOld &&
          commit.parents.length === 0;
        if (filesOk && isClean(state)) {
          return {
            ok: true,
            message:
              "A root commit with both staged files and the exact message is saved, and the working tree is clean.",
          };
        }
        return {
          ok: false,
          message:
            "The commit exists, but check that both staged files are included and nothing remains uncommitted. Reset and try again.",
        };
      },
    },
    {
      id: "practice:push",
      level: "practice",
      lessonId: "push",
      command: "git push",
      title: "Publish two commits",
      task: "Publish both of your local commits to origin/main.",
      startingState:
        "origin/main is at Add homepage. Local main has two extra commits: Add contact page and Fix footer link.",
      expected:
        "origin/main matches local main at Fix footer link, and git status reports that the branch is up to date with origin/main.",
      hints: [
        "One push uploads every commit the remote does not have yet.",
        "Command: git push",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld },
          "Add homepage"
        );
        withOrigin(state, {
          url: "https://github.com/learner/portfolio.git",
        });
        state.working["contact.html"] = FILES.contact;
        stageAndCommit(state, "Add contact page");
        state.working["index.html"] = FILES.indexNew;
        stageAndCommit(state, "Fix footer link");
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        if (
          state.remote.branches.main === head &&
          head &&
          state.objects[head].message === "Fix footer link" &&
          state.remoteTracking.main === head
        ) {
          return {
            ok: true,
            message:
              "git push uploaded both commits; origin/main now points to " +
              Sim.short(head) +
              " and your branch is up to date.",
          };
        }
        if (
          state.remote.branches.main === ctx.start.remote.branches.main
        ) {
          return {
            ok: false,
            message:
              "Not yet — origin/main still only has Add homepage. Upload your two new commits with git push.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — local main and origin/main should point at the same latest commit. Use git push.",
        };
      },
    },
    {
      id: "practice:pull",
      level: "practice",
      lessonId: "pull",
      command: "git pull",
      title: "Bring in two remote commits",
      task: "Bring the two new commits from origin/main into your local main branch.",
      startingState:
        "origin/main has two commits you do not have: Add about page and Update README. Local main is at Add homepage.",
      expected:
        "main fast-forwards to Update README, about.html is in the Working Directory, and local main equals origin/main.",
      hints: [
        "One command downloads and merges the remote commits.",
        "Command: git pull",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        withOrigin(state, {
          url: "https://github.com/learner/portfolio.git",
        });
        addRemoteCommit(state, "main", "Add about page", {
          "index.html": FILES.indexOld,
          "README.md": FILES.readmeOld,
          "about.html": FILES.about,
        });
        addRemoteCommit(state, "main", "Update README", {
          "index.html": FILES.indexOld,
          "README.md": FILES.readmeNew,
          "about.html": FILES.about,
        });
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        const remoteHead = state.remote.branches.main;
        if (head === remoteHead && head !== ctx.start.branches.main) {
          if (!Object.prototype.hasOwnProperty.call(state.working, "about.html")) {
            return {
              ok: false,
              message:
                "Local main moved, but the new files should also be checked out in the Working Directory.",
            };
          }
          if (!isClean(state)) {
            return {
              ok: false,
              message:
                "The pull should leave the working tree clean after a fast-forward. Reset and run just git pull.",
            };
          }
          return {
            ok: true,
            message:
              'git pull fast-forwarded main across both new commits to "' +
              state.objects[head].message +
              '" and updated about.html and README.md in your working folder.',
          };
        }
        if (head === ctx.start.branches.main) {
          if (ctx.runs.some((run) => run.command === "push" && !run.ok)) {
            return {
              ok: false,
              message:
                "That push was rejected: origin/main has commits you do not have. Download and integrate them with git pull.",
            };
          }
          return {
            ok: false,
            message:
              "Not yet — your local main is still two commits behind origin/main. Bring them in with git pull.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — local main should match origin/main at Update README. Try git pull.",
        };
      },
    },
    {
      id: "practice:clone",
      level: "practice",
      lessonId: "clone",
      command: "git clone",
      title: "Clone into a named folder",
      task: "Clone the demo-portfolio repository from https://github.com/opensource-buddy/demo-portfolio.git into a folder named portfolio.",
      startingState:
        "An empty projects folder with no repository. demo-portfolio exists only on the simulated remote.",
      expected:
        "A new folder called portfolio with origin pointing at demo-portfolio, main containing the full history, and index.html, about.html and README.md in the Working Directory.",
      hints: [
        "Add the folder name after the URL: git clone <url> <folder>.",
        "Command: git clone https://github.com/opensource-buddy/demo-portfolio.git portfolio",
      ],
      setup: function () {
        return blank("~/projects", {});
      },
      check: function (state) {
        if (!state.initialized || !state.remote) {
          return {
            ok: false,
            message:
              "No clone yet. Run git clone https://github.com/opensource-buddy/demo-portfolio.git portfolio.",
          };
        }
        const urlOk = /opensource-buddy\/demo-portfolio/i.test(
          state.remote.url
        );
        const folderOk = state.cwd.endsWith("/portfolio");
        const commits = Sim.reachable(state, headOf(state));
        const filesOk =
          Object.prototype.hasOwnProperty.call(state.working, "index.html") &&
          Object.prototype.hasOwnProperty.call(state.working, "about.html") &&
          Object.prototype.hasOwnProperty.call(state.working, "README.md");
        if (urlOk && folderOk && commits.size >= 4 && filesOk) {
          return {
            ok: true,
            message:
              "git clone created portfolio/ from demo-portfolio, connected origin and checked out all " +
              commits.size +
              " commits on main.",
          };
        }
        if (urlOk && !folderOk) {
          return {
            ok: false,
            message:
              "The repository was cloned, but into '" +
              state.cwd.split("/").pop() +
              "' instead of 'portfolio'. Reset and add portfolio at the end of the clone command.",
          };
        }
        if (!urlOk) {
          return {
            ok: false,
            message:
              "That is not the requested repository. Clone https://github.com/opensource-buddy/demo-portfolio.git.",
          };
        }
        return {
          ok: false,
          message:
            "The clone is incomplete — reset and use git clone https://github.com/opensource-buddy/demo-portfolio.git portfolio.",
        };
      },
    },
    {
      id: "practice:branch",
      level: "practice",
      lessonId: "branch",
      command: "git branch",
      title: "Create and switch to a branch",
      task: "Create a branch called feature/login and switch to it, then make sure you are working on it.",
      startingState:
        "main has two commits and a clean working tree. Only main exists.",
      expected:
        "Branches main and feature/login both point at the latest commit, and feature/login is your current branch.",
      hints: [
        "git switch -c <name> creates and switches in one step (git checkout -b works too).",
        "Command: git switch -c feature/login",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        return state;
      },
      check: function (state, ctx) {
        const startHead = ctx.start.branches.main;
        if (
          !Object.prototype.hasOwnProperty.call(state.branches, "feature/login")
        ) {
          return {
            ok: false,
            message:
              "No branch named feature/login exists yet. Create and switch to it with git switch -c feature/login.",
          };
        }
        if (state.branches["feature/login"] !== startHead) {
          return {
            ok: false,
            message: "feature/login should start at the latest main commit.",
          };
        }
        if (state.currentBranch !== "feature/login") {
          return {
            ok: false,
            message:
              "The branch exists, but you are still on main. Switch to it with git switch feature/login (or reset and create+switch in one step).",
          };
        }
        if (state.branches.main !== startHead) {
          return {
            ok: false,
            message: "main should not move during this task. Reset and try again.",
          };
        }
        return {
          ok: true,
          message:
            "feature/login was created at the latest commit and is now your current branch — main has not moved.",
        };
      },
    },
    {
      id: "practice:merge",
      level: "practice",
      lessonId: "merge",
      command: "git merge",
      title: "Create a merge commit",
      task: "Merge feature into main, creating a merge commit that combines both lines of work.",
      startingState:
        "You are on main with an Add homepage commit. feature has a separate Add feature page commit from the same starting point.",
      expected:
        "main has a new merge commit with two parents containing both index.html and feature.html; the feature branch still exists.",
      hints: [
        "You are on main; run git merge with the branch you want to bring in.",
        "Command: git merge feature",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        Sim.run(state, "git switch -c feature");
        state.working["feature.html"] = FILES.feature;
        stageAndCommit(state, "Add feature page");
        Sim.run(state, "git switch main");
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        const featureHead = state.branches.feature;
        if (state.currentBranch !== "main") {
          return {
            ok: false,
            message:
              "You should be on main when merging feature into it. Switch back with git switch main.",
          };
        }
        if (
          head &&
          head !== featureHead &&
          head !== ctx.start.branches.main
        ) {
          const commit = state.objects[head];
          const twoParents =
            commit.parents.length === 2 &&
            commit.parents.indexOf(featureHead) !== -1 &&
            commit.parents.indexOf(ctx.start.branches.main) !== -1;
          const filesOk =
            commit.files["index.html"] === FILES.indexOld &&
            commit.files["feature.html"] === FILES.feature &&
            commit.files["README.md"] === FILES.readmeOld;
          const workingOk =
            state.working["index.html"] === FILES.indexOld &&
            state.working["feature.html"] === FILES.feature;
          const featureKept = state.branches.feature === featureHead;
          if (twoParents && filesOk && workingOk && featureKept) {
            return {
              ok: true,
              message:
                "git merge feature created merge commit " +
                Sim.short(head) +
                " with two parents, combining index.html and feature.html on main.",
            };
          }
          return {
            ok: false,
            message:
              "A new commit exists on main, but it should be a merge commit joining main and feature with both files and keeping the feature branch.",
          };
        }
        return {
          ok: false,
          message:
            "Not yet — main still does not include the feature work. Run git merge feature while on main.",
        };
      },
    },
    {
      id: "practice:log",
      level: "practice",
      lessonId: "log",
      command: "git log",
      title: "Show a compact history",
      task: "Show a compact, one-line-per-commit view of the history.",
      startingState:
        "main has three commits: Initial commit, Add homepage and Update README. The working tree is clean.",
      expected:
        "Three lines, each with a short commit ID and message, newest first: Update README, Add homepage, Initial commit.",
      hints: [
        "Add the --oneline flag to the log command.",
        "Command: git log --oneline",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        state.working["README.md"] = FILES.readmeNew;
        stageAndCommit(state, "Update README");
        return state;
      },
      check: function (state, ctx) {
        const logRuns = ctx.runs.filter(
          (run) => run.ok && run.command === "log"
        );
        if (!logRuns.length) {
          return {
            ok: false,
            message: "Not yet — show history with git log --oneline.",
          };
        }
        const compactRun = logRuns
          .filter((run) => {
            const lines = run.output.split("\n");
            return (
              lines.length === 3 &&
              lines.every((line) => /^[0-9a-f]{7} \S/.test(line))
            );
          })
          .pop();
        if (!compactRun) {
          const usedOneline = logRuns.some((run) =>
            /--oneline/.test(run.input)
          );
          if (!usedOneline) {
            return {
              ok: false,
              message:
                "That is the full history, but this task asks for the compact one-line-per-commit view. Add --oneline: git log --oneline.",
            };
          }
          return {
            ok: false,
            message:
              "The output should be exactly three lines, one per commit, each starting with a short commit ID. Try git log --oneline again.",
          };
        }
        const lines = compactRun.output.split("\n");
        const orderOk =
          /Update README$/.test(lines[0]) &&
          /Add homepage$/.test(lines[1]) &&
          /Initial commit$/.test(lines[2]);
        if (!orderOk) {
          return {
            ok: false,
            message:
              "The output is one line per commit, but the order should be newest first: Update README, Add homepage, Initial commit.",
          };
        }
        return {
          ok: true,
          message:
            "git log --oneline printed three compact lines, newest first: Update README, Add homepage, Initial commit.",
        };
      },
    },

    /* ============================ CHALLENGE ============================ */
    {
      id: "challenge:init",
      level: "challenge",
      lessonId: "init",
      command: "git init",
      title: "First commit from scratch",
      task: 'Make this folder a repository, stage both files, save your first commit with the message "Initial project setup", and finish with git status showing a clean working tree.',
      startingState:
        "startup-site contains index.html and README.md as an ordinary folder with no Git repository.",
      expected:
        "A repository on main with a root commit named Initial project setup containing both files, and a clean git status report.",
      hints: [
        'Think in order: git init → git add . → git commit -m "Initial project setup" → git status.',
      ],
      setup: function () {
        return blank("~/projects/startup-site", {
          "index.html": FILES.indexOld,
          "README.md": FILES.readmeOld,
        });
      },
      check: function (state, ctx) {
        if (!state.initialized) {
          return {
            ok: false,
            message:
              "Start by turning this folder into a Git repository with git init.",
          };
        }
        const head = headOf(state);
        if (!head) {
          const staged = Sim.statusEntries(state).filter(
            (entry) => !entry.untracked && entry.x !== " "
          );
          if (staged.length) {
            return {
              ok: false,
              message:
                'The files are staged. Next, save them with git commit -m "Initial project setup".',
            };
          }
          return {
            ok: false,
            message:
              "The repository exists, but your files are not staged yet. Stage everything with git add .",
          };
        }
        const commit = state.objects[head];
        if (commit.message !== "Initial project setup") {
          return {
            ok: false,
            message:
              'A commit exists, but its message is "' +
              commit.message +
              '" instead of "Initial project setup". Reset and use the exact message.',
          };
        }
        if (
          Object.keys(commit.files).length !== 2 ||
          commit.files["index.html"] !== FILES.indexOld ||
          commit.files["README.md"] !== FILES.readmeOld
        ) {
          return {
            ok: false,
            message:
              "The commit should include both index.html and README.md. Reset and stage everything with git add . before committing.",
          };
        }
        if (!isClean(state)) {
          return {
            ok: false,
            message:
              "The commit exists — now run git status to confirm the working tree is clean.",
          };
        }
        const cleanStatus = ctx.runs.some(
          (run) =>
            run.ok &&
            run.command === "status" &&
            /nothing to commit, working tree clean/.test(run.output)
        );
        if (!cleanStatus) {
          return {
            ok: false,
            message:
              "Almost there! Run git status now to confirm the working tree is clean.",
          };
        }
        return {
          ok: true,
          message:
            "You initialized the repository, staged both files, committed them with the exact message, and verified a clean working tree with git status.",
        };
      },
    },
    {
      id: "challenge:status",
      level: "challenge",
      lessonId: "status",
      command: "git status",
      title: "Inspect, stage one file, verify",
      task: "Run git status to inspect the mixed state. Then stage ONLY the untracked todo.txt, leaving every other change as it is, and finish with git status showing todo.txt as a new file to be committed.",
      startingState:
        "README.md has staged edits, app.js has newer unstaged edits, and todo.txt is untracked.",
      expected:
        "todo.txt is staged as a new file, README.md keeps its staged edit, app.js stays unstaged, nothing is committed, and a final status report shows all three.",
      hints: [
        "Start with git status, then git add todo.txt, then git status again. Avoid git add . — it would stage app.js too.",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld, "app.js": FILES.appJs },
          "Add homepage"
        );
        state.working["README.md"] = FILES.readmeNew;
        Sim.run(state, "git add README.md");
        state.working["app.js"] = FILES.appJsNew;
        state.working["todo.txt"] = FILES.todo;
        return state;
      },
      check: function (state, ctx) {
        const statusRuns = ctx.runs.filter(
          (run) => run.ok && run.command === "status"
        );
        if (!statusRuns.length) {
          return {
            ok: false,
            message:
              "Start by inspecting the repository with git status, then stage only todo.txt and run git status again.",
          };
        }
        if (state.branches.main !== ctx.start.branches.main) {
          return {
            ok: false,
            message:
              "This task asks you to stage todo.txt, not commit anything. Reset and try again.",
          };
        }
        const map = entriesByName(state);
        const todo = map["todo.txt"];
        const readme = map["README.md"];
        const app = map["app.js"];
        const inspected = statusRuns.some((run) =>
          /Untracked files:[\s\S]*todo\.txt/.test(run.output)
        );
        const finalStatus = statusRuns.some(
          (run) =>
            /Changes to be committed:[\s\S]*new file:\s+todo\.txt/.test(
              run.output
            ) &&
            /Changes not staged for commit:[\s\S]*modified:\s+app\.js/.test(
              run.output
            ) &&
            /Changes to be committed:[\s\S]*modified:\s+README\.md/.test(
              run.output
            )
        );
        if (!todo || todo.x !== "A" || todo.y !== " ") {
          return {
            ok: false,
            message:
              "todo.txt is not staged yet (or its contents changed). Stage only todo.txt with git add todo.txt.",
          };
        }
        if (!readme || readme.x !== "M" || readme.y !== " ") {
          return {
            ok: false,
            message:
              "README.md was already staged; keep its staged change exactly as it was. Reset and stage only todo.txt.",
          };
        }
        if (!app || app.x !== " " || app.y !== "M") {
          return {
            ok: false,
            message:
              "app.js should stay unstaged. Reset and avoid git add . — stage todo.txt by name.",
          };
        }
        if (!inspected) {
          return {
            ok: false,
            message:
              "todo.txt is staged, but the task starts by inspecting the repo with git status before staging anything. Reset and start with git status.",
          };
        }
        if (!finalStatus) {
          return {
            ok: false,
            message:
              "todo.txt is staged correctly. Run git status again so the report shows todo.txt as a new file alongside README.md and app.js.",
          };
        }
        return {
          ok: true,
          message:
            "You inspected the mixed state, staged only the untracked todo.txt, and the final git status shows it as a new file while app.js stays unstaged and README.md stays staged.",
        };
      },
    },
    {
      id: "challenge:add",
      level: "challenge",
      lessonId: "add",
      command: "git add",
      title: "Stage selectively, then commit",
      task: 'Stage only index.html and about.html, then commit them with the message "Add pages". Leave styles.css unstaged and notes.txt untracked.',
      startingState:
        "index.html, about.html and styles.css all have unstaged edits; notes.txt is a new untracked file. You are on main.",
      expected:
        'A new commit "Add pages" contains the new index.html and about.html only. styles.css stays modified and unstaged, notes.txt stays untracked.',
      hints: [
        'Stage only the two pages by name (git add index.html about.html), commit with -m "Add pages", and check that styles.css and notes.txt stay out of the commit.',
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          {
            "index.html": FILES.indexOld,
            "about.html": FILES.aboutOld,
            "styles.css": FILES.styleOld,
          },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexNew;
        state.working["about.html"] = FILES.aboutNew;
        state.working["styles.css"] = FILES.styleNew;
        state.working["notes.txt"] = FILES.notes;
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        if (!head || head === ctx.start.branches.main) {
          return {
            ok: false,
            message:
              'Not yet — stage only index.html and about.html, then commit them with git commit -m "Add pages".',
          };
        }
        const commit = state.objects[head];
        if (commit.message !== "Add pages") {
          return {
            ok: false,
            message:
              'The commit message was "' +
              commit.message +
              '" instead of "Add pages". Reset and try again with the exact message.',
          };
        }
        const files = commit.files;
        const htmlOk =
          files["index.html"] === FILES.indexNew &&
          files["about.html"] === FILES.aboutNew;
        const styleExcluded =
          files["styles.css"] === FILES.styleOld &&
          !Object.prototype.hasOwnProperty.call(files, "notes.txt");
        if (!htmlOk) {
          return {
            ok: false,
            message:
              "The commit should contain the new versions of index.html and about.html. Reset and stage those two by name.",
          };
        }
        if (!styleExcluded) {
          return {
            ok: false,
            message:
              "styles.css and notes.txt should NOT be in the commit. Reset and stage only index.html and about.html by name.",
          };
        }
        const map = entriesByName(state);
        const styles = map["styles.css"];
        const notes = map["notes.txt"];
        const stylesStillModified =
          styles && styles.x === " " && styles.y === "M";
        const notesUntracked = notes && notes.untracked;
        const stagedLeft = Sim.statusEntries(state).some(
          (entry) => !entry.untracked && entry.x !== " "
        );
        if (!stylesStillModified || !notesUntracked || stagedLeft) {
          return {
            ok: false,
            message:
              "The commit is right, but after committing, styles.css should remain modified (unstaged), notes.txt untracked, and nothing left staged. Reset and try again.",
          };
        }
        return {
          ok: true,
          message:
            'You staged just index.html and about.html, committed them as "Add pages", and left styles.css modified and notes.txt untracked outside the commit.',
        };
      },
    },
    {
      id: "challenge:commit",
      level: "challenge",
      lessonId: "commit",
      command: "git commit",
      title: "Commit, then confirm with log",
      task: 'Save the staged changes as a commit with the message "Add about page", then confirm with git log --oneline that this commit is the newest entry.',
      startingState:
        "main has one commit, Add homepage. The new about.html and an updated README.md are staged.",
      expected:
        'A new commit "Add about page" becomes the HEAD of main with a clean working tree, and git log --oneline lists it first, before Add homepage.',
      hints: [
        'Commit with git commit -m "Add about page", then verify with git log --oneline.',
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        state.working["about.html"] = FILES.about;
        state.working["README.md"] = FILES.readmeNew;
        Sim.run(state, "git add .");
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        if (!head || head === ctx.start.branches.main) {
          return {
            ok: false,
            message:
              'Not yet — the about page changes are staged. Save them with git commit -m "Add about page".',
          };
        }
        const commit = state.objects[head];
        if (commit.message !== "Add about page") {
          return {
            ok: false,
            message:
              'The commit message was "' +
              commit.message +
              '" instead of "Add about page". Reset and try again.',
          };
        }
        const filesOk =
          commit.files["about.html"] === FILES.about &&
          commit.files["README.md"] === FILES.readmeNew &&
          commit.files["index.html"] === FILES.indexOld;
        if (!filesOk || !isClean(state)) {
          return {
            ok: false,
            message:
              "The commit should include about.html and the updated README.md, leaving a clean working tree. Reset and try again.",
          };
        }
        const logRun = ctx.runs
          .filter(
            (run) =>
              run.ok && run.command === "log" && /--oneline/.test(run.input)
          )
          .pop();
        if (!logRun) {
          return {
            ok: false,
            message:
              "Commit is correct! Finish by confirming it is the newest entry with git log --oneline.",
          };
        }
        const lines = logRun.output.split("\n");
        if (
          !/Add about page/.test(lines[0]) ||
          !/Add homepage/.test(logRun.output)
        ) {
          return {
            ok: false,
            message:
              "The git log --oneline output should start with Add about page, followed by Add homepage. Run it again now that the commit exists.",
          };
        }
        return {
          ok: true,
          message:
            'Commit ' +
            Sim.short(head) +
            ' "Add about page" is saved and git log --oneline shows it as the newest entry.',
        };
      },
    },
    {
      id: "challenge:push",
      level: "challenge",
      lessonId: "push",
      command: "git push",
      title: "Stage, commit and push",
      task: 'Stage all changes, commit them with the message "Add pricing page", push to origin, and finish with git status showing your branch is up to date with origin/main.',
      startingState:
        "origin/main and local main are at Add homepage. index.html has unstaged edits and pricing.html is a new untracked file.",
      expected:
        'A commit "Add pricing page" containing the updated index.html and pricing.html exists on local main and origin/main, remote tracking matches, and the final git status says the branch is up to date with origin/main.',
      hints: [
        "Stage everything, commit with the exact message, push it, and check with git status.",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "index.html": FILES.indexOld, "README.md": FILES.readmeOld },
          "Add homepage"
        );
        withOrigin(state, {
          url: "https://github.com/learner/portfolio.git",
        });
        state.working["index.html"] = FILES.indexNew;
        state.working["pricing.html"] = FILES.pricing;
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        if (!head || head === ctx.start.branches.main) {
          return {
            ok: false,
            message:
              'Not yet — stage the changes and commit them with git commit -m "Add pricing page" first.',
          };
        }
        const commit = state.objects[head];
        if (commit.message !== "Add pricing page") {
          return {
            ok: false,
            message:
              'The commit message was "' +
              commit.message +
              '" instead of "Add pricing page". Reset and try again.',
          };
        }
        const filesOk =
          commit.files["pricing.html"] === FILES.pricing &&
          commit.files["index.html"] === FILES.indexNew;
        if (!filesOk) {
          return {
            ok: false,
            message:
              "The commit should include the new pricing.html and updated index.html. Reset and stage both changes with git add .",
          };
        }
        if (state.remote.branches.main !== head) {
          return {
            ok: false,
            message:
              "The commit is saved locally, but origin/main does not have it yet. Push it with git push.",
          };
        }
        if (state.remoteTracking.main !== head) {
          return {
            ok: false,
            message:
              "origin/main has the commit, but your remote-tracking branch is not updated. Run git push once more.",
          };
        }
        if (!isClean(state)) {
          return {
            ok: false,
            message:
              "After committing and pushing, the working tree should be clean. Reset and try again.",
          };
        }
        const pushIndex = ctx.runs.reduce(
          (last, run, index) =>
            run.ok && run.command === "push" ? index : last,
          -1
        );
        const statusRun = ctx.runs
          .filter(
            (run, index) =>
              index > pushIndex && run.ok && run.command === "status"
          )
          .pop();
        if (pushIndex === -1 || !statusRun) {
          return {
            ok: false,
            message:
              "The push worked! Finish by running git status to confirm your branch is up to date.",
          };
        }
        if (!/up to date with 'origin\/main'/.test(statusRun.output)) {
          return {
            ok: false,
            message:
              "Run git status again now that the push has finished — it should say your branch is up to date with origin/main.",
          };
        }
        return {
          ok: true,
          message:
            'You staged both changes, committed them as "Add pricing page", pushed to origin, and git status confirms main is up to date with origin/main.',
        };
      },
    },
    {
      id: "challenge:pull",
      level: "challenge",
      lessonId: "pull",
      command: "git pull",
      title: "Pull a divergent branch, then push",
      task: "Your local main has one commit that origin does not have, and origin/main has a different commit from a teammate. Run git pull, then git push so local main, origin/main and your remote-tracking branch all match.",
      startingState:
        "Starting from a shared Initial commit, local main added notes.txt (Add local notes) while origin/main added CHANGELOG.md (Add changelog).",
      expected:
        "git pull creates a merge commit combining notes.txt and CHANGELOG.md, then git push updates origin/main so all three references point at the merge commit.",
      hints: [
        "Pull first to integrate the teammate's commit (a merge commit will be created), then push the combined history.",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld, "index.html": FILES.indexOld },
          "Initial commit"
        );
        const base = state.branches.main;
        withOrigin(state, {
          url: "https://github.com/learner/portfolio.git",
        });
        state.working["notes.txt"] = FILES.localNotes;
        stageAndCommit(state, "Add local notes");
        Sim.makeCommit(state, {
          message: "Add changelog",
          files: {
            "README.md": FILES.readmeOld,
            "index.html": FILES.indexOld,
            "CHANGELOG.md": FILES.changelog,
          },
          parents: [base],
          branch: null,
        });
        state.remote.branches.main = Object.keys(state.objects).find(
          (hash) => state.objects[hash].message === "Add changelog"
        );
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        const remoteHead = state.remote.branches.main;
        if (remoteHead !== head) {
          if (ctx.runs.some((run) => run.command === "push" && !run.ok)) {
            if (head === ctx.start.branches.main) {
              return {
                ok: false,
                message:
                  "The push was rejected because origin/main has a commit you do not have. Run git pull first, then push.",
              };
            }
          }
          if (head === ctx.start.branches.main) {
            return {
              ok: false,
              message:
                "Not yet — integrate the teammate's commit with git pull (a merge commit will combine both lines of work), then push.",
            };
          }
          return {
            ok: false,
            message:
              "The histories are merged locally, but origin/main is not updated yet. Finish with git push.",
          };
        }
        if (state.remoteTracking.main !== head) {
          return {
            ok: false,
            message:
              "Push once more to update your remote-tracking branch so it matches origin/main.",
          };
        }
        const commit = head ? state.objects[head] : null;
        const mergeOk =
          commit &&
          commit.parents.length === 2 &&
          commit.files["CHANGELOG.md"] === FILES.changelog &&
          commit.files["notes.txt"] === FILES.localNotes &&
          state.working["CHANGELOG.md"] === FILES.changelog &&
          state.working["notes.txt"] === FILES.localNotes;
        if (!mergeOk) {
          return {
            ok: false,
            message:
              "Pull first so the merge commit combines your notes.txt with the teammate's CHANGELOG.md, then push.",
          };
        }
        if (!isClean(state)) {
          return {
            ok: false,
            message:
              "The combined history should leave a clean working tree. Reset and follow the pull-then-push sequence.",
          };
        }
        return {
          ok: true,
          message:
            "git pull integrated the teammate's commit with a merge commit, and git push updated origin/main so local main, origin/main and your remote-tracking branch all match.",
        };
      },
    },
    {
      id: "challenge:clone",
      level: "challenge",
      lessonId: "clone",
      command: "git clone",
      title: "Clone, then create a working branch",
      task: "Clone https://github.com/octocat/Hello-World.git into a folder named hello-practice. Then create and switch to a new branch called practice/edit and confirm you are on it.",
      startingState:
        "An empty projects folder with no repository. Hello-World exists only on the simulated remote.",
      expected:
        "hello-practice contains the full Hello-World history and origin connection, and practice/edit is your current branch pointing at the same commit as main.",
      hints: [
        "Clone with a folder name, then use git switch -c practice/edit and check with git branch.",
      ],
      setup: function () {
        return blank("~/projects", {});
      },
      check: function (state) {
        if (!state.initialized || !state.remote) {
          return {
            ok: false,
            message:
              "Start by cloning https://github.com/octocat/Hello-World.git into a folder named hello-practice.",
          };
        }
        const urlOk = /hello-world/i.test(state.remote.url);
        if (!urlOk) {
          return {
            ok: false,
            message:
              "That is not the requested repository. Clone https://github.com/octocat/Hello-World.git instead.",
          };
        }
        if (!state.cwd.endsWith("/hello-practice")) {
          return {
            ok: false,
            message:
              "The clone landed in '" +
              state.cwd.split("/").pop() +
              "' instead of hello-practice. Reset and run git clone https://github.com/octocat/Hello-World.git hello-practice.",
          };
        }
        if (!Object.prototype.hasOwnProperty.call(state.branches, "practice/edit")) {
          return {
            ok: false,
            message:
              "Cloned! Now create and switch to the branch practice/edit with git switch -c practice/edit.",
          };
        }
        if (state.currentBranch !== "practice/edit") {
          return {
            ok: false,
            message:
              "The branch practice/edit exists, but you are not on it. Switch to it with git switch practice/edit.",
          };
        }
        const mainHead = state.branches.main;
        if (
          state.branches["practice/edit"] !== mainHead ||
          Sim.reachable(state, mainHead).size < 2
        ) {
          return {
            ok: false,
            message:
              "practice/edit should start at the latest cloned commit, with the full history still available.",
          };
        }
        return {
          ok: true,
          message:
            "You cloned Hello-World into hello-practice, created practice/edit at the cloned HEAD and switched to it — main still points at the same commit.",
        };
      },
    },
    {
      id: "challenge:branch",
      level: "challenge",
      lessonId: "branch",
      command: "git branch",
      title: "Create, switch and verify a branch",
      task: "You are on main at a clean commit. Create a branch called feature/search, switch to it, and run git branch to confirm the * is next to feature/search.",
      startingState:
        "main has two commits (Initial commit and Add homepage) and a clean working tree.",
      expected:
        "main and feature/search both point at the same latest commit, feature/search is your current branch, and the git branch output marks it with *.",
      hints: [
        "Create and switch in one step with git switch -c feature/search, then run git branch.",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        return state;
      },
      check: function (state, ctx) {
        const startMain = ctx.start.branches.main;
        if (state.currentBranch !== "feature/search") {
          if (
            Object.prototype.hasOwnProperty.call(state.branches, "feature/search")
          ) {
            return {
              ok: false,
              message:
                "feature/search exists, but you are still on main. Switch to it with git switch feature/search.",
            };
          }
          return {
            ok: false,
            message:
              "Not yet — create and switch to feature/search in one step: git switch -c feature/search.",
          };
        }
        if (
          state.branches["feature/search"] !== startMain ||
          state.branches.main !== startMain
        ) {
          return {
            ok: false,
            message:
              "feature/search should point at the same clean commit as main, and main must not move. Reset and try again.",
          };
        }
        const branchRun = ctx.runs
          .filter(
            (run) =>
              run.ok &&
              run.command === "branch" &&
              /\* feature\/search/.test(run.output)
          )
          .pop();
        if (!branchRun) {
          return {
            ok: false,
            message:
              "You are on feature/search! Finish by running git branch to confirm the * is next to feature/search.",
          };
        }
        return {
          ok: true,
          message:
            "feature/search was created at main's commit, you switched to it, and git branch shows * feature/search with main unchanged.",
        };
      },
    },
    {
      id: "challenge:merge",
      level: "challenge",
      lessonId: "merge",
      command: "git merge",
      title: "Merge two diverged branches and inspect",
      task: "main has an Add homepage commit and feature has two commits that add search.html and update README.md. Merge feature into main and confirm with git log --oneline --graph that the history is connected.",
      startingState:
        "You are on main at Add homepage. feature is two commits ahead of the shared base with Add search page and Document search feature.",
      expected:
        "main has a two-parent merge commit combining index.html, search.html and the updated README.md, feature still exists, and git log --oneline --graph shows the merge commit at the top.",
      hints: [
        "You are on main. Merge feature, then inspect history with git log --oneline --graph.",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        Sim.run(state, "git switch -c feature");
        state.working["search.html"] = FILES.search;
        stageAndCommit(state, "Add search page");
        state.working["README.md"] = FILES.readmeSearch;
        stageAndCommit(state, "Document search feature");
        Sim.run(state, "git switch main");
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        return state;
      },
      check: function (state, ctx) {
        const head = headOf(state);
        const featureHead = state.branches.feature;
        if (state.currentBranch !== "main") {
          return {
            ok: false,
            message: "Switch back to main before merging feature into it.",
          };
        }
        if (!head || head === ctx.start.branches.main) {
          return {
            ok: false,
            message:
              "Not yet — run git merge feature while on main to combine both lines of work.",
          };
        }
        if (head === featureHead) {
          return {
            ok: false,
            message:
              "main should keep its own commit and gain a merge commit. Reset and merge feature into main.",
          };
        }
        const commit = state.objects[head];
        const twoParents =
          commit.parents.length === 2 &&
          commit.parents.indexOf(featureHead) !== -1 &&
          commit.parents.indexOf(ctx.start.branches.main) !== -1;
        const filesOk =
          commit.files["search.html"] === FILES.search &&
          commit.files["index.html"] === FILES.indexOld &&
          commit.files["README.md"] === FILES.readmeSearch &&
          state.working["search.html"] === FILES.search &&
          state.working["index.html"] === FILES.indexOld &&
          state.working["README.md"] === FILES.readmeSearch;
        if (!twoParents || !filesOk) {
          return {
            ok: false,
            message:
              "The merge should create a merge commit joining main and feature with index.html, search.html and the updated README.md.",
          };
        }
        if (state.branches.feature !== featureHead) {
          return {
            ok: false,
            message:
              "feature should still exist at its latest commit after merging.",
          };
        }
        const graphRun = ctx.runs
          .filter(
            (run) =>
              run.ok &&
              run.command === "log" &&
              /--graph/.test(run.input) &&
              /--oneline/.test(run.input)
          )
          .pop();
        if (!graphRun) {
          return {
            ok: false,
            message:
              "The merge worked! Finish with git log --oneline --graph to confirm the history is connected.",
          };
        }
        const firstLine = graphRun.output.split("\n")[0];
        if (
          !/^\* [0-9a-f]{7} Merge branch 'feature' into main/.test(firstLine) ||
          !/Add search page/.test(graphRun.output)
        ) {
          return {
            ok: false,
            message:
              "Run git log --oneline --graph again after the merge so it shows the merge commit at the top and the feature commits below it.",
          };
        }
        return {
          ok: true,
          message:
            "feature was merged into main with a two-parent merge commit, both lines of work are preserved, and git log --oneline --graph shows the connected history.",
        };
      },
    },
    {
      id: "challenge:log",
      level: "challenge",
      lessonId: "log",
      command: "git log",
      title: "Read the full history as a graph",
      task: "The repository has four commits on main. Show them in compact graph form: one line per commit with its short ID, a graph marker and the message, newest first.",
      startingState:
        "main has four commits: Initial commit, Add homepage, Add contact page and Update README. The working tree is clean.",
      expected:
        "Four lines starting with * and a short ID: Update README, Add contact page, Add homepage, Initial commit — newest first.",
      hints: [
        "Combine --oneline and --graph: git log --oneline --graph.",
      ],
      setup: function () {
        const state = repoOneCommit(
          "~/projects/portfolio",
          { "README.md": FILES.readmeOld },
          "Initial commit"
        );
        state.working["index.html"] = FILES.indexOld;
        stageAndCommit(state, "Add homepage");
        state.working["contact.html"] = FILES.contact;
        stageAndCommit(state, "Add contact page");
        state.working["README.md"] = FILES.readmeNew;
        stageAndCommit(state, "Update README");
        return state;
      },
      check: function (state, ctx) {
        const logRuns = ctx.runs.filter(
          (run) => run.ok && run.command === "log"
        );
        if (!logRuns.length) {
          return {
            ok: false,
            message:
              "Not yet — inspect the history with git log --oneline --graph.",
          };
        }
        const target = logRuns
          .filter(
            (run) => /--graph/.test(run.input) && /--oneline/.test(run.input)
          )
          .pop();
        if (!target) {
          return {
            ok: false,
            message:
              "Add both --oneline and --graph so the history prints as a compact graph: git log --oneline --graph.",
          };
        }
        const lines = target.output.split("\n");
        const expected = [
          "Update README",
          "Add contact page",
          "Add homepage",
          "Initial commit",
        ];
        const matches =
          lines.length === 4 &&
          lines.every((line, index) =>
            new RegExp(
              "^\\* [0-9a-f]{7} " + expected[index] + "$"
            ).test(line)
          );
        if (!matches) {
          return {
            ok: false,
            message:
              "The graph view should list four commits newest first: Update README, Add contact page, Add homepage, Initial commit — each starting with '* '. Run git log --oneline --graph again.",
          };
        }
        return {
          ok: true,
          message:
            "git log --oneline --graph shows all four commits newest first, each with a short ID and a * graph marker. History stays read-only.",
        };
      },
    },
  ];

  /* ----------------------------------------------------------------------
     Controller state and helpers
     ---------------------------------------------------------------------- */
  const EXERCISE_MAP = {};
  EXERCISES.forEach((exercise) => {
    EXERCISE_MAP[exercise.id] = exercise;
  });

  const EXERCISE_TOTAL = EXERCISES.length;
  const LESSON_TOTAL = COMMANDS.length;

  let refs = null;
  let progress = null;
  let initialized = false;
  let notesLessonId = null;
  let storageWarned = false;

  const session = {
    level: "beginner",
    exerciseId: null,
    exercise: null,
    start: null,
    state: null,
    runs: [],
    solved: false,
    hintsShown: 0,
    historyRuns: [],
    historyIndex: 0,
    draft: "",
  };

  function defaultProgress() {
    return {
      version: 1,
      completedExercises: [],
      correctAttempts: 0,
      commandCounts: {},
      lastExercise: null,
      capstoneCompleted: false,
    };
  }

  function toCount(value) {
    const num = Number(value);
    if (!isFinite(num) || num < 0) {
      return 0;
    }
    return Math.floor(num);
  }

  function loadProgress() {
    const base = defaultProgress();
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return base;
    }
    if (!raw) {
      return base;
    }
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return base;
    }
    if (!parsed || typeof parsed !== "object") {
      return base;
    }

    const completed = [];
    if (Array.isArray(parsed.completedExercises)) {
      parsed.completedExercises.forEach((id) => {
        if (
          typeof id === "string" &&
          EXERCISE_MAP[id] &&
          completed.indexOf(id) === -1
        ) {
          completed.push(id);
        }
      });
    }
    base.completedExercises = completed;
    base.correctAttempts = toCount(parsed.correctAttempts);

    if (parsed.commandCounts && typeof parsed.commandCounts === "object") {
      COMMAND_IDS.forEach((id) => {
        if (Object.prototype.hasOwnProperty.call(parsed.commandCounts, id)) {
          base.commandCounts[id] = toCount(parsed.commandCounts[id]);
        }
      });
    }

    if (
      typeof parsed.lastExercise === "string" &&
      EXERCISE_MAP[parsed.lastExercise]
    ) {
      base.lastExercise = parsed.lastExercise;
    }

    base.capstoneCompleted = Boolean(parsed.capstoneCompleted);
    return base;
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
      storageWarned = false;
    } catch (error) {
      storageWarned = true;
    }
  }

  function isCompleted(exerciseId) {
    return progress.completedExercises.indexOf(exerciseId) !== -1;
  }

  function exercisesForLesson(lessonId) {
    return EXERCISES.filter((exercise) => exercise.lessonId === lessonId);
  }

  function completedForLesson(lessonId) {
    return exercisesForLesson(lessonId).filter((exercise) =>
      isCompleted(exercise.id)
    ).length;
  }

  function exercisesForLevel(level) {
    return EXERCISES.filter((exercise) => exercise.level === level);
  }

  function nextExercise(exerciseId) {
    const index = EXERCISES.findIndex((exercise) => exercise.id === exerciseId);
    if (index === -1) {
      return EXERCISES[0];
    }
    return EXERCISES[(index + 1) % EXERCISES.length];
  }

  function plural(count, word) {
    return count === 1 ? word : word + "s";
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function replaceText(node, text) {
    if (node) {
      node.textContent = text;
    }
  }

  function setClassFlag(node, className, active) {
    if (node) {
      node.classList.toggle(className, Boolean(active));
    }
  }

  function setFeedback(kind, title, text) {
    if (!refs || !refs.feedback) {
      return;
    }
    refs.feedback.classList.remove(
      "is-idle",
      "is-error",
      "is-partial",
      "is-success"
    );
    refs.feedback.classList.add(
      kind === "error"
        ? "is-error"
        : kind === "partial"
        ? "is-partial"
        : kind === "success"
        ? "is-success"
        : "is-idle"
    );
    replaceText(refs.feedbackTitle, title);
    replaceText(refs.feedbackText, text);
  }

  function setStatus(text) {
    if (refs && refs.termStatus) {
      replaceText(refs.termStatus, text);
    }
  }

  function announce(text) {
    if (refs && refs.liveRegion) {
      replaceText(refs.liveRegion, text);
    }
  }

  /* ----------------------------------------------------------------------
     Lesson notes synced with the visual lesson tabs
     ---------------------------------------------------------------------- */
  function applyLessonNotes(lessonId) {
    const notes = LESSON_NOTES[lessonId] || LESSON_NOTES.init;
    const id = LESSON_NOTES[lessonId] ? lessonId : "init";
    notesLessonId = id;
    replaceText(refs.whyNeeded, notes.why);
    replaceText(refs.whenNeeded, notes.when);
    replaceText(refs.expectedOutput, notes.expected);
    replaceText(refs.practiceTask, notes.task);
    if (refs.practiceJump) {
      refs.practiceJump.dataset.lesson = id;
    }
  }

  function watchLessonChanges() {
    if (!refs.panel) {
      return;
    }
    applyLessonNotes(refs.panel.dataset.lesson || "init");
    if (typeof MutationObserver === "function") {
      const observer = new MutationObserver(() => {
        const current = refs.panel.dataset.lesson || "init";
        if (current !== notesLessonId) {
          applyLessonNotes(current);
        }
      });
      observer.observe(refs.panel, {
        attributes: true,
        attributeFilter: ["data-lesson"],
      });
    }
  }

  /* ----------------------------------------------------------------------
     Rendering: lesson notes, brief, hints, navigation, dashboard, summary
     ---------------------------------------------------------------------- */
  function renderLevelTabs() {
    Array.from(refs.levels.querySelectorAll("[data-level]")).forEach((button) => {
      const active = button.dataset.level === session.level;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
      button.setAttribute("tabindex", active ? "0" : "-1");
    });
    replaceText(refs.levelNote, LEVELS[session.level].note);
  }

  function renderHints() {
    const exercise = session.exercise;
    if (!exercise) {
      return;
    }
    clearNode(refs.hintList);
    const shown = exercise.hints.slice(0, session.hintsShown);
    shown.forEach((hint, index) => {
      const item = makeEl("li", "lgp-hint-item");
      const number = makeEl("span", "lgp-hint-number", String(index + 1));
      const text = makeEl("span", "lgp-hint-text", hint);
      item.appendChild(number);
      item.appendChild(text);
      refs.hintList.appendChild(item);
    });
    refs.hints.hidden = shown.length === 0;
    const total = exercise.hints.length;
    if (session.hintsShown >= total) {
      refs.hintBtn.disabled = true;
      refs.hintBtn.textContent = "All hints shown";
      refs.hintBtn.setAttribute("aria-label", "All hints are shown");
    } else if (session.hintsShown === 0) {
      refs.hintBtn.disabled = false;
      refs.hintBtn.textContent = "Show hint";
      refs.hintBtn.setAttribute(
        "aria-label",
        "Show hint 1 of " + total
      );
    } else {
      refs.hintBtn.disabled = false;
      refs.hintBtn.textContent = "Show another hint";
      refs.hintBtn.setAttribute(
        "aria-label",
        "Show hint " + (session.hintsShown + 1) + " of " + total
      );
    }
  }

  function renderNextButton() {
    const exercise = session.exercise;
    if (!exercise) {
      return;
    }
    const next = nextExercise(exercise.id);
    const canContinue = session.solved || isCompleted(exercise.id);
    refs.nextBtn.disabled = !canContinue;
    let label = "Next exercise";
    if (next.level !== exercise.level) {
      label =
        next.level === "beginner"
          ? "Back to Beginner"
          : "Next level: " + LEVELS[next.level].label;
    }
    refs.nextBtn.textContent = label;
    refs.nextBtn.setAttribute(
      "title",
      canContinue
        ? "Go to: " + next.command + " — " + next.title
        : "Complete this exercise to move on"
    );
  }

  function renderBrief() {
    const exercise = session.exercise;
    if (!exercise) {
      return;
    }
    const levelExercises = exercisesForLevel(exercise.level);
    const index = levelExercises.findIndex((item) => item.id === exercise.id);
    const done = levelExercises.filter((item) => isCompleted(item.id)).length;
    replaceText(
      refs.exerciseBadge,
      LEVELS[exercise.level].label + " · " + (index + 1) + " / " + levelExercises.length
    );
    replaceText(refs.exerciseProgress, done + " of " + levelExercises.length + " done");
    replaceText(refs.exerciseTitle, exercise.title);
    replaceText(refs.exerciseCommand, exercise.command);
    replaceText(refs.exerciseTask, exercise.task);
    replaceText(refs.exerciseStart, exercise.startingState);
    replaceText(refs.exerciseExpected, exercise.expected);
    renderHints();
    renderNextButton();
  }

  function renderExerciseNav() {
    const exercise = session.exercise;
    if (!exercise) {
      return;
    }
    clearNode(refs.exerciseList);
    const list = exercisesForLevel(exercise.level);
    list.forEach((item, index) => {
      const done = isCompleted(item.id);
      const active = item.id === exercise.id;
      const button = makeEl("button", "lgp-ex-btn");
      button.type = "button";
      button.dataset.exerciseId = item.id;
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-done", done);
      if (active) {
        button.setAttribute("aria-current", "true");
      }
      button.setAttribute(
        "aria-label",
        "Exercise " +
          (index + 1) +
          ": " +
          item.command +
          " — " +
          item.title +
          (done ? " (completed)" : "")
      );
      button.title = item.command + " — " + item.title;
      button.appendChild(
        makeEl(
          "span",
          "lgp-ex-num",
          String(index + 1).padStart(2, "0")
        )
      );
      button.appendChild(makeEl("code", "lgp-ex-command", item.command));
      button.appendChild(
        makeEl("span", "lgp-ex-mark", done ? "✓" : active ? "•" : "")
      );
      refs.exerciseList.appendChild(button);
    });
  }

  function updateTabCompletion() {
    const tabs = document.querySelectorAll(".lg-tab[data-lesson]");
    Array.from(tabs).forEach((tab) => {
      const lessonId = tab.dataset.lesson;
      const total = exercisesForLesson(lessonId).length;
      const done = completedForLesson(lessonId);
      const complete = total > 0 && done === total;
      tab.classList.toggle("is-practice-complete", complete);
      tab.dataset.practiceProgress = done + "/" + total;
      const command = COMMANDS.find((item) => item.id === lessonId);
      const name = command ? command.command : "git " + lessonId;
      tab.setAttribute(
        "title",
        complete
          ? name + " — all " + total + " practice exercises complete"
          : name + " — " + done + " of " + total + " practice exercises complete"
      );
    });
  }

  function progressMessage(completedExercises, completedLessons) {
    if (completedExercises === 0) {
      return "Start with a beginner exercise in the practice terminal below.";
    }
    if (completedExercises === EXERCISE_TOTAL) {
      return "All 30 exercises complete \u2014 all 10 lessons done. You have practised all ten Git commands!";
    }
    return (
      completedExercises +
      " of " +
      EXERCISE_TOTAL +
      " exercises complete \u2014 " +
      completedLessons +
      "/10 lessons done. " +
      (completedExercises >= 20
        ? "You are close to finishing \u2014 keep going!"
        : "Keep going \u2014 practice makes Git feel natural.")
    );
  }

  function renderTabCompletion() {
    updateTabCompletion();
  }

  function computeCurrentStage() {
    for (let i = 0; i < STAGES.length; i++) {
      const stage = STAGES[i];
      if (stage.capstone) {
        if (!progress.capstoneCompleted) {
          return stage.title;
        }
        continue;
      }
      const doneAll = stage.lessons.every(
        (lessonId) => completedForLesson(lessonId) === 3
      );
      if (!doneAll) {
        return stage.title;
      }
    }
    return "All 5 stages complete!";
  }

  let resetArmed = false;
  let resetTimer = null;

  function disarmResetProgress() {
    resetArmed = false;
    if (resetTimer !== null) {
      window.clearTimeout(resetTimer);
      resetTimer = null;
    }
    if (refs.resetProgressBtn) {
      refs.resetProgressBtn.textContent = "Reset progress";
      refs.resetProgressBtn.classList.remove("is-armed");
    }
  }

  function handleResetProgress() {
    if (!resetArmed) {
      resetArmed = true;
      if (refs.resetProgressBtn) {
        refs.resetProgressBtn.textContent = "Click again to confirm reset";
        refs.resetProgressBtn.classList.add("is-armed");
      }
      announce("Click Reset progress again within 5 seconds to erase saved progress.");
      resetTimer = window.setTimeout(disarmResetProgress, 5000);
      return;
    }
    disarmResetProgress();
    resetAllProgress();
  }

  function resetAllProgress() {
    progress = defaultProgress();
    saveProgress();
    if (initialized) {
      resetExercise(false, false);
    }
    if (window.GitCapstone && typeof window.GitCapstone.reset === "function") {
      window.GitCapstone.reset();
    }
    if (initialized) {
      renderAll();
      announce("All learning guide progress has been reset.");
    }
  }

  function renderDashboard() {
    const completedExercises = progress.completedExercises.length;
    const completedLessons = COMMANDS.filter(
      (command) => completedForLesson(command.id) === 3
    ).length;

    replaceText(refs.statLessons, completedLessons + " / " + LESSON_TOTAL);
    replaceText(refs.statExercises, completedExercises + " / " + EXERCISE_TOTAL);
    replaceText(refs.statAttempts, String(progress.correctAttempts));
    if (refs.statStage) {
      replaceText(refs.statStage, computeCurrentStage());
    }

    const totalUnits = EXERCISE_TOTAL + 1;
    const completedUnits =
      completedExercises + (progress.capstoneCompleted ? 1 : 0);
    const overall = Math.round((completedUnits / totalUnits) * 100);
    refs.overallProgress.setAttribute("aria-valuenow", String(overall));
    refs.overallProgress.setAttribute(
      "aria-valuetext",
      overall + "% overall learning progress"
    );
    refs.overallFill.style.width = overall + "%";
    let message = progressMessage(completedExercises, completedLessons);
    if (progress.capstoneCompleted) {
      message = "Amazing work — you completed the full open-source contribution simulation!";
    }
    if (storageWarned) {
      message += " (Progress saving is unavailable in this browser, so it will last only for this visit.)";
    }
    replaceText(refs.progressMessage, message);
  }

  function renderSummary() {
    clearNode(refs.summaryList);
    COMMANDS.forEach((command, index) => {
      const total = exercisesForLesson(command.id).length;
      const done = completedForLesson(command.id);
      const count = toCount(progress.commandCounts[command.id]);
      const card = makeEl("li", "lgp-summary-card");
      card.dataset.command = command.id;
      card.classList.toggle("is-done", total > 0 && done === total);
      card.classList.toggle("is-practised", count > 0 || done > 0);

      const top = makeEl("div", "lgp-summary-top");
      top.appendChild(
        makeEl("span", "lgp-summary-num", String(index + 1).padStart(2, "0"))
      );
      top.appendChild(makeEl("code", "lgp-summary-command", command.command));
      top.appendChild(
        makeEl(
          "span",
          "lgp-summary-badge",
          total > 0 && done === total ? "Complete" : done + " / " + total
        )
      );
      card.appendChild(top);
      card.appendChild(makeEl("p", "lgp-summary-label", command.label));

      const bar = makeEl("div", "lgp-summary-bar");
      bar.setAttribute("aria-hidden", "true");
      const fill = makeEl("span", "lgp-summary-fill");
      fill.style.width = (total ? Math.round((done / total) * 100) : 0) + "%";
      bar.appendChild(fill);
      card.appendChild(bar);

      const meta = makeEl(
        "p",
        "lgp-summary-meta",
        (count > 0
          ? count + " successful " + plural(count, "run")
          : "Not run yet") +
          " · " +
          done +
          " of " +
          total +
          " exercises"
      );
      card.appendChild(meta);
      refs.summaryList.appendChild(card);
    });
  }

  /* ----------------------------------------------------------------------
     Rendering: simulated repository card and terminal history
     ---------------------------------------------------------------------- */
  function appendStateRow(list, name, detail, tone) {
    const row = makeEl("li", "lgp-state-row");
    row.appendChild(makeEl("code", "lgp-state-file", name));
    if (detail) {
      row.appendChild(
        makeEl("span", "lgp-mini-tag lgp-mini-tag--" + tone, detail)
      );
    }
    list.appendChild(row);
  }

  function appendStateText(list, text, className) {
    list.appendChild(
      makeEl("li", "lgp-state-empty" + (className ? " " + className : ""), text)
    );
  }

  function workingTone(state, entry) {
    if (!state.initialized) {
      return { label: "not tracked yet", tone: "plain" };
    }
    if (!entry) {
      return { label: "unchanged", tone: "clean" };
    }
    if (entry.untracked) {
      return { label: "untracked", tone: "untracked" };
    }
    if (entry.x !== " " && entry.y !== " ") {
      return { label: "staged, then edited", tone: "staged" };
    }
    if (entry.x !== " ") {
      return { label: "staged", tone: "staged" };
    }
    if (entry.y !== " ") {
      return { label: "modified", tone: "modified" };
    }
    return { label: "unchanged", tone: "clean" };
  }

  function renderState() {
    const state = session.state;
    if (!state) {
      return;
    }
    replaceText(refs.stateCwd, state.cwd);
    replaceText(
      refs.stateRepo,
      state.initialized ? "Initialized (.git present)" : "Not initialized"
    );
    refs.stateRepo.classList.toggle("is-on", state.initialized);
    refs.stateRepo.classList.toggle("is-off", !state.initialized);

    const head = state.initialized ? Sim.headRef(state) : null;
    let branchText = "No repository yet";
    if (state.initialized) {
      branchText = head
        ? state.currentBranch + " · " + Sim.short(head)
        : state.currentBranch + " (no commits yet)";
    }
    replaceText(refs.stateBranch, branchText);

    const entries = state.initialized ? Sim.statusEntries(state) : [];
    const entryMap = {};
    entries.forEach((entry) => {
      entryMap[entry.name] = entry;
    });

    /* Working Directory */
    clearNode(refs.stateWorking);
    const workingNames = Object.keys(state.working).sort();
    if (!workingNames.length) {
      appendStateText(refs.stateWorking, "Empty folder");
    } else {
      workingNames.forEach((name) => {
        const info = workingTone(state, entryMap[name]);
        appendStateRow(refs.stateWorking, name, info.label, info.tone);
      });
    }

    /* Staging Area */
    clearNode(refs.stateStaged);
    if (!state.initialized) {
      appendStateText(refs.stateStaged, "No repository yet");
    } else {
      const staged = entries.filter(
        (entry) => !entry.untracked && entry.x !== " "
      );
      if (!staged.length) {
        appendStateText(refs.stateStaged, "Nothing staged");
      } else {
        staged.forEach((entry) => {
          const label =
            entry.x === "A"
              ? "new file"
              : entry.x === "D"
              ? "deleted"
              : "modified";
          const tone =
            entry.x === "A"
              ? "staged"
              : entry.x === "D"
              ? "plain"
              : "staged";
          appendStateRow(refs.stateStaged, entry.name, label, tone);
        });
      }
    }

    /* Local commits on the current branch */
    clearNode(refs.stateCommits);
    if (!state.initialized) {
      appendStateText(refs.stateCommits, "No repository yet");
    } else if (!head) {
      appendStateText(refs.stateCommits, "No commits yet");
    } else {
      const reachable = Sim.reachable(state, head);
      const commits = [];
      reachable.forEach((hash) => {
        if (state.objects[hash]) {
          commits.push(state.objects[hash]);
        }
      });
      commits.sort((a, b) => b.seq - a.seq);
      commits.slice(0, 4).forEach((commit, index) => {
        const row = makeEl("li", "lgp-state-row lgp-state-row--commit");
        row.appendChild(makeEl("span", "lgp-commit-hash", Sim.short(commit.hash)));
        if (index === 0) {
          row.appendChild(makeEl("span", "lgp-mini-tag lgp-mini-tag--head", "HEAD"));
        }
        if (commit.parents.length > 1) {
          row.appendChild(makeEl("span", "lgp-mini-tag lgp-mini-tag--merge", "merge"));
        }
        row.appendChild(makeEl("span", "lgp-commit-msg", commit.message));
        refs.stateCommits.appendChild(row);
      });
      if (commits.length > 4) {
        appendStateText(
          refs.stateCommits,
          "+ " + (commits.length - 4) + " earlier " + plural(commits.length - 4, "commit"),
          "lgp-state-more"
        );
      }
    }

    /* Remote */
    clearNode(refs.stateRemote);
    if (!state.initialized || !state.remote) {
      appendStateText(refs.stateRemote, "No remote connected");
    } else {
      refs.stateRemote.appendChild(
        makeEl("li", "lgp-state-remote-url", state.remote.url)
      );
      const remoteBranches = Object.keys(state.remote.branches).sort();
      if (!remoteBranches.length) {
        appendStateText(refs.stateRemote, "No branches pushed yet");
      } else {
        remoteBranches.forEach((name) => {
          const ref = state.remote.branches[name];
          const row = makeEl("li", "lgp-state-row lgp-state-row--remote");
          row.appendChild(
            makeEl("code", "lgp-state-file", state.remote.name + "/" + name)
          );
          row.appendChild(
            makeEl(
              "span",
              "lgp-mini-tag lgp-mini-tag--remote",
              ref ? Sim.short(ref) : "empty"
            )
          );
          if (ref && state.objects[ref]) {
            row.appendChild(
              makeEl("span", "lgp-commit-msg", state.objects[ref].message)
            );
          }
          refs.stateRemote.appendChild(row);
        });
      }
      const info = Sim.trackingInfo(state);
      if (info) {
        let text = info.branch + " is up to date with " + info.remoteName;
        if (info.state === "ahead") {
          text =
            info.branch +
            " is ahead of " +
            info.remoteName +
            " by " +
            info.ahead +
            " " +
            plural(info.ahead, "commit");
        } else if (info.state === "behind") {
          text =
            info.branch +
            " is behind " +
            info.remoteName +
            " by " +
            info.behind +
            " " +
            plural(info.behind, "commit");
        } else if (info.state === "diverged") {
          text =
            info.branch +
            " and " +
            info.remoteName +
            " have diverged (" +
            info.ahead +
            " ahead, " +
            info.behind +
            " behind)";
        }
        refs.stateRemote.appendChild(
          makeEl(
            "li",
            "lgp-state-tracking lgp-state-tracking--" + info.state,
            "Tracking: " + text
          )
        );
      }
    }
  }

  function renderPrompt() {
    const cwd = session.state ? session.state.cwd : "~/projects/my-project";
    replaceText(refs.termPrompt, "learner@buddy:" + cwd + "$");
  }

  function renderHistory() {
    clearNode(refs.historyList);
    if (!session.historyRuns.length) {
      refs.historyList.appendChild(
        makeEl(
          "li",
          "lgp-history-empty",
          "Commands you run appear here. Click a previous command to put it back in the input."
        )
      );
      return;
    }
    session.historyRuns.forEach((entry, index) => {
      const item = makeEl("li", "lgp-history-entry");
      const button = makeEl("button", "lgp-history-item");
      button.type = "button";
      button.dataset.historyIndex = String(index);
      button.classList.toggle("is-error", !entry.ok);
      button.setAttribute(
        "aria-label",
        "Put command " + (index + 1) + " back in the input: " + entry.input
      );
      button.appendChild(
        makeEl("span", "lgp-history-num", String(index + 1).padStart(2, "0"))
      );
      button.appendChild(makeEl("code", "lgp-history-cmd", entry.input));
      button.appendChild(
        makeEl("span", "lgp-history-flag", entry.ok ? "ok" : "error")
      );
      item.appendChild(button);
      refs.historyList.appendChild(item);
    });
  }

  /* ----------------------------------------------------------------------
     Terminal output helpers
     ---------------------------------------------------------------------- */
  function appendTerminalLine(kind, text) {
    const line = makeEl("div", "lgp-line lgp-line--" + kind, text);
    refs.output.appendChild(line);
    return line;
  }

  function scrollTerminal() {
    if (refs && refs.output) {
      refs.output.scrollTop = refs.output.scrollHeight;
    }
  }

  function echoCommand(input, cwd) {
    const line = makeEl("div", "lgp-line lgp-line--cmd");
    const prompt = makeEl(
      "span",
      "lgp-line-prompt",
      "learner@buddy:" + cwd + "$"
    );
    line.appendChild(prompt);
    line.appendChild(document.createTextNode(" " + input));
    refs.output.appendChild(line);
    scrollTerminal();
  }

  function appendTerminalOutput(text, isError) {
    if (!text) {
      appendTerminalLine(
        "meta",
        isError ? "Command failed with no output." : "✓ Command completed with no output."
      );
      scrollTerminal();
      return;
    }
    appendTerminalLine(isError ? "error" : "out", text);
    scrollTerminal();
  }

  function resetTerminalWelcome(exercise) {
    clearNode(refs.output);
    appendTerminalLine(
      "banner",
      "Practice terminal — simulated Git only. Nothing runs on your computer."
    );
    appendTerminalLine("meta", "Goal: " + exercise.task);
    appendTerminalLine(
      "meta",
      "Type git help to list supported commands. Use ↑ and ↓ to browse earlier commands."
    );
    refs.output.scrollTop = 0;
  }

  /* ----------------------------------------------------------------------
     Exercise loading, running and resetting
     ---------------------------------------------------------------------- */
  function renderAll() {
    renderLevelTabs();
    renderBrief();
    renderExerciseNav();
    renderState();
    renderPrompt();
    renderHistory();
    renderSummary();
    renderDashboard();
    renderTabCompletion();
  }

  function selectExercise(exerciseId, options) {
    const opts = options || {};
    const exercise = EXERCISE_MAP[exerciseId] || EXERCISES[0];
    session.level = exercise.level;
    session.exerciseId = exercise.id;
    session.exercise = exercise;
    session.start = exercise.setup();
    session.state = Sim.cloneState(session.start);
    session.runs = [];
    session.solved = false;
    session.hintsShown = 0;
    session.historyRuns = [];
    session.historyIndex = 0;
    session.draft = "";
    refs.input.value = "";

    progress.lastExercise = exercise.id;
    saveProgress();

    resetTerminalWelcome(exercise);
    if (isCompleted(exercise.id)) {
      setFeedback(
        "idle",
        "Completed earlier — practise again if you like",
        "You have already finished this exercise. Run it again to test yourself, or choose the next exercise from the list."
      );
    } else {
      setFeedback(
        "idle",
        "Waiting for your first command",
        "Read the task, then type a command in the terminal and press Enter or click Run."
      );
    }
    setStatus("Simulator ready");
    renderAll();
    if (!opts.initial) {
      announce(
        LEVELS[exercise.level].label +
          " exercise loaded: " +
          exercise.command +
          " — " +
          exercise.title
      );
    }
    if (opts.focus) {
      refs.input.focus({ preventScroll: true });
    }
  }

  function resetExercise(keepHints, focusInput) {
    const exercise = session.exercise;
    if (!exercise) {
      return;
    }
    session.start = exercise.setup();
    session.state = Sim.cloneState(session.start);
    session.runs = [];
    session.solved = false;
    if (!keepHints) {
      session.hintsShown = 0;
    }
    session.historyRuns = [];
    session.historyIndex = 0;
    session.draft = "";
    refs.input.value = "";
    resetTerminalWelcome(exercise);

    const already = isCompleted(exercise.id);
    if (already) {
      setFeedback(
        "idle",
        "Exercise reset — completion saved",
        "The simulated repository is back at its starting state. Your earlier completion is still saved; run the task again to practise, or continue to the next exercise."
      );
    } else {
      setFeedback(
        "idle",
        "Exercise reset — ready to try again",
        "The simulated repository is back at its starting state. Read the task and try again when ready."
      );
    }
    setStatus(keepHints ? "Simulation reset" : "Exercise reset");
    announce("Exercise reset. " + exercise.task);
    renderAll();
    if (focusInput) {
      refs.input.focus({ preventScroll: true });
    }
  }

  function clearScreen(focusInput) {
    clearNode(refs.output);
    appendTerminalLine(
      "banner",
      "Screen cleared — the simulated repository and your progress were kept."
    );
    if (session.exercise) {
      appendTerminalLine("meta", "Goal: " + session.exercise.task);
    }
    refs.output.scrollTop = 0;
    setStatus("Screen cleared");
    announce("Terminal screen cleared.");
    if (focusInput) {
      refs.input.focus({ preventScroll: true });
    }
  }

  function runCommand(raw) {
    const input = String(raw == null ? "" : raw).trim();
    if (!input) {
      setStatus("Type a command first");
      announce("Type a Git command first, then press Enter or click Run.");
      refs.input.focus({ preventScroll: true });
      return;
    }
    if (session.solved) {
      /* Keep exploring after solving, but still run the command below. */
    }
    if (/^(clear|cls)$/i.test(input)) {
      clearScreen(true);
      return;
    }
    const exercise = session.exercise;
    if (!exercise || !session.state) {
      return;
    }

    const cwdBefore = session.state.cwd;
    echoCommand(input, cwdBefore);
    refs.input.value = "";

    const backup = Sim.cloneState(session.state);
    let run;
    try {
      run = Sim.run(session.state, input);
    } catch (error) {
      session.state = backup;
      run = {
        command: null,
        ok: false,
        output:
          "The practice simulator could not run that command: " +
          (error && error.message ? error.message : "unknown error") +
          "\nYour repository was left unchanged.",
        changed: false,
      };
    }
    run.input = input;
    if (Array.isArray(run.steps) && run.steps.length > 0) {
      run.steps.forEach((step) => {
        session.runs.push(step);
        if (step.ok && COMMAND_IDS.has(step.command)) {
          progress.commandCounts[step.command] =
            toCount(progress.commandCounts[step.command]) + 1;
        }
      });
    } else {
      session.runs.push(run);
      if (run.ok && COMMAND_IDS.has(run.command)) {
        progress.commandCounts[run.command] =
          toCount(progress.commandCounts[run.command]) + 1;
      }
    }
    session.historyRuns.push({ input: input, ok: Boolean(run.ok) });
    session.historyIndex = session.historyRuns.length;
    session.draft = "";

    appendTerminalOutput(run.output, !run.ok);

    let goal;
    try {
      goal = exercise.check(session.state, {
        start: session.start,
        runs: session.runs,
      });
    } catch (error) {
      goal = {
        ok: false,
        message:
          "The simulator updated the repository, but the exercise check hit an unexpected error. Try resetting the exercise.",
      };
    }
    if (!goal || typeof goal !== "object") {
      goal = { ok: false, message: "" };
    }

    const wasSolved = session.solved;
    if (goal.ok && !wasSolved) {
      session.solved = true;
      if (!isCompleted(exercise.id)) {
        progress.completedExercises.push(exercise.id);
      }
      progress.correctAttempts += 1;
      const message =
        goal.message ||
        "You completed the task. The simulated repository reached the expected result.";
      setFeedback("success", "Correct — exercise complete!", message);
      appendTerminalLine(
        "meta",
        "✓ Exercise goal reached. Great work — your progress has been saved."
      );
      scrollTerminal();
      setStatus("Exercise complete");
      announce("Correct. " + message);
    } else if (!wasSolved) {
      const fallback = run.ok
        ? "The command worked, but the task is not finished yet. Check the expected result and try the next step."
        : "That command did not work. Read the terminal output, check the task, and try again.";
      const message = goal.message || fallback;
      const title = run.ok ? "Good step — keep going" : "Not quite yet";
      setFeedback(run.ok ? "partial" : "error", title, message);
      setStatus(
        run.ok ? "State updated — task not finished yet" : "Command failed — see terminal"
      );
      announce(title + ". " + message);
    } else {
      setStatus("Exercise complete — free practice");
    }

    saveProgress();
    renderAll();
    scrollTerminal();
  }

  function showNextHint() {
    const exercise = session.exercise;
    if (!exercise || session.hintsShown >= exercise.hints.length) {
      return;
    }
    const hint = exercise.hints[session.hintsShown];
    session.hintsShown += 1;
    renderHints();
    setStatus("Hint shown");
    announce("Hint " + session.hintsShown + ": " + hint);
  }

  function handleInputKeydown(event) {
    if (event.key === "ArrowUp") {
      if (!session.historyRuns.length) {
        return;
      }
      event.preventDefault();
      if (session.historyIndex >= session.historyRuns.length) {
        session.draft = refs.input.value;
      }
      if (session.historyIndex > 0) {
        session.historyIndex -= 1;
      }
      refs.input.value = session.historyRuns[session.historyIndex].input;
      const end = refs.input.value.length;
      refs.input.setSelectionRange(end, end);
    } else if (event.key === "ArrowDown") {
      if (!session.historyRuns.length) {
        return;
      }
      event.preventDefault();
      if (session.historyIndex < session.historyRuns.length) {
        session.historyIndex += 1;
        refs.input.value =
          session.historyIndex === session.historyRuns.length
            ? session.draft
            : session.historyRuns[session.historyIndex].input;
        const end = refs.input.value.length;
        refs.input.setSelectionRange(end, end);
      }
    }
  }

  function handleHistoryClick(event) {
    const button = event.target.closest
      ? event.target.closest(".lgp-history-item")
      : null;
    if (!button) {
      return;
    }
    const index = Number(button.dataset.historyIndex);
    if (!Number.isInteger(index) || !session.historyRuns[index]) {
      return;
    }
    const entry = session.historyRuns[index];
    session.historyIndex = index;
    session.draft = "";
    refs.input.value = entry.input;
    const end = refs.input.value.length;
    refs.input.focus({ preventScroll: true });
    refs.input.setSelectionRange(end, end);
    setStatus("History command loaded — press Enter to run");
    announce("Loaded command into the input: " + entry.input);
  }

  function clearHistory() {
    session.historyRuns = [];
    session.historyIndex = 0;
    session.draft = "";
    renderHistory();
    setStatus("Command history cleared");
    announce("Command history cleared.");
  }

  function goToNextExercise() {
    if (!session.exercise) {
      return;
    }
    const next = nextExercise(session.exercise.id);
    selectExercise(next.id, { focus: true });
  }

  function selectLevel(level, options) {
    const opts = options || {};
    if (!LEVELS[level]) {
      return;
    }
    const list = exercisesForLevel(level);
    if (!list.length) {
      return;
    }
    const alreadyHere =
      level === session.level &&
      list.some((exercise) => exercise.id === session.exerciseId);
    if (!alreadyHere) {
      selectExercise(list[0].id, { focus: !opts.focusTab });
    }
    if (opts.focusTab) {
      const target = refs.levels.querySelector(
        '[data-level="' + level + '"]'
      );
      if (target) {
        target.focus({ preventScroll: true });
      }
    }
  }

  function handleLevelClick(event) {
    const button = event.target.closest
      ? event.target.closest("[data-level]")
      : null;
    if (!button) {
      return;
    }
    selectLevel(button.dataset.level, { focusTab: false });
  }

  function handleLevelKeydown(event) {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (keys.indexOf(event.key) === -1) {
      return;
    }
    event.preventDefault();
    const current = LEVEL_ORDER.indexOf(session.level);
    let nextIndex = current;
    if (event.key === "ArrowRight") {
      nextIndex = (current + 1) % LEVEL_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (current - 1 + LEVEL_ORDER.length) % LEVEL_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = LEVEL_ORDER.length - 1;
    }
    selectLevel(LEVEL_ORDER[nextIndex], { focusTab: true });
  }

  function handleExerciseListClick(event) {
    const button = event.target.closest
      ? event.target.closest("[data-exercise-id]")
      : null;
    if (!button) {
      return;
    }
    const id = button.dataset.exerciseId;
    if (id === session.exerciseId) {
      refs.input.focus({ preventScroll: true });
      return;
    }
    if (EXERCISE_MAP[id]) {
      selectExercise(id, { focus: true });
    }
  }

  function goToPractice(lessonId) {
    const id = EXERCISE_MAP["beginner:" + lessonId]
      ? "beginner:" + lessonId
      : "beginner:init";
    selectExercise(id, { focus: false });
    const reduce =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    refs.practice.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
    refs.input.focus({ preventScroll: true });
  }

  /* ----------------------------------------------------------------------
     Initialization
     ---------------------------------------------------------------------- */
  function collectRefs() {
    const byId = (id) => document.getElementById(id);
    return {
      practice: byId("lg-practice"),
      panel: byId("lg-panel"),
      whyNeeded: byId("lg-why-needed"),
      whenNeeded: byId("lg-when-needed"),
      expectedOutput: byId("lg-expected-output"),
      practiceTask: byId("lg-practice-task"),
      practiceJump: byId("lg-practice-jump"),
      levels: byId("lgp-levels"),
      levelNote: byId("lgp-level-note"),
      exerciseBadge: byId("lgp-exercise-badge"),
      exerciseProgress: byId("lgp-exercise-progress"),
      exerciseTitle: byId("lgp-exercise-title"),
      exerciseCommand: byId("lgp-exercise-command"),
      exerciseTask: byId("lgp-exercise-task"),
      exerciseStart: byId("lgp-exercise-start"),
      exerciseExpected: byId("lgp-exercise-expected"),
      feedback: byId("lgp-feedback"),
      feedbackTitle: byId("lgp-feedback-title"),
      feedbackText: byId("lgp-feedback-text"),
      hints: byId("lgp-hints"),
      hintList: byId("lgp-hint-list"),
      hintBtn: byId("lgp-hint-btn"),
      exerciseReset: byId("lgp-exercise-reset"),
      nextBtn: byId("lgp-next-exercise"),
      exerciseList: byId("lgp-exercise-list"),
      output: byId("lgp-term-output"),
      termForm: byId("lgp-term-form"),
      termPrompt: byId("lgp-term-prompt"),
      input: byId("lgp-term-input"),
      termClear: byId("lgp-term-clear"),
      termReset: byId("lgp-term-reset"),
      termStatus: byId("lgp-term-status"),
      stateCwd: byId("lgp-state-cwd"),
      stateRepo: byId("lgp-state-repo"),
      stateBranch: byId("lgp-state-branch"),
      stateWorking: byId("lgp-state-working"),
      stateStaged: byId("lgp-state-staged"),
      stateCommits: byId("lgp-state-commits"),
      stateRemote: byId("lgp-state-remote"),
      historyList: byId("lgp-history-list"),
      historyClear: byId("lgp-history-clear"),
      liveRegion: byId("lgp-live-region"),
      summaryList: byId("lgp-summary-list"),
      statLessons: byId("lg-stat-lessons"),
      statExercises: byId("lg-stat-exercises"),
      statAttempts: byId("lg-stat-attempts"),
      statStage: byId("lg-stat-stage"),
      resetProgressBtn: byId("lg-reset-progress"),
      overallProgress: byId("lg-overall-progress"),
      overallFill: byId("lg-overall-progress-fill"),
      progressMessage: byId("lg-progress-message"),
    };
  }

  function bindEvents() {
    refs.termForm.addEventListener("submit", (event) => {
      event.preventDefault();
      runCommand(refs.input.value);
    });
    refs.input.addEventListener("keydown", handleInputKeydown);
    refs.termClear.addEventListener("click", () => clearScreen(false));
    refs.termReset.addEventListener("click", () => resetExercise(true, true));
    refs.exerciseReset.addEventListener("click", () =>
      resetExercise(false, true)
    );
    refs.hintBtn.addEventListener("click", showNextHint);
    refs.nextBtn.addEventListener("click", goToNextExercise);
    refs.exerciseList.addEventListener("click", handleExerciseListClick);
    refs.levels.addEventListener("click", handleLevelClick);
    refs.levels.addEventListener("keydown", handleLevelKeydown);
    refs.historyList.addEventListener("click", handleHistoryClick);
    refs.historyClear.addEventListener("click", clearHistory);
    if (refs.resetProgressBtn) {
      refs.resetProgressBtn.addEventListener("click", handleResetProgress);
    }
    refs.practiceJump.addEventListener("click", () => {
      const lessonId =
        refs.practiceJump.dataset.lesson ||
        (refs.panel && refs.panel.dataset.lesson) ||
        "init";
      goToPractice(lessonId);
    });
  }

  function init() {
    if (initialized) {
      return;
    }
    if (!document.getElementById("lg-practice")) {
      return;
    }
    refs = collectRefs();
    const optionalKeys = new Set([
      "statStage",
      "resetProgressBtn",
    ]);
    const required = Object.keys(refs).filter(
      (key) => !optionalKeys.has(key) && !refs[key]
    );
    if (required.length) {
      return;
    }

    progress = loadProgress();

    bindEvents();
    watchLessonChanges();
    const initialId =
      progress.lastExercise && EXERCISE_MAP[progress.lastExercise]
        ? progress.lastExercise
        : "beginner:init";
    selectExercise(initialId, { initial: true });
    initialized = true;
  }

  function setCapstoneCompleted(completed) {
    if (!progress) {
      progress = loadProgress();
    }
    progress.capstoneCompleted = Boolean(completed);
    saveProgress();
    if (initialized) {
      renderDashboard();
    }
  }

  function getCapstoneCompleted() {
    if (!progress) {
      progress = loadProgress();
    }
    return Boolean(progress.capstoneCompleted);
  }

  window.GitLearningPractice = Object.freeze({
    init,
    setCapstoneCompleted,
    getCapstoneCompleted,
    resetAllProgress,
    STAGES,
    EXERCISES,
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
