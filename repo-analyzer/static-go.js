"use strict";

/*
  OpenSource Buddy — Repository Analyzer: Go checks
  -------------------------------------------------
  Browser-side basic checks for .go files. Comments and literals are masked
  before delimiter, import and statement checks. This is not `go vet`, a Go
  compiler or golangci-lint; repository code is never compiled or executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const WEAK_CRYPTO_IMPORTS = new Set(["crypto/md5", "crypto/sha1", "crypto/des", "crypto/rc4"]);

  function maskGo(text, add) {
    const chars = text.split("");
    const masked = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const noComments = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const starts = utils.buildLineIndex(text);
    let i = 0;

    function reportAt(offset, spec) {
      add(Object.assign({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
      }, spec));
    }

    while (i < chars.length) {
      const ch = chars[i];

      if (ch === "/" && chars[i + 1] === "/") {
        while (i < chars.length && chars[i] !== "\n") i += 1;
        continue;
      }

      if (ch === "/" && chars[i + 1] === "*") {
        const startOffset = i;
        i += 2;
        let closed = false;
        while (i < chars.length) {
          if (chars[i] === "*" && chars[i + 1] === "/") {
            i += 2;
            closed = true;
            break;
          }
          if (chars[i] !== "\n") {
            masked[i] = " ";
            noComments[i] = " ";
          }
          i += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "error",
            category: "syntax",
            rule: "go-unterminated-comment",
            title: "Unterminated Go block comment",
            message: "A /* comment is never closed with */ before the end of the file.",
            suggestion: "Add the missing */ to close the comment.",
            confidence: "high",
          });
        }
        continue;
      }

      if (ch === "`") {
        const startOffset = i;
        i += 1;
        let closed = false;
        while (i < chars.length) {
          if (chars[i] === "`") {
            i += 1;
            closed = true;
            break;
          }
          if (chars[i] !== "\n") masked[i] = " ";
          noComments[i] = chars[i];
          i += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "error",
            category: "syntax",
            rule: "go-unterminated-raw-string",
            title: "Unterminated Go raw string",
            message: "A backtick raw string is never closed before the end of the file.",
            suggestion: "Add the closing backtick.",
            confidence: "high",
          });
        }
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        const startOffset = i;
        noComments[startOffset] = quote;
        i += 1;
        let closed = false;
        while (i < chars.length) {
          if (chars[i] === "\\") {
            const step = Math.min(2, chars.length - i);
            for (let k = 0; k < step; k += 1) {
              masked[i + k] = chars[i + k] === "\n" ? "\n" : " ";
              noComments[i + k] = chars[i + k];
            }
            i += step;
            continue;
          }
          if (chars[i] === quote) {
            noComments[i] = quote;
            i += 1;
            closed = true;
            break;
          }
          if (chars[i] === "\n") break;
          masked[i] = " ";
          noComments[i] = chars[i];
          i += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "error",
            category: "syntax",
            rule: "go-unterminated-string",
            title: "Unterminated Go string or rune literal",
            message: "This quoted literal is not closed before the end of the line or file.",
            suggestion: "Add the matching closing quote or escape newlines with a raw string.",
            confidence: "high",
          });
        }
        continue;
      }

      noComments[i] = ch;
      masked[i] = ch;
      i += 1;
    }

    return { masked: masked.join(""), noComments: noComments.join("") };
  }

  function analyze(collector) {
    const text = collector.text;
    const add = collector.add;
    const starts = utils.buildLineIndex(text);
    const maskedResult = maskGo(text, add);
    const masked = maskedResult.masked;
    const noComments = maskedResult.noComments;

    /* Package clause */
    if (!/^[ \t]*package\s+[A-Za-z_][A-Za-z0-9_]*/m.test(masked)) {
      add({
        line: 1,
        column: 1,
        severity: "error",
        category: "syntax",
        rule: "go-missing-package",
        title: "Go file has no package declaration",
        message: "A .go file must begin with a package clause; no `package name` line was found.",
        suggestion: "Add a package declaration at the top of the file, such as `package main`.",
        confidence: "high",
      });
    }

    /* Delimiter balance (ignores comments and literals) */
    const pairs = { ")": "(", "]": "[", "}": "{" };
    const stack = [];
    let reported = 0;
    const loopBraceStack = [];
    const deferLoopReported = new Set();
    const codeLines = masked.split("\n");
    const lineOffsets = starts;

    function braceHeader(offset) {
      let start = offset - 1;
      while (start >= 0) {
        const c = masked[start];
        if (c === "{" || c === "}") break;
        start -= 1;
      }
      return masked.slice(start + 1, offset);
    }

    function isLoopBrace(offset) {
      // Check whether the header that opens this brace is a `for` statement
      // (semicolons inside a for header are intentionally not delimiters).
      return /\bfor\b/.test(braceHeader(offset));
    }

    function isFunctionBrace(offset) {
      // Function and function-literal bodies start a new defer scope, so a
      // closure called inside a loop is not itself "defer inside a loop".
      return /\bfunc\b/.test(braceHeader(offset));
    }

    for (let i = 0; i < masked.length && reported < 6; i += 1) {
      const ch = masked[i];
      if (ch === "(" || ch === "[" || ch === "{") {
        stack.push({ ch, offset: i });
        if (ch === "{") {
          loopBraceStack.push(isLoopBrace(i));
        }
      } else if (pairs[ch]) {
        if (ch === "}") loopBraceStack.pop();
        if (stack.length === 0) {
          add({
            line: utils.lineAtOffset(starts, i),
            column: utils.columnAtOffset(starts, i),
            severity: "error",
            category: "syntax",
            rule: "go-unmatched-delimiter",
            title: `Unexpected closing ${ch}`,
            message: `A closing ${ch} appears with no matching ${pairs[ch]} in this file.`,
            suggestion: `Remove the extra ${ch} or add the missing opening delimiter.`,
            confidence: "high",
          });
          reported += 1;
        } else {
          const open = stack.pop();
          if (open.ch !== pairs[ch]) {
            add({
              line: utils.lineAtOffset(starts, open.offset),
              column: utils.columnAtOffset(starts, open.offset),
              severity: "error",
              category: "syntax",
              rule: "go-mismatched-delimiter",
              title: `Mismatched delimiter: ${open.ch} closed by ${ch}`,
              message: `An opening ${open.ch} is closed with ${ch} instead of ${pairs[ch]}.`,
              suggestion: `Close the ${open.ch} with ${pairs[ch]}.`,
              confidence: "high",
            });
            reported += 1;
          }
        }
      }
    }
    if (reported < 6) {
      stack.slice(0, 6 - reported).forEach((item) => {
        add({
          line: utils.lineAtOffset(starts, item.offset),
          column: utils.columnAtOffset(starts, item.offset),
          severity: "error",
          category: "syntax",
          rule: "go-unclosed-delimiter",
          title: `Unclosed ${item.ch}`,
          message: `An opening ${item.ch} is never closed in this file.`,
          suggestion: `Add the matching closing delimiter for ${item.ch}.`,
          confidence: "high",
        });
      });
    }

    /* Import declarations: collect paths for weak crypto and unused aliases */
    const imports = [];
    const importLines = [];
    const rawLines = noComments.split("\n");
    let inBlock = false;
    rawLines.forEach((lineText, index) => {
      const trimmed = lineText.trim();
      if (!inBlock) {
        const single = /^\s*import\s+(?:(\.|_|[A-Za-z_][A-Za-z0-9_]*)\s+)?"([^"]+)"/.exec(lineText);
        if (single) {
          imports.push({
            aliasToken: single[1] || "",
            path: single[2],
            line: index + 1,
            column: Math.max(1, lineText.indexOf("import") + 1),
          });
          importLines[index] = true;
          return;
        }
        if (/^\s*import\s*\(\s*$/.test(lineText)) {
          inBlock = true;
          importLines[index] = true;
        }
        return;
      }

      importLines[index] = true;
      if (/^\s*\)\s*$/.test(lineText)) {
        inBlock = false;
        return;
      }
      const item = /^\s*(?:(\.|_|[A-Za-z_][A-Za-z0-9_]*)\s+)?"([^"]+)"/.exec(lineText);
      if (item) {
        imports.push({
          aliasToken: item[1] || "",
          path: item[2],
          line: index + 1,
          column: Math.max(1, lineText.indexOf('"') + 1),
        });
      }
    });

    const codeWithoutImports = masked
      .split("\n")
      .map((lineText, index) => (importLines[index] ? "" : lineText))
      .join("\n");

    imports.forEach((entry) => {
      if (WEAK_CRYPTO_IMPORTS.has(entry.path)) {
        add({
          line: entry.line,
          column: entry.column,
          severity: "warning",
          category: "security",
          rule: "go-weak-crypto-import",
          title: `Weak cryptographic package imported: ${entry.path}`,
          message: `${entry.path} is considered unsuitable for security-sensitive hashing or encryption.`,
          evidence: collector.lines[entry.line - 1] || "",
          suggestion: "Use SHA-256 or a stronger algorithm, and use a password-hashing function for passwords.",
          confidence: "high",
        });
      }

      if (entry.aliasToken === "_" || entry.aliasToken === ".") return;
      const segment = entry.path.split("/").pop() || "";
      const explicit = /^[A-Za-z_][A-Za-z0-9_]*$/.test(entry.aliasToken);
      const inferred = /^[A-Za-z_][A-Za-z0-9_]*$/.test(segment) && !/^v\d+$/.test(segment) && segment.indexOf("-") === -1;
      const alias = explicit ? entry.aliasToken : inferred ? segment : "";
      if (!alias) return;
      const usages = (codeWithoutImports.match(new RegExp(`\\b${alias}\\b`, "g")) || []).length;
      if (usages === 0) {
        add({
          line: entry.line,
          column: entry.column,
          severity: "warning",
          category: "maintainability",
          rule: "go-unused-import",
          title: `Unused import '${entry.path}'`,
          message: `The imported package name '${alias}' does not appear in the code below the import declarations.`,
          evidence: collector.lines[entry.line - 1] || "",
          suggestion: "Remove the unused import, or use a blank import (`_`) only when its side effects are required.",
          confidence: "medium",
        });
      }
    });

    /* Ignored error returns from common fallible calls */
    const ignoredPattern = /^\s*(?:json\.Unmarshal|json\.NewDecoder\([^)]*\)\.Decode|os\.Remove|os\.RemoveAll|os\.Mkdir|os\.MkdirAll|os\.WriteFile|os\.ReadFile|io\.Copy|io\.ReadAll|http\.ListenAndServe|http\.ListenAndServeTLS|f\.Close|file\.Close|resp\.Body\.Close|rows\.Scan|db\.Exec|db\.Query)\s*\(/;
    codeLines.forEach((lineText, index) => {
      if (ignoredPattern.test(lineText)) {
        const line = index + 1;
        add({
          line,
          column: Math.max(1, (collector.lines[line - 1] || "").search(/\S/) + 1),
          severity: "warning",
          category: "error-handling",
          rule: "go-ignored-error",
          title: "Returned error from a fallible call is ignored",
          message: "This call is used as a statement without checking its returned error value.",
          evidence: collector.lines[line - 1] || "",
          suggestion: "Assign the error and handle it (or explicitly ignore it with `_ =` and a comment explaining why).",
          confidence: "medium",
        });
      }
    });

    /* Suspicious security patterns */
    if (/\bexec\.Command\s*\([^)]*"(?:sh|bash|cmd)"\s*,\s*"(?:-c|\/C)"/.test(noComments)) {
      const index = noComments.search(/\bexec\.Command\s*\(/);
      const line = utils.lineAtOffset(starts, Math.max(0, index));
      add({
        line,
        column: 1,
        severity: "warning",
        category: "security",
        rule: "go-shell-command",
        title: "Shell command executed through exec.Command",
        message: "Running a shell with -c or /C makes command injection easier if any argument is influenced by input.",
        evidence: collector.lines[line - 1] || "",
        suggestion: "Run the target program directly with separate arguments and validate or allow-list all inputs.",
        confidence: "medium",
      });
    }

    const tplPattern = /\btemplate\.(?:HTML|HTMLAttr|JS|JSStr|URL|CSS)\(/g;
    let tplMatch;
    while ((tplMatch = tplPattern.exec(masked)) !== null) {
      const offset = tplMatch.index;
      const line = utils.lineAtOffset(starts, offset);
      add({
        line,
        column: utils.columnAtOffset(starts, offset),
        severity: "warning",
        category: "security",
        rule: "go-trusted-template-value",
        title: "Unescaped template value type used",
        message: "template.HTML/JS/URL/CSS marks content as trusted and bypasses contextual escaping; untrusted input can cause injection.",
        evidence: collector.lines[line - 1] || "",
        suggestion: "Keep values escaped by default, sanitize any HTML, and only mark trusted constants as safe.",
        confidence: "medium",
      });
    }

    /* defer inside loop */
    const deferPattern = /\bdefer\b/g;
    let deferMatch;
    let deferCount = 0;
    while ((deferMatch = deferPattern.exec(masked)) !== null && deferCount < 10) {
      const offset = deferMatch.index;
      const line = utils.lineAtOffset(starts, offset);
      if (deferLoopReported.has(line)) continue;
      // Use the nearest enclosing loop determined from brace events before this offset,
      // stopping at function or closure boundaries where the defer actually runs.
      const currentStack = [];
      for (let i = 0; i < offset; i += 1) {
        const c = masked[i];
        if (c === "{") {
          currentStack.push({
            loop: isLoopBrace(i),
            func: isFunctionBrace(i),
            line: utils.lineAtOffset(starts, i),
          });
        } else if (c === "}" && currentStack.length > 0) {
          currentStack.pop();
        }
      }
      let enclosingLoop = null;
      for (let k = currentStack.length - 1; k >= 0; k -= 1) {
        if (currentStack[k].func) break;
        if (currentStack[k].loop) {
          enclosingLoop = currentStack[k];
          break;
        }
      }
      if (!enclosingLoop) continue;
      deferLoopReported.add(line);
      deferCount += 1;
      add({
        line,
        column: utils.columnAtOffset(starts, offset),
        severity: "warning",
        category: "performance",
        rule: "go-defer-in-loop",
        title: "defer inside a loop delays cleanup until the function returns",
        message: `This defer is inside a loop that starts near line ${enclosingLoop.line || line}, so deferred calls accumulate until the enclosing function exits.`,
        evidence: collector.lines[line - 1] || "",
        suggestion: "Move the deferred cleanup into a helper function called each iteration, or close the resource explicitly in the loop.",
        confidence: "medium",
      });
    }
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.go = analyze;
})();
