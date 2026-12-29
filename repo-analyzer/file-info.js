"use strict";

/*
  OpenSource Buddy — Repository Analyzer: file helpers
  ----------------------------------------------------
  File purpose rules, file tree building, language summary, source-file
  selection and TODO/FIXME scanning. Pure functions, no DOM, no network.
*/

(function () {
  function scanConfig(overrides) {
    if (window.RepoConfig && typeof window.RepoConfig.resolve === "function") {
      try {
        return window.RepoConfig.resolve(overrides || {});
      } catch (error) {
        // Fall through to bounded defaults below.
      }
    }
    return Object.assign({
      maxTreeNodes: 2000,
      maxChildrenPerDir: 250,
      maxImportantFiles: 12,
      maxScanFiles: 40,
      maxConfigFiles: 12,
      maxScanFileBytes: 120000,
      maxMarkers: 100,
      maxRelevantFiles: 5,
      maxReadmeIntro: 260,
    }, overrides && typeof overrides === "object" ? overrides : {});
  }

  const INITIAL_CONFIG = scanConfig();
  const MAX_TREE_NODES = Number(INITIAL_CONFIG.maxTreeNodes) || 2000;
  const MAX_CHILDREN_PER_DIR = Number(INITIAL_CONFIG.maxChildrenPerDir) || 250;
  const MAX_IMPORTANT_FILES = 12;
  const MAX_SCAN_FILES = Number(INITIAL_CONFIG.maxScanFiles) || 40;
  const MAX_CONFIG_FILES = Number(INITIAL_CONFIG.maxConfigFiles) || 12;
  const MAX_SCAN_FILE_BYTES = Number(INITIAL_CONFIG.maxScanFileBytes) || 120000;
  const MAX_MARKERS = Number(INITIAL_CONFIG.maxMarkers) || 100;
  const MAX_RELEVANT_FILES = 5;
  const MAX_README_INTRO = 260;

  const SCAN_EXTENSIONS = new Set([
    "js", "mjs", "cjs", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "java",
    "kt", "kts", "c", "cc", "cpp", "h", "hpp", "cs", "php", "swift", "scala",
    "sh", "bash", "ps1", "html", "htm", "css", "scss", "sass", "less", "vue",
    "svelte", "lua", "r", "pl", "dart", "ex", "exs", "erl", "clj",
  ]);

  const SOURCE_CATEGORIES = {
    js: ["JavaScript", "code"], mjs: ["JavaScript", "code"], cjs: ["JavaScript", "code"],
    jsx: ["JavaScript (React)", "code"], ts: ["TypeScript", "code"], tsx: ["TypeScript (React)", "code"],
    py: ["Python", "code"], rb: ["Ruby", "code"], go: ["Go", "code"], rs: ["Rust", "code"],
    java: ["Java", "code"], kt: ["Kotlin", "code"], kts: ["Kotlin", "code"],
    c: ["C", "code"], h: ["C/C++ header", "code"], cc: ["C++", "code"], cpp: ["C++", "code"],
    hpp: ["C++ header", "code"], cs: ["C#", "code"], php: ["PHP", "code"],
    swift: ["Swift", "code"], scala: ["Scala", "code"], sh: ["Shell script", "code"],
    bash: ["Shell script", "code"], ps1: ["PowerShell script", "code"],
    html: ["HTML", "markup"], htm: ["HTML", "markup"], css: ["CSS stylesheet", "style"],
    scss: ["Sass stylesheet", "style"], sass: ["Sass stylesheet", "style"], less: ["Less stylesheet", "style"],
    vue: ["Vue component", "code"], svelte: ["Svelte component", "code"], lua: ["Lua", "code"],
    r: ["R", "code"], pl: ["Perl", "code"], dart: ["Dart", "code"], ex: ["Elixir", "code"],
    exs: ["Elixir", "code"], erl: ["Erlang", "code"], clj: ["Clojure", "code"],
    md: ["Markdown document", "docs"], mdx: ["Markdown document", "docs"],
    markdown: ["Markdown document", "docs"], rst: ["reStructuredText document", "docs"],
    txt: ["Plain text file", "docs"], adoc: ["AsciiDoc document", "docs"],
    json: ["JSON data or configuration", "config"], jsonc: ["JSON configuration", "config"],
    yaml: ["YAML configuration", "config"], yml: ["YAML configuration", "config"],
    toml: ["TOML configuration", "config"], ini: ["INI configuration", "config"],
    cfg: ["Configuration", "config"], conf: ["Configuration", "config"], env: ["Environment configuration", "config"],
    xml: ["XML data or configuration", "config"], csv: ["CSV data", "data"], tsv: ["TSV data", "data"],
    sql: ["SQL database file", "data"], graphql: ["GraphQL schema", "data"], gql: ["GraphQL schema", "data"],
    png: ["PNG image asset", "asset"], jpg: ["JPEG image asset", "asset"], jpeg: ["JPEG image asset", "asset"],
    gif: ["GIF image asset", "asset"], svg: ["SVG vector image", "asset"], webp: ["WebP image asset", "asset"],
    ico: ["Icon file", "asset"], woff: ["Web font", "asset"], woff2: ["Web font", "asset"],
    ttf: ["Font file", "asset"], otf: ["Font file", "asset"], mp3: ["Audio asset", "asset"],
    wav: ["Audio asset", "asset"], mp4: ["Video asset", "asset"], webm: ["Video asset", "asset"],
    pdf: ["PDF document", "docs"], zip: ["Archive file", "data"], map: ["Source map", "data"],
  };

  const EXCLUDED_PATH_PARTS = new Set([
    "node_modules", "vendor", "dist", "build", "out", "coverage", ".git",
    "bower_components", "target", "third_party", "third-party", "__pycache__",
    ".next", ".nuxt", ".venv", "venv", "pods",
  ]);

  const MANIFEST_NAMES = {
    "package.json": "Node.js package manifest (dependencies, scripts and package details).",
    "pyproject.toml": "Python packaging configuration (project metadata and dependencies).",
    "setup.py": "Python packaging script used to install or build the package.",
    "setup.cfg": "Python packaging configuration for install and build metadata.",
    "requirements.txt": "Python dependency list used to install the packages this project needs.",
    "pipfile": "Python dependency definition used by Pipenv.",
    "environment.yml": "Conda environment definition listing dependencies.",
    "gemfile": "Ruby dependency list used by Bundler.",
    "go.mod": "Go module definition listing the module path and dependencies.",
    "cargo.toml": "Rust package manifest with crate metadata and dependencies.",
    "composer.json": "PHP package manifest with dependencies and scripts.",
    "pom.xml": "Java Maven project configuration and dependencies.",
    "build.gradle": "Gradle build configuration for a JVM project.",
    "build.gradle.kts": "Gradle build configuration for a JVM project.",
    "package.swift": "Swift package manifest listing targets and dependencies.",
  };

  const LOCKFILE_NAMES = new Set([
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "npm-shrinkwrap.json",
    "pipfile.lock", "poetry.lock", "gemfile.lock", "cargo.lock", "composer.lock",
    "go.sum", "packages.lock.json",
  ]);

  const TEST_DIR_PATTERN = /^(tests?|__tests__|spec|specs|e2e|integration-tests?)$/i;
  const TEST_FILE_PATTERN = /(\.(test|spec)\.[a-z0-9]+$)|(^test_.*\.py$)|(^.*_test\.(py|go|rb|js|ts)$)|(^.*_spec\.rb$)|(\.tst\.|Tests?\.(cs|java|php)$)/i;

  function getExtension(path) {
    const name = path.split("/").pop() || "";
    const index = name.lastIndexOf(".");
    return index > 0 ? name.slice(index + 1).toLowerCase() : "";
  }

  function getBasename(path) {
    return path.split("/").pop() || path;
  }

  function getDirname(path) {
    const index = path.lastIndexOf("/");
    return index > 0 ? path.slice(0, index) : "";
  }

  function isExcludedPath(path) {
    return path
      .toLowerCase()
      .split("/")
      .some((part) => EXCLUDED_PATH_PARTS.has(part));
  }

  function formatBytes(bytes) {
    const value = Number(bytes);

    if (!Number.isFinite(value) || value < 0) {
      return "";
    }

    if (value < 1024) {
      return `${value} B`;
    }

    if (value < 1024 * 1024) {
      return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} KB`;
    }

    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDate(iso) {
    if (typeof iso !== "string" || !iso) {
      return "";
    }

    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) {
      return "";
    }

    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function genericPurpose(ext, dir) {
    const info = SOURCE_CATEGORIES[ext];
    const where = dir ? ` in ${dir}/` : "";

    if (!info) {
      return {
        label: "Project file",
        purpose: `A file stored${where} in the repository. Open it on GitHub to see what it contains.`,
        category: "other",
      };
    }

    const name = info[0];
    const category = info[1];
    const messages = {
      code: `${name} source code${where}. It is part of the project's code; open it on GitHub to see exactly what this module does.`,
      markup: `${name} markup${where}. It describes part of the project's page structure or content.`,
      style: `${name}${where}. It controls how part of the project looks.`,
      docs: `${name}${where}. It provides written information about the project.`,
      config: `${name}${where}. It stores settings or data the project reads.`,
      data: `${name}${where}. It stores data used by the project.`,
      asset: `${name}${where}. It is a static file used by the project's pages or documentation.`,
      other: `${name}${where}.`,
    };

    return { label: name, purpose: messages[category], category };
  }

  /* Rule-based plain-English description for a file path. */
  function getFileInfo(path) {
    const lowerPath = String(path || "").toLowerCase();
    const basename = getBasename(lowerPath);
    const dir = getDirname(path);
    const ext = getExtension(path);

    function result(important, rank, label, purpose, category) {
      return { important, rank, label, purpose, category, path };
    }

    if (/^readme(\.[a-z0-9]+)?$/.test(basename)) {
      return result(true, 100, "README", "The project's front page: explains what the project is, how to install it and how to use it.", "docs");
    }

    if (/^(licen[cs]e|copying)(\.[a-z0-9]+)?$/.test(basename)) {
      return result(true, 95, "License", "Sets the legal terms for using, changing and sharing the code.", "legal");
    }

    if (/^contributing(\.[a-z0-9]+)?$/.test(basename)) {
      return result(true, 90, "Contributing guide", "Explains how maintainers want bug reports, issues and pull requests submitted.", "docs");
    }

    if (/^code_of_conduct(\.[a-z0-9]+)?$/.test(basename)) {
      return result(true, 70, "Code of conduct", "Describes the behaviour expected from people taking part in the community.", "docs");
    }

    if (/^security(\.[a-z0-9]+)?$/.test(basename)) {
      return result(true, 72, "Security policy", "Explains how to report security problems responsibly and privately.", "docs");
    }

    if (/^(changelog|changes|history|releases)(\.[a-z0-9]+)?$/.test(basename)) {
      return result(true, 60, "Changelog", "Records what changed between releases of the project.", "docs");
    }

    if (/^package\.json$/.test(basename)) {
      return result(true, 92, "Node.js manifest", "Node.js project metadata: package details, scripts and the list of dependencies.", "dependency");
    }

    if (LOCKFILE_NAMES.has(basename)) {
      return result(true, 74, "Dependency lockfile", "Pins exact dependency versions so everyone installs the same packages.", "dependency");
    }

    if (/^(pyproject\.toml|setup\.py|setup\.cfg)$/.test(basename)) {
      return result(true, 92, "Python packaging config", "Python packaging configuration: project metadata and dependencies.", "dependency");
    }

    if (/^requirements.*\.txt$/.test(basename)) {
      return result(true, 88, "Python requirements", "Lists the Python packages needed to run or develop the project.", "dependency");
    }

    if (/^(pipfile|pipfile\.lock|poetry\.lock|environment\.ya?ml|conda\.ya?ml)$/.test(basename)) {
      return result(true, 84, "Python environment config", "Defines the Python environment and packages needed by the project.", "dependency");
    }

    if (MANIFEST_NAMES[basename]) {
      return result(true, 88, "Dependency manifest", MANIFEST_NAMES[basename], "dependency");
    }

    if (/\.gemspec$/.test(basename)) {
      return result(true, 87, "Ruby gem specification", "Defines a Ruby gem's metadata, files and dependencies for packaging.", "dependency");
    }

    if (/^(rakefile|guardfile|capfile)$/.test(basename)) {
      return result(true, 76, "Ruby task or automation file", "Defines Ruby tasks or automation rules for the project.", "config");
    }

    if (/^phpunit\.xml(\.dist)?$/.test(basename)) {
      return result(true, 76, "PHPUnit configuration", "Configures how PHPUnit runs the project's PHP tests.", "config");
    }

    if (/^(pytest\.ini|tox\.ini|\.rspec|jest\.config\.[a-z0-9]+|vitest\.config\.[a-z0-9]+)$/.test(basename)) {
      return result(true, 75, "Test runner configuration", "Configures how automated tests are discovered and run.", "config");
    }

    if (/^(dockerfile|containerfile)(\.[a-z0-9]+)?$/.test(basename) || /^(docker-)?compose\.ya?ml$/.test(basename)) {
      return result(true, 82, "Container setup", "Defines how to build or run the project inside a container.", "config");
    }

    if (/^(makefile|justfile|taskfile\.ya?ml)$/.test(basename)) {
      return result(true, 68, "Task shortcuts", "Provides shortcuts for common setup, build, test or run commands.", "config");
    }

    if (basename === ".gitignore") {
      return result(true, 64, "Git ignore rules", "Tells Git which generated files, dependencies or local secrets should not be committed.", "config");
    }

    if (/^\.env\.(example|sample|template|dist)$/.test(basename)) {
      return result(true, 60, "Environment example", "Shows which configuration variables the project expects, without real secret values.", "config");
    }

    if (/^\.github\/workflows\/.+\.ya?ml$/.test(lowerPath)) {
      return result(true, 80, "GitHub Actions workflow", "Automates checks, builds or releases when code is pushed or a pull request is opened.", "automation");
    }

    if (/^\.github\//.test(lowerPath)) {
      return result(false, 30, "GitHub configuration", "Repository configuration used by GitHub features.", "config");
    }

    if (/^(index|main|app|server|script)\.(html?|js|mjs|ts|tsx|jsx|py|go|rb|php|rs|c|cpp)$/.test(basename)) {
      return result(true, 66, "Entry point candidate", "A likely entry point for running or opening the project; open it to see where the program starts.", "code");
    }

    if (TEST_DIR_PATTERN.test(dir.split("/").pop() || "") || TEST_FILE_PATTERN.test(basename)) {
      return result(false, 42, "Test file", "Automated test or test helper that checks part of the project's behaviour.", "test");
    }

    if (/\.(md|mdx|markdown|rst|adoc)$/.test(basename) && /(^|\/)(docs?|documentation)\//.test(lowerPath)) {
      return result(false, 38, "Documentation page", "A documentation page that explains part of the project.", "docs");
    }

    if (/(^|\/)(src|app|lib|source|pkg|cmd|internal)\//.test(lowerPath) && SOURCE_CATEGORIES[ext] && SOURCE_CATEGORIES[ext][1] === "code") {
      return result(true, 50, SOURCE_CATEGORIES[ext][0], `${SOURCE_CATEGORIES[ext][0]} source code in ${dir}/. It is part of the project's main code; open it on GitHub to see what this module does.`, "code");
    }

    const generic = genericPurpose(ext, dir);
    return result(false, 10, generic.label, generic.purpose, generic.category);
  }

  function collectImportantFiles(entries) {
    const blobs = (entries || []).filter(
      (entry) => entry && entry.type === "file" && entry.path && !isExcludedPath(entry.path)
    );
    const items = [];

    blobs.forEach((entry) => {
      const info = getFileInfo(entry.path);

      if (!info.important) {
        return;
      }

      const depth = entry.path.split("/").length;
      // Nested READMEs (for example one per package in a monorepo) should not
      // push root docs, manifests and entry-point code out of the short list.
      const rank =
        info.label === "README" && depth > 1 ? Math.min(info.rank, 44) : info.rank;

      items.push({
        path: entry.path,
        label: info.label,
        purpose: info.purpose,
        category: info.category,
        rank,
        size: entry.size,
        depth,
      });
    });

    items.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      if (a.depth !== b.depth) return a.depth - b.depth;
      return a.path.localeCompare(b.path);
    });

    // Avoid flooding the list with every entry-point style file in large repos.
    const selected = items.slice(0, MAX_IMPORTANT_FILES);

    // Small repositories often keep their main code directly at the root (for
    // example keygen.py or main.c). Make sure a few of those are still listed.
    const MIN_IMPORTANT_FILES = 6;

    if (selected.length < MIN_IMPORTANT_FILES) {
      const alreadyListed = new Set(selected.map((item) => item.path));
      const rootCode = blobs
        .filter((entry) => {
          if (alreadyListed.has(entry.path) || entry.path.indexOf("/") !== -1) {
            return false;
          }
          const info = getFileInfo(entry.path);
          return info.important || info.category === "code" || info.category === "markup";
        })
        .sort((a, b) => a.path.localeCompare(b.path))
        .slice(0, MIN_IMPORTANT_FILES - selected.length)
        .map((entry) => {
          const info = getFileInfo(entry.path);
          return {
            path: entry.path,
            label: info.important ? info.label : "Root source file",
            purpose: info.important
              ? info.purpose
              : `${info.label} file kept at the repository root. It is likely part of the project's main code; open it on GitHub to see what it does.`,
            category: info.category,
            rank: 20,
            size: entry.size,
            depth: 1,
          };
        });

      selected.push(...rootCode);
    }

    return selected;
  }

  /* Build a nested, capped tree for the explorer. */
  function buildTreeStructure(entries, options) {
    const opts = options || {};
    const cfg = scanConfig(opts.config);
    const maxNodes = Math.max(1, Number(opts.maxNodes) || Number(cfg.maxTreeNodes) || MAX_TREE_NODES);
    const maxChildren = Math.max(1, Number(opts.maxChildrenPerDir) || Number(cfg.maxChildrenPerDir) || MAX_CHILDREN_PER_DIR);
    const root = {
      name: "",
      path: "",
      type: "tree",
      size: null,
      sha: "",
      important: false,
      info: null,
      children: [],
    };
    const nodesByPath = new Map([["", root]]);
    let shownNodes = 0;
    let limited = false;
    let totalFiles = 0;
    let totalDirs = 0;

    const cleanEntries = (entries || [])
      .filter((entry) => entry && typeof entry.path === "string" && entry.path)
      .map((entry) => ({
        path: entry.path.replace(/^\/+|\/+$/g, ""),
        type: entry.type === "tree" ? "tree" : "file",
        size: entry.size,
        sha: entry.sha || "",
      }))
      .filter((entry) => entry.path && !entry.path.split("/").includes(".git"));

    cleanEntries.forEach((entry) => {
      if (entry.type === "tree") {
        totalDirs += 1;
      } else {
        totalFiles += 1;
      }
    });

    cleanEntries.sort((a, b) => {
      const depthDiff = a.path.split("/").length - b.path.split("/").length;
      return depthDiff !== 0 ? depthDiff : a.path.localeCompare(b.path);
    });

    function addChild(parent, node) {
      if (shownNodes >= maxNodes || parent.children.length >= maxChildren) {
        limited = true;
        return null;
      }

      parent.children.push(node);
      nodesByPath.set(node.path, node);
      shownNodes += 1;
      return node;
    }

    cleanEntries.forEach((entry) => {
      const parts = entry.path.split("/");
      let parent = root;
      let blocked = false;

      // Make sure every parent folder exists, even if GitHub's tree response
      // skipped an explicit tree entry for it.
      for (let index = 0; index < parts.length - 1; index += 1) {
        const dirPath = parts.slice(0, index + 1).join("/");
        let dirNode = nodesByPath.get(dirPath);

        if (!dirNode) {
          if (parent === root) {
            dirNode = addChild(parent, {
              name: parts[index],
              path: dirPath,
              type: "tree",
              size: null,
              sha: "",
              important: false,
              info: null,
              children: [],
            });
          } else {
            dirNode = addChild(parent, {
              name: parts[index],
              path: dirPath,
              type: "tree",
              size: null,
              sha: "",
              important: false,
              info: null,
              children: [],
            });
          }

          if (!dirNode) {
            blocked = true;
            break;
          }
        }

        parent = dirNode;
      }

      if (blocked) {
        return;
      }

      const existing = nodesByPath.get(entry.path);
      const info = entry.type === "file" ? getFileInfo(entry.path) : null;

      if (existing) {
        // A folder was already created on behalf of one of its children.
        existing.sha = entry.sha || existing.sha;
        return;
      }

      addChild(parent, {
        name: parts[parts.length - 1],
        path: entry.path,
        type: entry.type,
        size: entry.size,
        sha: entry.sha,
        important: Boolean(info && info.important),
        info,
        children: [],
      });
    });

    function sortAndDecorate(node) {
      if (node.type === "tree") {
        if (node.info) {
          node.info = null;
        }

        node.children.sort((a, b) => {
          if (a.type !== b.type) return a.type === "tree" ? -1 : 1;
          return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        });

        node.children.forEach(sortAndDecorate);
      }
    }

    sortAndDecorate(root);

    return {
      root,
      totalFiles,
      totalDirs,
      shownNodes,
      limited,
      entryCount: cleanEntries.length,
      maxNodes,
      maxChildrenPerDir: maxChildren,
    };
  }

  const EXTENSION_LANGUAGE_NAMES = Object.freeze({
    py: "Python",
    js: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    jsx: "JavaScript",
    ts: "TypeScript",
    tsx: "TypeScript",
    html: "HTML",
    htm: "HTML",
    css: "CSS",
    java: "Java",
    c: "C",
    h: "C",
    cpp: "C++",
    cc: "C++",
    cxx: "C++",
    hpp: "C++",
    hh: "C++",
    php: "PHP",
    go: "Go",
    rb: "Ruby",
    rs: "Rust",
    cs: "C#",
    swift: "Swift",
    kt: "Kotlin",
    scala: "Scala",
    sh: "Shell",
    lua: "Lua",
    dart: "Dart",
  });

  /* Fallback language detection from file extensions when GitHub's languages
     endpoint is unavailable or empty. Counts files per language, not bytes. */
  function deriveLanguagesFromEntries(entries) {
    const counts = {};

    (entries || []).forEach((entry) => {
      if (!entry || entry.type !== "file" || !entry.path || isExcludedPath(entry.path)) {
        return;
      }

      const ext = getExtension(entry.path);
      const name = Object.prototype.hasOwnProperty.call(EXTENSION_LANGUAGE_NAMES, ext)
        ? EXTENSION_LANGUAGE_NAMES[ext]
        : "";

      if (!name) {
        return;
      }

      counts[name] = (counts[name] || 0) + 1;
    });

    return counts;
  }

  function buildLanguageList(languages, fallbackLanguage, treeEntries) {
    const entries = Object.entries(languages || {})
      .filter(([name, bytes]) => name && Number.isFinite(Number(bytes)) && Number(bytes) > 0)
      .map(([name, bytes]) => ({ name, bytes: Number(bytes) }))
      .sort((a, b) => b.bytes - a.bytes);

    const total = entries.reduce((sum, item) => sum + item.bytes, 0);

    if (entries.length === 0) {
      const derived = deriveLanguagesFromEntries(treeEntries);
      const names = Object.keys(derived);

      if (names.length > 0) {
        const totalFiles = names.reduce((sum, name) => sum + derived[name], 0);

        return names
          .map((name) => ({
            name,
            bytes: 0,
            files: derived[name],
            percent: totalFiles > 0 ? Math.round((derived[name] / totalFiles) * 1000) / 10 : 0,
            estimated: false,
            estimatedFromFiles: true,
          }))
          .sort((a, b) => b.files - a.files || a.name.localeCompare(b.name));
      }
    }

    if (entries.length === 0 && typeof fallbackLanguage === "string" && fallbackLanguage.trim()) {
      return [
        {
          name: fallbackLanguage.trim(),
          bytes: 0,
          percent: 100,
          estimated: true,
        },
      ];
    }

    return entries.map((item) => ({
      name: item.name,
      bytes: item.bytes,
      percent: total > 0 ? Math.round((item.bytes / total) * 1000) / 10 : 0,
      estimated: false,
    }));
  }

  /* Choose a diverse, bounded set of source files for TODO/FIXME scanning. */
  function selectScanFiles(entries, limit, options) {
    const opts = options || {};
    const cfg = scanConfig(opts.config);
    const maxFiles = Math.max(1, Number(limit) || Number(cfg.maxScanFiles) || MAX_SCAN_FILES);
    const maxBytes = Math.max(256, Number(opts.maxScanFileBytes) || Number(cfg.maxScanFileBytes) || MAX_SCAN_FILE_BYTES);
    const candidates = [];
    const skipped = [];
    let totalSourceFiles = 0;

    (entries || []).forEach((entry) => {
      if (!entry || entry.type !== "file" || !entry.path) {
        return;
      }

      const ext = getExtension(entry.path);
      const basename = getBasename(entry.path).toLowerCase();

      if (!SCAN_EXTENSIONS.has(ext)) {
        return;
      }

      if (isExcludedPath(entry.path)) {
        return;
      }

      if (
        /\.min\.(js|css)$/.test(basename) ||
        /-min\.(js|css)$/.test(basename) ||
        /\.(bundle|chunk)\.(js|css)$/.test(basename) ||
        /\.generated\.[a-z0-9]+$/.test(basename)
      ) {
        return;
      }

      if (ext === "html" && entry.size !== null && entry.size > Math.max(maxBytes, 250000)) {
        skipped.push(entry.path);
        return;
      }

      totalSourceFiles += 1;

      if (entry.size !== null && entry.size > maxBytes) {
        skipped.push(entry.path);
        return;
      }

      const depth = entry.path.split("/").length;
      const inTest = TEST_DIR_PATTERN.test(getDirname(entry.path).split("/").pop() || "");
      const score =
        (depth === 1 ? 0 : depth === 2 ? 2 : 4) +
        (inTest ? 4 : 0) +
        (entry.size !== null && entry.size > 40000 ? 2 : 0);

      candidates.push({
        path: entry.path,
        size: entry.size,
        score,
        group: getDirname(entry.path).split("/")[0] || "",
      });
    });

    candidates.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.path.localeCompare(b.path);
    });

    // Spread the selection across top-level folders before taking extra files
    // from the same folder.
    const selected = [];
    const usedGroups = new Map();
    const remaining = candidates.slice();

    while (selected.length < maxFiles && remaining.length > 0) {
      let bestIndex = 0;
      let bestGroupCount = Infinity;

      for (let index = 0; index < Math.min(remaining.length, 30); index += 1) {
        const count = usedGroups.get(remaining[index].group) || 0;

        if (count < bestGroupCount) {
          bestGroupCount = count;
          bestIndex = index;
        }
      }

      const picked = remaining.splice(bestIndex, 1)[0];
      selected.push(picked.path);
      usedGroups.set(picked.group, (usedGroups.get(picked.group) || 0) + 1);
    }

    return {
      paths: selected,
      totalSourceFiles,
      skippedCount: skipped.length,
      limitReached: candidates.length > selected.length,
      limit: maxFiles,
    };
  }

  function selectConfigFiles(entries, limit, options) {
    const opts = options || {};
    const cfg = scanConfig(opts.config);
    const maxFiles = Math.max(0, Number(limit) || Number(cfg.maxConfigFiles) || MAX_CONFIG_FILES);
    const preferred = [
      "package.json",
      "pyproject.toml",
      "requirements.txt",
      "setup.py",
      "setup.cfg",
      "pipfile",
      "go.mod",
      "cargo.toml",
      "gemfile",
      "composer.json",
      "pom.xml",
      "build.gradle",
      "build.gradle.kts",
    ];
    const manifestNames = new Set(preferred.concat([
      "package.swift",
      "environment.yml",
      "environment.yaml",
      "tox.ini",
      "pytest.ini",
    ]));
    const blobs = (entries || []).filter(
      (entry) => entry && entry.type === "file" && entry.path && !isExcludedPath(entry.path)
    );
    const root = new Map();
    const nested = [];

    blobs.forEach((entry) => {
      const basename = getBasename(entry.path).toLowerCase();
      const dir = getDirname(entry.path);
      const isManifest =
        manifestNames.has(basename) ||
        /^requirements.*\.txt$/.test(basename) ||
        /^dockerfile(\.[a-z0-9]+)?$/.test(basename) ||
        /^(docker-)?compose\.ya?ml$/.test(basename);

      if (!isManifest) {
        return;
      }

      if (!dir && preferred.includes(basename)) {
        root.set(basename, entry.path);
      } else if (preferred.includes(basename) || /^requirements.*\.txt$/.test(basename) || manifestNames.has(basename)) {
        nested.push({
          path: entry.path,
          depth: entry.path.split("/").length,
          priority: preferred.includes(basename) ? 0 : 1,
        });
      }
    });

    const selected = [];

    preferred.forEach((name) => {
      if (root.has(name) && selected.length < maxFiles) {
        selected.push(root.get(name));
      }
    });

    nested.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.depth !== b.depth) return a.depth - b.depth;
      return a.path.localeCompare(b.path);
    }).forEach((item) => {
      if (selected.length < maxFiles && !selected.includes(item.path)) {
        selected.push(item.path);
      }
    });

    return selected;
  }

  function scanTextForMarkers(text, path, limit) {
    const matches = [];
    const max = limit || 6;

    if (typeof text !== "string" || !text) {
      return matches;
    }

    const lines = text.split(/\r?\n/);
    const markerPattern = /\b(TODO|FIXME)\b(?:\s*[:\-]\s*|\s+)?(.*)/;

    for (let index = 0; index < lines.length && matches.length < max; index += 1) {
      const line = lines[index];

      if (line.length > 4000) {
        continue;
      }

      const found = markerPattern.exec(line);

      if (!found) {
        continue;
      }

      let excerpt = found[2].replace(/\s+/g, " ").trim();

      if (excerpt.length > 140) {
        excerpt = `${excerpt.slice(0, 137).trimEnd()}...`;
      }

      matches.push({
        path,
        line: index + 1,
        marker: found[1].toUpperCase(),
        text: excerpt || "(no extra text on this line)",
      });
    }

    return matches;
  }

  function computeScanCandidates(entries, options) {
    const opts = options || {};
    const cfg = scanConfig(opts.config);
    const info = selectScanFiles(entries || [], null, opts);
    const configLimit = Number(cfg.maxConfigFiles) || MAX_CONFIG_FILES;
    const configPaths = selectConfigFiles(entries || [], null, opts).filter(
      (path) => !info.paths.includes(path)
    );

    return {
      scanPaths: info.paths,
      configPaths,
      totalSourceFiles: info.totalSourceFiles,
      skippedCount: info.skippedCount,
      limitReached: info.limitReached,
      limit: info.limit,
      configLimit,
      maxScanFileBytes: Number(cfg.maxScanFileBytes) || MAX_SCAN_FILE_BYTES,
    };
  }

  window.RepoAnalysis = Object.assign(window.RepoAnalysis || {}, {
    LIMITS: Object.freeze({
      MAX_TREE_NODES,
      MAX_CHILDREN_PER_DIR,
      MAX_IMPORTANT_FILES,
      MAX_SCAN_FILES,
      MAX_CONFIG_FILES,
      MAX_SCAN_FILE_BYTES,
      MAX_MARKERS,
      MAX_RELEVANT_FILES,
      MAX_README_INTRO,
    }),
    getExtension,
    getBasename,
    getDirname,
    isExcludedPath,
    formatBytes,
    formatDate,
    getFileInfo,
    collectImportantFiles,
    buildTreeStructure,
    buildLanguageList,
    selectScanFiles,
    selectConfigFiles,
    computeScanCandidates,
    scanTextForMarkers,
    TEST_DIR_PATTERN,
    TEST_FILE_PATTERN,
    SCAN_EXTENSIONS,
    LOCKFILE_NAMES,
    MANIFEST_NAMES,
    EXCLUDED_PATH_PARTS,
  });
})();
