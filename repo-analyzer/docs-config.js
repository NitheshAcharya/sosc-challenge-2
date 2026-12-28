"use strict";

/*
  OpenSource Buddy — Repository Analyzer: README, purpose and config checks
  ------------------------------------------------------------------------
  Rule-based checks for README sections, dependency/configuration files and
  the beginner-friendly explanation of what a repository is for. Pure
  functions: no DOM, no network, no repo code is ever executed.
*/

(function () {
  const README_SECTION_DEFS = [
    {
      key: "description",
      label: "Description / overview",
      pattern: /\b(overview|about|description|introduction|intro|what is|features|why)\b/i,
    },
    {
      key: "installation",
      label: "Installation / setup",
      pattern: /\b(install|installation|setup|set up|getting started|quick ?start|requirements|dependencies|build)\b/i,
    },
    {
      key: "usage",
      label: "Usage / examples",
      pattern: /\b(usage|how to use|how to run|running|run|example|examples|demo|using)\b/i,
    },
    {
      key: "contributing",
      label: "Contributing",
      pattern: /\bcontribut(ing|e|ion|ions)\b/i,
    },
    {
      key: "license",
      label: "License",
      pattern: /\blicen[cs]e\b/i,
    },
  ];

  const LICENSE_FILE_PATTERN = /^(licen[cs]e|copying)(\.[a-z0-9]+)?$/i;
  const CONTRIBUTING_FILE_PATTERN = /^contributing(\.[a-z0-9]+)?$/i;

  function stripMarkdownInline(value) {
    if (typeof value !== "string") {
      return "";
    }

    return value
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/(\*\*|__)(.*?)\1/g, "$2")
      .replace(/(\*|_)(.*?)\1/g, "$2")
      .replace(/~~(.*?)~~/g, "$1")
      .replace(/\[([ xX])\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractReadmeIntro(markdown, limit) {
    const maxLength = limit || 260;

    if (typeof markdown !== "string" || !markdown.trim()) {
      return "";
    }

    const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
    const collected = [];
    let inFence = false;
    let started = false;

    for (let index = 0; index < lines.length; index += 1) {
      const rawLine = lines[index];
      const line = rawLine.trim();

      if (/^(```|~~~)/.test(line)) {
        inFence = !inFence;
        if (started && collected.length > 0) {
          break;
        }
        continue;
      }

      if (inFence) {
        continue;
      }

      if (!line) {
        if (started) {
          break;
        }
        continue;
      }

      if (/^#{1,6}\s+/.test(line)) {
        if (started && collected.length > 0) {
          break;
        }
        continue;
      }

      if (/^([-*_])\1{2,}\s*$/.test(line) || /^\|/.test(line)) {
        if (started) {
          break;
        }
        continue;
      }

      // Skip badge-only lines, HTML blocks and table-of-contents style lists.
      if (/^\[?!\[/.test(line) || /^<[^>]+>/.test(line)) {
        const cleanedBadge = stripMarkdownInline(line);
        if (!cleanedBadge || /^[\s\-|:,.]+$/.test(cleanedBadge)) {
          continue;
        }
      }

      if (/^([-*+]|\d+\.)\s+/.test(line)) {
        if (started) {
          break;
        }
        continue;
      }

      if (/^>\s?/.test(line) && !started) {
        continue;
      }

      if (/^(table of contents|contents|toc)$/i.test(stripMarkdownInline(line))) {
        continue;
      }

      const cleaned = stripMarkdownInline(line.replace(/^>\s?/, ""));

      if (!cleaned || /^[\s\-|:,.()[\]/]+$/.test(cleaned)) {
        continue;
      }

      started = true;
      collected.push(cleaned);

      if (collected.join(" ").length > maxLength * 1.6) {
        break;
      }
    }

    const text = collected.join(" ").replace(/\s+/g, " ").trim();

    if (!text || text.length < 20) {
      return "";
    }

    if (text.length <= maxLength) {
      return text;
    }

    return `${text.slice(0, maxLength).replace(/\s+\S*$/, "").trimEnd()}\u2026`;
  }

  function parseHeadings(markdown) {
    const headings = [];
    const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
    let inFence = false;

    lines.forEach((rawLine) => {
      const line = rawLine.trim();

      if (/^(```|~~~)/.test(line)) {
        inFence = !inFence;
        return;
      }

      if (inFence) {
        return;
      }

      const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);

      if (match) {
        const text = stripMarkdownInline(match[2]);
        if (text) {
          headings.push({ level: match[1].length, text });
        }
      }
    });

    return headings;
  }

  function analyzeReadme(input) {
    const data = input || {};
    const readme = data.readme || { present: false };
    const treePaths = Array.isArray(data.treePaths) ? data.treePaths : [];
    const basenames = treePaths.map((path) => path.split("/").pop() || "");
    const hasContributingFile = basenames.some((name) => CONTRIBUTING_FILE_PATTERN.test(name));
    const hasLicenseFile = basenames.some((name) => LICENSE_FILE_PATTERN.test(name));
    const licenseName =
      data.repo && data.repo.license && typeof data.repo.license.spdx_id === "string" &&
      data.repo.license.spdx_id !== "NOASSERTION"
        ? data.repo.license.spdx_id
        : data.repo && data.repo.license && data.repo.license.name
        ? data.repo.license.name
        : "";
    const hasLicense = Boolean(hasLicenseFile || licenseName);

    if (!readme.present) {
      return {
        present: false,
        path: "",
        htmlUrl: "",
        size: 0,
        truncated: false,
        unreadable: false,
        wordCount: 0,
        headingCount: 0,
        sections: README_SECTION_DEFS.map((def) => ({
          key: def.key,
          label: def.label,
          found: false,
          source: "",
        })),
        missing: README_SECTION_DEFS.map((def) => ({ key: def.key, label: def.label })),
        intro: "",
        tooShort: false,
        hasContributingFile,
        hasLicenseFile,
        hasLicense,
      };
    }

    const text = typeof readme.text === "string" ? readme.text : "";

    if (!text.trim()) {
      return {
        present: true,
        path: readme.path || "README.md",
        htmlUrl: readme.htmlUrl || "",
        size: readme.size || 0,
        truncated: Boolean(readme.truncated),
        unreadable: true,
        wordCount: 0,
        headingCount: 0,
        sections: README_SECTION_DEFS.map((def) => ({
          key: def.key,
          label: def.label,
          found: false,
          source: "",
          unknown: true,
        })),
        missing: [],
        intro: "",
        tooShort: false,
        hasContributingFile,
        hasLicenseFile,
        hasLicense,
      };
    }

    const normalized = text.replace(/\r\n?/g, "\n");
    const headings = parseHeadings(normalized);
    const headingTexts = headings.map((heading) => heading.text.toLowerCase());
    const intro = extractReadmeIntro(normalized);
    const plainText = stripMarkdownInline(
      normalized.replace(/```[\s\S]*?```/g, " ").replace(/~~~[\s\S]*?~~~/g, " ")
    );
    const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

    function headingMatches(pattern) {
      return headingTexts.some((textValue) => pattern.test(textValue));
    }

    const bodyLower = normalized.toLowerCase();
    const sections = README_SECTION_DEFS.map((def) => {
      let found = headingMatches(def.pattern);
      let source = found ? "README heading" : "";

      if (!found && def.key === "description" && intro.length >= 20) {
        found = true;
        source = "Introductory paragraph";
      }

      if (!found && def.key === "installation") {
        if (/\b(npm (install|i)|yarn (install|add)|pnpm (install|add)|pip install|poetry install|go install|cargo (build|install)|docker (build|run|compose)|make install|composer install|bundle install)\b/.test(bodyLower)) {
          found = true;
          source = "Install command in README text";
        }
      }

      if (!found && def.key === "usage") {
        if (/\b(open|visit|run|execute|start)\b[\s\S]{0,40}`?[a-z0-9_./-]+/.test(bodyLower) && /```/.test(normalized)) {
          found = true;
          source = "Command example in README text";
        }
      }

      if (!found && def.key === "contributing" && hasContributingFile) {
        found = true;
        source = "CONTRIBUTING file found";
      }

      if (!found && def.key === "license" && hasLicense) {
        found = true;
        source = hasLicenseFile ? "LICENSE file found" : "License reported by GitHub";
      }

      return { key: def.key, label: def.label, found, source };
    });

    const missing = sections.filter((section) => !section.found).map((section) => ({
      key: section.key,
      label: section.label,
    }));

    return {
      present: true,
      path: readme.path || "README.md",
      htmlUrl: readme.htmlUrl || "",
      size: readme.size || text.length,
      truncated: Boolean(readme.truncated),
      unreadable: false,
      wordCount,
      headingCount: headings.length,
      sections,
      missing,
      intro,
      tooShort: wordCount > 0 && wordCount < 80,
      hasContributingFile,
      hasLicenseFile,
      hasLicense,
    };
  }

  /* ----------------------------------------------------------------------
     Configuration and dependency heuristics (possible concerns only)
     ---------------------------------------------------------------------- */
  function analyzeConfig(input) {
    const data = input || {};
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const contents = data.configContents || {};
    const treeAvailable = data.treeAvailable !== false;
    const blobs = entries.filter((entry) => entry && entry.type === "file" && entry.path);
    const concerns = [];
    const facts = [];

    function makeConcern(category, title, detail) {
      concerns.push({
        category,
        title,
        detail,
        verify: "Heuristic based on file names or configuration text — verify manually.",
      });
    }

    if (!treeAvailable) {
      return {
        manifests: [],
        rootManifests: [],
        lockfiles: [],
        tests: { count: 0, sample: [] },
        ciWorkflows: [],
        gitignore: "",
        envFiles: [],
        docsDir: false,
        packageJson: null,
        requirements: null,
        concerns,
        facts,
        treeAvailable: false,
      };
    }

    const rootFiles = blobs.filter((entry) => !entry.path.includes("/"));
    const basenameOf = (path) => path.split("/").pop() || "";
    const isManifest = (name) =>
      Boolean(window.RepoAnalysis.MANIFEST_NAMES[name.toLowerCase()]) ||
      /^requirements.*\.txt$/i.test(name);
    const manifests = blobs.filter((entry) => isManifest(basenameOf(entry.path)));
    const rootManifests = rootFiles.filter((entry) => isManifest(basenameOf(entry.path)));
    const lockfiles = blobs.filter((entry) =>
      window.RepoAnalysis.LOCKFILE_NAMES.has(basenameOf(entry.path).toLowerCase())
    );
    const ciWorkflows = blobs.filter((entry) =>
      /^\.github\/workflows\/.+\.ya?ml$/i.test(entry.path)
    );
    const gitignoreEntry = rootFiles.find(
      (entry) => basenameOf(entry.path).toLowerCase() === ".gitignore"
    );
    const envFiles = blobs.filter((entry) => {
      const name = basenameOf(entry.path).toLowerCase();
      return (
        name === ".env" ||
        (/^\.env\./.test(name) && !/^\.env\.(example|sample|template|dist)$/.test(name))
      );
    });
    const docsDir = blobs.some((entry) => /^(docs?|documentation)\//i.test(entry.path));
    const testFiles = blobs.filter((entry) => {
      const parts = entry.path.toLowerCase().split("/");
      const dirParts = parts.slice(0, -1);
      const name = parts[parts.length - 1];
      return (
        dirParts.some((part) => window.RepoAnalysis.TEST_DIR_PATTERN.test(part)) ||
        window.RepoAnalysis.TEST_FILE_PATTERN.test(name)
      );
    });
    const codeFiles = blobs.filter((entry) => {
      const ext = window.RepoAnalysis.getExtension(entry.path);
      const name = basenameOf(entry.path).toLowerCase();
      return (
        window.RepoAnalysis.SCAN_EXTENSIONS.has(ext) &&
        ext !== "md" &&
        !/\.min\.(js|css)$/.test(name) &&
        !window.RepoAnalysis.isExcludedPath(entry.path)
      );
    });

    if (codeFiles.length > 0) {
      if (manifests.length === 0) {
        makeConcern(
          "dependency",
          "No common dependency manifest was found",
          "The file tree does not contain package.json, requirements.txt, pyproject.toml, go.mod, composer.json, Cargo.toml, Gemfile or a similar manifest. Dependencies may be managed another way or only described in the README."
        );
      }
    }

    if (codeFiles.length > 0 && testFiles.length === 0) {
      makeConcern(
        "testing",
        "No test files or test folders were detected",
        "No common test folder names or test file names appeared in the file tree. Tests may live elsewhere or be run manually, so check the README and contribution notes."
      );
    }

    if (codeFiles.length > 0 && ciWorkflows.length === 0) {
      makeConcern(
        "automation",
        "No GitHub Actions workflow was detected",
        "No YAML files were found under .github/workflows/. The project may use another CI service or no automation at all."
      );
    }

    if (codeFiles.length >= 2 && !gitignoreEntry) {
      makeConcern(
        "configuration",
        "No .gitignore file was found at the repository root",
        "Without a .gitignore, generated files, dependencies or local environment files might be committed by accident."
      );
    }

    envFiles.slice(0, 2).forEach((entry) => {
      makeConcern(
        "security",
        `Environment file \u201c${entry.path}\u201d is tracked in the repository`,
        "Files named .env often store local settings or secrets. The file was not downloaded or inspected, so check manually that it contains no sensitive values."
      );
    });

    const jsLockfiles = lockfiles.filter((entry) =>
      /^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|npm-shrinkwrap\.json)$/i.test(
        basenameOf(entry.path)
      )
    );

    if (jsLockfiles.length > 1) {
      makeConcern(
        "dependency",
        "Multiple JavaScript lockfiles were found",
        `Found ${jsLockfiles.map((entry) => entry.path).join(", ")}. Using more than one package manager can produce conflicting dependency versions.`
      );
    }

    let packageJson = null;
    const packageEntry =
      rootFiles.find((entry) => basenameOf(entry.path).toLowerCase() === "package.json") ||
      manifests.find((entry) => basenameOf(entry.path).toLowerCase() === "package.json");

    if (packageEntry && typeof contents[packageEntry.path] === "string") {
      const text = contents[packageEntry.path];

      try {
        const parsed = JSON.parse(text);
        const scripts = parsed && typeof parsed.scripts === "object" && parsed.scripts ? parsed.scripts : {};
        const dependencies = parsed && typeof parsed.dependencies === "object" && parsed.dependencies ? parsed.dependencies : {};
        const devDependencies =
          parsed && typeof parsed.devDependencies === "object" && parsed.devDependencies
            ? parsed.devDependencies
            : {};
        const testScript = typeof scripts.test === "string" ? scripts.test.trim() : "";
        const hasTestScript = Boolean(testScript) && !/no test specified/i.test(testScript);
        const looseDeps = [];

        [dependencies, devDependencies].forEach((group) => {
          Object.entries(group).forEach(([name, version]) => {
            const value = typeof version === "string" ? version.trim().toLowerCase() : "";
            if (value === "*" || value === "latest" || value === "x" || value === ">=0.0.0") {
              looseDeps.push(`${name}: ${version}`);
            }
          });
        });

        packageJson = {
          path: packageEntry.path,
          scripts,
          hasTestScript,
          testScript,
          hasStartScript: Boolean(typeof scripts.start === "string" && scripts.start.trim()),
          dependencyCount: Object.keys(dependencies).length,
          devDependencyCount: Object.keys(devDependencies).length,
          looseDeps: looseDeps.slice(0, 8),
          looseCount: looseDeps.length,
        };

        if (!hasTestScript) {
          makeConcern(
            "testing",
            "package.json has no test script",
            "No scripts.test command was found. The project may use another task runner or have no automated tests."
          );
        }

        if (looseDeps.length > 0) {
          makeConcern(
            "dependency",
            `${looseDeps.length} package.json ${looseDeps.length === 1 ? "dependency uses" : "dependencies use"} a loose version range`,
            `Examples: ${looseDeps.slice(0, 3).join("; ")}. Ranges such as "*" or "latest" can install different versions over time.`
          );
        }

        facts.push(
          `package.json lists ${packageJson.dependencyCount} dependencies and ${packageJson.devDependencyCount} dev dependencies${hasTestScript ? ` and defines a test script` : " and has no test script"}.`
        );
      } catch (error) {
        packageJson = { path: packageEntry.path, parseError: true };
        makeConcern(
          "configuration",
          "package.json could not be parsed",
          "The text returned by GitHub was not valid JSON, so dependency checks were skipped. The file may be incomplete or use comments."
        );
      }

      if (jsLockfiles.length === 0) {
        makeConcern(
          "dependency",
          "No JavaScript lockfile was found next to package.json",
          "A lockfile pins exact dependency versions. Libraries sometimes skip lockfiles on purpose, while applications usually include one."
        );
      }
    }

    let requirements = null;
    const requirementsEntry =
      rootFiles.find((entry) => /^requirements.*\.txt$/i.test(basenameOf(entry.path))) ||
      manifests.find((entry) => /^requirements.*\.txt$/i.test(basenameOf(entry.path)));

    if (requirementsEntry && typeof contents[requirementsEntry.path] === "string") {
      const lines = contents[requirementsEntry.path]
        .split(/\r?\n/)
        .map((line) => line.replace(/#.*$/, "").trim())
        .filter((line) => line && !line.startsWith("-") && !line.includes("://"));
      const pinned = lines.filter((line) => line.includes("==")).length;
      const loose = lines.length - pinned;

      requirements = {
        path: requirementsEntry.path,
        total: lines.length,
        pinned,
        loose,
      };

      if (lines.length > 0 && loose > 0) {
        makeConcern(
          "dependency",
          `${loose} of ${lines.length} entries in ${requirementsEntry.path} are not pinned with ==`,
          "Entries without an exact version can resolve to different package versions over time."
        );
      }

      facts.push(
        `${requirementsEntry.path} lists ${lines.length} package(s); ${pinned} use an exact == pin.`
      );
    }

    const pyprojectEntry = rootManifests.find(
      (entry) => basenameOf(entry.path).toLowerCase() === "pyproject.toml"
    );

    if (pyprojectEntry && typeof contents[pyprojectEntry.path] === "string") {
      const text = contents[pyprojectEntry.path];
      if (/\[project\]/i.test(text) || /\[tool\.poetry\]/i.test(text)) {
        facts.push("pyproject.toml defines Python project metadata.");
      }
    }

    /* Go module metadata */
    const goModEntry = rootManifests.find(
      (entry) => basenameOf(entry.path).toLowerCase() === "go.mod"
    );

    if (goModEntry && typeof contents[goModEntry.path] === "string") {
      const text = contents[goModEntry.path];
      const goVersionMatch = /^\s*go\s+([0-9]+(?:\.[0-9]+)*)/m.exec(text);
      let inRequireBlock = false;
      let requireCount = 0;
      text.split(/\r?\n/).forEach((line) => {
        const trimmed = line.replace(/\/\/.*$/, "").trim();
        if (/^require\s*\($/.test(trimmed)) {
          inRequireBlock = true;
          return;
        }
        if (inRequireBlock && trimmed === ")") {
          inRequireBlock = false;
          return;
        }
        if (inRequireBlock && /^\S+\s+\S+/.test(trimmed)) {
          requireCount += 1;
        } else if (/^require\s+\S+\s+\S+/.test(trimmed)) {
          requireCount += 1;
        }
      });

      facts.push(
        `${goModEntry.path} defines a Go module${goVersionMatch ? ` (Go ${goVersionMatch[1]})` : ""} with ${requireCount} direct requirement line(s).`
      );

      const hasGoSum = lockfiles.some((entry) => basenameOf(entry.path).toLowerCase() === "go.sum");
      if (requireCount > 0 && !hasGoSum) {
        makeConcern(
          "dependency",
          "go.sum was not found alongside go.mod",
          "go.sum records checksums for downloaded module versions. Applications usually commit it; without it builds verify module downloads from the checksum database or module cache only."
        );
      }
    }

    /* PHP Composer metadata */
    const composerEntry = rootManifests.find(
      (entry) => basenameOf(entry.path).toLowerCase() === "composer.json"
    );

    if (composerEntry && typeof contents[composerEntry.path] === "string") {
      try {
        const parsed = JSON.parse(contents[composerEntry.path]);
        const requireDeps =
          parsed && parsed.require && typeof parsed.require === "object" ? parsed.require : {};
        const requireDev =
          parsed && parsed["require-dev"] && typeof parsed["require-dev"] === "object"
            ? parsed["require-dev"]
            : {};
        const loosePhp = [];
        Object.entries(Object.assign({}, requireDeps, requireDev)).forEach(([name, version]) => {
          const value = typeof version === "string" ? version.trim().toLowerCase() : "";
          if (value === "*" || value === "dev-master" || value === "dev-main" || value === "latest") {
            loosePhp.push(`${name}: ${version}`);
          }
        });
        facts.push(
          `${composerEntry.path} lists ${Object.keys(requireDeps).length} PHP package requirement(s) and ${Object.keys(requireDev).length} development requirement(s).`
        );
        if (loosePhp.length > 0) {
          makeConcern(
            "dependency",
            `${loosePhp.length} composer.json ${loosePhp.length === 1 ? "dependency uses" : "dependencies use"} an unpinned branch or wildcard version`,
            `Examples: ${loosePhp.slice(0, 3).join("; ")}. Branch or wildcard constraints can change between installs; prefer a tagged version constraint.`
          );
        }
      } catch (error) {
        makeConcern(
          "configuration",
          "composer.json could not be parsed",
          "The text returned by GitHub was not valid JSON, so PHP dependency checks were skipped. The file may be incomplete."
        );
      }
    }

    /* Ruby Bundler metadata */
    const gemfileEntry = rootManifests.find(
      (entry) => basenameOf(entry.path).toLowerCase() === "gemfile"
    );

    if (gemfileEntry && typeof contents[gemfileEntry.path] === "string") {
      const gemCount = contents[gemfileEntry.path]
        .split(/\r?\n/)
        .filter((line) => /^\s*gem\s+['"]/.test(line)).length;
      facts.push(`${gemfileEntry.path} declares ${gemCount} Ruby gem(s) for Bundler.`);
    }

    if (testFiles.length > 0) {
      facts.push(
        `Detected ${testFiles.length} test-related file(s) using common test folder and file-name patterns.`
      );
    }

    if (docsDir) {
      facts.push("A docs/ or documentation/ folder is present.");
    }

    return {
      manifests: manifests.map((entry) => entry.path),
      rootManifests: rootManifests.map((entry) => entry.path),
      lockfiles: lockfiles.map((entry) => entry.path),
      tests: {
        count: testFiles.length,
        sample: testFiles.slice(0, 5).map((entry) => entry.path),
      },
      ciWorkflows: ciWorkflows.map((entry) => entry.path),
      gitignore: gitignoreEntry ? gitignoreEntry.path : "",
      envFiles: envFiles.map((entry) => entry.path),
      docsDir,
      packageJson,
      requirements,
      concerns,
      facts,
      treeAvailable: true,
    };
  }

  /* ----------------------------------------------------------------------
     Beginner-friendly explanation of what the repository is for
     ---------------------------------------------------------------------- */
  function buildPurpose(input) {
    const data = input || {};
    const repo = data.repo || {};
    const languageList = Array.isArray(data.languageList) ? data.languageList : [];
    const readmeAnalysis = data.readmeAnalysis || {};
    const importantFiles = Array.isArray(data.importantFiles) ? data.importantFiles : [];
    const filePaths = Array.isArray(data.filePaths) ? data.filePaths : [];
    const treeAvailable = data.treeAvailable !== false;
    const paragraphs = [];

    const description =
      typeof repo.description === "string" ? repo.description.replace(/\s+/g, " ").trim() : "";
    const fullName = repo.full_name || `${repo.owner || "This project"}`;

    if (description) {
      const shortened =
        description.length > 280 ? `${description.slice(0, 277).trimEnd()}...` : description;
      paragraphs.push(`On GitHub, ${fullName} is described as: \u201c${shortened}\u201d.`);
    } else {
      paragraphs.push(
        `${fullName} has no description set on GitHub, so this overview relies on its README, languages and file names.`
      );
    }

    if (!readmeAnalysis.present) {
      paragraphs.push(
        "No README file was returned by the GitHub API, so there are no setup or usage notes to summarise."
      );
    } else if (readmeAnalysis.intro) {
      paragraphs.push(`The README begins: \u201c${readmeAnalysis.intro}\u201d.`);
    } else {
      paragraphs.push(
        "A README file exists, but no clear introductory paragraph could be extracted from it."
      );
    }

    const lowerPaths = filePaths.map((path) => path.toLowerCase());
    const has = (pattern) => lowerPaths.some((path) => pattern.test(path));
    const hasHtml = has(/\.html?$/);
    const hasCss = has(/\.(css|scss|sass|less)$/);
    const hasJs = has(/\.(js|mjs|cjs|jsx|ts|tsx|vue|svelte)$/);
    const hasPy = has(/\.py$/);
    const hasGo = has(/\.go$/);
    const hasRust = has(/\.rs$/);
    const hasRuby = has(/\.rb$/);
    const hasDocker = has(/(^|\/)(dockerfile|containerfile|docker-compose\.ya?ml|compose\.ya?ml)$/);
    const hasPackageJson = lowerPaths.some((path) => /(^|\/)package\.json$/.test(path));
    const hasMarkdown = has(/\.(md|mdx|rst|adoc)$/);
    const hasCode = hasHtml || hasCss || hasJs || hasPy || hasGo || hasRust || hasRuby ||
      has(/\.(java|kt|c|cc|cpp|cs|php|swift|scala|sh|bash|lua|r|pl|dart|ex|exs|erl|clj)$/);
    const primary = languageList[0] || null;
    const primaryNote = primary
      ? `${primary.name}${primary.estimated ? "" : ` (${primary.percent}% of the code GitHub measured)`}`
      : "";
    let describedShape = false;

    if (!treeAvailable && !primary) {
      paragraphs.push(
        "Not enough file or language information was available to describe the project type."
      );
      describedShape = true;
    } else if (hasHtml && (hasCss || hasJs)) {
      paragraphs.push(
        `The visible files include HTML${hasCss ? ", CSS" : ""}${hasJs ? " and JavaScript" : ""}, so the project appears to be a web project that runs in a browser.`
      );
      describedShape = true;

      if (primary && !/^(html|css|javascript|typescript)$/i.test(primary.name)) {
        paragraphs.push(`GitHub lists ${primaryNote} as its main language.`);
      }
    } else if (hasPackageJson && hasJs) {
      paragraphs.push(
        "The repository contains a package.json and JavaScript or TypeScript files, so it appears to be a Node.js or JavaScript project with managed dependencies."
      );
      describedShape = true;

      if (primary && !/^(javascript|typescript)$/i.test(primary.name)) {
        paragraphs.push(`GitHub lists ${primaryNote} as its main language.`);
      }
    } else if (hasPy || (primary && primary.name === "Python")) {
      paragraphs.push(
        `The project contains Python code${primary ? ` and GitHub lists ${primaryNote} as its main language` : ""}, so it appears to be a Python project that is run or imported with Python tools.`
      );
      describedShape = true;
    } else if (primary) {
      paragraphs.push(
        `Its main language is ${primaryNote}, so the code is primarily written in ${primary.name}.`
      );
      describedShape = true;
    }

    if (!describedShape && hasMarkdown && !hasCode) {
      paragraphs.push(
        "The visible files are mainly documentation, so this appears to be a documentation or resource repository."
      );
    } else if (!describedShape) {
      paragraphs.push(
        hasCode
          ? "The file tree contains source code, but the language breakdown was not available to identify the project type more precisely."
          : "The repository does not appear to contain application source code in the visible files; it may hold documentation, data or resources."
      );
    }

    if (hasDocker) {
      paragraphs.push("Container files are present, which usually means the project can be built or run with Docker.");
    }

    if (importantFiles.length > 0) {
      const names = importantFiles.slice(0, 3).map((file) => file.path);
      paragraphs.push(`Useful files to open first: ${names.join(", ")}.`);
    } else if (treeAvailable) {
      paragraphs.push("No obvious starting files were identified from the visible file names.");
    }

    paragraphs.push(
      "This explanation is generated by simple rules from the public description, README and file names, not by an AI service. Open the README and files to confirm the details."
    );

    return paragraphs.join("\n\n");
  }

  window.RepoAnalysis = Object.assign(window.RepoAnalysis || {}, {
    README_SECTION_DEFS,
    stripMarkdownInline,
    extractReadmeIntro,
    parseHeadings,
    analyzeReadme,
    analyzeConfig,
    buildPurpose,
  });
})();
