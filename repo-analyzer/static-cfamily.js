"use strict";

/*
  OpenSource Buddy — Repository Analyzer: Java / C / C++ checks
  -------------------------------------------------------------
  Shared, browser-side static checks for .java, .c and .cpp files. Comments
  and string/character literals are masked before delimiter, preprocessor
  and statement checks. Nothing in the repository is compiled or executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const C_UNSAFE_CALLS = {
    gets: { severity: "error", label: "gets() cannot limit input length and was removed from modern C" },
    strcpy: { severity: "warning", label: "strcpy() does not check the destination buffer size" },
    strcat: { severity: "warning", label: "strcat() can overflow the destination buffer" },
    sprintf: { severity: "warning", label: "sprintf() does not check the destination buffer size" },
    vsprintf: { severity: "warning", label: "vsprintf() does not check the destination buffer size" },
    scanf: { severity: "warning", label: "scanf() needs width limits (for example %63s) to avoid buffer overflows" },
    sscanf: { severity: "warning", label: "sscanf() needs width limits (for example %63s) to avoid buffer overflows" },
    fscanf: { severity: "warning", label: "fscanf() needs width limits (for example %63s) to avoid buffer overflows" },
    system: { severity: "warning", label: "system() runs a shell command and is risky with untrusted input" },
  };

  function maskCFamily(text, language, add) {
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
        while (i < chars.length && chars[i] !== "\n") {
          i += 1;
        }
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
            rule: "c-unterminated-comment",
            title: "Unterminated block comment",
            message: "A /* comment is never closed with */ before the end of the file.",
            suggestion: "Add the missing */ to close the comment.",
            confidence: "high",
          });
        }
        continue;
      }

      if (language === "java" && ch === '"' && chars[i + 1] === '"' && chars[i + 2] === '"') {
        const startOffset = i;
        i += 3;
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
          if (chars[i] === '"' && chars[i + 1] === '"' && chars[i + 2] === '"') {
            i += 3;
            closed = true;
            break;
          }
          masked[i] = chars[i] === "\n" ? "\n" : " ";
          noComments[i] = chars[i];
          i += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "error",
            category: "syntax",
            rule: "java-unterminated-text-block",
            title: "Unterminated Java text block",
            message: "A triple-quoted text block is never closed with \"\"\".",
            suggestion: "Add the closing triple quotes.",
            confidence: "high",
          });
        }
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        const isChar = quote === "'";
        const startOffset = i;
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
            i += 1;
            closed = true;
            break;
          }
          if (chars[i] === "\n") {
            break;
          }
          masked[i] = " ";
          noComments[i] = chars[i];
          i += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "error",
            category: "syntax",
            rule: isChar ? "c-unterminated-char" : "c-unterminated-string",
            title: isChar ? "Unterminated character literal" : "Unterminated string literal",
            message: isChar
              ? "This character literal is not closed before the end of the line."
              : "This string literal is not closed before the end of the line.",
            suggestion: isChar ? "Add the closing single quote." : "Add the closing double quote.",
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

  function blankPreprocessorLines(masked) {
    const keep = masked.split("\n");
    const blanked = masked.split("\n");
    let continuation = false;
    for (let index = 0; index < keep.length; index += 1) {
      const line = keep[index];
      if (continuation || /^\s*#/.test(line)) {
        blanked[index] = line.replace(/[^\n]/g, " ");
        continuation = /\\\s*$/.test(line);
      } else {
        continuation = false;
      }
    }
    return blanked.join("\n");
  }

  function matchingParen(text, openIndex) {
    let depth = 0;
    for (let i = openIndex; i < text.length; i += 1) {
      if (text[i] === "(") depth += 1;
      else if (text[i] === ")") {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function splitArgs(text) {
    const args = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i <= text.length; i += 1) {
      const ch = i < text.length ? text[i] : ",";
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        args.push({ text: text.slice(start, i), offset: start });
        start = i + 1;
      }
    }
    return args;
  }

  function hasAssignmentInCondition(condition) {
    for (let i = 0; i < condition.length; i += 1) {
      if (condition[i] !== "=") continue;
      const prev = condition[i - 1] || "";
      const next = condition[i + 1] || "";
      if (next === "=") {
        i += 1;
        continue;
      }
      if ("=!<>+-*/%&|^".indexOf(prev) !== -1) continue;
      if (prev === "-" && condition[i - 2] === "-") continue;
      if (next === ">") continue;
      return true;
    }
    return false;
  }

  function analyzeJava(collector, codeText, noComments, starts, lineAt, columnAt) {
    const add = collector.add;
    const basename = utils.getBasename(collector.path).replace(/\.java$/i, "");

    /* Public top-level type must match the file name. */
    const publicTypeRe = /\bpublic\s+(?:(?:abstract|final|sealed|non-sealed|strictfp)\s+)*(class|interface|enum|record|@interface)\s+([A-Za-z_$][\w$]*)/g;
    let publicMatch;
    let reportedMismatch = false;
    while ((publicMatch = publicTypeRe.exec(codeText))) {
      const name = publicMatch[2];
      if (name !== basename && !reportedMismatch) {
        reportedMismatch = true;
        add({
          line: lineAt(publicMatch.index),
          column: columnAt(publicMatch.index),
          severity: "error",
          category: "syntax",
          rule: "java-public-type-filename",
          title: `Public type "${name}" does not match file name "${basename}.java"`,
          message: `Java requires a public top-level type to have the same name as its file. Here the type is "${name}" but the file is "${basename}.java".`,
          suggestion: `Rename the type to "${basename}" or rename the file to "${name}.java".`,
          confidence: "high",
        });
      }
    }

    /* Unused imports. */
    const importLines = new Set();
    const imports = [];
    const lineStrings = codeText.split("\n");
    lineStrings.forEach((line, index) => {
      const match = /^\s*import\s+(static\s+)?([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$*][\w$]*)*)\s*;/.exec(line);
      if (!match) return;
      importLines.add(index + 1);
      const isStatic = Boolean(match[1]);
      const full = match[2].replace(/\s+/g, "");
      if (full.endsWith(".*")) return;
      const binding = full.split(".").pop();
      if (!binding || binding === "*") return;
      imports.push({ name: binding, line: index + 1, isStatic });
    });

    const seenImports = new Set();
    imports.forEach((item) => {
      if (seenImports.has(item.name)) return;
      seenImports.add(item.name);
      const re = new RegExp(`(?<![\\w$])${item.name.replace(/\$/g, "\\$")}(?![\\w$])`);
      let used = false;
      for (let index = 0; index < lineStrings.length; index += 1) {
        if (importLines.has(index + 1)) continue;
        if (re.test(lineStrings[index])) {
          used = true;
          break;
        }
      }
      if (!used) {
        add({
          line: item.line,
          severity: "warning",
          category: "maintainability",
          rule: "java-unused-import",
          title: `Unused import '${item.name}'`,
          message: `The import of '${item.name}' is never referenced in this file.`,
          suggestion: `Remove the unused import for '${item.name}'.`,
          confidence: "medium",
        });
      }
    });

    /* Empty catch blocks. */
    const catchRe = /\bcatch\s*\([^)]*\)\s*\{\s*\}/g;
    let match;
    while ((match = catchRe.exec(codeText))) {
      add({
        line: lineAt(match.index),
        column: columnAt(match.index),
        severity: "warning",
        category: "error-handling",
        rule: "java-empty-catch",
        title: "Empty catch block silently ignores errors",
        message: "This catch block has no statements, so the exception is swallowed without logging or handling it.",
        suggestion: "Log the exception, handle the failure, or add a comment explaining why ignoring it is safe.",
        confidence: "high",
      });
    }

    void noComments;
  }

  function analyzeCFamily(collector, codeText, noComments, language, starts, lineAt, columnAt) {
    const add = collector.add;

    /* Preprocessor balance (C / C++). */
    const directiveStack = [];
    const directiveLines = noComments.split("\n");
    for (let index = 0; index < directiveLines.length; index += 1) {
      const line = directiveLines[index];
      const ifMatch = /^\s*#\s*(if|ifdef|ifndef)\b/.exec(line);
      if (ifMatch) {
        directiveStack.push({ line: index + 1, kind: ifMatch[1] });
        continue;
      }
      const endMatch = /^\s*#\s*endif\b/.exec(line);
      if (endMatch) {
        if (directiveStack.length === 0) {
          add({
            line: index + 1,
            column: 1,
            severity: "error",
            category: "syntax",
            rule: "c-unmatched-endif",
            title: "Unmatched #endif",
            message: "This #endif has no matching #if, #ifdef or #ifndef before it.",
            suggestion: "Remove the extra #endif or add the missing opening conditional directive.",
            confidence: "high",
          });
        } else {
          directiveStack.pop();
        }
        continue;
      }
      if (/^\s*#\s*(?:else|elif)\b/.test(line) && directiveStack.length === 0) {
        add({
          line: index + 1,
          column: 1,
          severity: "warning",
          category: "syntax",
          rule: "c-dangling-conditional-directive",
          title: "Conditional directive without #if",
          message: "This #else/#elif does not belong to an open #if, #ifdef or #ifndef block.",
          suggestion: "Add the missing opening conditional directive or remove this line.",
          confidence: "medium",
        });
      }
    }
    directiveStack.slice(-5).forEach((entry) => {
      add({
        line: entry.line,
        column: 1,
        severity: "error",
        category: "syntax",
        rule: "c-unclosed-if",
        title: `Unclosed #${entry.kind} directive`,
        message: `This #${entry.kind} block is never closed with #endif.`,
        suggestion: "Add the matching #endif.",
        confidence: "high",
      });
    });

    /* Unsafe C function calls. */
    const callRe = /\b([A-Za-z_]\w*)\s*\(/g;
    let match;
    while ((match = callRe.exec(codeText))) {
      const name = match[1];
      const info = C_UNSAFE_CALLS[name];
      if (!info) continue;
      const before = codeText.slice(Math.max(0, match.index - 2), match.index);
      if (/[.>]/.test(before)) continue;

      const open = codeText.indexOf("(", match.index);
      const close = matchingParen(codeText, open);
      const argsMatched = close !== -1 ? splitArgs(codeText.slice(open + 1, close)) : [];
      const argsOriginal = close !== -1 ? splitArgs(noComments.slice(open + 1, close)) : [];
      const firstOriginal = argsOriginal[0] ? argsOriginal[0].text.trim() : "";

      if (name === "gets") {
        add({
          line: lineAt(match.index),
          column: columnAt(match.index),
          severity: "error",
          category: "security",
          rule: "c-unsafe-gets",
          title: "gets() is unsafe and unbounded",
          message: "gets() reads input without a length limit and can overflow any buffer; it was removed from C11.",
          suggestion: "Use fgets(buffer, sizeof buffer, stdin) and handle the trailing newline.",
          confidence: "high",
        });
        continue;
      }

      if (name === "strcpy" || name === "strcat" || name === "sprintf" || name === "vsprintf") {
        const literalSafe = false;
        add({
          line: lineAt(match.index),
          column: columnAt(match.index),
          severity: info.severity,
          category: "security",
          rule: `c-unsafe-${name}`,
          title: `${name}() can overflow a buffer`,
          message: `${info.label}. Prefer a bounded alternative or check the size first.`,
          suggestion: name === "strcpy"
            ? "Use snprintf(dst, sizeof dst, \"%s\", src) or strncpy with explicit termination."
            : name === "strcat"
            ? "Use strncat with the remaining buffer size or append with snprintf."
            : "Use snprintf with the destination buffer size.",
          confidence: "medium",
        });
        void literalSafe;
        continue;
      }

      if (name === "system") {
        add({
          line: lineAt(match.index),
          column: columnAt(match.index),
          severity: "warning",
          category: "security",
          rule: "c-system-call",
          title: "system() executes a shell command",
          message: "system() invokes the system shell, which is risky with untrusted input and hard to port.",
          suggestion: "Use a platform API or exec-family call with fixed arguments and validate any input.",
          confidence: "medium",
        });
        continue;
      }

      /* scanf family */
      const firstLiteral = /^"(?:[^"\\]|\\.)*"/.test(firstOriginal);
      if (firstLiteral) {
        const unbounded = /%(?!\d+)(?:h|hh|l|ll|j|z|t|L)?(?:s|\[[^\]]*\])/.exec(firstOriginal);
        if (unbounded) {
          add({
            line: lineAt(match.index),
            column: columnAt(match.index),
            severity: "warning",
            category: "security",
            rule: "c-unbounded-scanf",
            title: `${name}() reads an unbounded string`,
            message: `${name}() uses "${unbounded[0]}" without a field width, so long input can overflow the destination buffer.`,
            suggestion: `Add a width limit such as "${unbounded[0].replace(/^%/, "%63")}", or use fgets and parse the value.`,
            confidence: "high",
          });
        }
      } else if (name !== "scanf" || firstOriginal) {
        add({
          line: lineAt(match.index),
          column: columnAt(match.index),
          severity: "warning",
          category: "security",
          rule: "c-format-string",
          title: `${name}() format argument is not a string literal`,
          message: `${name}() is called with a non-literal format string, which can allow format-string attacks if the string contains user input.`,
          suggestion: `Use a fixed format such as "${name}(\"%s\", value)".`,
          confidence: "medium",
        });
      }
      void argsMatched;
      void language;
      void starts;
    }
  }

  function analyze(collector) {
    const language = collector.language;
    const text = collector.text;
    const add = collector.add;
    const starts = utils.buildLineIndex(text);
    const lineAt = (offset) => utils.lineAtOffset(starts, offset);
    const columnAt = (offset) => utils.columnAtOffset(starts, offset);

    const maskedResult = maskCFamily(text, language, add);
    const noComments = maskedResult.noComments;
    const codeText = language === "java" ? maskedResult.masked : blankPreprocessorLines(maskedResult.masked);

    /* ---- Delimiter balance ---- */
    const stack = [];
    const pairs = { ")": "(", "]": "[", "}": "{" };
    for (let i = 0; i < codeText.length; i += 1) {
      const ch = codeText[i];
      if (ch === "(" || ch === "[" || ch === "{") {
        stack.push({ ch, offset: i });
      } else if (ch === ")" || ch === "]" || ch === "}") {
        if (stack.length === 0) {
          add({
            line: lineAt(i),
            column: columnAt(i),
            severity: "error",
            category: "syntax",
            rule: "c-unmatched-bracket",
            title: "Unmatched closing bracket",
            message: `Closing '${ch}' has no matching opening bracket.`,
            suggestion: "Remove the extra bracket or add the missing opening bracket.",
            confidence: "high",
          });
        } else if (stack[stack.length - 1].ch !== pairs[ch]) {
          const top = stack[stack.length - 1];
          add({
            line: lineAt(i),
            column: columnAt(i),
            severity: "error",
            category: "syntax",
            rule: "c-mismatched-bracket",
            title: "Mismatched bracket",
            message: `Closing '${ch}' does not match '${top.ch}' opened on line ${lineAt(top.offset)}.`,
            suggestion: "Check that every opening bracket has the matching closing bracket.",
            confidence: "high",
          });
          stack.pop();
        } else {
          stack.pop();
        }
      }
    }
    stack.slice(-5).forEach((entry) => {
      add({
        line: lineAt(entry.offset),
        column: columnAt(entry.offset),
        severity: "error",
        category: "syntax",
        rule: "c-unclosed-bracket",
        title: "Unclosed bracket",
        message: `Opening '${entry.ch}' is never closed.`,
        suggestion: "Add the matching closing bracket.",
        confidence: "high",
      });
    });

    /* ---- Assignment inside if/while conditions ---- */
    const conditionRe = /\b(if|while)\s*\(/g;
    let match;
    while ((match = conditionRe.exec(codeText))) {
      const open = match.index + match[0].lastIndexOf("(");
      const close = matchingParen(codeText, open);
      if (close === -1) continue;
      const condition = codeText.slice(open + 1, close);
      if (!hasAssignmentInCondition(condition)) continue;
      add({
        line: lineAt(match.index),
        column: columnAt(match.index),
        severity: "warning",
        category: "correctness",
        rule: "c-assignment-in-condition",
        title: "Assignment used inside condition",
        message: `A single '=' assigns a value inside this ${match[1]} condition instead of comparing it.`,
        suggestion: "Use '==' for comparison, or move the assignment before the condition with extra parentheses to show intent.",
        confidence: "medium",
      });
    }

    if (language === "java") {
      analyzeJava(collector, codeText, noComments, starts, lineAt, columnAt);
    } else {
      analyzeCFamily(collector, codeText, noComments, language, starts, lineAt, columnAt);
    }

    return collector.findings;
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.java = analyze;
  window.RepoStaticAnalyzers.c = analyze;
  window.RepoStaticAnalyzers.cpp = analyze;
})();
