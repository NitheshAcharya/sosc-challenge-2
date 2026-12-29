"use strict";

/*
  OpenSource Buddy — Git Learning Guide
  --------------------------------------
  Ten visual, step-by-step lessons for everyday Git commands.

  Nothing here runs real Git commands. Each lesson is a small set of
  pretend repository snapshots ("frames") that are drawn in the same
  four-area diagram used by the Git Command Visualizer:
    Working Directory -> Staging Area -> Local Repository -> Remote Repository

  The module exposes one global function: window.GitLearningGuide.init().
  script.js calls it once the page has loaded.
*/

(function () {
  const STATUS_LABELS = {
    "not-tracked": "not tracked",
    untracked: "untracked",
    modified: "modified",
    staged: "staged",
    clean: "clean",
    updated: "updated",
    old: "old version",
    new: "new",
    merged: "merged",
  };

  const PHASE_LABELS = {
    before: "Before",
    during: "In progress",
    after: "After",
  };

  const AREA_NAMES = ["working", "staging", "local", "remote"];
  const REPLAY_DELAY = 1100;

  const ICONS = {
    working:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z"/></svg>',
    staging:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7.5 12 4l8 3.5-8 3.5-8-3.5Z"/><path d="m4 12 8 3.5 8-3.5"/><path d="m4 16.5 8 3.5 8-3.5"/></svg>',
    local:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
    remote:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18.5h10.2a3.8 3.8 0 0 0 .6-7.55A5.6 5.6 0 0 0 7.1 9.4 4.6 4.6 0 0 0 7 18.5Z"/></svg>',
    file:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5h7l4 4v13H7Z"/><path d="M14 3.5v4h4"/></svg>',
    folder:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z"/></svg>',
  };

  /* ----------------------------------------------------------------------
     Frame helper: fills in the common defaults so each lesson stays readable
     ---------------------------------------------------------------------- */
  function frame(config) {
    const repoExists = config.repoExists !== false;
    const branches =
      config.branches !== undefined
        ? config.branches
        : repoExists
          ? ["main"]
          : [];
    const currentBranch =
      config.currentBranch !== undefined
        ? config.currentBranch
        : repoExists
          ? "main"
          : null;

    return {
      phase: config.phase || "during",
      title: config.title || "",
      description: config.description || "",
      why: config.why || "",
      command: config.command || "",
      highlight: config.highlight || [],
      inspect: Boolean(config.inspect),
      flow: config.flow || [],
      working: config.working || [],
      staging: config.staging || [],
      local: config.local || [],
      remote: config.remote || [],
      repoExists,
      branches,
      currentBranch,
      remoteConnected: Boolean(config.remoteConnected),
      remoteLabel: config.remoteLabel || "",
      tracking: config.tracking || "",
      workingLabel: config.workingLabel || "",
      callout: config.callout || null,
      report: config.report || null,
      graph: config.graph || null,
      timeline: config.timeline || null,
      empty: config.empty || {},
    };
  }

  /* ----------------------------------------------------------------------
     Lesson content
     ---------------------------------------------------------------------- */
  const LESSONS = [
    /* 1. git init -------------------------------------------------------- */
    {
      id: "init",
      command: "git init",
      lessonLabel: "Start a repository",
      category: "Setup",
      syntax: "git init [folder-name]",
      syntaxNote:
        "Run it inside your project folder, or pass a folder name to create a new one.",
      summary:
        "Turns an ordinary project folder into a Git repository. Your files stay where they are, and Git adds a hidden .git folder so it can start tracking changes.",
      before:
        "index.html sits in a normal folder. There is no .git folder, so Git is not tracking anything yet.",
      after:
        "The folder is a Git repository on branch main, with a hidden .git database ready to track files.",
      example: {
        lines: ["mkdir my-project", "cd my-project", "git init"],
        note: "Run these once in a new project folder. Git replies 'Initialized empty Git repository' and creates the hidden .git folder.",
      },
      mistakes: [
        "Running git init inside an already-tracked parent folder by mistake \u2014 run git status first to check where you are.",
        "Deleting the hidden .git folder \u2014 that removes the project's entire local history.",
        "Expecting git init to save your files. It only sets up tracking; you still need git add and git commit.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: an ordinary folder",
          description:
            "index.html lives in a plain folder. There is no .git folder, so Git does not know this project exists yet.",
          why:
            "Before Git can track anything, the folder needs to be initialised as a repository.",
          highlight: ["working"],
          working: [{ type: "file", name: "index.html", status: "not-tracked" }],
          repoExists: false,
          callout: {
            tone: "muted",
            text: "No .git folder yet \u2014 this is just a normal folder.",
          },
        }),
        frame({
          phase: "during",
          title: "Git creates the hidden .git folder",
          description:
            "Running git init creates a hidden .git directory inside the folder and prepares an empty repository on the default branch, main.",
          why:
            "The .git folder is Git's database: it stores settings, branches and every future commit.",
          highlight: ["working", "local"],
          working: [{ type: "file", name: "index.html", status: "not-tracked" }],
          local: [
            {
              type: "repo",
              name: ".git/",
              detail: "hidden repository database",
              isNew: true,
            },
          ],
          branches: ["main"],
          currentBranch: "main",
          callout: {
            tone: "info",
            text: "Creating the hidden .git folder inside your project.",
          },
        }),
        frame({
          phase: "after",
          title: "After: Git is ready to track this folder",
          description:
            "The folder is now a repository on branch main. index.html is visible to Git as an untracked file, waiting for its first git add.",
          why:
            "A local repository and a current branch now exist, so Git can notice file changes and store snapshots when you commit.",
          highlight: ["working", "local"],
          working: [{ type: "file", name: "index.html", status: "untracked" }],
          local: [
            {
              type: "repo",
              name: ".git/",
              detail: "repository ready",
            },
          ],
          callout: {
            tone: "success",
            text: "Repository ready on branch main \u2014 index.html is untracked.",
          },
        }),
      ],
    },

    /* 2. git status ------------------------------------------------------ */
    {
      id: "status",
      command: "git status",
      lessonLabel: "Check changes",
      category: "Inspect",
      syntax: "git status",
      syntaxNote:
        "Read-only: it reports what Git sees and changes nothing. Add --short for a compact view.",
      summary:
        "Shows what is happening in your project right now: which branch you are on, what is staged, what has unstaged edits, and which files Git is not tracking yet.",
      before:
        "Three different file states are present: index.html is staged, README.md is modified, and notes.txt is untracked.",
      after:
        "Git prints a report on branch main, grouped into staged changes, unstaged changes and untracked files. Nothing was changed.",
      example: {
        lines: ["git status", "git status --short"],
        note: "Run git status often. The short form prints one compact line per file: M = modified, A = added, ?? = untracked.",
      },
      mistakes: [
        "Expecting git status to stage or save changes \u2014 it only reports what is there.",
        "Missing that an untracked file is left out of a commit until you run git add.",
        "Ignoring 'Changes not staged for commit': those newer edits will not be committed until staged again.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: three file states exist at once",
          description:
            "The project has staged, modified and untracked files. Here is what is actually sitting in each area before you ask Git for a report.",
          why:
            "git status looks at your working files, staging area and current branch, then describes what it finds.",
          highlight: ["working", "staging"],
          working: [
            { type: "file", name: "README.md", status: "modified" },
            { type: "file", name: "notes.txt", status: "untracked" },
          ],
          staging: [
            { type: "file", name: "index.html", status: "staged" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "muted",
            text: "Staged, modified and untracked files are all in different visual states.",
          },
        }),
        frame({
          phase: "during",
          title: "Git reads the Working Directory and Staging Area",
          description:
            "git status compares your working files with the Staging Area and the latest commit, then groups every difference into a readable report.",
          why:
            "Each difference becomes a line in the report, sorted by what you can do next: commit it, stage it, or add it for the first time.",
          inspect: true,
          highlight: ["working", "staging", "local"],
          working: [
            { type: "file", name: "README.md", status: "modified" },
            { type: "file", name: "notes.txt", status: "untracked" },
          ],
          staging: [
            { type: "file", name: "index.html", status: "staged" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          report: {
            branch: "main",
            sections: [
              {
                label: "Changes to be committed",
                tone: "staged",
                items: ["index.html"],
              },
              {
                label: "Changes not staged for commit",
                tone: "modified",
                items: ["README.md"],
              },
              {
                label: "Untracked files",
                tone: "untracked",
                items: ["notes.txt"],
              },
            ],
          },
          callout: {
            tone: "info",
            text: "Read-only check: Git is inspecting, not moving or saving anything.",
          },
        }),
        frame({
          phase: "after",
          title: "After: Git reports the current state",
          description:
            "Git prints the branch name and all three groups. The files are still exactly where they were \u2014 staging, editing and tracking states are unchanged.",
          why:
            "The report mirrors the exact state you saw before, confirming that git status never changes your project.",
          inspect: true,
          highlight: ["working", "staging", "local"],
          working: [
            { type: "file", name: "README.md", status: "modified" },
            { type: "file", name: "notes.txt", status: "untracked" },
          ],
          staging: [
            { type: "file", name: "index.html", status: "staged" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          report: {
            branch: "main",
            sections: [
              {
                label: "Changes to be committed",
                tone: "staged",
                items: ["index.html"],
              },
              {
                label: "Changes not staged for commit",
                tone: "modified",
                items: ["README.md"],
              },
              {
                label: "Untracked files",
                tone: "untracked",
                items: ["notes.txt"],
              },
            ],
          },
          callout: {
            tone: "success",
            text: "Report only \u2014 nothing was moved, staged or saved.",
          },
        }),
      ],
    },

    /* 3. git add --------------------------------------------------------- */
    {
      id: "add",
      command: "git add",
      lessonLabel: "Stage a change",
      category: "Everyday flow",
      syntax: "git add <file>  |  git add .",
      syntaxNote:
        "Name one or more files, or use a dot (.) to stage everything changed in the current folder and below.",
      summary:
        "Moves selected changes into the Staging Area \u2014 the 'next commit' box. It does not save a snapshot yet; it chooses what will go into the next commit.",
      before:
        "app.js is modified in the Working Directory and the Staging Area is empty. Nothing is ready to commit.",
      after:
        "app.js is staged. The change waits in the Staging Area for git commit, ready to be saved.",
      example: {
        lines: ["git add app.js", "git add .", "git status"],
        note: "Stage one file by name, or stage every changed file in the current folder with a dot. Run git status afterwards to check what is staged.",
      },
      mistakes: [
        "Using git add . without looking: it also stages files you may not want, such as secrets or build output.",
        "Thinking git add saves the change \u2014 only git commit creates a saved snapshot.",
        "Editing a staged file again: the newer edit stays unstaged until you run git add once more.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: app.js is modified, nothing is staged",
          description:
            "You edited app.js in the Working Directory. Git sees the change as modified, but the Staging Area is empty.",
          why:
            "Git separates choosing changes (staging) from saving them (committing).",
          highlight: ["working"],
          working: [{ type: "file", name: "app.js", status: "modified" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          callout: {
            tone: "muted",
            text: "Staging Area is empty \u2014 the edit is not ready to commit yet.",
          },
        }),
        frame({
          phase: "during",
          title: "git add moves the change into the Staging Area",
          description:
            "git add app.js copies the current app.js change from the Working Directory into the Staging Area, ready for the next commit.",
          why:
            "The Staging Area lets you pick exactly which changes belong together in one snapshot.",
          highlight: ["working", "staging"],
          flow: [{ connector: 0, direction: "forward" }],
          working: [{ type: "file", name: "app.js", status: "modified" }],
          staging: [
            { type: "file", name: "app.js", status: "staged", isNew: true },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          callout: {
            tone: "info",
            text: "Change moving: Working Directory \u2192 Staging Area.",
          },
        }),
        frame({
          phase: "after",
          title: "After: app.js is staged and ready to commit",
          description:
            "app.js is now staged. Git shows the change as staged in the Staging Area, and the Working Directory matches the last staged version.",
          why:
            "A staged change will be included the next time you run git commit.",
          highlight: ["staging"],
          working: [{ type: "file", name: "app.js", status: "clean" }],
          staging: [{ type: "file", name: "app.js", status: "staged" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          callout: {
            tone: "success",
            text: "app.js is staged for the next commit.",
          },
        }),
      ],
    },

    /* 4. git commit ------------------------------------------------------ */
    {
      id: "commit",
      command: "git commit",
      lessonLabel: "Save a snapshot",
      category: "Everyday flow",
      syntax: 'git commit -m "message"',
      syntaxNote:
        "The -m flag attaches a short message describing why the change was made.",
      summary:
        "Takes everything in the Staging Area and saves it as a new commit \u2014 a permanent snapshot with a message and a unique ID \u2014 in your Local Repository.",
      before:
        "index.html and styles.css are staged, and the latest commit is 'Add homepage'. The changes are not in history yet.",
      after:
        "A new commit 'Improve navigation' is stored in the Local Repository, the Staging Area is empty, and the working files are clean.",
      example: {
        lines: [
          "git add index.html styles.css",
          'git commit -m "Improve navigation"',
        ],
        note: "Only staged changes go into the commit. Write a short message in the present tense that explains what changed and why.",
      },
      mistakes: [
        "Forgetting git add first: git commit replies that there is nothing staged to commit.",
        "Using a vague message like 'fix' or 'changes' \u2014 explain what changed and why.",
        "Thinking a commit uploads to GitHub. It saves locally until you run git push.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: two files are staged and waiting",
          description:
            "index.html and styles.css are in the Staging Area. The Local Repository still ends at the previous commit, 'Add homepage'.",
          why:
            "A commit is built only from what is in the Staging Area at that moment.",
          highlight: ["staging"],
          working: [
            { type: "file", name: "index.html", status: "clean" },
            { type: "file", name: "styles.css", status: "clean" },
          ],
          staging: [
            { type: "file", name: "index.html", status: "staged" },
            { type: "file", name: "styles.css", status: "staged" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage", head: true },
          ],
          callout: {
            tone: "muted",
            text: "Staged changes are not saved in history yet.",
          },
        }),
        frame({
          phase: "during",
          title: "Staged files become one new snapshot",
          description:
            "Git packages the staged files with your message, creates a unique commit ID, and adds the new commit to the current branch.",
          why:
            "Git stores a complete snapshot, not just a diff, so every commit can be restored later.",
          highlight: ["staging", "local"],
          flow: [{ connector: 1, direction: "forward" }],
          working: [
            { type: "file", name: "index.html", status: "clean" },
            { type: "file", name: "styles.css", status: "clean" },
          ],
          staging: [
            { type: "file", name: "index.html", status: "staged" },
            { type: "file", name: "styles.css", status: "staged" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Improve navigation",
              isNew: true,
            },
          ],
          callout: {
            tone: "info",
            text: "Snapshot moving: Staging Area \u2192 Local Repository.",
          },
        }),
        frame({
          phase: "after",
          title: "After: a new commit is saved locally",
          description:
            "The commit 'Improve navigation' now sits at the top of branch main. The Staging Area is empty and your files match the new snapshot.",
          why:
            "The staged snapshot is now part of history and can be pushed, shared or restored later.",
          highlight: ["local"],
          working: [
            { type: "file", name: "index.html", status: "clean" },
            { type: "file", name: "styles.css", status: "clean" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Improve navigation",
              head: true,
            },
          ],
          callout: {
            tone: "success",
            text: "Commit c3d4e5f saved on main \u2014 Staging Area is clear.",
          },
        }),
      ],
    },

    /* 5. git push -------------------------------------------------------- */
    {
      id: "push",
      command: "git push",
      lessonLabel: "Upload commits",
      category: "Sharing",
      syntax: "git push  |  git push origin main",
      syntaxNote:
        "origin is the remote's nickname and main is the branch to update. After the first push, git push usually works on its own.",
      summary:
        "Uploads commits from your Local Repository to the Remote Repository, so teammates and GitHub can see your saved work.",
      before:
        "Local main has a new commit 'Add contact page' and is ahead of origin/main. The Remote Repository does not have that commit yet.",
      after:
        "Remote main (origin/main) points to the same latest commit as local main. Local and remote are in sync.",
      example: {
        lines: ["git push", "git push origin main"],
        note: "Pushing sends commits, not unstaged edits or staged changes. If the remote has newer commits, run git pull first.",
      },
      mistakes: [
        "Trying to push before committing: push only sends commits, not working files or staged changes.",
        "Pushing to the wrong branch \u2014 check git status or git branch first.",
        "Getting a rejected push because the remote is ahead: run git pull, then push again.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: local main is ahead of remote",
          description:
            "Your Local Repository on main has a new commit, 'Add contact page'. The Remote Repository (origin/main) stops at the previous commit.",
          why:
            "Commits are saved locally first; pushing is a separate step that shares them with the remote.",
          highlight: ["local", "remote"],
          working: [{ type: "file", name: "contact.html", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "muted",
            text: "Local main is 1 commit ahead of origin/main.",
          },
        }),
        frame({
          phase: "during",
          title: "git push sends commits to the remote",
          description:
            "Git uploads the missing local commits to origin and asks the remote to update its main branch.",
          why:
            "Only commits the remote does not already have are transferred, which keeps the push small.",
          highlight: ["local", "remote"],
          flow: [{ connector: 2, direction: "forward" }],
          working: [{ type: "file", name: "contact.html", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              isNew: true,
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "Commits moving: Local Repository \u2192 Remote Repository.",
          },
        }),
        frame({
          phase: "after",
          title: "After: local and remote now match",
          description:
            "origin/main points to 'Add contact page', the same commit as local main. Your work is safely stored on the remote.",
          why:
            "Pushing updated the remote branch, so anyone with access can now fetch or pull your commit.",
          highlight: ["remote"],
          working: [{ type: "file", name: "contact.html", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
              tag: "origin/main",
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "success",
            text: "In sync: local main = origin/main = c3d4e5f.",
          },
        }),
      ],
    },

    /* 6. git pull -------------------------------------------------------- */
    {
      id: "pull",
      command: "git pull",
      lessonLabel: "Download & integrate",
      category: "Sharing",
      syntax: "git pull  |  git pull origin main",
      syntaxNote:
        "It runs git fetch (download new commits) and then integrates them into your current branch.",
      summary:
        "Downloads new commits from the Remote Repository and integrates them into the branch you currently have checked out, usually with a merge or a fast-forward.",
      before:
        "Remote origin/main has a new commit 'Update FAQ' from a teammate, but your local main does not have it yet.",
      after:
        "Local main includes the teammate's commit (integrated with a fast-forward or merge), and the updated files are in your Working Directory.",
      example: {
        lines: ["git pull", "git pull origin main"],
        note: "Commit or stash your own unfinished changes first so the integration has a clean place to land.",
      },
      mistakes: [
        "Pulling with uncommitted edits that clash with incoming changes \u2014 commit or stash first.",
        "Forgetting that git pull updates your current branch, not another branch.",
        "Expecting git pull to upload local commits \u2014 uploading is git push.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: remote has a commit you do not have",
          description:
            "A teammate pushed commit d4e5f6a 'Update FAQ' to origin/main. Your local main still ends at c3d4e5f, so your branch is behind.",
          why:
            "Your local history only changes when you pull or fetch; Git does not silently rewrite it.",
          highlight: ["local", "remote"],
          working: [{ type: "file", name: "faq.md", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page", head: true },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page" },
            {
              type: "commit",
              hash: "d4e5f6a",
              message: "Update FAQ",
              tag: "teammate",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "muted",
            text: "Local main is 1 commit behind origin/main.",
          },
        }),
        frame({
          phase: "during",
          title: "Step 1 \u2014 Git downloads the remote commits",
          description:
            "git pull first fetches the new commit from origin. origin/main moves forward to d4e5f6a, but your local main has not moved yet.",
          why:
            "Fetching downloads updates without changing your current branch, so it is safe to inspect what arrived.",
          highlight: ["remote", "local"],
          flow: [{ connector: 2, direction: "backward" }],
          working: [{ type: "file", name: "faq.md", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page", head: true },
          ],
          tracking: "origin/main \u2192 d4e5f6a (downloaded)",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page" },
            {
              type: "commit",
              hash: "d4e5f6a",
              message: "Update FAQ",
              tag: "teammate",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "Downloaded from Remote Repository: origin/main now points to d4e5f6a.",
          },
        }),
        frame({
          phase: "during",
          title: "Step 2 \u2014 Git integrates the changes into main",
          description:
            "Git combines the downloaded commit with your current branch, main. Local main now includes 'Update FAQ' and the newer FAQ.md is checked out into your Working Directory.",
          why:
            "Pull integrates the fetched commits into the branch you have checked out (a fast-forward here, or a merge commit if both sides changed), so your files and history match the remote.",
          highlight: ["remote", "local", "working"],
          flow: [{ connector: 2, direction: "backward" }],
          working: [
            {
              type: "file",
              name: "faq.md",
              status: "updated",
              isNew: true,
            },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page" },
            {
              type: "commit",
              hash: "d4e5f6a",
              message: "Update FAQ",
              isNew: true,
              head: true,
            },
          ],
          tracking: "origin/main \u2192 d4e5f6a (downloaded)",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page" },
            {
              type: "commit",
              hash: "d4e5f6a",
              message: "Update FAQ",
              tag: "teammate",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "Remote changes brought into the Local Repository, then integrated into your current branch (main).",
          },
        }),
        frame({
          phase: "after",
          title: "After: local main is up to date",
          description:
            "Your local main and origin/main both point to d4e5f6a, and the teammate's FAQ change is in your Working Directory. No extra merge step is needed for this fast-forward pull.",
          why:
            "Pull downloaded the remote work and integrated it into main, so your branch now contains the teammate's commit.",
          highlight: ["local"],
          working: [{ type: "file", name: "faq.md", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page" },
            { type: "commit", hash: "d4e5f6a", message: "Update FAQ", head: true },
          ],
          tracking: "origin/main \u2192 d4e5f6a",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            { type: "commit", hash: "c3d4e5f", message: "Add contact page" },
            {
              type: "commit",
              hash: "d4e5f6a",
              message: "Update FAQ",
              tag: "teammate",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "success",
            text: "Pulled and integrated into main \u2014 local and remote are back in sync.",
          },
        }),
      ],
    },

    /* 7. git clone ------------------------------------------------------- */
    {
      id: "clone",
      command: "git clone",
      lessonLabel: "Copy a repository",
      category: "Setup",
      syntax: "git clone <repository-url> [folder-name]",
      syntaxNote:
        "The URL can be HTTPS or SSH; the optional folder name defaults to the repository name.",
      summary:
        "Copies an existing remote repository to your computer: it creates a new folder, downloads the full history, sets up origin, and checks out the latest files.",
      before:
        "A repository exists on the remote (origin) with two commits. There is no local copy on this computer yet.",
      after:
        "A new local folder holds the full history in its Local Repository, origin is connected, and the latest files are checked out in the Working Directory.",
      example: {
        lines: [
          "git clone https://github.com/octocat/Hello-World.git",
          "cd Hello-World",
        ],
        note: "Clone once per project. Afterwards use git pull to get new changes \u2014 you do not need to clone the project again.",
      },
      mistakes: [
        "Cloning into an existing non-empty folder with the same name \u2014 Git refuses unless the folder is empty.",
        "Using the GitHub webpage URL instead of the clone URL shown under the Code button.",
        "Cloning the same repository into many folders instead of navigating into the first clone and pulling.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: the repository lives only on the remote",
          description:
            "origin (on GitHub) holds two commits and the project files. On this computer there is no project folder yet.",
          why:
            "Cloning is how you get an existing project and its history for the first time.",
          highlight: ["remote"],
          repoExists: false,
          remoteLabel: "source on GitHub",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add README", head: true },
          ],
          empty: {
            working: "No project folder on this computer yet.",
            local: "No local repository yet.",
          },
          callout: {
            tone: "muted",
            text: "No local copy on this computer yet.",
          },
        }),
        frame({
          phase: "during",
          title: "Step 1 \u2014 Clone downloads the repository",
          description:
            "git clone creates a new folder named Hello-World, downloads all commits and branches from the remote into a new Local Repository, and saves the remote URL as origin.",
          why:
            "Copying the full repository gives you the complete history, not just the latest files.",
          highlight: ["remote", "local"],
          flow: [{ connector: 2, direction: "backward" }],
          workingLabel: "new folder: Hello-World/",
          working: [],
          empty: {
            working: "Folder created \u2014 files arrive in the next step.",
          },
          local: [
            {
              type: "commit",
              hash: "a1b2c3d",
              message: "Initial commit",
              isNew: true,
            },
            {
              type: "commit",
              hash: "b2c3d4e",
              message: "Add README",
              head: true,
              isNew: true,
            },
          ],
          tracking: "origin/main \u2192 b2c3d4e",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add README", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "Copying: Remote Repository \u2192 new Local Repository inside Hello-World/.",
          },
        }),
        frame({
          phase: "during",
          title: "Step 2 \u2014 Git checks out the latest files",
          description:
            "Git fills the new Working Directory with the latest snapshot, so README.md and index.html appear in the project folder, ready to edit.",
          why:
            "The Local Repository stores the history; checkout copies the newest snapshot into normal files you can open and change.",
          highlight: ["working", "local"],
          workingLabel: "new folder: Hello-World/",
          working: [
            {
              type: "file",
              name: "README.md",
              status: "clean",
              isNew: true,
            },
            {
              type: "file",
              name: "index.html",
              status: "clean",
              isNew: true,
            },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add README", head: true },
          ],
          tracking: "origin/main \u2192 b2c3d4e",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add README", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "Latest snapshot checked out into the new Working Directory.",
          },
        }),
        frame({
          phase: "after",
          title: "After: a complete local copy is ready",
          description:
            "Your new Hello-World folder is a repository on branch main. It has the full history, an origin remote, and the latest files ready to edit.",
          why:
            "Clone set up everything in one command: files, history, current branch and the origin connection.",
          highlight: ["working", "local"],
          workingLabel: "new folder: Hello-World/",
          working: [
            { type: "file", name: "README.md", status: "clean" },
            { type: "file", name: "index.html", status: "clean" },
          ],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add README", head: true },
          ],
          tracking: "origin/main \u2192 b2c3d4e",
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add README", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "success",
            text: "Cloned: files + full history + origin are ready in Hello-World/.",
          },
        }),
      ],
    },

    /* 8. git branch ------------------------------------------------------ */
    {
      id: "branch",
      command: "git branch",
      lessonLabel: "Create a branch",
      category: "Branching",
      syntax: "git branch [branch-name]",
      syntaxNote:
        "With no name it lists branches; with a name it creates a new branch at your current commit. git switch -c <name> creates and switches in one step.",
      summary:
        "Creates a separate line of work starting from the current commit. You can try a new feature on feature/login without changing main until you merge it.",
      before:
        "Only main exists, pointing at c2. HEAD points to main, so new commits would move main.",
      after:
        "main and feature/login both exist. feature/login can move ahead independently while main stays safely at c2.",
      example: {
        lines: ["git branch feature/login", "git switch feature/login"],
        note: "A branch is just a movable pointer to a commit, so creating one is instant and cheap.",
      },
      mistakes: [
        "Creating a branch and forgetting to switch to it \u2014 commits still go to the branch you are on.",
        "Expecting a new branch to be empty: it starts from the current commit and shares its history.",
        "Deleting a branch before its commits are merged \u2014 those commits can become hard to find.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: only main exists",
          description:
            "main points to the latest commit, c2. HEAD means 'you are here', and it points to main.",
          why:
            "A branch is a movable label on a commit; before creating another one, all work happens on main.",
          highlight: ["local"],
          working: [{ type: "file", name: "index.html", status: "clean" }],
          local: [],
          branches: ["main"],
          currentBranch: "main",
          graph: {
            lanes: [
              {
                name: "main",
                current: true,
                note: "HEAD is here",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                ],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "muted",
            text: "HEAD \u2192 main. Only one branch exists so far.",
          },
        }),
        frame({
          phase: "during",
          title: "Git creates a new pointer called feature/login",
          description:
            "git branch feature/login adds a second branch label at the same commit as main. No files change, and you are still on main.",
          why:
            "A branch only records a commit ID; creating it does not copy files or history.",
          highlight: ["local"],
          working: [{ type: "file", name: "index.html", status: "clean" }],
          local: [],
          branches: ["main", "feature/login"],
          currentBranch: "main",
          graph: {
            lanes: [
              {
                name: "main",
                current: true,
                note: "HEAD is here",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                ],
              },
              {
                name: "feature/login",
                tone: "feature",
                isNew: true,
                note: "new branch pointer",
                commits: [{ id: "c2", label: "same commit as main" }],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "New branch pointer created at c2 \u2014 you are still on main.",
          },
        }),
        frame({
          phase: "during",
          title: "Switch to the new branch and make a commit",
          description:
            "After switching with git switch feature/login and committing, feature/login moves to a new commit c3 while main stays at c2.",
          why:
            "Each branch has its own pointer. Committing on feature/login moves only that branch, so main stays untouched.",
          command: "git switch feature/login",
          highlight: ["local"],
          working: [
            {
              type: "file",
              name: "login.html",
              status: "clean",
              isNew: true,
            },
          ],
          local: [],
          branches: ["main", "feature/login"],
          currentBranch: "feature/login",
          graph: {
            lanes: [
              {
                name: "main",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                ],
              },
              {
                name: "feature/login",
                tone: "feature",
                current: true,
                note: "HEAD moved here",
                commits: [
                  { id: "c2", label: "branches from here" },
                  { id: "c3", label: "Add login form", isNew: true },
                ],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "HEAD \u2192 feature/login. The new commit c3 lands only on the feature branch.",
          },
        }),
        frame({
          phase: "after",
          title: "After: main and a separate feature branch",
          description:
            "main stays at c2 and feature/login is at c3. Both branches share history up to c2, and you can switch between them at any time.",
          why:
            "Branches let you isolate work in progress: feature/login can change freely while main remains a stable copy.",
          highlight: ["local"],
          working: [{ type: "file", name: "login.html", status: "clean" }],
          local: [],
          branches: ["main", "feature/login"],
          currentBranch: "feature/login",
          graph: {
            lanes: [
              {
                name: "main",
                note: "safe at c2",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                ],
              },
              {
                name: "feature/login",
                tone: "feature",
                current: true,
                note: "HEAD is here",
                commits: [
                  { id: "c2", label: "shared base" },
                  { id: "c3", label: "Add login form" },
                ],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "success",
            text: "Two branches exist: main at c2 and feature/login at c3.",
          },
        }),
      ],
    },

    /* 9. git merge ------------------------------------------------------- */
    {
      id: "merge",
      command: "git merge",
      lessonLabel: "Combine work",
      category: "Branching",
      syntax: "git merge <branch-name>",
      syntaxNote:
        "Run it while you are on the branch that should receive the changes (often main), then name the branch to bring in.",
      summary:
        "Combines another branch's commits into your current branch. Git moves your branch forward and creates a merge commit when both branches have new work.",
      before:
        "You are on main with its own commit c3. feature/login has two extra commits f1 and f2 from the shared base c2.",
      after:
        "main includes both feature commits plus merge commit m1 joining the two lines of work. feature/login can be deleted later.",
      example: {
        lines: ["git switch main", "git merge feature/login"],
        note: "Switch to the branch that should receive the work first. If both branches changed the same lines, Git pauses and asks you to resolve a conflict.",
      },
      mistakes: [
        "Merging from the wrong branch \u2014 git merge brings the named branch into your current branch.",
        "Expecting the feature branch to disappear: merge keeps it until you delete it with git branch -d.",
        "Panicking at a conflict: edit the marked files, git add them, then commit to finish the merge.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: feature/login has work main does not have",
          description:
            "main points to c3 ('Fix footer'). feature/login branched from c2 and added f1 and f2, which main does not have yet.",
          why:
            "Merging starts from the branch you are on, so check out the branch that should receive the work first.",
          highlight: ["local"],
          working: [
            { type: "file", name: "index.html", status: "clean" },
            { type: "file", name: "login.html", status: "clean" },
          ],
          local: [],
          branches: ["main", "feature/login"],
          currentBranch: "main",
          graph: {
            lanes: [
              {
                name: "main",
                current: true,
                note: "HEAD is here",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                  { id: "c3", label: "Fix footer" },
                ],
              },
              {
                name: "feature/login",
                tone: "feature",
                note: "2 commits ahead",
                commits: [
                  { id: "c2", label: "shared base" },
                  { id: "f1", label: "Add login form" },
                  { id: "f2", label: "Validate email" },
                ],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage" },
            { type: "commit", hash: "c3", message: "Fix footer", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "muted",
            text: "HEAD \u2192 main. Both branches have new commits since c2.",
          },
        }),
        frame({
          phase: "during",
          title: "Git combines both lines of work",
          description:
            "Git traces both branches back to their shared base c2, replays the feature work alongside main's commit, and creates merge commit m1 with two parents: c3 and f2.",
          why:
            "Because both branches moved forward, Git records the combination in a merge commit so neither line of history is lost.",
          highlight: ["local"],
          working: [
            { type: "file", name: "index.html", status: "clean" },
            { type: "file", name: "login.html", status: "clean" },
          ],
          local: [],
          branches: ["main", "feature/login"],
          currentBranch: "main",
          graph: {
            lanes: [
              {
                name: "main",
                current: true,
                note: "receiving the merge",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                  { id: "c3", label: "Fix footer" },
                  {
                    id: "m1",
                    label: "Merge feature/login",
                    isNew: true,
                    merge: true,
                  },
                ],
              },
              {
                name: "feature/login",
                tone: "feature",
                merged: true,
                note: "being merged into main",
                commits: [
                  { id: "f1", label: "Add login form" },
                  { id: "f2", label: "Validate email" },
                ],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage" },
            { type: "commit", hash: "c3", message: "Fix footer", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "info",
            text: "Combining feature/login \u2192 main with a new merge commit m1.",
          },
        }),
        frame({
          phase: "after",
          title: "After: feature/login is merged into main",
          description:
            "main now reaches all the work: the footer fix, both login commits, and merge commit m1. feature/login still exists until you delete it with git branch -d feature/login.",
          why:
            "The merge commit ties both histories together, so main contains everything while the feature branch remains available for reference.",
          highlight: ["local"],
          working: [
            { type: "file", name: "index.html", status: "clean" },
            { type: "file", name: "login.html", status: "clean" },
          ],
          local: [],
          branches: ["main", "feature/login"],
          currentBranch: "main",
          graph: {
            lanes: [
              {
                name: "main",
                current: true,
                note: "HEAD is here",
                commits: [
                  { id: "c1", label: "Initial commit" },
                  { id: "c2", label: "Add homepage" },
                  { id: "c3", label: "Fix footer" },
                  {
                    id: "m1",
                    label: "Merge feature/login",
                    merge: true,
                  },
                ],
              },
              {
                name: "feature/login",
                tone: "feature",
                merged: true,
                note: "merged into main",
                commits: [
                  { id: "f1", label: "Add login form" },
                  { id: "f2", label: "Validate email" },
                ],
              },
            ],
          },
          remote: [
            { type: "commit", hash: "c1", message: "Initial commit" },
            { type: "commit", hash: "c2", message: "Add homepage" },
            { type: "commit", hash: "c3", message: "Fix footer", head: true },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          callout: {
            tone: "success",
            text: "Merged: main contains feature/login plus merge commit m1.",
          },
        }),
      ],
    },

    /* 10. git log -------------------------------------------------------- */
    {
      id: "log",
      command: "git log",
      lessonLabel: "View history",
      category: "Inspect",
      syntax: "git log  |  git log --oneline",
      syntaxNote:
        "--oneline shows one compact line per commit; plain git log shows full details like author and date.",
      summary:
        "Shows the commit history of the branch you are on, newest first, with author, date and message. It is read-only and never changes your files.",
      before:
        "main has three commits linked newest to oldest. You have not looked at the history yet.",
      after:
        "git log prints the commits newest first with their IDs and messages. The timeline shows the same history from oldest to newest, ending at HEAD.",
      example: {
        lines: ["git log", "git log --oneline", "git log --oneline --graph"],
        note: "Use --oneline for a compact view and --graph to see branches. Add --author to filter by a person.",
      },
      mistakes: [
        "Thinking git log shows unstaged or staged changes \u2014 it only shows commits; use git status for local changes.",
        "Wondering why a new commit is missing: make sure you committed it and are on the branch that contains it.",
        "Trying to edit history with git log \u2014 it is read-only; use git show to inspect a commit's details.",
      ],
      steps: [
        frame({
          phase: "before",
          title: "Before: three commits are stored on main",
          description:
            "The Local Repository holds three commits, each linking to the commit before it. HEAD \u2192 main marks the newest commit.",
          why:
            "Every commit stores its parent's ID, forming a chain that git log can follow backwards.",
          highlight: ["local"],
          inspect: true,
          working: [{ type: "file", name: "index.html", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          timeline: {
            nodes: [
              { hash: "a1b2c3d", message: "Initial commit", time: "2 days ago" },
              { hash: "b2c3d4e", message: "Add homepage", time: "Yesterday" },
              {
                hash: "c3d4e5f",
                message: "Add contact page",
                time: "1 hour ago",
                current: true,
                tag: "HEAD \u2192 main",
              },
            ],
            focusLast: false,
          },
          callout: {
            tone: "muted",
            text: "3 commits on main \u2014 newest is c3d4e5f.",
          },
        }),
        frame({
          phase: "during",
          title: "git log walks the history backwards",
          description:
            "Starting from HEAD, Git follows each commit to its parent and collects the details: commit ID, author, date and message. Newest commits appear first in the terminal.",
          why:
            "Each commit points to its parent, so Git can trace the whole chain without changing any commit.",
          highlight: ["local"],
          inspect: true,
          working: [{ type: "file", name: "index.html", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          timeline: {
            nodes: [
              { hash: "a1b2c3d", message: "Initial commit", time: "2 days ago" },
              { hash: "b2c3d4e", message: "Add homepage", time: "Yesterday" },
              {
                hash: "c3d4e5f",
                message: "Add contact page",
                time: "1 hour ago",
                current: true,
                tag: "HEAD \u2192 main",
              },
            ],
            focusLast: true,
          },
          callout: {
            tone: "info",
            text: "Read-only: git log reads history from newest back to oldest.",
          },
        }),
        frame({
          phase: "after",
          title: "After: the commit timeline is shown",
          description:
            "git log lists c3d4e5f first, then b2c3d4e, then a1b2c3d. The timeline below shows the same commits left to right from oldest to newest, ending at HEAD.",
          why:
            "You can now see when and why each change was saved, and copy a commit ID to inspect that snapshot with git show.",
          highlight: ["local"],
          inspect: true,
          working: [{ type: "file", name: "index.html", status: "clean" }],
          local: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remote: [
            { type: "commit", hash: "a1b2c3d", message: "Initial commit" },
            { type: "commit", hash: "b2c3d4e", message: "Add homepage" },
            {
              type: "commit",
              hash: "c3d4e5f",
              message: "Add contact page",
              head: true,
            },
          ],
          remoteConnected: true,
          remoteLabel: "origin",
          timeline: {
            nodes: [
              { hash: "a1b2c3d", message: "Initial commit", time: "2 days ago" },
              { hash: "b2c3d4e", message: "Add homepage", time: "Yesterday" },
              {
                hash: "c3d4e5f",
                message: "Add contact page",
                time: "1 hour ago",
                current: true,
                tag: "HEAD \u2192 main",
              },
            ],
            focusLast: true,
          },
          callout: {
            tone: "success",
            text: "Full history shown \u2014 nothing in the repository changed.",
          },
        }),
      ],
    },
  ];

  /* ----------------------------------------------------------------------
     Module state and DOM references
     ---------------------------------------------------------------------- */
  let activeLesson = null;
  let lessonIndex = 0;
  let stepIndex = 0;
  let replaying = false;
  let replayTimer = null;
  let playbackSpeed = 1;
  let initialized = false;

  let elements = {};
  let areaCards = {};
  let flowConnectors = {};

  /* ----------------------------------------------------------------------
     Small DOM helpers
     ---------------------------------------------------------------------- */
  function createElement(tagName, className, text) {
    const element = document.createElement(tagName);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  function createIcon(iconName) {
    const wrapper = createElement("span", "lg-chip-icon");
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.innerHTML = ICONS[iconName] || ICONS.file;
    return wrapper;
  }

  function getLesson(lessonId) {
    return LESSONS.find((lesson) => lesson.id === lessonId) || LESSONS[0];
  }

  /* ----------------------------------------------------------------------
     Rendering chips inside the four areas
     ---------------------------------------------------------------------- */
  function renderItem(item) {
    if (item.type === "commit") {
      const row = createElement(
        "li",
        `lg-chip lg-chip--commit${item.isNew ? " is-new" : ""}`
      );
      const mark = createElement("span", "lg-commit-mark");
      mark.setAttribute("aria-hidden", "true");

      const body = createElement("span", "lg-commit-body");
      const message = createElement("span", "lg-commit-message", item.message);
      const meta = createElement("span", "lg-commit-meta");

      meta.appendChild(createElement("code", "lg-commit-hash", item.hash));

      if (item.kind === "merge") {
        meta.appendChild(
          createElement("span", "lg-commit-tag is-merge", "merge commit")
        );
      }

      if (item.tag) {
        meta.appendChild(createElement("span", "lg-commit-tag", item.tag));
      }

      if (item.head) {
        meta.appendChild(createElement("span", "lg-commit-tag is-head", "HEAD"));
      }

      body.append(message, meta);
      row.append(mark, body);
      return row;
    }

    if (item.type === "folder" || item.type === "repo") {
      const isRepo = item.type === "repo";
      const row = createElement(
        "li",
        `lg-chip lg-chip--folder${isRepo ? " lg-chip--repo" : ""}${
          item.isNew ? " is-new" : ""
        }`
      );
      row.appendChild(createIcon(isRepo ? "local" : "folder"));

      const textWrap = createElement("span", "lg-chip-text");
      textWrap.appendChild(createElement("code", "lg-chip-name", item.name));

      if (item.detail) {
        textWrap.appendChild(
          createElement("span", "lg-chip-detail", item.detail)
        );
      }

      row.appendChild(textWrap);

      if (item.isNew) {
        row.appendChild(createElement("span", "lg-status lg-status--new", "new"));
      }

      return row;
    }

    const statusKey = STATUS_LABELS[item.status] ? item.status : "untracked";
    const statusLabel = STATUS_LABELS[statusKey];
    const row = createElement(
      "li",
      `lg-chip lg-chip--file lg-chip--${statusKey}${item.isNew ? " is-new" : ""}`
    );

    row.appendChild(createIcon("file"));

    const textWrap = createElement("span", "lg-chip-text");
    textWrap.appendChild(createElement("code", "lg-chip-name", item.name));

    if (item.detail) {
      textWrap.appendChild(createElement("span", "lg-chip-detail", item.detail));
    }

    row.appendChild(textWrap);
    row.appendChild(
      createElement("span", `lg-status lg-status--${statusKey}`, statusLabel)
    );

    return row;
  }

  function emptyMessageFor(areaName, currentFrame) {
    if (currentFrame.empty[areaName]) {
      return currentFrame.empty[areaName];
    }

    if (areaName === "working") {
      return "No files here yet.";
    }

    if (areaName === "staging") {
      return "Nothing staged yet.";
    }

    if (areaName === "local") {
      return currentFrame.repoExists ? "No commits yet." : "No local repository yet.";
    }

    return currentFrame.remoteConnected || currentFrame.remoteLabel
      ? "Nothing here yet."
      : "No remote connected yet.";
  }

  /* ----------------------------------------------------------------------
     Branch and merge graph (shown inside the Local Repository area)
     ---------------------------------------------------------------------- */
  function renderGraph(currentFrame) {
    const graph = createElement("div", "lg-graph");

    currentFrame.graph.lanes.forEach((lane) => {
      const tone = lane.tone || (lane.name === "main" ? "main" : "feature");
      const laneElement = createElement(
        "div",
        `lg-lane lg-lane--${tone}${lane.isNew ? " is-new" : ""}${
          lane.current ? " is-current" : ""
        }${lane.merged ? " is-merged" : ""}`
      );

      const head = createElement("div", "lg-lane-head");
      const branchLabel = lane.current
        ? `HEAD \u2192 ${lane.name}`
        : lane.name;
      head.appendChild(
        createElement(
          "span",
          `lg-branch-chip${lane.current ? " is-head" : ""}${
            tone === "feature" ? " is-feature" : ""
          }`,
          branchLabel
        )
      );

      if (lane.note) {
        head.appendChild(createElement("span", "lg-lane-note", lane.note));
      }

      const track = createElement("ol", "lg-lane-track");

      (lane.commits || []).forEach((node) => {
        const nodeElement = createElement(
          "li",
          `lg-graph-node${node.isNew ? " is-new" : ""}${
            node.merge ? " is-merge" : ""
          }`
        );
        const titleText = node.label
          ? `${node.id} \u2014 ${node.label}`
          : node.id;
        nodeElement.setAttribute("title", titleText);

        const dot = createElement("span", "lg-graph-dot");
        dot.setAttribute("aria-hidden", "true");

        nodeElement.append(
          dot,
          createElement("code", "", node.id),
          createElement("span", "lg-graph-label", node.label || "")
        );
        track.appendChild(nodeElement);
      });

      laneElement.append(head, track);
      graph.appendChild(laneElement);
    });

    const row = createElement("li", "lg-graph-item");
    row.appendChild(graph);
    return row;
  }

  /* ----------------------------------------------------------------------
     Extra panels: status report and commit timeline
     ---------------------------------------------------------------------- */
  function renderReport(report) {
    const box = createElement("div", "lg-report");
    box.appendChild(
      createElement("p", "lg-report-branch", `On branch ${report.branch}`)
    );

    const sections = createElement("div", "lg-report-sections");

    report.sections.forEach((section) => {
      const block = createElement(
        "section",
        `lg-report-section lg-report-section--${section.tone}`
      );
      block.appendChild(
        createElement("p", "lg-report-label", section.label)
      );

      const list = createElement("ul", "lg-report-list");

      section.items.forEach((item) => {
        list.appendChild(createElement("li", "", item));
      });

      block.appendChild(list);
      sections.appendChild(block);
    });

    box.appendChild(sections);
    return box;
  }

  function renderTimeline(timeline) {
    const box = createElement("div", "lg-timeline");

    const head = createElement("div", "lg-extra-head");
    head.appendChild(
      createElement("p", "lg-extra-title", "Commit timeline")
    );
    head.appendChild(
      createElement("p", "lg-extra-hint", "oldest \u2192 newest")
    );
    box.appendChild(head);

    const track = createElement("ol", "lg-timeline-track");
    track.style.setProperty("--count", String(timeline.nodes.length));

    timeline.nodes.forEach((node, index) => {
      const isFocus = Boolean(
        timeline.focusLast && index === timeline.nodes.length - 1
      );
      const item = createElement(
        "li",
        `lg-timeline-node${node.current ? " is-current" : ""}${
          node.isNew ? " is-new" : ""
        }${isFocus ? " is-focus" : ""}`
      );

      item.append(
        createElement("code", "lg-timeline-hash", node.hash),
        createElement("span", "lg-timeline-message", node.message),
        createElement("span", "lg-timeline-time", node.time)
      );

      if (node.tag) {
        item.appendChild(
          createElement("span", "lg-timeline-tag", node.tag)
        );
      }

      track.appendChild(item);
    });

    box.appendChild(track);
    return box;
  }

  function renderExtra(currentFrame) {
    elements.extra.replaceChildren();

    if (currentFrame.report) {
      elements.extra.appendChild(renderReport(currentFrame.report));
    }

    if (currentFrame.timeline) {
      elements.extra.appendChild(renderTimeline(currentFrame.timeline));
    }
  }

  /* ----------------------------------------------------------------------
     Rendering the four Git areas
     ---------------------------------------------------------------------- */
  function renderAreaList(areaName, currentFrame) {
    const list = elements[`${areaName}Items`];
    list.replaceChildren();

    if (areaName === "local" && currentFrame.graph) {
      list.appendChild(renderGraph(currentFrame));
      return;
    }

    const items = currentFrame[areaName];

    if (!items || items.length === 0) {
      list.appendChild(
        createElement(
          "li",
          "lg-empty",
          emptyMessageFor(areaName, currentFrame)
        )
      );
      return;
    }

    items.forEach((item) => list.appendChild(renderItem(item)));
  }

  function renderLocalMeta(currentFrame) {
    elements.localMeta.replaceChildren();

    if (currentFrame.repoExists && !currentFrame.graph) {
      currentFrame.branches.forEach((branch) => {
        const isCurrent = branch === currentFrame.currentBranch;
        elements.localMeta.appendChild(
          createElement(
            "span",
            `lg-branch-chip${isCurrent ? " is-head" : ""}`,
            isCurrent ? `HEAD \u2192 ${branch}` : branch
          )
        );
      });
    }

    if (currentFrame.tracking) {
      elements.localMeta.appendChild(
        createElement("span", "lg-tracking-chip", currentFrame.tracking)
      );
    }
  }

  function renderRemoteMeta(currentFrame) {
    elements.remoteMeta.replaceChildren();

    if (currentFrame.remoteConnected) {
      elements.remoteMeta.appendChild(
        createElement("span", "lg-connection-chip is-on", "origin connected")
      );
    } else if (currentFrame.remoteLabel) {
      elements.remoteMeta.appendChild(
        createElement("span", "lg-connection-chip", currentFrame.remoteLabel)
      );
    } else {
      elements.remoteMeta.appendChild(
        createElement("span", "lg-connection-chip", "not connected yet")
      );
    }
  }

  function renderWorkingMeta(currentFrame) {
    elements.workingMeta.replaceChildren();

    if (currentFrame.workingLabel) {
      elements.workingMeta.appendChild(
        createElement("span", "lg-folder-chip", currentFrame.workingLabel)
      );
    }
  }

  function renderDiagram(currentFrame) {
    AREA_NAMES.forEach((areaName) => {
      const card = areaCards[areaName];
      const isHighlighted = currentFrame.highlight.includes(areaName);

      card.classList.toggle("is-active", isHighlighted && !currentFrame.inspect);
      card.classList.toggle(
        "is-inspecting",
        isHighlighted && currentFrame.inspect
      );

      renderAreaList(areaName, currentFrame);
    });

    renderWorkingMeta(currentFrame);
    renderLocalMeta(currentFrame);
    renderRemoteMeta(currentFrame);

    Object.keys(flowConnectors).forEach((connectorNumber) => {
      const connector = flowConnectors[connectorNumber];
      const motion = currentFrame.flow.find(
        (item) => String(item.connector) === String(connectorNumber)
      );

      connector.classList.toggle("is-flowing", Boolean(motion));
      connector.classList.toggle(
        "is-backward",
        Boolean(motion && motion.direction === "backward")
      );
    });

    elements.diagram.dataset.lesson = activeLesson.id;
    elements.diagram.dataset.phase = currentFrame.phase;

    if (currentFrame.callout) {
      elements.callout.hidden = false;
      elements.callout.className = `lg-callout is-${
        currentFrame.callout.tone || "info"
      }`;
      elements.callout.textContent = currentFrame.callout.text;
    } else {
      elements.callout.hidden = true;
      elements.callout.textContent = "";
    }

    renderExtra(currentFrame);
  }

  /* ----------------------------------------------------------------------
     Lesson header, step copy, progress and controls
     ---------------------------------------------------------------------- */
  function renderLessonHeader() {
    const exampleText = activeLesson.example.lines.join("\n");

    elements.lessonIndex.textContent = `Lesson ${String(lessonIndex + 1).padStart(
      2,
      "0"
    )} / ${String(LESSONS.length).padStart(2, "0")}`;
    elements.lessonCategory.textContent = activeLesson.category;
    elements.commandName.textContent = activeLesson.command;
    elements.summary.textContent = activeLesson.summary;
    elements.syntax.textContent = activeLesson.syntax;
    elements.syntaxNote.textContent = activeLesson.syntaxNote;
    elements.beforeText.textContent = activeLesson.before;
    elements.afterText.textContent = activeLesson.after;
    elements.example.textContent = exampleText;
    elements.exampleNote.textContent = activeLesson.example.note;

    elements.mistakesList.replaceChildren();
    activeLesson.mistakes.forEach((mistake) => {
      elements.mistakesList.appendChild(createElement("li", "", mistake));
    });

    elements.panel.setAttribute("aria-labelledby", `lg-tab-${activeLesson.id}`);
  }

  function renderStepDots(totalSteps) {
    elements.stepDots.replaceChildren();

    activeLesson.steps.forEach((step, index) => {
      const dot = createElement("button", "lg-dot");
      dot.type = "button";
      dot.textContent = String(index + 1);
      dot.setAttribute(
        "aria-label",
        `Step ${index + 1} of ${totalSteps}: ${step.title}`
      );

      if (index === stepIndex) {
        dot.classList.add("is-current");
        dot.setAttribute("aria-current", "step");
      } else if (index < stepIndex) {
        dot.classList.add("is-done");
      }

      dot.addEventListener("click", () => {
        if (index === stepIndex) {
          return;
        }
        stopReplay(false);
        stepIndex = index;
        renderStep({ announce: true });
      });

      elements.stepDots.appendChild(dot);
    });
  }

  function renderStepCopy(currentFrame, totalSteps) {
    elements.phase.textContent = PHASE_LABELS[currentFrame.phase] || "Step";
    elements.phase.className = `lg-phase is-${currentFrame.phase}`;
    elements.stepCounter.textContent = `Step ${stepIndex + 1} of ${totalSteps}`;
    elements.stepTitle.textContent = currentFrame.title;
    elements.stepDescription.textContent = currentFrame.description;
    elements.terminalCommand.textContent =
      currentFrame.command || activeLesson.command;

    const progressPercent = ((stepIndex + 1) / totalSteps) * 100;
    elements.progressFill.style.width = `${progressPercent}%`;
    elements.progressTrack.setAttribute("aria-valuemin", "1");
    elements.progressTrack.setAttribute("aria-valuemax", String(totalSteps));
    elements.progressTrack.setAttribute("aria-valuenow", String(stepIndex + 1));
    elements.progressTrack.setAttribute(
      "aria-valuetext",
      `Step ${stepIndex + 1} of ${totalSteps}: ${currentFrame.title}`
    );

    renderStepDots(totalSteps);

    elements.prevBtn.disabled = stepIndex === 0;
    elements.nextBtn.disabled = stepIndex === totalSteps - 1;

    elements.beforeBox.classList.toggle(
      "is-current",
      currentFrame.phase === "before"
    );
    elements.afterBox.classList.toggle(
      "is-current",
      currentFrame.phase === "after"
    );

    elements.whyText.textContent = currentFrame.why;

    elements.panel.dataset.lesson = activeLesson.id;
    elements.panel.dataset.step = String(stepIndex);
    elements.panel.dataset.phase = currentFrame.phase;
  }

  function renderStep(options = {}) {
    const totalSteps = activeLesson.steps.length;
    const currentFrame = activeLesson.steps[stepIndex];

    renderStepCopy(currentFrame, totalSteps);
    renderDiagram(currentFrame);

    if (options.announce) {
      const prefix = options.prefix ? `${options.prefix} ` : "";
      elements.liveRegion.textContent = `${prefix}Step ${
        stepIndex + 1
      } of ${totalSteps}. ${currentFrame.title}. ${currentFrame.description}`;
    }
  }

  /* ----------------------------------------------------------------------
     Tabs, step navigation and replay
     ---------------------------------------------------------------------- */
  function updateTabs() {
    elements.tabs.forEach((tab) => {
      const isActive = tab.dataset.lesson === activeLesson.id;
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
      tab.tabIndex = isActive ? 0 : -1;
    });
  }

  function getStepDelay() {
    const speed = Number(playbackSpeed) || 1;
    return Math.max(300, Math.round(REPLAY_DELAY / speed));
  }

  function updateReplayButton() {
    if (elements.playPauseBtn) {
      elements.playPauseLabel.textContent = replaying ? "Pause" : "Play";
      elements.playPauseBtn.classList.toggle("is-playing", replaying);
      elements.playPauseBtn.setAttribute("aria-pressed", String(replaying));
      elements.playPauseBtn.setAttribute(
        "aria-label",
        replaying ? "Pause animation" : "Play animation from current step"
      );
    }

    if (elements.replayBtn) {
      elements.replayLabel.textContent = "Replay";
      elements.replayBtn.classList.toggle("is-playing", replaying);
      elements.replayBtn.setAttribute("aria-pressed", String(replaying));
      elements.replayBtn.setAttribute(
        "aria-label",
        "Replay this lesson from the start"
      );
    }

    elements.panel.dataset.playing = String(replaying);
  }

  function clearReplayTimer() {
    if (replayTimer !== null) {
      window.clearTimeout(replayTimer);
      replayTimer = null;
    }
  }

  function stopReplay() {
    clearReplayTimer();
    replaying = false;
    updateReplayButton();
  }

  function selectLesson(lessonId, announce) {
    stopReplay();
    activeLesson = getLesson(lessonId);
    lessonIndex = LESSONS.indexOf(activeLesson);
    stepIndex = 0;

    updateTabs();
    renderLessonHeader();
    renderStep({
      announce,
      prefix: announce ? `Selected lesson ${lessonIndex + 1}, ${activeLesson.command}.` : "",
    });
  }

  function goToPreviousStep() {
    stopReplay();

    if (!activeLesson || stepIndex === 0) {
      return;
    }

    stepIndex -= 1;
    renderStep({ announce: true });
  }

  function goToNextStep() {
    stopReplay();

    if (!activeLesson || stepIndex >= activeLesson.steps.length - 1) {
      return;
    }

    stepIndex += 1;
    renderStep({ announce: true });
  }

  function resetLesson() {
    stopReplay();
    stepIndex = 0;
    renderStep({ announce: true, prefix: "Lesson reset." });
  }

  function replayTick() {
    replayTimer = null;

    if (!replaying || !activeLesson) {
      return;
    }

    const lastIndex = activeLesson.steps.length - 1;

    if (stepIndex >= lastIndex) {
      replaying = false;
      updateReplayButton();
      return;
    }

    stepIndex += 1;
    renderStep({ announce: true });

    if (stepIndex >= lastIndex) {
      replaying = false;
      updateReplayButton();
      elements.liveRegion.textContent = `${elements.liveRegion.textContent} Replay complete.`;
      return;
    }

    replayTimer = window.setTimeout(replayTick, getStepDelay());
  }

  function startPlaybackFrom(startAt) {
    stopReplay();

    if (!activeLesson) {
      return;
    }

    const lastIndex = activeLesson.steps.length - 1;
    stepIndex = Math.max(0, Math.min(lastIndex, startAt));
    renderStep({
      announce: true,
      prefix: startAt === 0 ? "Replaying lesson." : "Playing lesson.",
    });

    if (activeLesson.steps.length <= 1 || stepIndex >= lastIndex) {
      return;
    }

    replaying = true;
    updateReplayButton();
    replayTimer = window.setTimeout(replayTick, getStepDelay());
  }

  function startReplay() {
    startPlaybackFrom(0);
  }

  function handlePlayPause() {
    if (replaying) {
      stopReplay();
      elements.liveRegion.textContent = "Animation paused.";
      return;
    }

    const lastIndex = activeLesson ? activeLesson.steps.length - 1 : 0;
    const resumeAt = stepIndex >= lastIndex ? 0 : stepIndex;
    startPlaybackFrom(resumeAt);
  }

  function handleReplay() {
    startReplay();
  }

  function handleSpeedChange() {
    if (!elements.speedSelect) {
      return;
    }
    const next = Number(elements.speedSelect.value);
    if (Number.isFinite(next) && next > 0) {
      playbackSpeed = next;
    }
    if (replaying) {
      clearReplayTimer();
      replayTimer = window.setTimeout(replayTick, getStepDelay());
    }
    elements.liveRegion.textContent = `Animation speed set to ${playbackSpeed}x.`;
  }

  function handleTabKeydown(event) {
    const currentIndex = elements.tabs.indexOf(document.activeElement);

    if (currentIndex === -1) {
      return;
    }

    let nextIndex = null;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % elements.tabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex =
        (currentIndex - 1 + elements.tabs.length) % elements.tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = elements.tabs.length - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    const nextTab = elements.tabs[nextIndex];
    nextTab.focus();
    selectLesson(nextTab.dataset.lesson, true);
  }

  /* ----------------------------------------------------------------------
     Setup
     ---------------------------------------------------------------------- */
  function init() {
    if (initialized) {
      return;
    }

    elements = {
      panel: document.getElementById("lg-panel"),
      tabs: Array.from(document.querySelectorAll(".lg-tab")),
      lessonIndex: document.getElementById("lg-lesson-index"),
      lessonCategory: document.getElementById("lg-lesson-category"),
      commandName: document.getElementById("lg-command-name"),
      summary: document.getElementById("lg-summary"),
      syntax: document.getElementById("lg-syntax"),
      syntaxNote: document.getElementById("lg-syntax-note"),
      phase: document.getElementById("lg-phase"),
      stepCounter: document.getElementById("lg-step-counter"),
      stepTitle: document.getElementById("lg-step-title"),
      stepDescription: document.getElementById("lg-step-description"),
      terminalCommand: document.getElementById("lg-terminal-command"),
      progressTrack: document.getElementById("lg-progress-track"),
      progressFill: document.getElementById("lg-progress-fill"),
      stepDots: document.getElementById("lg-step-dots"),
      diagram: document.getElementById("lg-diagram"),
      workingItems: document.getElementById("lg-working-items"),
      stagingItems: document.getElementById("lg-staging-items"),
      localItems: document.getElementById("lg-local-items"),
      remoteItems: document.getElementById("lg-remote-items"),
      workingMeta: document.getElementById("lg-working-meta"),
      localMeta: document.getElementById("lg-local-meta"),
      remoteMeta: document.getElementById("lg-remote-meta"),
      callout: document.getElementById("lg-callout"),
      extra: document.getElementById("lg-extra"),
      prevBtn: document.getElementById("lg-prev"),
      nextBtn: document.getElementById("lg-next"),
      resetBtn: document.getElementById("lg-reset"),
      playPauseBtn: document.getElementById("lg-play-pause"),
      playPauseLabel: document.getElementById("lg-play-pause-label"),
      replayBtn: document.getElementById("lg-replay"),
      replayLabel: document.getElementById("lg-replay-label"),
      speedSelect: document.getElementById("lg-speed"),
      beforeBox: document.getElementById("lg-before-box"),
      afterBox: document.getElementById("lg-after-box"),
      beforeText: document.getElementById("lg-before-text"),
      afterText: document.getElementById("lg-after-text"),
      whyText: document.getElementById("lg-why-text"),
      example: document.getElementById("lg-example"),
      exampleNote: document.getElementById("lg-example-note"),
      mistakesList: document.getElementById("lg-mistakes-list"),
      liveRegion: document.getElementById("lg-live-region"),
    };

    const requiredElements = [
      "panel",
      "lessonIndex",
      "lessonCategory",
      "commandName",
      "summary",
      "syntax",
      "syntaxNote",
      "phase",
      "stepCounter",
      "stepTitle",
      "stepDescription",
      "terminalCommand",
      "progressTrack",
      "progressFill",
      "stepDots",
      "diagram",
      "workingItems",
      "stagingItems",
      "localItems",
      "remoteItems",
      "workingMeta",
      "localMeta",
      "remoteMeta",
      "callout",
      "extra",
      "prevBtn",
      "nextBtn",
      "resetBtn",
      "replayBtn",
      "replayLabel",
      "beforeBox",
      "afterBox",
      "beforeText",
      "afterText",
      "whyText",
      "example",
      "exampleNote",
      "mistakesList",
      "liveRegion",
    ];

    if (
      elements.tabs.length === 0 ||
      requiredElements.some((key) => !elements[key])
    ) {
      return;
    }

    document.querySelectorAll(".lg-area").forEach((card) => {
      areaCards[card.dataset.area] = card;
    });

    document.querySelectorAll(".lg-connector").forEach((connector) => {
      flowConnectors[connector.dataset.connector] = connector;
    });

    elements.tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        selectLesson(tab.dataset.lesson, true);
      });
    });

    document
      .getElementById("lg-tabs")
      .addEventListener("keydown", handleTabKeydown);

    elements.prevBtn.addEventListener("click", goToPreviousStep);
    elements.nextBtn.addEventListener("click", goToNextStep);
    elements.resetBtn.addEventListener("click", resetLesson);
    if (elements.playPauseBtn) {
      elements.playPauseBtn.addEventListener("click", handlePlayPause);
    }
    elements.replayBtn.addEventListener("click", handleReplay);
    if (elements.speedSelect) {
      elements.speedSelect.addEventListener("change", handleSpeedChange);
    }

    initialized = true;

    // Start on the first lesson in its "Before" state.
    selectLesson(LESSONS[0].id, false);
  }

  window.GitLearningGuide = Object.freeze({ init });
})();
