"use strict";

/*
  OpenSource Buddy — Repository Analyzer: Contribution Assistant
  --------------------------------------------------------------
  Rule-based explanation for one selected issue, including possibly
  relevant files matched against the repository file tree. No AI service,
  no network and no claim that a suggested file is the confirmed cause.
*/

(function () {
  const EXCERPT_LIMIT = 230;

  const TYPE_TEXT = {
    bug: {
      problem:
        "In simple terms, the reporter is describing behaviour that is not working as expected, and they want it fixed.",
      why: "Fixing a bug helps keep the project reliable for the people who use it.",
      skills: ["Reproducing bugs", "Reading code", "Debugging"],
    },
    feature: {
      problem: "In simple terms, the reporter is asking for a new feature or improvement.",
      why: "Adding or improving this feature could make the project more useful or easier to use.",
      skills: ["Reading code", "Planning small changes", "Testing changes"],
    },
    docs: {
      problem:
        "In simple terms, the reporter wants the documentation to be added, corrected, or made clearer.",
      why: "Clear documentation helps users and new contributors understand the project without guessing.",
      skills: ["Clear writing", "Reading documentation", "Attention to detail"],
    },
    question: {
      problem:
        "In simple terms, the reporter is asking a question or looking for guidance rather than reporting a confirmed bug.",
      why: "A clear answer can save other people from having the same confusion later.",
      skills: ["Reading code", "Researching answers", "Clear communication"],
    },
    security: {
      problem:
        "In simple terms, the reporter is raising a security or privacy concern that should be checked carefully.",
      why: "Security and privacy concerns deserve careful attention because they can affect users' data and trust.",
      skills: ["Security awareness", "Careful testing", "Reading code"],
    },
    general: {
      problem:
        "In simple terms, this issue needs to be investigated to understand exactly what change or answer is needed.",
      why: "Resolving it could improve the project and make the next contributor's job easier.",
      skills: ["Reading code", "Researching the project", "Asking clear questions"],
    },
  };

  const TOPIC_SKILLS = {
    accessibility: ["Keyboard and screen-reader testing"],
    frontend: ["HTML, CSS and JavaScript", "Browser testing"],
    backend: ["API testing", "Reading server logs"],
    docs: ["Editing documentation"],
    tooling: ["Command line basics", "Build tools"],
    performance: ["Measuring performance"],
    testing: ["Running and writing tests"],
  };

  const TERM_GLOSSARY = [
    {
      term: "Accessibility (a11y)",
      pattern: /\b(a11y|accessibility|screen readers?|aria|wcag|nvda|voiceover)\b/i,
      meaning:
        "Making sure people with disabilities can use the project, for example with a keyboard or a screen reader.",
    },
    {
      term: "API",
      pattern: /\bapis?\b|\bendpoint\b/i,
      meaning: "A defined way for two programs to send data or ask each other to do something.",
    },
    {
      term: "Branch",
      pattern: /\bbranch(es)?\b/i,
      meaning: "A separate line of work in Git so changes can be made without affecting the main version.",
    },
    {
      term: "Build",
      pattern: /\b(build|compile|npm|yarn|pnpm|webpack|vite)\b/i,
      meaning: "The process of turning the project's source files into a runnable program.",
    },
    {
      term: "Cache",
      pattern: /\bcache\b|\bcached\b/i,
      meaning: "A temporary copy of data kept so it can be loaded faster next time.",
    },
    {
      term: "CLI",
      pattern: /\bcli\b|command line|terminal/i,
      meaning: "A text-based way to run commands by typing them in a terminal.",
    },
    {
      term: "Commit",
      pattern: /\bcommit(s|ted|ting)?\b/i,
      meaning: "A saved snapshot of changes in Git, with a short message describing what changed.",
    },
    {
      term: "CSS",
      pattern: /\bcss\b|stylesheet/i,
      meaning: "The language used to describe how a web page looks and is laid out.",
    },
    {
      term: "Dependency",
      pattern: /\bdependenc(y|ies)\b/i,
      meaning: "An outside package or library that the project needs in order to run or build.",
    },
    {
      term: "Fork",
      pattern: /\bfork(ed|s|ing)?\b/i,
      meaning: "Your own copy of someone else's repository on GitHub, where you can make changes.",
    },
    {
      term: "Label",
      pattern: /\blabels?\b/i,
      meaning: "A tag maintainers attach to an issue to show its type, priority or suitability for newcomers.",
    },
    {
      term: "Pull request (PR)",
      pattern: /\bpull request\b|\bpr\b/i,
      meaning: "A request to review and merge a branch of changes into the project.",
    },
    {
      term: "Regression",
      pattern: /\bregression\b|used to work|worked before|no longer works/i,
      meaning: "A feature that worked before but has stopped working after a recent change.",
    },
    {
      term: "Repository (repo)",
      pattern: /\brepos?(itory)?\b/i,
      meaning: "The project's folder and history, usually hosted on GitHub.",
    },
    {
      term: "Stack trace",
      pattern: /\bstack trace\b|\btraceback\b|\bexception\b|\b[A-Za-z]+Error\b|\bat\s+[\w.$<>]+\s*\([^)]*:\d+\)/i,
      meaning: "A report showing the sequence of steps that led to an error.",
    },
    {
      term: "Test suite",
      pattern: /\btests?\b|\btesting\b/i,
      meaning: "Code that checks whether the project behaves correctly and keeps working after changes.",
    },
  ];

  const STOP_WORDS = new Set([
    "this", "that", "with", "when", "from", "have", "should", "would", "could",
    "about", "which", "there", "their", "they", "them", "then", "than", "into",
    "only", "also", "after", "before", "while", "where", "what", "your", "yours",
    "been", "being", "were", "will", "does", "did", "doing", "done", "more",
    "most", "some", "such", "very", "just", "like", "need", "needs", "needed",
    "used", "using", "use", "user", "users", "issue", "issues", "bug", "bugs",
    "fix", "fixes", "fixed", "error", "errors", "problem", "expected", "actual",
    "steps", "reproduce", "description", "please", "thanks", "thank", "check",
    "checking", "checks", "make", "makes", "made", "work", "works", "working",
    "code", "result", "results", "page", "pages", "good", "first", "wanted",
    "help", "label", "labels", "repo", "repository", "project", "feature",
    "features", "support", "currently", "currently", "instead", "still", "even",
    "when", "have", "been", "other", "same", "because", "within", "without",
  ]);

  const FRONTEND_EXT = new Set(["html", "htm", "css", "scss", "sass", "less", "js", "jsx", "ts", "tsx", "vue", "svelte"]);
  const BACKEND_EXT = new Set(["py", "js", "mjs", "cjs", "ts", "go", "rb", "java", "kt", "php", "cs", "rs", "sql"]);
  const DOCS_EXT = new Set(["md", "mdx", "markdown", "rst", "adoc", "txt"]);
  const TOOLING_NAMES = new Set([
    "package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "pyproject.toml",
    "requirements.txt", "setup.py", "setup.cfg", "pipfile", "go.mod", "cargo.toml",
    "gemfile", "composer.json", "pom.xml", "build.gradle", "dockerfile",
    "docker-compose.yml", "docker-compose.yaml", "makefile", ".gitignore",
  ]);

  function normalizeTitle(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  function detectIssueType(titleLower, bodyLower, labelLower) {
    const text = `${titleLower}\n${bodyLower}`;

    if (/\bsecurity\b|\bvulnerab/.test(labelLower)) {
      return "security";
    }
    if (/\bbug\b|\bregression\b/.test(labelLower)) {
      return "bug";
    }
    if (/enhancement|\bfeature\b/.test(labelLower)) {
      return "feature";
    }
    if (/documentation|\bdocs\b/.test(labelLower)) {
      return "docs";
    }
    if (/\bquestion\b/.test(labelLower)) {
      return "question";
    }
    if (/\b(security|vulnerab|cve-\d|csrf|xss|sql injection|privacy leak)/.test(text)) {
      return "security";
    }
    if (/^\s*fix(\([^)]*\))?!?:/i.test(titleLower)) {
      return "bug";
    }
    if (
      /\b(crash|crashes|crashing|bug|broken|fails?|failing|failed|not working|doesn'?t work|not announce[ds]?|regression|incorrect|wrong|exception|traceback|freez\w*|hang\w*|stuck)\b/.test(
        text
      )
    ) {
      return "bug";
    }
    if (/\b(docs?|documentation|readme|typo|changelog|tutorial)\b/.test(text)) {
      return "docs";
    }
    if (
      /\b(add|feature|support|implement|enhancement|improve|allow|option|request|proposal)\b/.test(
        text
      )
    ) {
      return "feature";
    }
    if (
      /\b(question|how (do|can|to)|why does|help|clarif\w*|confus\w*)\b/.test(text) ||
      titleLower.trim().endsWith("?")
    ) {
      return "question";
    }

    return "general";
  }

  function detectTopics(searchLower) {
    const topics = [];

    if (
      /\b(a11y|accessibility|screen readers?|aria|wcag|nvda|voiceover|keyboard navigation)\b/.test(
        searchLower
      )
    ) {
      topics.push("accessibility");
    }
    if (
      /\b(ui|frontend|front-end|button|page|modal|menu|navbar|navigation|form|input|dropdown|layout|css|style|styles|responsive|mobile|browser|dom)\b/.test(
        searchLower
      )
    ) {
      topics.push("frontend");
    }
    if (
      /\b(api|server|backend|back-end|endpoint|request|response|database|query|auth|login|session|route)\b/.test(
        searchLower
      )
    ) {
      topics.push("backend");
    }
    if (/\b(docs?|documentation|readme|typo|tutorial)\b/.test(searchLower)) {
      topics.push("docs");
    }
    if (
      /\b(build|install|npm|yarn|pnpm|dependency|dependencies|ci|webpack|vite|docker|compile)\b/.test(
        searchLower
      )
    ) {
      topics.push("tooling");
    }
    if (
      /\b(slow|performance|memory|leak|lag|freeze|freezes|timeout|speed)\b/.test(searchLower)
    ) {
      topics.push("performance");
    }
    if (/\b(tests?|testing|unit tests?)\b/.test(searchLower)) {
      topics.push("testing");
    }

    return topics;
  }

  function extractKeywords(title, body) {
    const text = `${title} ${String(body || "").replace(/```[\s\S]*?```/g, " ")}`.toLowerCase();
    const words = text.match(/[a-z][a-z0-9-]{3,}/g) || [];
    const seen = new Set();
    const keywords = [];

    words.forEach((word) => {
      const cleaned = word.replace(/^-+|-+$/g, "");

      if (cleaned.length < 4 || STOP_WORDS.has(cleaned) || seen.has(cleaned)) {
        return;
      }

      seen.add(cleaned);
      keywords.push(cleaned);
    });

    return keywords;
  }

  function getExcerpt(body) {
    const simplified = String(body || "")
      .replace(/\r\n?/g, "\n")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/```[\s\S]*?```/g, " [code block] ")
      .split("\n")
      .filter((line) => !/^\s*#{1,6}\s+/.test(line))
      .join("\n")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/\[[ xX]\]\s*/g, "")
      .replace(/^\s*[-*+]\s+/gm, "")
      .replace(/^\s*\d+\.\s+/gm, "")
      .replace(/[`*_~>]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!simplified) {
      return { text: "", truncated: false };
    }

    if (simplified.length <= EXCERPT_LIMIT) {
      return { text: simplified, truncated: false };
    }

    const cut = simplified.slice(0, EXCERPT_LIMIT);
    const lastSpace = cut.lastIndexOf(" ");
    const shortened = lastSpace > 120 ? cut.slice(0, lastSpace) : cut;

    return { text: shortened.replace(/[\s,.;:!?-]+$/, ""), truncated: true };
  }

  function detectTerms(searchText) {
    return TERM_GLOSSARY.filter((item) => item.pattern.test(searchText))
      .slice(0, 4)
      .map((item) => ({ term: item.term, meaning: item.meaning }));
  }

  function buildMeaning({ title, body, hasDescription, type }) {
    const parts = [`The issue title is \u201c${title}\u201d.`];

    if (!hasDescription) {
      parts.push(
        "The issue description is empty: the reporter did not include any extra details, so the title is the only information available."
      );
    } else {
      const { text, truncated } = getExcerpt(body);

      if (text) {
        parts.push(`The description begins: \u201c${text}${truncated ? "\u2026" : ""}\u201d.`);
      } else {
        parts.push(
          "The issue description contains content, but it does not include any plain-text sentences that can be summarised automatically."
        );
      }
    }

    parts.push(TYPE_TEXT[type].problem);
    return parts.join(" ");
  }

  function buildWhy({ type, state, labelLower, hasDescription }) {
    const parts = [];

    if (state === "open") {
      parts.push(
        "This issue is still open, which means it has not been marked as resolved yet."
      );
    } else {
      parts.push(
        "This issue is already closed, so the comments or linked pull requests may already show how it was handled."
      );
    }

    parts.push(TYPE_TEXT[type].why);

    if (labelLower.includes("good first issue")) {
      parts.push(
        "It is labelled \u201cgood first issue\u201d, which usually means the maintainers think a newcomer can help with it."
      );
    } else if (labelLower.includes("help wanted")) {
      parts.push(
        "It is labelled \u201chelp wanted\u201d, which usually means the maintainers are looking for contributions."
      );
    }

    if (!hasDescription && state === "open") {
      parts.push(
        "Because the description is empty, someone will need to ask follow-up questions before this issue can be resolved."
      );
    }

    return parts.join(" ");
  }

  function buildSkills(type, topics, context) {
    const skills = [...TYPE_TEXT[type].skills];

    topics.forEach((topic) => {
      (TOPIC_SKILLS[topic] || []).forEach((skill) => {
        if (!skills.includes(skill)) {
          skills.push(skill);
        }
      });
    });

    const primary =
      context && Array.isArray(context.languageList) && context.languageList.length > 0
        ? context.languageList[0]
        : null;

    if (primary && type !== "docs" && !topics.includes("docs")) {
      const languageSkill = `${primary.name} basics`;
      if (!skills.includes(languageSkill)) {
        skills.push(languageSkill);
      }
    }

    if (skills.length < 7) {
      skills.push("Git basics");
    }

    return skills.slice(0, 7);
  }

  function buildSteps(input) {
    const {
      type,
      topics,
      hasDescription,
      state,
      labelLower,
      title,
      body,
      context,
      relevant,
    } = input;
    const steps = [];

    if (state === "closed") {
      steps.push(
        "Read the issue comments and any linked pull requests to see how the project handled this."
      );
    } else if (hasDescription) {
      steps.push(
        "Read the full description and comments carefully, and note what the reporter expected to happen."
      );
    } else {
      steps.push(
        "Ask the reporter for more details, such as what they expected, what actually happened, and any error messages."
      );
    }

    if (context && context.readme && context.readme.present) {
      steps.push(
        "Follow the README to set up the project locally, and only run code from the repository if you trust it."
      );
    } else {
      steps.push(
        "Look for setup instructions or dependency files before trying to run the project, and avoid running unfamiliar code."
      );
    }

    if (type === "bug") {
      if (state === "closed" && hasDescription) {
        steps.push(
          "Check the latest version of the project using the steps or examples in the description to see whether the problem still happens."
        );
      } else if (hasDescription) {
        steps.push(
          "Try to reproduce the problem locally using the steps or examples in the description, and write down what happens."
        );
      } else {
        steps.push(
          "Once you have more details, try to reproduce the problem locally and write down the exact steps."
        );
      }
    } else if (type === "feature") {
      steps.push(
        "Find the part of the project related to this request and check whether a similar option or feature already exists."
      );
    } else if (type === "docs") {
      steps.push(
        "Open the documentation page or files mentioned and compare them with the current project behaviour."
      );
    } else if (type === "question") {
      steps.push(
        "Search the documentation and existing issues for an answer before asking for clarification."
      );
    } else if (type === "security") {
      steps.push(
        "Check whether the project has a security policy (for example SECURITY.md) and avoid posting sensitive details publicly."
      );
    } else {
      steps.push(
        "Look through the project's README and issue comments to understand the area this issue refers to."
      );
    }

    const topicSteps = [];

    if (topics.includes("accessibility")) {
      topicSteps.push(
        "Test the relevant interaction with a keyboard and, if you have one available, a screen reader."
      );
    }
    if (topics.includes("frontend")) {
      topicSteps.push(
        "Open the relevant screen in a browser, check the console for errors, and test different window sizes."
      );
    }
    if (topics.includes("backend")) {
      topicSteps.push(
        "Trace the related request or endpoint and inspect the response, logs, and any error messages."
      );
    }
    if (topics.includes("tooling")) {
      topicSteps.push(
        "Re-run the install, build, or test command and capture the full error output."
      );
    }
    if (topics.includes("performance")) {
      topicSteps.push(
        "Measure the slow or heavy operation before changing code so you can compare the result afterwards."
      );
    }
    if (topics.includes("testing")) {
      topicSteps.push(
        "Run the existing test suite and look for a nearby test you can extend."
      );
    }
    if (topics.includes("docs")) {
      topicSteps.push(
        "Draft the smallest useful correction and check that the links and examples still make sense."
      );
    }

    if (topicSteps.length === 0) {
      const keyword =
        relevant && relevant.items && relevant.items.length > 0 && !relevant.fallback
          ? ""
          : extractKeywords(title, body)[0];

      topicSteps.push(
        keyword
          ? `Search the codebase for the word \u201c${keyword}\u201d and related files to find where this behaviour comes from.`
          : "Open the possibly relevant files listed for this issue and search them for the main words in the title and description."
      );
    }

    steps.push(...topicSteps.slice(0, 2));

    if (state === "open") {
      if (labelLower.includes("help wanted") || labelLower.includes("good first issue")) {
        steps.push(
          "Read the maintainers' guidance in the comments and ask about the expected approach before making a large change."
        );
      } else {
        steps.push(
          "Leave a comment on the issue describing what you plan to try, so maintainers can guide you."
        );
      }

      steps.push(
        "Make a small change on a new branch, test it, and open a pull request that references this issue."
      );
    } else {
      steps.push(
        "If something is still missing, open a new issue with clear details and link back to this closed one."
      );
    }

    return steps.slice(0, 7);
  }

  function buildApproach(input) {
    const { state, type, labelLower, context, relevant } = input;
    const tips = [];

    if (state === "closed") {
      tips.push(
        "This issue is already closed. Treat it as a learning example: read the discussion and linked pull requests to see what solved it."
      );
      tips.push(
        "If you spot a related gap, open a new issue with fresh details instead of reopening old work without checking first."
      );
      return tips;
    }

    tips.push(
      "Start small: read the whole issue, its comments and any linked pull requests so you understand the outcome people expect."
    );

    if (labelLower.includes("good first issue")) {
      tips.push(
        "The maintainers labelled this \u201cgood first issue\u201d, so it is intended to be approachable. Ask a clarifying question in the issue if any part is unclear."
      );
    } else if (labelLower.includes("help wanted")) {
      tips.push(
        "Maintainers marked this \u201chelp wanted\u201d. Comment on the issue to say you would like to help and share your planned approach."
      );
    } else {
      tips.push(
        "Leave a short comment saying you would like to work on it, and ask about the expected approach before making a large change."
      );
    }

    if (type === "bug") {
      tips.push(
        "Reproduce the problem first and write down the exact steps, what you expected and what actually happened. A reliable reproduction makes the fix much easier."
      );
    } else if (type === "docs") {
      tips.push(
        "Keep the change focused on the wording, example or link that is wrong or missing, and double-check any instructions still work."
      );
    } else if (type === "feature") {
      tips.push(
        "Agree on the behaviour with the maintainers before writing a large feature. A tiny prototype or clear description of the plan helps."
      );
    } else {
      tips.push(
        "If the issue is unclear, ask for the missing detail before editing code. A small, well-tested change is better than a large guess."
      );
    }

    if (relevant && relevant.items && relevant.items.length > 0 && !relevant.fallback) {
      tips.push(
        `Start reading at the possibly relevant files listed on the right, beginning with ${relevant.items[0].path}. Verify whether they are actually involved before changing them.`
      );
    } else if (context && context.readme && context.readme.present) {
      tips.push(
        `Start with the README (${context.readme.path}) and the main files to understand how the project fits together.`
      );
    }

    if (context && context.config && context.config.tests && context.config.tests.count > 0) {
      tips.push(
        "Run the project's existing tests (or the documented test command) before and after your change so you can describe what you checked."
      );
    } else if (
      context &&
      context.config &&
      context.config.packageJson &&
      context.config.packageJson.hasTestScript
    ) {
      tips.push(
        "Run the package.json test script before and after your change, and mention the result in your pull request."
      );
    } else {
      tips.push(
        "If there is no automated test suite, describe clearly how you checked the change manually in your pull request."
      );
    }

    tips.push(
      "Make the smallest change that fixes the issue on a new branch. In the pull request, explain what changed and include \u201cFixes #" +
        (input.issueNumber || "N") +
        "\u201d."
    );

    return tips.slice(0, 6);
  }

  function findRelevantFiles(issue, context, topics) {
    const treeEntries = context && Array.isArray(context.treeEntries) ? context.treeEntries : [];
    const importantPaths = new Set(
      (context && Array.isArray(context.importantFiles) ? context.importantFiles : []).map(
        (file) => file.path
      )
    );
    const rawText = `${issue.title}\n${String(issue.body || "").replace(/```[\s\S]*?```/g, " ")}`;
    const rawTokens = rawText.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
    const tokens = [];
    const seen = new Set();

    rawTokens.forEach((token) => {
      const cleaned = token.replace(/^-+|-+$/g, "");
      if (cleaned.length < 4 || STOP_WORDS.has(cleaned) || seen.has(cleaned) || tokens.length >= 16) {
        return;
      }
      seen.add(cleaned);
      tokens.push(cleaned);
    });

    const blobs = treeEntries.filter(
      (entry) =>
        entry &&
        entry.type === "file" &&
        entry.path &&
        !window.RepoAnalysis.isExcludedPath(entry.path) &&
        !/\.min\.(js|css)$/i.test(entry.path)
    );

    const topicReasons = {
      frontend: "Frontend file type for an issue about the interface",
      backend: "Backend file type for an issue about server or API behaviour",
      docs: "Documentation file for an issue about docs",
      testing: "Test file for an issue about testing",
      tooling: "Build or configuration file for an issue about tooling",
      accessibility: "Interface file that may be affected by an accessibility issue",
      performance: "Source file that may be involved in a performance issue",
    };

    const scored = [];

    blobs.forEach((entry) => {
      const path = entry.path;
      const lowerPath = path.toLowerCase();
      const basename = lowerPath.split("/").pop() || "";
      const ext = window.RepoAnalysis.getExtension(path);
      const words = lowerPath.split(/[^a-z0-9]+/).filter(Boolean);
      const matched = [];
      let score = 0;

      tokens.forEach((token) => {
        let hit = 0;

        if (words.includes(token)) {
          hit = 5;
        } else if (
          words.some(
            (word) =>
              word.length >= 4 &&
              (word.startsWith(token) || token.startsWith(word)) &&
              Math.min(word.length, token.length) >= 4
          )
        ) {
          hit = 4;
        } else if (token.length >= 5 && lowerPath.includes(token)) {
          hit = 2;
        }

        if (hit > 0) {
          score += hit + (basename.includes(token) ? 1 : 0);
          matched.push(token);
        }
      });

      let topicScore = 0;
      let topicReason = "";

      if (topics.includes("docs") && (DOCS_EXT.has(ext) || /^readme/.test(basename) || /(^|\/)docs?\//.test(lowerPath))) {
        topicScore = Math.max(topicScore, 4);
        topicReason = topicReason || topicReasons.docs;
      }
      if (topics.includes("frontend") && FRONTEND_EXT.has(ext)) {
        topicScore = Math.max(topicScore, 3);
        topicReason = topicReason || topicReasons.frontend;
      }
      if (topics.includes("accessibility") && FRONTEND_EXT.has(ext)) {
        topicScore = Math.max(topicScore, 2);
        topicReason = topicReason || topicReasons.accessibility;
      }
      if (topics.includes("backend") && BACKEND_EXT.has(ext)) {
        topicScore = Math.max(topicScore, 2);
        topicReason = topicReason || topicReasons.backend;
      }
      if (
        topics.includes("tooling") &&
        (TOOLING_NAMES.has(basename) || /\.(json|ya?ml|toml|ini|cfg)$/.test(basename) || /(^|\/)(dockerfile|makefile|\.github\/workflows)\b/.test(lowerPath))
      ) {
        topicScore = Math.max(topicScore, 3);
        topicReason = topicReason || topicReasons.tooling;
      }
      if (topics.includes("testing") && (/(^|\/)(tests?|__tests__|spec|specs)\//.test(lowerPath) || /\.(test|spec)\./.test(basename))) {
        topicScore = Math.max(topicScore, 4);
        topicReason = topicReason || topicReasons.testing;
      }
      if (topics.includes("performance") && window.RepoAnalysis.SCAN_EXTENSIONS.has(ext)) {
        topicScore = Math.max(topicScore, 1);
        topicReason = topicReason || topicReasons.performance;
      }

      const allowTopicOnly = topicScore >= 2 && importantPaths.has(path);
      const finalScore = score + (score > 0 || allowTopicOnly ? topicScore : 0);

      if (matched.length === 0 && !allowTopicOnly) {
        return;
      }

      let reason;

      if (matched.length > 0) {
        const quoted = matched.slice(0, 2).map((token) => `\u201c${token}\u201d`).join(", ");
        reason = `Path or file name matches the keyword ${quoted}.`;
        if (topicReason) {
          reason += ` Also a ${topicReason.charAt(0).toLowerCase()}${topicReason.slice(1)}.`;
        }
      } else {
        reason = `${topicReason}.`;
      }

      const depth = path.split("/").length;
      scored.push({ path, reason, score: finalScore, topicScore, depth, important: importantPaths.has(path) });
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.depth !== b.depth) return a.depth - b.depth;
      if (a.important !== b.important) return a.important ? -1 : 1;
      return a.path.localeCompare(b.path);
    });

    const maxItems = window.RepoAnalysis.LIMITS.MAX_RELEVANT_FILES;
    const items = scored.slice(0, maxItems).map((item) => ({
      path: item.path,
      reason: item.reason,
    }));

    if (items.length > 0) {
      return { items, fallback: false };
    }

    const fallbackItems = (context && Array.isArray(context.importantFiles)
      ? context.importantFiles
      : []
    )
      .filter((file) => !window.RepoAnalysis.LOCKFILE_NAMES.has((file.path.split("/").pop() || "").toLowerCase()))
      .slice(0, 3)
      .map((file) => ({
        path: file.path,
        reason: "General starting point: no file name clearly matched the issue keywords.",
      }));

    return { items: fallbackItems, fallback: true };
  }

  function analyzeIssueForRepo(issue, context) {
    const ctx = context || {};
    const title = normalizeTitle(issue && issue.title) || "Untitled issue";
    const body =
      issue && typeof issue.body === "string" ? issue.body.replace(/\r\n?/g, "\n").trim() : "";
    const hasDescription = body.length > 0;
    const labels = issue && Array.isArray(issue.labels) ? issue.labels : [];
    const labelNames = labels.map((label) => label.name);
    const labelLower = labelNames.join(" ").toLowerCase();
    const state = issue && issue.state === "closed" ? "closed" : "open";
    const titleLower = title.toLowerCase();
    const bodyLower = body.toLowerCase();
    const searchText = `${title}\n${body}\n${labelNames.join(" ")}`;
    const searchLower = searchText.toLowerCase();
    const type = detectIssueType(titleLower, bodyLower, labelLower);
    const topics = detectTopics(searchLower);
    const relevant = findRelevantFiles(issue || { title, body, labels }, ctx, topics);

    return {
      issue: issue || null,
      title,
      body,
      hasDescription,
      type,
      topics,
      meaning: buildMeaning({ title, body, hasDescription, type }),
      why: buildWhy({ type, state, labelLower, hasDescription }),
      skills: buildSkills(type, topics, ctx),
      steps: buildSteps({
        type,
        topics,
        hasDescription,
        state,
        labelLower,
        title,
        body,
        context: ctx,
        relevant,
      }),
      approach: buildApproach({
        state,
        type,
        labelLower,
        context: ctx,
        relevant,
        issueNumber: issue && issue.number,
      }),
      relevantFiles: relevant.items,
      relevantFallback: relevant.fallback,
      relevantNote: relevant.fallback
        ? "No file names clearly matched the issue keywords, so these are general starting points — not a confirmed location."
        : "These suggestions come from matching issue keywords and file types against the repository tree. They are possibilities to investigate, not a confirmed location.",
      terms: detectTerms(searchText),
    };
  }

  window.RepoAnalysis = Object.assign(window.RepoAnalysis || {}, {
    analyzeIssueForRepo,
    findRelevantFiles,
    detectIssueType,
    detectTopics,
  });
})();
