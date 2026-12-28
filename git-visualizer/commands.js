"use strict";

/*
  OpenSource Buddy — Git Command Visualizer data
  ------------------------------------------------
  This file contains only the lesson data. It does not touch the page, so the
  explanations stay easy to read and edit.

  Every command has:
    - meaning, why, when, realLife : beginner-friendly lesson cards
    - example, exampleNote         : a small terminal example and what it does
    - before, after, mistake       : plain-English summary and one common slip
    - frames                       : the starting state, any middle state and
                                     the final state shown in the workspace
    - transition                   : what should be animated when moving INTO
                                     that frame (moves between areas + reveals)

  State keys used by the animation engine:
    working:file:<name>, staging:file:<name>
    local:commit:<hash>, remote:commit:<hash>
    local:repo, remote:origin
    local:branch:<name>, log:node:<hash>

  The simulation is deliberately simple: each item is shown in one place at a
  time, and no real Git command is ever executed.
*/

(function () {
  function file(name, status) {
    return { name, status };
  }

  function commit(hash, message, kind) {
    const item = { hash, message };

    if (kind) {
      item.kind = kind;
    }

    return item;
  }

  function lane(name, current, commits, merged) {
    return { name, current, commits, merged: Boolean(merged) };
  }

  const C_FIRST = commit("a1b2c3d", "Start project");
  const C_HOME = commit("b2c3d4e", "Add home page");
  const C_MENU = commit("f4e5d6c", "Fix navigation menu");
  const C_UPDATE_README = commit("c3d4e5f", "Update README");
  const C_ADD_README = commit("b2c3d4e", "Add README");
  const C_CONTACT = commit("c3d4e5f", "Add contact page");
  const C_DARK = commit("d4e5f6a", "Add dark mode");
  const C_MERGE = commit("f6a7b8c", "Merge feature into main", "merge");
  const C_ISSUE_FORM = commit("c3d4e5f", "Add issue form");

  function baseState(overrides) {
    return Object.assign(
      {
        repo: true,
        branch: "main",
        branches: ["main"],
        hasRemote: false,
        working: [],
        staging: [],
        local: [C_FIRST, C_HOME],
        remote: [],
      },
      overrides || {}
    );
  }

  window.GIT_COMMANDS = [
    /* ------------------------------------------------------------------ */
    /* 1. git init                                                         */
    /* ------------------------------------------------------------------ */
    {
      id: "init",
      command: "git init",
      icon: "folder",
      category: "Start a project",
      syntax: "git init",
      meaning: "Starts keeping track of a project folder with Git.",
      why: "So Git can remember changes and save versions of your files from now on.",
      when: "Once, at the beginning of a new project, or when you first want Git to watch a folder.",
      realLife:
        "Like opening a brand-new notebook for a project: the pages are still empty, but now you have somewhere to keep your history.",
      example: "mkdir my-project\ncd my-project\ngit init",
      exampleNote:
        "Type this inside the folder you want Git to watch. Git creates a hidden folder called .git to keep its memory.",
      before:
        "Your project folder has files in it, but Git is not watching the folder yet.",
      after:
        "The folder is now a Git project. Git has created its hidden .git memory and is ready to track changes.",
      mistake:
        "Running git init again inside a folder that is already a Git project, which can create an extra hidden .git folder.",
      mistakes: [
        "Running git init again inside a folder that is already a Git project, which can create an extra hidden .git folder.",
      ],
      frames: [
        {
          title: "Before: just a folder on your computer",
          description:
            "index.html is sitting in a normal folder. Git is not watching this folder yet.",
          change: "index.html is in Working Directory, and Git is not tracking anything.",
          highlight: ["working"],
          inspect: false,
          flow: [],
          state: baseState({
            repo: false,
            branch: null,
            branches: [],
            working: [file("index.html", "not-tracked")],
            local: [],
          }),
          transition: null,
        },
        {
          title: "After: Git is now watching this folder",
          description:
            "Git made a hidden .git folder to remember changes. index.html is still a new file that has not been saved in a commit yet.",
          change:
            "Git set up Local Repository for this folder. It is ready to start tracking your files.",
          highlight: ["working", "local"],
          inspect: false,
          flow: [],
          state: baseState({
            branch: "main",
            branches: ["main"],
            working: [file("index.html", "untracked")],
            local: [],
          }),
          transition: {
            label: "Setting up Git",
            moves: [
              {
                fromArea: "working",
                toKey: "local:repo",
                toArea: "local",
                kind: "badge",
                label: "Git's memory (.git)",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 2. git status                                                       */
    /* ------------------------------------------------------------------ */
    {
      id: "status",
      command: "git status",
      icon: "list",
      category: "Check what changed",
      syntax: "git status",
      meaning: "Asks Git to show what has changed in your project right now.",
      why: "So you can see which files are new, edited, or ready for your next save before you do anything else.",
      when: "Often — before you save changes, and any time you are not sure what state your project is in.",
      realLife:
        "Like checking a to-do list before packing your bag. Git tells you what is done, half-done, and new.",
      example: "git status",
      exampleNote:
        "Just type git status and press Enter. It shows a report and changes nothing.",
      before:
        "index.html is ready to save, README.md has edits that are not ready yet, and notes.txt is a new file Git does not know about.",
      after:
        "Nothing moved. Git shows a clear report with three groups: ready to save, edited, and new.",
      mistake:
        "Thinking git status saves your changes — it only looks and reports, like reading a list.",
      mistakes: [
        "Thinking git status saves your changes — it only looks and reports, like reading a list.",
      ],
      frames: [
        {
          title: "Before: let's see what is going on",
          description:
            "You have a few changes in your project, but you are not sure which ones Git has noticed.",
          change:
            "Look at the files in Working Directory and Staging Area before asking Git for a report.",
          highlight: ["working", "staging"],
          inspect: true,
          flow: [],
          state: baseState({
            working: [
              file("README.md", "modified"),
              file("notes.txt", "untracked"),
            ],
            staging: [file("index.html", "staged")],
            local: [C_FIRST, C_HOME],
          }),
          transition: null,
        },
        {
          title: "After: Git shows a simple report",
          description:
            "Git lists index.html as ready to save, README.md as edited, and notes.txt as new. Nothing moved because git status only reads.",
          change:
            "Git printed a report. No file moved, and nothing was saved or sent.",
          highlight: ["working", "staging"],
          inspect: true,
          flow: [],
          showStatusReport: true,
          state: baseState({
            working: [
              file("README.md", "modified"),
              file("notes.txt", "untracked"),
            ],
            staging: [file("index.html", "staged")],
            local: [C_FIRST, C_HOME],
          }),
          transition: {
            reveal: "status",
            moves: [],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 3. git add                                                          */
    /* ------------------------------------------------------------------ */
    {
      id: "add",
      command: "git add",
      icon: "plus",
      category: "Pick files for your next save",
      syntax: "git add <file>",
      meaning: "Chooses files you want to include in your next saved version.",
      why: "So you can save only the changes you want, instead of everything at once.",
      when: "After you edit or create files, right before you run git commit.",
      realLife:
        "Like putting items into a shopping basket before paying. You pick exactly what goes into this save.",
      example: "git add index.html",
      exampleNote:
        "This puts only index.html into Staging Area. Use git add . to include every changed file, but check git status first.",
      before:
        "index.html has been edited in Working Directory and is not in Staging Area yet. notes.txt is still a new file.",
      after:
        "index.html is now in Staging Area and ready to save. notes.txt stays in Working Directory because you did not add it.",
      mistake:
        "Thinking git add saves your work — it only puts the file in the waiting area for the next commit.",
      mistakes: [
        "Thinking git add saves your work — it only puts the file in the waiting area for the next commit.",
      ],
      frames: [
        {
          title: "Before: your edit is only in Working Directory",
          description:
            "You changed index.html, but Git is not ready to save it yet.",
          change: "The edited file is sitting in Working Directory.",
          highlight: ["working"],
          inspect: false,
          flow: [],
          state: baseState({
            working: [
              file("index.html", "modified"),
              file("notes.txt", "untracked"),
            ],
            staging: [],
          }),
          transition: null,
        },
        {
          title: "After: index.html is in the Staging Area",
          description:
            "index.html moved into Staging Area and is ready for the next save. notes.txt stayed behind because it was not added.",
          change:
            "index.html moved from Working Directory to Staging Area. It is ready to be committed (saved).",
          highlight: ["staging"],
          inspect: false,
          flow: [{ connector: 0, direction: "forward" }],
          state: baseState({
            working: [file("notes.txt", "untracked")],
            staging: [file("index.html", "staged")],
          }),
          transition: {
            moves: [
              {
                fromKey: "working:file:index.html",
                toKey: "staging:file:index.html",
                fromArea: "working",
                toArea: "staging",
                kind: "file",
                label: "index.html",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 4. git commit                                                       */
    /* ------------------------------------------------------------------ */
    {
      id: "commit",
      command: "git commit",
      icon: "save",
      category: "Save a new version",
      syntax: 'git commit -m "<message>"',
      meaning:
        "Saves the files in Staging Area as a new version (called a commit) in Local Repository.",
      why: "So you have a safe snapshot you can come back to, compare with, or share later.",
      when: "After you add the right files to Staging Area and you are happy with the change.",
      realLife:
        "Like sealing a photo into an album with a short caption. The caption is your commit message, so you remember what changed.",
      example: 'git commit -m "Fix navigation menu"',
      exampleNote:
        "The words in quotes are the message for this saved version. It helps you and other people understand what changed.",
      before:
        "index.html is waiting in Staging Area. Local Repository has not saved this change yet.",
      after:
        "A new saved version called 'Fix navigation menu' is now in Local Repository. Staging Area is empty again.",
      mistake:
        "Thinking git commit uploads your work to GitHub — it only saves the version on your computer.",
      mistakes: [
        "Thinking git commit uploads your work to GitHub — it only saves the version on your computer.",
      ],
      frames: [
        {
          title: "Before: index.html is waiting in Staging Area",
          description:
            "The file is ready to save, but it is not part of your saved history yet.",
          change: "The staged file is waiting in Staging Area.",
          highlight: ["staging"],
          inspect: false,
          flow: [],
          state: baseState({
            working: [file("notes.txt", "untracked")],
            staging: [file("index.html", "staged")],
          }),
          transition: null,
        },
        {
          title: "After: a new saved version is in Local Repository",
          description:
            "The staged file became a new saved version in Local Repository. Staging Area is empty, and notes.txt was left out.",
          change:
            "index.html turned into a new commit in Local Repository. This is now part of your project's history.",
          highlight: ["local"],
          inspect: false,
          flow: [{ connector: 1, direction: "forward" }],
          state: baseState({
            working: [file("notes.txt", "untracked")],
            staging: [],
            local: [C_FIRST, C_HOME, C_MENU],
          }),
          transition: {
            moves: [
              {
                fromKey: "staging:file:index.html",
                toKey: "local:commit:f4e5d6c",
                fromArea: "staging",
                toArea: "local",
                kind: "commit",
                label: "New saved version",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 5. git push                                                         */
    /* ------------------------------------------------------------------ */
    {
      id: "push",
      command: "git push",
      icon: "upload",
      category: "Send saved versions to GitHub",
      syntax: "git push <remote> <branch>",
      meaning:
        "Sends your saved versions (commits) from Local Repository to Remote Repository on GitHub.",
      why: "So your work is backed up online and other people can see or use your changes.",
      when: "After you make and save commits locally, when you are ready to share them.",
      realLife:
        "Like uploading a finished file to cloud storage so your teammates can open the latest copy.",
      example: "git push origin main",
      exampleNote:
        "origin is the nickname for your GitHub copy, and main is the branch (line of work) you want to send. Your computer must be connected to GitHub first.",
      before:
        "Your computer has a saved version called 'Add home page' that GitHub does not have yet.",
      after:
        "GitHub now has the same latest saved version. Local and Remote Repository match.",
      mistake:
        "Trying to push before committing — Git uploads saved commits, not unsaved edits.",
      mistakes: [
        "Trying to push before committing — Git uploads saved commits, not unsaved edits.",
      ],
      frames: [
        {
          title: "Before: your saved version is only on your computer",
          description:
            "Local Repository has the saved version 'Add home page'. The GitHub copy is still one step behind.",
          change: "Local Repository is one saved version ahead of GitHub.",
          highlight: ["local"],
          inspect: false,
          flow: [],
          state: baseState({
            hasRemote: true,
            local: [C_FIRST, C_HOME],
            remote: [C_FIRST],
          }),
          transition: null,
        },
        {
          title: "After: GitHub receives the saved version",
          description:
            "The saved version 'Add home page' moved to Remote Repository. Both copies now have the same latest version.",
          change:
            "'Add home page' moved from Local Repository to Remote Repository. Your work is now on GitHub.",
          highlight: ["remote"],
          inspect: false,
          flow: [{ connector: 2, direction: "forward" }],
          state: baseState({
            hasRemote: true,
            local: [C_FIRST, C_HOME],
            remote: [C_FIRST, C_HOME],
          }),
          transition: {
            moves: [
              {
                fromKey: "local:commit:b2c3d4e",
                toKey: "remote:commit:b2c3d4e",
                fromArea: "local",
                toArea: "remote",
                kind: "commit",
                label: "Add home page",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 6. git pull                                                         */
    /* ------------------------------------------------------------------ */
    {
      id: "pull",
      command: "git pull",
      icon: "download",
      category: "Get updates from GitHub",
      syntax: "git pull <remote> <branch>",
      meaning:
        "Brings new saved versions from Remote Repository on GitHub into your computer and updates your files.",
      why: "So your local copy has the latest work from other people, or from another computer you used.",
      when: "Before you start new work, or whenever someone else may have pushed changes to GitHub.",
      realLife:
        "Like refreshing a shared document to get the latest edits before you start writing.",
      example: "git pull origin main",
      exampleNote:
        "origin is your GitHub copy and main is the branch to bring down. Save or commit your own work first if you do not want it mixed with the update.",
      before:
        "GitHub has a newer saved version called 'Update README' that your computer does not have. Your README.md is still the old version.",
      after:
        "Local Repository has the new version, and README.md in Working Directory is updated to match.",
      mistake:
        "Running git pull with uncommitted changes and being surprised when Git cannot combine the update with them.",
      mistakes: [
        "Running git pull with uncommitted changes and being surprised when Git cannot combine the update with them.",
      ],
      frames: [
        {
          title: "Before: GitHub has a newer change",
          description:
            "Remote Repository has 'Update README'. Local Repository and your README.md are behind.",
          change:
            "GitHub has one saved version that Local Repository and Working Directory do not have yet.",
          highlight: ["remote"],
          inspect: false,
          flow: [],
          state: baseState({
            hasRemote: true,
            working: [file("README.md", "old")],
            local: [C_FIRST, C_HOME],
            remote: [C_FIRST, C_HOME, C_UPDATE_README],
          }),
          transition: null,
        },
        {
          title: "After: the new change is on your computer",
          description:
            "The new saved version moved from GitHub into Local Repository, and README.md was refreshed in Working Directory.",
          change:
            "'Update README' came from Remote Repository into Local Repository, then README.md was updated in Working Directory.",
          highlight: ["working", "local"],
          inspect: false,
          flow: [
            { connector: 2, direction: "backward" },
            { connector: 1, direction: "backward" },
          ],
          state: baseState({
            hasRemote: true,
            working: [file("README.md", "updated")],
            local: [C_FIRST, C_HOME, C_UPDATE_README],
            remote: [C_FIRST, C_HOME, C_UPDATE_README],
          }),
          transition: {
            moves: [
              {
                fromKey: "remote:commit:c3d4e5f",
                toKey: "local:commit:c3d4e5f",
                fromArea: "remote",
                toArea: "local",
                kind: "commit",
                label: "Update README",
              },
              {
                fromKey: "local:commit:c3d4e5f",
                toKey: "working:file:README.md",
                fromArea: "local",
                toArea: "working",
                kind: "file",
                label: "README.md",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 7. git clone                                                        */
    /* ------------------------------------------------------------------ */
    {
      id: "clone",
      command: "git clone",
      icon: "copy",
      category: "Copy an online project",
      syntax: "git clone <repository-url>",
      meaning:
        "Copies an online project from GitHub onto your computer for the first time.",
      why: "So you can work on a project that already exists online, with all its saved history.",
      when: "When you want to start working on a GitHub project that is not on your computer yet.",
      realLife:
        "Like downloading a whole shared photo album into a new folder, including all its past edits.",
      example: "git clone https://github.com/octocat/Hello-World.git",
      exampleNote:
        "Run this from the folder where you want the new project folder to appear. Git creates the folder for you, named after the project.",
      before:
        "The project only exists on GitHub. There is no copy on your computer yet.",
      after:
        "A new local copy exists: its files are in Working Directory, its history is in Local Repository, and GitHub is connected as origin.",
      mistake:
        "Running git clone inside a folder that already has files with the same names, which can overwrite or confuse your work.",
      mistakes: [
        "Running git clone inside a folder that already has files with the same names, which can overwrite or confuse your work.",
      ],
      frames: [
        {
          title: "Before: the project is only on GitHub",
          description:
            "Remote Repository has the project's saved history. Nothing has been copied to your computer yet.",
          change: "The project lives on GitHub and has not been copied to this computer.",
          highlight: ["remote"],
          inspect: false,
          flow: [],
          state: baseState({
            repo: false,
            branch: null,
            branches: [],
            hasRemote: false,
            working: [],
            local: [],
            remote: [C_FIRST, C_ADD_README, C_CONTACT],
          }),
          transition: null,
        },
        {
          title: "Step 1: copy the saved history to your computer",
          description:
            "Git downloads the saved versions and connects GitHub as 'origin', the nickname for the online copy.",
          change:
            "The project history moved from Remote Repository into Local Repository, and GitHub is now connected.",
          highlight: ["local", "remote"],
          inspect: false,
          flow: [{ connector: 2, direction: "backward" }],
          showStatusReport: false,
          state: baseState({
            branch: "main",
            branches: ["main"],
            hasRemote: true,
            working: [],
            local: [C_FIRST, C_ADD_README, C_CONTACT],
            remote: [C_FIRST, C_ADD_README, C_CONTACT],
          }),
          transition: {
            moves: [
              {
                fromKey: "remote:commit:c3d4e5f",
                toKey: "local:commit:c3d4e5f",
                fromArea: "remote",
                toArea: "local",
                kind: "commit",
                label: "Project history",
              },
            ],
          },
        },
        {
          title: "After: your project files are ready to edit",
          description:
            "Git puts the latest files from Local Repository into Working Directory so you can open and edit them.",
          change:
            "The project files moved from Local Repository into Working Directory. Your new local project is ready.",
          highlight: ["working", "local"],
          inspect: false,
          flow: [{ connector: 1, direction: "backward" }],
          state: baseState({
            hasRemote: true,
            working: [
              file("README.md", "clean"),
              file("index.html", "clean"),
              file("contact.html", "clean"),
            ],
            local: [C_FIRST, C_ADD_README, C_CONTACT],
            remote: [C_FIRST, C_ADD_README, C_CONTACT],
          }),
          transition: {
            moves: [
              {
                fromKey: "local:commit:c3d4e5f",
                toArea: "working",
                fromArea: "local",
                toArea: "working",
                kind: "packet",
                label: "Project files",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 8. git branch                                                       */
    /* ------------------------------------------------------------------ */
    {
      id: "branch",
      command: "git branch",
      icon: "branch",
      category: "Start a new line of work",
      syntax: "git branch <branch-name>",
      meaning:
        "Creates a new line of work (called a branch) that starts from your current saved version.",
      why: "So you can try new ideas or fix something without changing the main line of work until it is ready.",
      when: "When you want to work on a new feature or fix separately from main.",
      realLife:
        "Like starting a new draft copy of a document so you can try changes safely before replacing the original.",
      example: "git branch feature",
      exampleNote:
        "This creates a branch called feature, but you stay on main. Use git switch feature when you are ready to start working on it.",
      before:
        "Your project has only one branch, main. The latest saved version is at the end of main.",
      after:
        "There are now two branch names, main and feature, pointing at the same saved version. You are still on main.",
      mistake:
        "Expecting git branch feature to move you onto the new branch — it creates the branch, but you stay on main until you switch.",
      mistakes: [
        "Expecting git branch feature to move you onto the new branch — it creates the branch, but you stay on main until you switch.",
      ],
      frames: [
        {
          title: "Before: only main exists",
          description:
            "You are on main, and its latest saved version is 'Add home page'. There is no feature branch yet.",
          change: "Local Repository has one branch called main.",
          highlight: ["local"],
          inspect: false,
          flow: [],
          branchMap: {
            lanes: [lane("main", true, [C_FIRST, C_HOME])],
          },
          state: baseState({
            branch: "main",
            branches: ["main"],
            local: [C_FIRST, C_HOME],
          }),
          transition: null,
        },
        {
          title: "After: a new branch called feature appears",
          description:
            "feature points at the same latest saved version as main. You are still on main, so nothing changes until you switch to feature.",
          change:
            "A new branch pointer called feature appeared. You are still on main, and both branches share the same saved work.",
          highlight: ["local"],
          inspect: false,
          flow: [],
          branchMap: {
            lanes: [
              lane("main", true, [C_FIRST, C_HOME]),
              lane("feature", false, [C_FIRST, C_HOME]),
            ],
          },
          state: baseState({
            branch: "main",
            branches: ["main", "feature"],
            local: [C_FIRST, C_HOME],
          }),
          transition: {
            reveal: "branch",
            moves: [
              {
                fromKey: "local:commit:b2c3d4e",
                toKey: "local:branch:feature",
                fromArea: "local",
                toArea: "local",
                kind: "branch",
                label: "New branch: feature",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 9. git merge                                                        */
    /* ------------------------------------------------------------------ */
    {
      id: "merge",
      command: "git merge",
      icon: "merge",
      category: "Join a branch back in",
      syntax: "git merge <branch-name>",
      meaning:
        "Combines the saved work from another branch into the branch you are on now.",
      why: "So finished changes from a branch like feature become part of main.",
      when: "After you finish and save (commit) the work on your feature branch, and you are on main ready to receive it.",
      realLife:
        "Like taking the approved pages from a draft copy and adding them into the main document.",
      example: "git merge feature",
      exampleNote:
        "Run this while you are on main (the branch that should receive the changes). If both branches changed the same lines, Git will ask you to help solve a conflict.",
      before:
        "main has 'Add home page'. feature has one extra saved version called 'Add dark mode'. The two lines of work are separate.",
      after:
        "main joins both lines of work with a merge commit. The dark mode change is now part of main, and feature still exists.",
      mistake:
        "Running git merge on the wrong branch — check where you are first; you must be on main to bring feature into main.",
      mistakes: [
        "Running git merge on the wrong branch — check where you are first; you must be on main to bring feature into main.",
      ],
      frames: [
        {
          title: "Before: two branches with different work",
          description:
            "main ends at 'Add home page'. feature has one extra saved version, 'Add dark mode'. You are on main.",
          change:
            "The feature branch has work that main does not have yet. You are standing on main.",
          highlight: ["local"],
          inspect: false,
          flow: [],
          branchMap: {
            lanes: [
              lane("main", true, [C_FIRST, C_HOME]),
              lane("feature", false, [C_FIRST, C_HOME, C_DARK]),
            ],
          },
          state: baseState({
            branch: "main",
            branches: ["main", "feature"],
            local: [C_FIRST, C_HOME, C_DARK],
          }),
          transition: null,
        },
        {
          title: "After: feature joins main",
          description:
            "git merge creates a merge commit on main that joins both lines of work. The feature branch still exists; you can delete it later if you no longer need it.",
          change:
            "The work from feature moved into main with a new merge commit. main now has both your home page and dark mode.",
          highlight: ["local"],
          inspect: false,
          flow: [],
          branchMap: {
            lanes: [
              lane("main", true, [C_FIRST, C_HOME, C_MERGE]),
              lane("feature", false, [C_FIRST, C_HOME, C_DARK], true),
            ],
          },
          state: baseState({
            branch: "main",
            branches: ["main", "feature"],
            local: [C_FIRST, C_HOME, C_DARK, C_MERGE],
          }),
          transition: {
            reveal: "branch",
            moves: [
              {
                fromKey: "local:commit:d4e5f6a",
                toKey: "local:commit:f6a7b8c",
                fromArea: "local",
                toArea: "local",
                kind: "commit",
                label: "Joining feature into main",
              },
            ],
          },
        },
      ],
    },

    /* ------------------------------------------------------------------ */
    /* 10. git log                                                         */
    /* ------------------------------------------------------------------ */
    {
      id: "log",
      command: "git log",
      icon: "clock",
      category: "Look back at history",
      syntax: "git log",
      meaning: "Shows a list of your saved versions (commits) from newest to oldest.",
      why: "So you can look back at what changed and when, without changing any files.",
      when: "When you want to check the project's history or find an older saved version.",
      realLife:
        "Like flipping through the history of a document to see all the saved versions in date order.",
      example: "git log --oneline -3",
      exampleNote:
        "--oneline shows one short line per saved version, and -3 shows only the latest three. Plain git log shows more details.",
      before:
        "Local Repository has three saved versions on main. The newest is 'Add issue form'.",
      after:
        "Nothing changed. git log shows a simple timeline of those versions, newest at the top.",
      mistake:
        "Using git log to check for unsaved edits — use git status for that; git log only shows saved versions.",
      mistakes: [
        "Using git log to check for unsaved edits — use git status for that; git log only shows saved versions.",
      ],
      frames: [
        {
          title: "Before: open the history book",
          description:
            "Local Repository has three saved versions. You are about to ask Git to list them.",
          change: "Three saved versions are waiting in Local Repository.",
          highlight: ["local"],
          inspect: true,
          flow: [],
          state: baseState({
            local: [C_FIRST, C_ADD_README, C_ISSUE_FORM],
          }),
          transition: null,
        },
        {
          title: "After: Git shows a simple timeline",
          description:
            "The saved versions appear in order, newest first. No file or branch changed because git log only reads history.",
          change:
            "Git printed the saved versions in a timeline, newest first. Nothing moved because this command only reads.",
          highlight: ["local"],
          inspect: true,
          flow: [],
          showTimeline: true,
          state: baseState({
            local: [C_FIRST, C_ADD_README, C_ISSUE_FORM],
          }),
          transition: {
            reveal: "timeline",
            moves: [],
          },
        },
      ],
    },
  ];
})();
