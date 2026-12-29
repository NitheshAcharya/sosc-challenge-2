"use strict";

/*
  OpenSource Buddy - Repository Analyzer: cross-file architecture map
  ------------------------------------------------------------------
  Builds a conservative, evidence-based picture of how selected source
  files relate to each other:

    * likely entry points (from manifests and conventional file names)
    * import/require/include edges between local files
    * missing local references that could not be resolved in the file tree
    * route definitions found by simple language-specific patterns
    * module folders and their apparent roles from folder/file names
    * configuration files present in the repository tree

  Everything here is derived from file names and fetched file text. Nothing
  is executed, no external package is resolved, and no relationship is
  invented: if an import cannot be parsed or resolved confidently, it is
  reported as unverified rather than guessed.

  Exposes window.RepoArchitecture.analyze({ files, entries, configContents }).
*/

(function () {
  function utils() {
    return window.RepoCodeUtils || {};
  }

  function normalizePath(path) {
    const raw = String(path || "").replace(/\\/g, "/");
    const parts = [];
    raw.split("/").forEach((part) => {
      if (!part || part === ".") return;
      if (part === "..") {
        if (parts.length > 0) parts.pop();
        return;
      }
      parts.push(part);
    });
    return parts.join("/");
  }

  function dirname(path) {
    const index = String(path || "").lastIndexOf("/");
    return index > 0 ? String(path).slice(0, index) : "";
  }

  function basename(path) {
    return String(path || "").split("/").pop() || "";
  }

  function joinPath(base, relative) {
    if (!base) return normalizePath(relative);
    return normalizePath(`${base}/${relative}`);
  }

  function languageOf(path) {
    const helpers = utils();
    if (typeof helpers.languageForPath === "function") return helpers.languageForPath(path);
    const ext = (basename(path).split(".").pop() || "").toLowerCase();
    const map = {
      js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
      ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
      py: "python", java: "java", c: "c", h: "c", cpp: "cpp", cc: "cpp",
      cxx: "cpp", hpp: "cpp", hh: "cpp", php: "php", go: "go", rb: "ruby",
      html: "html", htm: "html", css: "css",
    };
    return map[ext] || null;
  }

  const RESOLVE_EXTENSIONS = Object.freeze({
    javascript: ["", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".json"],
    typescript: ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"],
    python: ["", ".py", "/__init__.py"],
    java: ["", ".java"],
    c: ["", ".h", ".c"],
    cpp: ["", ".h", ".hpp", ".hh", ".cpp", ".cc", ".cxx"],
    php: ["", ".php", ".inc"],
    go: ["", ".go"],
    ruby: ["", ".rb"],
  });

  function candidatePaths(basePath, language) {
    const ext = basename(basePath).split(".").pop() || "";
    const stem = ext ? basePath.slice(0, -(ext.length + 1)) : basePath;
    const candidates = [];
    const suffixes = RESOLVE_EXTENSIONS[language] || ["", ".js", ".ts", ".py"];
    candidates.push(basePath);
    suffixes.forEach((suffix) => {
      if (suffix) candidates.push(basePath + suffix);
    });
    if (language === "javascript" || language === "typescript") {
      // TypeScript ESM imports often use a .js extension while the source is .ts.
      if (/\.(mjs|cjs|js)$/i.test(basePath)) {
        candidates.push(stem + ".ts", stem + ".tsx", stem + ".mts", stem + ".cts");
      }
    }
    return Array.from(new Set(candidates.filter(Boolean)));
  }

  function resolveLocal(fromPath, specifier, language, fileSet) {
    const clean = String(specifier || "").split("?")[0].split("#")[0];
    if (!clean) return null;
    const dir = dirname(fromPath);
    const base = clean.startsWith("/") ? normalizePath(clean) : joinPath(dir, clean);
    const candidates = candidatePaths(base, language);
    for (let index = 0; index < candidates.length; index += 1) {
      if (fileSet.has(candidates[index])) return candidates[index];
    }
    return null;
  }

  function lineAt(text, offset) {
    let line = 1;
    for (let index = 0; index < offset && index < text.length; index += 1) {
      if (text.charCodeAt(index) === 10) line += 1;
    }
    return line;
  }

  function redact(value) {
    const helpers = utils();
    if (typeof helpers.redactSensitiveText === "function") {
      return helpers.redactSensitiveText(String(value || ""));
    }
    return String(value || "");
  }

  function clip(value, limit) {
    const text = String(value || "").trim();
    const max = limit || 160;
    return text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text;
  }

  /* ----------------------------------------------------------------------
     Entry points
     ---------------------------------------------------------------------- */
  const ENTRY_FILE_PATTERN =
    /(^|\/)(index|main|app|server|cli|__init__|__main__|manage|wsgi|asgi|program|application|bootstrap)\.[a-z0-9]+$/i;

  function parsePackageJsonEntryPoints(filesByPath) {
    const entryPoints = [];
    const paths = Object.keys(filesByPath).filter((path) => /(^|\/)package\.json$/i.test(path));
    paths.slice(0, 8).forEach((path) => {
      let parsed;
      try {
        parsed = JSON.parse(filesByPath[path]);
      } catch (error) {
        return;
      }
      if (!parsed || typeof parsed !== "object") return;
      const dir = dirname(path);
      const add = (target, reason) => {
        if (typeof target !== "string" || !target.trim()) return;
        const resolved = joinPath(dir, target.trim().replace(/^\.\//, ""));
        const clean = resolved.replace(/^dist\//, "src/");
        const candidate = filesByPath[clean] !== undefined ? clean
          : filesByPath[resolved] !== undefined ? resolved
          : filesByPath[`${resolved}.js`] !== undefined ? `${resolved}.js`
          : filesByPath[`${resolved}.ts`] !== undefined ? `${resolved}.ts`
          : "";
        if (candidate && !entryPoints.some((item) => item.path === candidate)) {
          entryPoints.push({ path: candidate, reason, source: "manifest", evidence: `${path}: ${reason}` });
        } else if (!candidate) {
          entryPoints.push({
            path: resolved,
            reason,
            source: "manifest",
            evidence: `${path} references ${target}, which is not among the fetched files`,
            unverified: true,
          });
        }
      };
      add(parsed.main, "main field in package.json");
      add(parsed.module, "module field in package.json");
      if (typeof parsed.bin === "string") {
        add(parsed.bin, "bin field in package.json");
      } else if (parsed.bin && typeof parsed.bin === "object") {
        Object.keys(parsed.bin).slice(0, 3).forEach((name) => add(parsed.bin[name], `bin command \"${name}\" in package.json`));
      }
      const scripts = parsed.scripts && typeof parsed.scripts === "object" ? parsed.scripts : {};
      ["start", "serve", "dev"].forEach((name) => {
        const command = scripts[name];
        if (typeof command !== "string") return;
        const match = /(?:node|ts-node|tsx|nodemon|bun|deno(?:\s+run)?)\s+([^\s]+)/.exec(command);
        if (match && /\.(js|mjs|cjs|ts|tsx)$/i.test(match[1])) {
          add(match[1], `\"${name}\" script in package.json`);
        }
      });
    });
    return entryPoints;
  }

  function detectEntryPoints(filesByPath, allPaths) {
    const entryPoints = parsePackageJsonEntryPoints(filesByPath);
    const add = (path, reason, source, evidence) => {
      if (!path || entryPoints.some((item) => item.path === path)) return;
      if (!allPaths.has(path) && !filesByPath[path]) return;
      entryPoints.push({ path, reason, source, evidence: evidence || reason });
    };

    Array.from(new Set([...Object.keys(filesByPath), ...allPaths])).forEach((path) => {
      const name = basename(path).toLowerCase();
      if (name === "__main__.py" || name === "manage.py" || name === "wsgi.py" || name === "asgi.py") {
        add(path, "Conventional Python entry point or project runner", "filename", path);
        return;
      }
      if (/^cmd\/[^/]+\/main\.go$/i.test(path)) {
        add(path, "Go command entry point (cmd/*/main.go)", "filename", path);
        return;
      }
      if (ENTRY_FILE_PATTERN.test(path)) {
        const depth = path.split("/").length;
        if (depth <= 3 || /^(src|app|lib|bin|cmd)\//i.test(path)) {
          add(path, "Conventional entry-point file name", "filename", path);
        }
      }
    });

    // Manifests with script sections for Python and Go.
    Object.keys(filesByPath).forEach((path) => {
      const text = filesByPath[path];
      if (/pyproject\.toml$/i.test(path)) {
        const scriptsBlock = /\[(?:project\.scripts|tool\.poetry\.scripts)\]\s*([\s\S]*?)(?:\n\[|$)/i.exec(text);
        if (scriptsBlock) {
          const dir = dirname(path);
          const lines = scriptsBlock[1].split(/\r?\n/);
          lines.forEach((line) => {
            const match = /^\s*([A-Za-z0-9_.-]+)\s*=\s*["']([^"']+)["']/.exec(line);
            if (!match) return;
            const target = match[2].split(":")[0].replace(/\./g, "/");
            const resolved = joinPath(dir, target.endsWith(".py") ? target : `${target}.py`);
            if (filesByPath[resolved] !== undefined) {
              add(resolved, `Script \"${match[1]}\" in ${path}`, "manifest", `${path}: ${clip(line, 120)}`);
            }
          });
        }
      }
    });

    return entryPoints.slice(0, 16);
  }

  /* ----------------------------------------------------------------------
     Imports and local references
     ---------------------------------------------------------------------- */
  const NODE_BUILTINS = new Set([
    "assert", "async_hooks", "buffer", "child_process", "cluster", "console",
    "constants", "crypto", "dgram", "diagnostics_channel", "dns", "domain",
    "events", "fs", "http", "http2", "https", "inspector", "module", "net",
    "os", "path", "perf_hooks", "process", "punycode", "querystring", "readline",
    "repl", "stream", "string_decoder", "sys", "timers", "tls", "trace_events",
    "tty", "url", "util", "v8", "vm", "wasi", "worker_threads", "zlib",
  ]);

  function scanLineComments(text) {
    // Returns a same-length mask with comment text replaced by spaces so
    // line numbers stay aligned. This is deliberately simple and tolerant.
    const out = text.split("");
    let inBlock = false;
    let quote = "";
    for (let index = 0; index < text.length; index += 1) {
      const ch = text[index];
      const next = text[index + 1] || "";
      if (inBlock) {
        if (ch === "*" && next === "/") {
          out[index] = " ";
          out[index + 1] = " ";
          index += 1;
          inBlock = false;
        } else if (ch !== "\n") {
          out[index] = " ";
        }
        continue;
      }
      if (quote) {
        if (ch === "\\") {
          index += 1;
          continue;
        }
        if (ch === quote) quote = "";
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") {
        quote = ch;
        continue;
      }
      if (ch === "/" && next === "/") {
        out[index] = " ";
        out[index + 1] = " ";
        index += 1;
        while (index + 1 < text.length && text[index + 1] !== "\n") {
          index += 1;
          out[index] = " ";
        }
        continue;
      }
      if (ch === "/" && next === "*") {
        out[index] = " ";
        out[index + 1] = " ";
        index += 1;
        inBlock = true;
      }
    }
    return out.join("");
  }

  function pushImport(list, path, line, specifier, language, kind) {
    if (!specifier) return;
    list.push({
      path,
      line,
      specifier: clip(specifier, 180),
      language,
      kind: kind || "import",
    });
  }

  function extractJsImports(path, text) {
    const source = scanLineComments(text);
    const results = [];
    const patterns = [
      { re: /\bimport\s+(?:[^;'"`]*?\s+from\s+)?['"]([^'"]+)['"]/g, kind: "import" },
      { re: /\bexport\s+(?:[^;'"`]*?\s+from\s+)['"]([^'"]+)['"]/g, kind: "export-from" },
      { re: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, kind: "require" },
      { re: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, kind: "dynamic-import" },
    ];
    patterns.forEach(({ re, kind }) => {
      let match;
      while ((match = re.exec(source)) !== null) {
        pushImport(results, path, lineAt(source, match.index), match[1], "javascript", kind);
      }
    });
    return results;
  }

  function extractPythonImports(path, text) {
    const source = scanLineComments(text);
    const results = [];
    const fromRe = /^\s*from\s+(\.+[A-Za-z0-9_.]*)\s+import\s+([^\n#]+)/gm;
    let match;
    while ((match = fromRe.exec(source)) !== null) {
      pushImport(results, path, lineAt(source, match.index + (match[0].length - match[0].trimStart().length)), match[1], "python", "from-import");
    }
    const importRe = /^\s*import\s+([A-Za-z_][A-Za-z0-9_.,\s]*)/gm;
    while ((match = importRe.exec(source)) !== null) {
      const names = match[1].split(",").map((part) => part.trim().split(/\s+as\s+/)[0]).filter(Boolean);
      names.forEach((name) => {
        pushImport(results, path, lineAt(source, match.index), name, "python", "import");
      });
    }
    return results;
  }

  function extractCImports(path, text) {
    const results = [];
    const re = /^\s*#\s*include\s+"([^"]+)"/gm;
    let match;
    while ((match = re.exec(text)) !== null) {
      pushImport(results, path, lineAt(text, match.index + match[0].indexOf("#")), match[1], "c", "include");
    }
    return results;
  }

  function extractPhpImports(path, text) {
    const results = [];
    const re = /\b(require_once|require|include_once|include)\s*\(?\s*(?:__DIR__\s*\.\s*)?['"]([^'"]+)['"]/g;
    let match;
    while ((match = re.exec(text)) !== null) {
      pushImport(results, path, lineAt(text, match.index), match[2], "php", match[1]);
    }
    return results;
  }

  function extractRubyImports(path, text) {
    const results = [];
    const re = /^\s*require_relative\s+['"]([^'"]+)['"]/gm;
    let match;
    while ((match = re.exec(text)) !== null) {
      pushImport(results, path, lineAt(text, match.index), match[1], "ruby", "require_relative");
    }
    return results;
  }

  function extractGoImports(path, text) {
    const results = [];
    const single = /^\s*import\s+(?:[A-Za-z0-9_.]+\s+)?"([^"]+)"/gm;
    let match;
    while ((match = single.exec(text)) !== null) {
      pushImport(results, path, lineAt(text, match.index), match[1], "go", "import");
    }
    const block = /^\s*import\s*\(([\s\S]*?)\)/gm;
    while ((match = block.exec(text)) !== null) {
      const baseLine = lineAt(text, match.index);
      match[1].split(/\r?\n/).forEach((line, offset) => {
        const item = /"([^"]+)"/.exec(line);
        if (item) pushImport(results, path, baseLine + offset, item[1], "go", "import");
      });
    }
    return results;
  }

  function extractJavaImports(path, text) {
    const results = [];
    const re = /^\s*import\s+(?:static\s+)?([A-Za-z0-9_.*]+)\s*;/gm;
    let match;
    while ((match = re.exec(text)) !== null) {
      pushImport(results, path, lineAt(text, match.index), match[1], "java", "import");
    }
    return results;
  }

  function classifyAndResolveImports(path, language, text, fileSet, treePaths, context) {
    let raw = [];
    if (language === "javascript" || language === "typescript") raw = extractJsImports(path, text);
    else if (language === "python") raw = extractPythonImports(path, text);
    else if (language === "c" || language === "cpp") raw = extractCImports(path, text);
    else if (language === "php") raw = extractPhpImports(path, text);
    else if (language === "ruby") raw = extractRubyImports(path, text);
    else if (language === "go") raw = extractGoImports(path, text);
    else if (language === "java") raw = extractJavaImports(path, text);

    const edges = [];
    const missing = [];
    const external = [];

    raw.forEach((item) => {
      const spec = item.specifier;
      let targetLanguage = language;
      let local = false;
      let candidate = "";

      if (language === "javascript" || language === "typescript") {
        const scoped = spec.startsWith("@");
        const packageName = scoped ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
        if (spec.startsWith(".") || spec.startsWith("/")) {
          local = true;
          candidate = spec;
        } else if (spec.startsWith("node:") || NODE_BUILTINS.has(packageName)) {
          external.push({ path, line: item.line, name: packageName, specifier: spec, kind: "builtin" });
          return;
        } else if (spec.startsWith("@/") || spec.startsWith("~/")) {
          // Alias imports depend on build configuration we may not have fetched.
          return;
        } else {
          external.push({ path, line: item.line, name: packageName, specifier: spec, kind: "package" });
          return;
        }
      } else if (language === "python") {
        if (spec.startsWith(".")) {
          const dots = /^\.+/.exec(spec)[0].length;
          const rest = spec.slice(dots).replace(/\./g, "/");
          let baseDir = dirname(path);
          for (let up = 1; up < dots; up += 1) baseDir = dirname(baseDir);
          candidate = joinPath(baseDir, rest || "__init__");
          local = true;
          targetLanguage = "python";
        } else {
          // Absolute imports are only treated as local when the top-level
          // module/package exists in this repository; otherwise they may be
          // installed third-party packages or standard-library modules.
          const modulePath = spec.replace(/\./g, "/");
          const rootCandidates = [
            modulePath,
            `src/${modulePath}`,
            `lib/${modulePath}`,
            `app/${modulePath}`,
          ];
          const resolved = rootCandidates
            .map((base) => resolveLocal(base + "/__placeholder", "", "python", fileSet))
            .find(Boolean);
          // More direct check for module.py or module/__init__.py.
          const found = rootCandidates.map((base) => {
            for (const suffix of [".py", "/__init__.py", ""]) {
              if (fileSet.has(base + suffix)) return base + suffix;
            }
            return "";
          }).find(Boolean);
          if (found) {
            edges.push({ from: path, to: found, line: item.line, specifier: spec, kind: item.kind });
            return;
          }
          external.push({ path, line: item.line, name: spec, specifier: spec, kind: resolved ? "local" : "external" });
          return;
        }
      } else if (language === "c" || language === "cpp") {
        local = true;
        candidate = spec;
        targetLanguage = "cpp";
      } else if (language === "php") {
        if (spec.startsWith("/") || /^[A-Za-z]:[\\/]/.test(spec)) return;
        local = true;
        candidate = spec;
        targetLanguage = "php";
      } else if (language === "ruby") {
        local = true;
        candidate = spec;
        targetLanguage = "ruby";
      } else if (language === "go") {
        const moduleName = context.goModule;
        if (moduleName && (spec === moduleName || spec.startsWith(`${moduleName}/`))) {
          const relative = spec === moduleName ? "" : spec.slice(moduleName.length + 1);
          const found = resolveLocal("", relative, "go", fileSet) ||
            (relative ? (fileSet.has(relative + ".go") ? relative + ".go" : "") : "");
          if (found) {
            edges.push({ from: path, to: found, line: item.line, specifier: spec, kind: item.kind });
          } else if (relative) {
            missing.push({
              path,
              line: item.line,
              specifier: spec,
              expected: relative + ".go",
              language,
              kind: item.kind,
              confidence: "medium",
            });
          }
          return;
        }
        external.push({ path, line: item.line, name: spec, specifier: spec, kind: "package" });
        return;
      } else if (language === "java") {
        const modulePath = spec.replace(/\./g, "/").replace(/\*$/, "");
        if (!modulePath) return;
        const found = [modulePath + ".java", `src/main/java/${modulePath}.java`, `src/${modulePath}.java`]
          .find((candidatePath) => fileSet.has(candidatePath));
        if (found) {
          edges.push({ from: path, to: found, line: item.line, specifier: spec, kind: item.kind });
        } else {
          external.push({ path, line: item.line, name: spec, specifier: spec, kind: "import" });
        }
        return;
      }

      if (!local || !candidate) return;

      let resolved = null;
      if (language === "c" || language === "cpp") {
        const searchDirs = [dirname(path), "include", "src", "inc", dirname(dirname(path))];
        for (let index = 0; index < searchDirs.length && !resolved; index += 1) {
          const base = joinPath(searchDirs[index], candidate);
          if (fileSet.has(base)) resolved = base;
        }
      } else if (language === "python") {
        resolved = resolveLocal(path, candidate, "python", fileSet);
        if (!resolved && candidate.startsWith("__init__")) {
          // Relative import "." inside a package refers to __init__.py of the directory.
          const dir = dirname(path);
          const initPath = dir ? `${dir}/__init__.py` : "__init__.py";
          if (fileSet.has(initPath)) resolved = initPath;
        }
      } else {
        resolved = resolveLocal(path, candidate, targetLanguage, fileSet);
      }

      if (resolved) {
        edges.push({ from: path, to: resolved, line: item.line, specifier: spec, kind: item.kind });
      } else {
        const tries = (RESOLVE_EXTENSIONS[targetLanguage] || [""]).map((suffix) => {
          if (targetLanguage === "c" || targetLanguage === "cpp") {
            return joinPath(dirname(path), candidate);
          }
          return candidatePaths(joinPath(dirname(path), candidate.replace(/^\.+/, "")), targetLanguage)[0] + suffix;
        });
        missing.push({
          path,
          line: item.line,
          specifier: spec,
          expected: tries[0] || candidate,
          language,
          kind: item.kind,
          confidence: language === "c" || language === "cpp" ? "low" : "medium",
        });
      }
    });

    return { edges, missing, external };
  }

  /* ----------------------------------------------------------------------
     Routes, modules and configuration files
     ---------------------------------------------------------------------- */
  const ROUTE_PATTERNS = Object.freeze({
    javascript: [
      /\b(?:app|router|server|api|routes?)\s*\.\s*(get|post|put|patch|delete|all|use)\s*\(\s*['"`]([^'"`]{1,160})['"`]/g,
    ],
    typescript: [
      /\b(?:app|router|server|api|routes?)\s*\.\s*(get|post|put|patch|delete|all|use)\s*\(\s*['"`]([^'"`]{1,160})['"`]/g,
    ],
    python: [
      /@(?:app|router|blueprint|bp)\.(route|get|post|put|patch|delete)\(\s*['"]([^'"]{1,160})['"]/g,
      /\b(?:app|router)\.(add_url_rule|add_api_route)\(\s*['"]([^'"]{1,160})['"]/g,
    ],
    java: [
      /@(GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping|RequestMapping)\s*\(([^)]{0,180})\)/g,
    ],
    go: [
      /\b(?:http\.HandleFunc|HandleFunc|router\.(?:GET|POST|PUT|PATCH|DELETE)|group\.(?:GET|POST|PUT|PATCH|DELETE)|r\.(?:GET|POST|PUT|PATCH|DELETE))\s*\(\s*"([^"]{1,160})"/g,
    ],
    php: [
      /\bRoute::(get|post|put|patch|delete|any|resource)\s*\(\s*['"]([^'"]{1,160})['"]/g,
    ],
    ruby: [
      /^\s*(get|post|put|patch|delete)\s+['"]([^'"]{1,160})['"]/gm,
    ],
  });

  function detectRoutes(path, language, text) {
    const patterns = ROUTE_PATTERNS[language] || [];
    const routes = [];
    patterns.forEach((pattern) => {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        let method = "ROUTE";
        let routePath = "";
        if (language === "javascript" || language === "typescript") {
          method = match[1].toUpperCase();
          routePath = match[2];
        } else if (language === "python") {
          method = match[1] === "route" ? "ROUTE" : match[1].toUpperCase();
          routePath = match[2];
        } else if (language === "java") {
          method = match[1].replace("Mapping", "").toUpperCase() || "REQUEST";
          const inner = /["']([^"']+)["']/.exec(match[2] || "");
          routePath = inner ? inner[1] : "";
        } else if (language === "go") {
          method = /\.(GET|POST|PUT|PATCH|DELETE)/.exec(match[0]);
          method = method ? method[1] : "HANDLE";
          routePath = match[1];
        } else if (language === "php") {
          method = match[1].toUpperCase();
          routePath = match[2];
        } else if (language === "ruby") {
          method = match[1].toUpperCase();
          routePath = match[2];
        }
        if (!routePath) continue;
        routes.push({
          path,
          line: lineAt(text, match.index),
          method,
          route: clip(routePath, 120),
          language,
          evidence: redact(clip((text.slice(match.index, match.index + 140).split(/\r?\n/)[0] || "").trim(), 140)),
        });
      }
    });
    return routes.slice(0, 80);
  }

  const ROLE_RULES = Object.freeze([
    ["authentication / security", /(^|\/)(auth|authentication|authorization|login|oauth|security|permissions?|rbac)(\/|\.|$)/i],
    ["routing / API endpoints", /(^|\/)(routes?|routers?|controllers?|handlers?|endpoints?|api|views?)(\/|\.|$)/i],
    ["database / models", /(^|\/)(db|database|migrations?|models?|schema|repositories|dao|entities)(\/|\.|$)/i],
    ["configuration", /(^|\/)(config|configs|settings|env|constants)(\/|\.|$)/i],
    ["frontend / UI", /(^|\/)(components?|pages?|views?|ui|styles?|css|public|templates?|static)(\/|\.|$)/i],
    ["services / business logic", /(^|\/)(services?|domain|usecases?|core|lib|logic|workers?)(\/|\.|$)/i],
    ["tests", /(^|\/)(tests?|__tests__|spec|specs|e2e|fixtures?)(\/|\.|$)/i],
    ["documentation", /(^|\/)(docs?|documentation|examples?|samples?)(\/|\.|$)/i],
  ]);

  function inferRole(path) {
    for (let index = 0; index < ROLE_RULES.length; index += 1) {
      if (ROLE_RULES[index][1].test(path)) return ROLE_RULES[index][0];
    }
    return "application source";
  }

  function buildModules(filesByPath, allPaths) {
    const groups = new Map();
    const paths = Array.from(new Set([...Object.keys(filesByPath), ...Array.from(allPaths)]));
    paths.forEach((path) => {
      if (languageOf(path) === null) return;
      const parts = path.split("/");
      let folder = parts.length > 1 ? parts[0] : "(root)";
      if (/^(src|app|lib|packages|modules)$/i.test(folder) && parts.length > 2) {
        folder = `${parts[0]}/${parts[1]}`;
      }
      if (!groups.has(folder)) groups.set(folder, { folder, files: 0, fetched: 0, roles: {} });
      const entry = groups.get(folder);
      entry.files += 1;
      if (filesByPath[path] !== undefined) entry.fetched += 1;
      const role = inferRole(path);
      entry.roles[role] = (entry.roles[role] || 0) + 1;
    });
    return Array.from(groups.values())
      .map((group) => {
        const roles = Object.keys(group.roles)
          .sort((a, b) => group.roles[b] - group.roles[a] || a.localeCompare(b))
          .slice(0, 3);
        return {
          folder: group.folder,
          files: group.files,
          fetchedFiles: group.fetched,
          apparentRoles: roles,
          roleSource: "Inferred only from folder and file names; check the code before relying on this.",
        };
      })
      .sort((a, b) => b.files - a.files || a.folder.localeCompare(b.folder))
      .slice(0, 18);
  }

  const CONFIG_FILE_PATTERN =
    /^(package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|requirements.*\.txt|pyproject\.toml|setup\.(py|cfg)|pipfile|go\.mod|go\.sum|cargo\.toml|cargo\.lock|gemfile|gemfile\.lock|composer\.json|composer\.lock|pom\.xml|build\.gradle(\.kts)?|dockerfile(\.[a-z0-9]+)?|(docker-)?compose\.ya?ml|makefile|\.env\.(example|sample|template|dist)|tsconfig\.json|webpack\.config\.[a-z]+|vite\.config\.[a-z]+|eslint\.config\.[a-z]+|pytest\.ini|tox\.ini)$/i;

  function collectConfigFiles(allPaths) {
    return Array.from(allPaths)
      .filter((path) => CONFIG_FILE_PATTERN.test(basename(path)) || /^\.github\/workflows\/.+\.ya?ml$/i.test(path))
      .sort()
      .slice(0, 40);
  }

  function analyze(input) {
    const data = input || {};
    const files = Array.isArray(data.files) ? data.files : [];
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const configContents = data.configContents && typeof data.configContents === "object"
      ? data.configContents
      : {};

    const treePaths = new Set();
    entries.forEach((entry) => {
      if (entry && entry.type === "file" && typeof entry.path === "string" && entry.path) {
        treePaths.add(entry.path);
      }
    });

    const filesByPath = {};
    files.forEach((file) => {
      if (!file || typeof file.path !== "string" || typeof file.text !== "string") return;
      if (!Object.prototype.hasOwnProperty.call(filesByPath, file.path)) {
        filesByPath[file.path] = file.text;
      }
    });
    Object.keys(configContents).forEach((path) => {
      if (typeof configContents[path] === "string" && !Object.prototype.hasOwnProperty.call(filesByPath, path)) {
        filesByPath[path] = configContents[path];
      }
    });

    const fileSet = new Set([...Array.from(treePaths), ...Object.keys(filesByPath)]);
    const allPaths = new Set([...Array.from(treePaths), ...Object.keys(filesByPath)]);

    const goModPath = Object.keys(filesByPath).find((path) => /(^|\/)go\.mod$/i.test(path));
    let goModule = "";
    if (goModPath) {
      const match = /^\s*module\s+(\S+)/m.exec(filesByPath[goModPath]);
      if (match) goModule = match[1];
    }
    const context = { goModule };

    const edges = [];
    const missingReferences = [];
    const externalDependencies = [];
    const routes = [];
    const unverifiedImports = [];
    const scannedPaths = Object.keys(filesByPath).filter((path) => languageOf(path));
    let scannedChars = 0;

    scannedPaths.forEach((path) => {
      const text = filesByPath[path];
      if (typeof text !== "string") return;
      scannedChars += text.length;
      const language = languageOf(path);
      if (!language) return;
      const result = classifyAndResolveImports(path, language, text, fileSet, allPaths, context);
      result.edges.forEach((edge) => edges.push(edge));
      result.missing.forEach((item) => missingReferences.push(Object.assign({ source: "cross-file-check" }, item)));
      result.external.forEach((item) => externalDependencies.push(item));
      if (["javascript", "typescript", "python", "java", "go", "php", "ruby"].indexOf(language) !== -1) {
        detectRoutes(path, language, text).forEach((route) => routes.push(route));
      }
    });

    // Deduplicate edges and references (same file, line, target).
    const edgeSeen = new Set();
    const uniqueEdges = edges.filter((edge) => {
      const key = `${edge.from}|${edge.to}|${edge.line}|${edge.specifier}`;
      if (edgeSeen.has(key)) return false;
      edgeSeen.add(key);
      return true;
    });
    const missingSeen = new Set();
    const uniqueMissing = missingReferences.filter((item) => {
      const key = `${item.path}|${item.line}|${item.specifier}`;
      if (missingSeen.has(key)) return false;
      missingSeen.add(key);
      return true;
    });
    const routeSeen = new Set();
    const uniqueRoutes = routes.filter((route) => {
      const key = `${route.path}|${route.line}|${route.method}|${route.route}`;
      if (routeSeen.has(key)) return false;
      routeSeen.add(key);
      return true;
    });

    const entryPoints = detectEntryPoints(filesByPath, allPaths);
    const modules = buildModules(filesByPath, allPaths);
    const configFiles = collectConfigFiles(allPaths);

    const importedBy = {};
    uniqueEdges.forEach((edge) => {
      if (!importedBy[edge.to]) importedBy[edge.to] = [];
      if (importedBy[edge.to].length < 12 && importedBy[edge.to].indexOf(edge.from) === -1) {
        importedBy[edge.to].push(edge.from);
      }
    });

    const summary = [];
    const supportedLanguageLabels = Array.from(
      new Set(scannedPaths.map((path) => {
        const language = languageOf(path);
        const helpers = utils();
        return typeof helpers.languageLabel === "function" ? helpers.languageLabel(language) : language;
      }))
    ).sort();
    if (treePaths.size === 0 && scannedPaths.length === 0) {
      summary.push("No file tree or fetched source text was available, so no architecture relationships could be mapped.");
    } else {
      summary.push(
        `This map is based on ${treePaths.size} discovered file path(s) and the text of ${scannedPaths.length} fetched source file(s)` +
        `${supportedLanguageLabels.length ? ` (${supportedLanguageLabels.join(", ")})` : ""}.`
      );
      if (entryPoints.length > 0) {
        summary.push(
          `Likely entry point(s): ${entryPoints.slice(0, 6).map((item) => `${item.path} (${item.reason})`).join("; ")}${entryPoints.length > 6 ? "; ..." : ""}.`
        );
      } else {
        summary.push("No obvious entry point was identified from manifest fields or conventional file names among the fetched files.");
      }
      if (uniqueEdges.length > 0) {
        summary.push(
          `Parsed ${uniqueEdges.length} local import/reference link(s) between fetched files; these are static references, not proof that the code paths run.`
        );
      } else {
        summary.push("No resolvable local import or include statements were found in the fetched files.");
      }
      if (uniqueRoutes.length > 0) {
        summary.push(
          `Found ${uniqueRoutes.length} route-like definition(s) in ${Array.from(new Set(uniqueRoutes.map((route) => route.path))).length} file(s) using language-specific pattern matching; confirm the framework before relying on them.`
        );
      }
      if (uniqueMissing.length > 0) {
        summary.push(
          `${uniqueMissing.length} local import/include reference(s) could not be matched to a file in the discovered tree (for example ${uniqueMissing.slice(0, 3).map((item) => `${item.path}:${item.line} -> ${item.specifier}`).join("; ")}). They may use build aliases, generated files, or be genuinely missing.`
        );
      }
      if (modules.length > 0) {
        summary.push(
          `Module folders by file count: ${modules.slice(0, 6).map((group) => `${group.folder} (${group.files} source file${group.files === 1 ? "" : "s"}, apparent role: ${group.apparentRoles.join(", ")})`).join("; ")}. Roles are inferred from folder and file names only.`
        );
      }
      if (configFiles.length > 0) {
        summary.push(`Configuration and dependency files seen: ${configFiles.slice(0, 10).join(", ")}${configFiles.length > 10 ? ", ..." : ""}.`);
      }
    }
    summary.push(
      "External packages are not resolved and runtime data flow is not traced. Relationships are only reported when an import statement or manifest field supports them."
    );

    return {
      available: treePaths.size > 0 || scannedPaths.length > 0,
      summary: summary.join(" "),
      summaryParagraphs: summary,
      analyzedSourceFiles: scannedPaths.length,
      scannedChars,
      entryPoints,
      localDependencies: uniqueEdges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        line: edge.line,
        specifier: edge.specifier,
        kind: edge.kind,
      })),
      importedBy,
      missingReferences: uniqueMissing,
      externalDependencies: externalDependencies.slice(0, 200),
      externalDependencyCount: externalDependencies.length,
      routes: uniqueRoutes,
      routeCount: uniqueRoutes.length,
      modules,
      configFiles,
      limitations:
        "Architecture mapping is a conservative static reading of fetched file names and import statements only. Build aliases, dynamic imports, generated code and runtime wiring may not be visible.",
    };
  }

  window.RepoArchitecture = Object.freeze({ analyze });
})();
