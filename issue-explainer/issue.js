"use strict";

/*
  OpenSource Buddy — GitHub Issue Explainer
  -----------------------------------------
  Reads a public GitHub issue URL, fetches the issue from the public GitHub
  REST API and explains it with simple rule-based templates. No AI service,
  API key, or paid API is used.

  Issue data from the API is always written with textContent (never as
  HTML), so titles, labels and descriptions stay plain text.

  The module exposes one global function: window.IssueExplainer.init().
  script.js calls it once the page has loaded.
*/

(function () {
  const API_ROOT = "https://api.github.com/repos/";
  const REQUEST_TIMEOUT_MS = 15000;
  const EXCERPT_LIMIT = 230;

  const TYPE_TEXT = {
    bug: {
      problem:
        "In simple terms, the reporter is describing behaviour that is not working as expected, and they want it fixed.",
      why: "Fixing a bug helps keep the project reliable for the people who use it.",
      skills: ["Reproducing bugs", "Reading code", "Debugging"],
    },
    feature: {
      problem:
        "In simple terms, the reporter is asking for a new feature or improvement.",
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
      term: "CSS",
      pattern: /\bcss\b|stylesheet/i,
      meaning: "The language used to describe how a web page looks and is laid out.",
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
      pattern: /\bstack trace\b|\btraceback\b|\bexception\b/i,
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
    "code", "result", "results", "page", "pages", "when", "then", "that's",
  ]);

  let elements = {};
  let initialized = false;
  let requestToken = 0;
  let activeController = null;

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

  function createUserError(message) {
    const error = new Error(message);
    error.userMessage = message;
    return error;
  }

  /* ----------------------------------------------------------------------
     Reading the issue URL
     ---------------------------------------------------------------------- */
  function parseIssueUrl(rawValue) {
    const value = typeof rawValue === "string" ? rawValue.trim() : "";

    if (!value) {
      return {
        error:
          "Enter a GitHub issue URL first, for example https://github.com/owner/repo/issues/123.",
      };
    }

    if (/\s/.test(value)) {
      return {
        error:
          "That does not look like a valid URL. Use a link like https://github.com/owner/repo/issues/123.",
      };
    }

    let candidate = value;

    if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
      candidate = `https://${candidate}`;
    }

    let url;

    try {
      url = new URL(candidate);
    } catch (error) {
      return {
        error:
          "That does not look like a valid URL. Use a link like https://github.com/owner/repo/issues/123.",
      };
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return {
        error: "Use a GitHub web link that starts with https://github.com/.",
      };
    }

    if (url.username || url.password || url.port) {
      return {
        error:
          "Use a standard GitHub issue link without a username, password, or custom port.",
      };
    }

    const host = url.hostname.toLowerCase();

    if (host !== "github.com" && host !== "www.github.com") {
      return {
        error:
          "Only public GitHub issue links are supported. The address must be on github.com.",
      };
    }

    let segments;

    try {
      segments = url.pathname
        .split("/")
        .filter(Boolean)
        .map((segment) => decodeURIComponent(segment));
    } catch (error) {
      return {
        error:
          "That GitHub URL contains invalid characters. Use a link like https://github.com/owner/repo/issues/123.",
      };
    }

    if (segments.length >= 3 && segments[2].toLowerCase() === "pull") {
      return {
        error:
          "That link points to a pull request. Paste a GitHub issue URL that uses /issues/ instead.",
      };
    }

    if (segments.length !== 4 || segments[2].toLowerCase() !== "issues") {
      return {
        error:
          "That does not look like a GitHub issue URL. Use a link like https://github.com/owner/repo/issues/123.",
      };
    }

    const [owner, repo, , issueNumberText] = segments;
    const ownerPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
    const repoPattern = /^[A-Za-z0-9._-]{1,100}$/;
    const numberPattern = /^[1-9][0-9]{0,9}$/;

    if (
      !ownerPattern.test(owner) ||
      !repoPattern.test(repo) ||
      repo === "." ||
      repo === ".." ||
      !numberPattern.test(issueNumberText)
    ) {
      return {
        error:
          "Check the owner, repository name, and issue number in the link. Example: https://github.com/owner/repo/issues/123.",
      };
    }

    const issueNumber = Number(issueNumberText);

    if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) {
      return {
        error:
          "The issue number in that link is not valid. Example: https://github.com/owner/repo/issues/123.",
      };
    }

    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);

    return {
      owner,
      repo,
      issueNumber,
      apiUrl: `${API_ROOT}${encodedOwner}/${encodedRepo}/issues/${issueNumber}`,
      pageUrl: `https://github.com/${encodedOwner}/${encodedRepo}/issues/${issueNumber}`,
    };
  }

  /* ----------------------------------------------------------------------
     Fetching from the public GitHub REST API
     ---------------------------------------------------------------------- */
  function describeHttpError(response, data) {
    const message =
      data && typeof data.message === "string" ? data.message : "";

    if (response.status === 404) {
      return "We could not find that issue. Check that the repository and issue number are correct, and that the repository is public.";
    }

    if (response.status === 410) {
      return "Issues are not available for this repository (GitHub returned HTTP 410).";
    }

    if (response.status === 403 || response.status === 429) {
      const remaining = response.headers.get("x-ratelimit-remaining");
      const isRateLimit =
        response.status === 429 ||
        remaining === "0" ||
        /rate limit/i.test(message);

      if (isRateLimit) {
        const reset = Number(response.headers.get("x-ratelimit-reset"));

        if (Number.isFinite(reset) && reset > 0) {
          const resetTime = new Date(reset * 1000).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });

          return `GitHub's public API rate limit has been reached. Please try again after ${resetTime}.`;
        }

        return "GitHub's public API rate limit has been reached. Please wait a few minutes and try again.";
      }

      if (response.status === 403) {
        return "GitHub refused the request. The repository may be private, or the public API may be temporarily limiting requests.";
      }
    }

    return `GitHub returned an error (HTTP ${response.status}). Please try again in a moment.`;
  }

  async function fetchIssue(parsed, signal) {
    let response;

    try {
      response = await fetch(parsed.apiUrl, {
        method: "GET",
        headers: {
          Accept: "application/vnd.github+json",
        },
        signal,
      });
    } catch (error) {
      if (error && error.name === "AbortError") {
        throw error;
      }

      throw createUserError(
        "We could not reach GitHub. Check your internet connection and try again."
      );
    }

    let data = null;

    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      throw createUserError(describeHttpError(response, data));
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw createUserError("GitHub sent an unexpected response. Please try again.");
    }

    if (data.pull_request) {
      throw createUserError(
        "That link points to a pull request, not an issue. Paste a GitHub issue URL that uses /issues/ instead."
      );
    }

    if (typeof data.title !== "string") {
      throw createUserError(
        "GitHub sent issue data in an unexpected format. Please try again."
      );
    }

    return data;
  }

  /* ----------------------------------------------------------------------
     Rule-based explanation helpers
     ---------------------------------------------------------------------- */
  function normalizeTitle(value) {
    if (typeof value !== "string") {
      return "";
    }

    return value.replace(/\s+/g, " ").trim();
  }

  function normalizeLabels(rawLabels) {
    if (!Array.isArray(rawLabels)) {
      return [];
    }

    return rawLabels
      .map((label) => {
        if (typeof label === "string") {
          return { name: label.trim(), color: "" };
        }

        if (label && typeof label.name === "string") {
          const color =
            typeof label.color === "string"
              ? label.color.replace(/^#/, "").trim()
              : "";

          return { name: label.name.trim(), color };
        }

        return null;
      })
      .filter((label) => label && label.name)
      .slice(0, 20);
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
      /\b(ui|frontend|front-end|button|page|modal|menu|navbar|navigation|form|input|dropdown|layout|css|style|responsive|mobile|browser|dom)\b/.test(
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
    if (/\b(docs|documentation|readme|typo|tutorial)\b/.test(searchLower)) {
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
      /\b(slow|performance|memory|leak|lag|freeze|freezes|timeout|speed)\b/.test(
        searchLower
      )
    ) {
      topics.push("performance");
    }
    if (/\b(tests?|testing|unit tests?)\b/.test(searchLower)) {
      topics.push("testing");
    }

    return topics;
  }

  function extractKeywords(title, body) {
    const text = `${title} ${body.replace(/```[\s\S]*?```/g, " ")}`.toLowerCase();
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
    const simplified = body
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

    return {
      text: shortened.replace(/[\s,.;:!?-]+$/, ""),
      truncated: true,
    };
  }

  function detectTerms(searchText) {
    return TERM_GLOSSARY.filter((item) => item.pattern.test(searchText))
      .slice(0, 4)
      .map((item) => ({ term: item.term, meaning: item.meaning }));
  }

  function buildProblem({ title, body, hasDescription, type }) {
    const parts = [`The issue title is \u201c${title}\u201d.`];

    if (!hasDescription) {
      parts.push(
        "The issue description is empty: the reporter did not include any extra details, so the title is the only information available."
      );
    } else {
      const { text, truncated } = getExcerpt(body);

      if (text) {
        parts.push(
          `The description begins: \u201c${text}${truncated ? "\u2026" : ""}\u201d.`
        );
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

  function buildSkills(type, topics) {
    const skills = [...TYPE_TEXT[type].skills];

    topics.forEach((topic) => {
      (TOPIC_SKILLS[topic] || []).forEach((skill) => {
        if (!skills.includes(skill)) {
          skills.push(skill);
        }
      });
    });

    if (skills.length < 7) {
      skills.push("Git basics");
    }

    return skills.slice(0, 7);
  }

  function buildSteps({
    type,
    topics,
    hasDescription,
    state,
    labelLower,
    title,
    body,
  }) {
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
      const keyword = extractKeywords(title, body)[0];

      topicSteps.push(
        keyword
          ? `Search the codebase for the word \u201c${keyword}\u201d and related files to find where this behaviour comes from.`
          : "Search the codebase for the main words in the title and description to find the relevant files."
      );
    }

    steps.push(...topicSteps.slice(0, 2));

    if (state === "open") {
      if (
        labelLower.includes("help wanted") ||
        labelLower.includes("good first issue")
      ) {
        steps.push(
          "Read the maintainers' guidance in the comments and ask about the expected approach before making a large change."
        );
      } else {
        steps.push(
          "Leave a comment on the issue describing what you plan to try, so maintainers can guide you."
        );
      }
    }

    if (state === "open") {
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

  function analyzeIssue({ title, body, hasDescription, labels, state }) {
    const labelNames = labels.map((label) => label.name);
    const labelLower = labelNames.join(" ").toLowerCase();
    const titleLower = title.toLowerCase();
    const bodyLower = body.toLowerCase();
    const searchText = `${title}\n${body}\n${labelNames.join(" ")}`;
    const searchLower = searchText.toLowerCase();
    const type = detectIssueType(titleLower, bodyLower, labelLower);
    const topics = detectTopics(searchLower);

    return {
      problem: buildProblem({ title, body, hasDescription, type }),
      why: buildWhy({ type, state, labelLower, hasDescription }),
      skills: buildSkills(type, topics),
      steps: buildSteps({
        type,
        topics,
        hasDescription,
        state,
        labelLower,
        title,
        body,
      }),
      terms: detectTerms(searchText),
    };
  }

  /* ----------------------------------------------------------------------
     Rendering results
     ---------------------------------------------------------------------- */
  function renderLabels(labels) {
    elements.labels.replaceChildren();

    if (labels.length === 0) {
      elements.labels.appendChild(
        createElement("li", "issue-label-empty", "No labels")
      );
      return;
    }

    labels.forEach((label) => {
      const item = createElement("li", "issue-label");

      if (/^[0-9a-f]{6}$/i.test(label.color)) {
        const dot = createElement("span", "issue-label-dot");
        dot.style.backgroundColor = `#${label.color}`;
        dot.setAttribute("aria-hidden", "true");
        item.appendChild(dot);
      }

      item.appendChild(document.createTextNode(label.name));
      elements.labels.appendChild(item);
    });
  }

  function renderSkills(skills) {
    elements.skills.replaceChildren();

    skills.forEach((skill) => {
      elements.skills.appendChild(createElement("li", "issue-skill", skill));
    });
  }

  function renderSteps(steps) {
    elements.steps.replaceChildren();

    steps.forEach((step) => {
      elements.steps.appendChild(createElement("li", "", step));
    });
  }

  function renderTerms(terms) {
    elements.terms.hidden = terms.length === 0;
    elements.termsList.replaceChildren();

    terms.forEach(({ term, meaning }) => {
      const item = createElement("div", "term-item");
      item.append(
        createElement("dt", "", term),
        createElement("dd", "", meaning)
      );
      elements.termsList.appendChild(item);
    });
  }

  function renderIssue(rawIssue, parsed) {
    const title = normalizeTitle(rawIssue.title) || "Untitled issue";
    const body =
      typeof rawIssue.body === "string"
        ? rawIssue.body.replace(/\r\n?/g, "\n").trim()
        : "";
    const hasDescription = body.length > 0;
    const labels = normalizeLabels(rawIssue.labels);
    const state =
      String(rawIssue.state || "").toLowerCase() === "closed" ? "closed" : "open";
    const authorLogin =
      rawIssue.user && typeof rawIssue.user.login === "string"
        ? rawIssue.user.login.trim()
        : "";
    const analysis = analyzeIssue({
      title,
      body,
      hasDescription,
      labels,
      state,
    });

    elements.title.textContent = title;
    elements.state.textContent = state === "closed" ? "Closed" : "Open";
    elements.state.classList.toggle("is-open", state === "open");
    elements.state.classList.toggle("is-closed", state === "closed");
    elements.state.setAttribute("aria-label", `Issue state: ${state === "closed" ? "Closed" : "Open"}`);
    elements.repoLink.href = parsed.pageUrl;
    elements.repoText.textContent = `${parsed.owner}/${parsed.repo} #${parsed.issueNumber}`;
    elements.author.textContent = authorLogin ? `@${authorLogin}` : "Unknown";

    renderLabels(labels);

    if (hasDescription) {
      elements.description.textContent = body;
      elements.description.classList.remove("is-empty");
    } else {
      elements.description.textContent = "No description was provided with this issue.";
      elements.description.classList.add("is-empty");
    }

    elements.problem.textContent = analysis.problem;
    elements.why.textContent = analysis.why;
    renderSkills(analysis.skills);
    renderSteps(analysis.steps);
    renderTerms(analysis.terms);

    return title;
  }

  /* ----------------------------------------------------------------------
     Status and error handling
     ---------------------------------------------------------------------- */
  function setLoading(isLoading) {
    elements.app.setAttribute("aria-busy", String(isLoading));
    elements.form.classList.toggle("is-loading", isLoading);
    elements.submit.disabled = isLoading;
    elements.submitLabel.textContent = isLoading
      ? "Fetching issue\u2026"
      : "Explain Issue";
    elements.loading.hidden = !isLoading;

    if (isLoading) {
      elements.error.hidden = true;
      elements.error.textContent = "";
      elements.results.hidden = true;
      elements.placeholder.hidden = true;
      elements.input.removeAttribute("aria-invalid");
    }
  }

  function showError(message, markInputInvalid) {
    elements.error.textContent = message;
    elements.error.hidden = false;
    elements.loading.hidden = true;
    elements.results.hidden = true;
    elements.placeholder.hidden = true;

    if (markInputInvalid) {
      elements.input.setAttribute("aria-invalid", "true");
      elements.input.focus();
    } else {
      elements.input.removeAttribute("aria-invalid");
    }
  }

  function cancelActiveRequest() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  async function loadIssue(parsed) {
    cancelActiveRequest();
    requestToken += 1;

    const token = requestToken;
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    activeController = controller;
    setLoading(true);

    try {
      const issue = await fetchIssue(parsed, controller.signal);

      if (token !== requestToken) {
        return;
      }

      const title = renderIssue(issue, parsed);

      setLoading(false);
      elements.error.hidden = true;
      elements.error.textContent = "";
      elements.placeholder.hidden = true;
      elements.results.hidden = false;
      elements.liveRegion.textContent = `Issue explained: ${title}`;
    } catch (error) {
      if (token !== requestToken) {
        return;
      }

      setLoading(false);

      if (error && error.name === "AbortError" && timedOut) {
        showError(
          "The request to GitHub timed out. Check your internet connection and try again.",
          false
        );
      } else if (error && error.userMessage) {
        showError(error.userMessage, false);
      } else {
        showError(
          "We could not reach GitHub. Check your internet connection and try again.",
          false
        );
      }
    } finally {
      window.clearTimeout(timeoutId);

      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  function handleSubmit(event) {
    event.preventDefault();

    const parsed = parseIssueUrl(elements.input.value);

    if (parsed.error) {
      cancelActiveRequest();
      requestToken += 1;
      setLoading(false);
      showError(parsed.error, true);
      return;
    }

    loadIssue(parsed);
  }

  /* ----------------------------------------------------------------------
     Setup
     ---------------------------------------------------------------------- */
  function init() {
    if (initialized) {
      return;
    }

    elements = {
      app: document.getElementById("issue-explainer-app"),
      form: document.getElementById("issue-form"),
      input: document.getElementById("issue-url"),
      submit: document.getElementById("issue-submit"),
      submitLabel: document.getElementById("issue-submit-label"),
      error: document.getElementById("issue-error"),
      loading: document.getElementById("issue-loading"),
      placeholder: document.getElementById("issue-placeholder"),
      results: document.getElementById("issue-results"),
      title: document.getElementById("issue-title"),
      state: document.getElementById("issue-state"),
      repoLink: document.getElementById("issue-repo-link"),
      repoText: document.getElementById("issue-repo-text"),
      author: document.getElementById("issue-author"),
      labels: document.getElementById("issue-labels"),
      description: document.getElementById("issue-description"),
      problem: document.getElementById("explain-problem"),
      why: document.getElementById("explain-why"),
      skills: document.getElementById("explain-skills"),
      steps: document.getElementById("explain-steps"),
      terms: document.getElementById("explain-terms"),
      termsList: document.getElementById("explain-terms-list"),
      liveRegion: document.getElementById("issue-live-region"),
    };

    const requiredElements = Object.keys(elements);

    if (requiredElements.some((key) => !elements[key])) {
      return;
    }

    elements.form.addEventListener("submit", handleSubmit);
    elements.input.addEventListener("input", () => {
      elements.input.removeAttribute("aria-invalid");
    });

    initialized = true;
  }

  window.IssueExplainer = Object.freeze({ init });
})();
