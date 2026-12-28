"use strict";

/*
  OpenSource Buddy — Repository Analyzer: Python static checks
  ------------------------------------------------------------
  Pure, browser-side checks for a single Python file. Nothing is executed.
  The checks combine a small lexer (comments, strings, brackets) with
  conservative line/indentation rules. Results are findings created through
  RepoCodeUtils.createFindingCollector().
*/

(function () {
  const utils = window.RepoCodeUtils;

  const KEYWORDS = new Set([
    "False", "None", "True", "and", "as", "assert", "async", "await", "break",
    "class", "continue", "def", "del", "elif", "else", "except", "finally",
    "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
    "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
    "match", "case",
  ]);

  const BUILTINS = new Set([
    "abs", "aiter", "all", "anext", "any", "ascii", "bin", "bool", "breakpoint",
    "bytearray", "bytes", "callable", "chr", "classmethod", "compile", "complex",
    "delattr", "dict", "dir", "divmod", "enumerate", "eval", "exec", "filter",
    "float", "format", "frozenset", "getattr", "globals", "hasattr", "hash",
    "help", "hex", "id", "input", "int", "isinstance", "issubclass", "iter",
    "len", "list", "locals", "map", "max", "memoryview", "min", "next",
    "object", "oct", "open", "ord", "pow", "print", "property", "range", "repr",
    "reversed", "round", "set", "setattr", "slice", "sorted", "staticmethod",
    "str", "sum", "super", "tuple", "type", "vars", "zip", "__import__",
    "BaseException", "Exception", "ArithmeticError", "AssertionError",
    "AttributeError", "BlockingIOError", "BrokenPipeError", "BufferError",
    "BytesWarning", "ChildProcessError", "ConnectionAbortedError",
    "ConnectionError", "ConnectionRefusedError", "ConnectionResetError",
    "DeprecationWarning", "EOFError", "EnvironmentError", "FileExistsError",
    "FileNotFoundError", "FloatingPointError", "FutureWarning", "GeneratorExit",
    "IOError", "ImportError", "ImportWarning", "IndentationError", "IndexError",
    "InterruptedError", "IsADirectoryError", "KeyError", "KeyboardInterrupt",
    "LookupError", "MemoryError", "ModuleNotFoundError", "NameError",
    "NotADirectoryError", "NotImplementedError", "OSError", "OverflowError",
    "PendingDeprecationWarning", "PermissionError", "ProcessLookupError",
    "RecursionError", "ReferenceError", "ResourceWarning", "RuntimeError",
    "RuntimeWarning", "StandardError", "StopAsyncIteration", "StopIteration",
    "SyntaxError", "SyntaxWarning", "SystemError", "SystemExit", "TabError",
    "TimeoutError", "TypeError", "UnboundLocalError", "UnicodeDecodeError",
    "UnicodeEncodeError", "UnicodeError", "UnicodeTranslateError",
    "UnicodeWarning", "UserWarning", "ValueError", "Warning",
    "ZeroDivisionError", "NotImplemented", "Ellipsis", "__name__", "__file__",
    "__doc__", "__package__", "__spec__", "__loader__", "__builtins__",
    "__debug__", "self", "cls", "__class__", "__annotations__", "__qualname__",
  ]);

  const COMPOUND_RE = /^(?:(?:async\s+)?(?:def|for|with)|class|if|elif|else|while|try|except(?:\*)?|finally|match|case)\b/;

  function indentWidth(raw) {
    let width = 0;
    for (let i = 0; i < raw.length; i += 1) {
      if (raw[i] === "\t") {
        width += 8 - (width % 8);
      } else {
        width += 1;
      }
    }
    return width;
  }

  /* Mask strings and comments with spaces, keeping line breaks and positions. */
  function maskPython(text, add) {
    const chars = text.split("");
    const masked = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const stack = [];
    let i = 0;
    let line = 1;
    let col = 1;
    let mode = "normal";
    let quote = "";
    let stringLine = 1;
    let stringCol = 1;

    function step(count) {
      for (let n = 0; n < (count || 1) && i < chars.length; n += 1) {
        if (chars[i] === "\n") {
          line += 1;
          col = 1;
        } else {
          col += 1;
        }
        i += 1;
      }
    }

    while (i < chars.length) {
      const ch = chars[i];

      if (mode === "single") {
        if (ch === "\\") {
          step(2);
          continue;
        }
        if (ch === quote) {
          mode = "normal";
          step(1);
          continue;
        }
        if (ch === "\n") {
          add({
            line: stringLine,
            column: stringCol,
            severity: "error",
            category: "syntax",
            rule: "py-unterminated-string",
            title: "Unterminated string literal",
            message: "A single-quoted or double-quoted string is not closed before the end of the line.",
            suggestion: "Close the string quote or use triple quotes for multi-line text.",
            confidence: "high",
          });
          mode = "normal";
          step(1);
          continue;
        }
        step(1);
        continue;
      }

      if (mode === "triple") {
        if (ch === "\\") {
          step(2);
          continue;
        }
        if (ch === quote && chars[i + 1] === quote && chars[i + 2] === quote) {
          mode = "normal";
          step(3);
          continue;
        }
        step(1);
        continue;
      }

      if (ch === "#") {
        while (i < chars.length && chars[i] !== "\n") {
          step(1);
        }
        continue;
      }

      if (ch === "'" || ch === '"') {
        if (chars[i + 1] === ch && chars[i + 2] === ch) {
          mode = "triple";
          quote = ch;
          stringLine = line;
          stringCol = col;
          step(3);
          continue;
        }
        mode = "single";
        quote = ch;
        stringLine = line;
        stringCol = col;
        step(1);
        continue;
      }

      if (ch === "(" || ch === "[" || ch === "{") {
        stack.push({ ch, line, col });
        masked[i] = ch;
        step(1);
        continue;
      }

      if (ch === ")" || ch === "]" || ch === "}") {
        const pairs = { ")": "(", "]": "[", "}": "{" };
        if (stack.length === 0) {
          add({
            line,
            column: col,
            severity: "error",
            category: "syntax",
            rule: "py-unmatched-bracket",
            title: "Unmatched closing bracket",
            message: `Closing '${ch}' has no matching opening bracket.`,
            suggestion: "Remove the extra bracket or add the missing opening bracket.",
            confidence: "high",
          });
        } else if (stack[stack.length - 1].ch !== pairs[ch]) {
          const top = stack[stack.length - 1];
          add({
            line,
            column: col,
            severity: "error",
            category: "syntax",
            rule: "py-mismatched-bracket",
            title: "Mismatched bracket",
            message: `Closing '${ch}' does not match '${top.ch}' opened on line ${top.line}.`,
            suggestion: "Check that every opening bracket has the correct closing bracket.",
            confidence: "high",
          });
          stack.pop();
        } else {
          stack.pop();
          masked[i] = ch;
        }
        step(1);
        continue;
      }

      masked[i] = ch;
      step(1);
    }

    if (mode === "single") {
      add({
        line: stringLine,
        column: stringCol,
        severity: "error",
        category: "syntax",
        rule: "py-unterminated-string",
        title: "Unterminated string literal",
        message: "The string literal reaches the end of the file without a closing quote.",
        suggestion: "Close the string quote.",
        confidence: "high",
      });
    } else if (mode === "triple") {
      add({
        line: stringLine,
        column: stringCol,
        severity: "error",
        category: "syntax",
        rule: "py-unterminated-string",
        title: "Unterminated triple-quoted string",
        message: "The triple-quoted string reaches the end of the file without a closing delimiter.",
        suggestion: "Close the triple quotes used by this string or docstring.",
        confidence: "high",
      });
    }

    stack.slice(-5).forEach((entry) => {
      add({
        line: entry.line,
        column: entry.col,
        severity: "error",
        category: "syntax",
        rule: "py-unclosed-bracket",
        title: "Unclosed bracket",
        message: `Opening '${entry.ch}' is never closed.`,
        suggestion: "Add the matching closing bracket.",
        confidence: "high",
      });
    });

    return masked.join("");
  }

  function topLevelColon(code) {
    let depth = 0;
    for (let i = 0; i < code.length; i += 1) {
      const ch = code[i];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      else if (ch === ":" && depth === 0) return i;
    }
    return -1;
  }

  function hasTopLevelAssignment(code) {
    let depth = 0;
    for (let i = 0; i < code.length; i += 1) {
      const ch = code[i];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      else if (ch === "=" && depth === 0 && code[i + 1] !== "=") {
        const prev = code[i - 1] || "";
        if ("=!<>:+-*/%&|^@".indexOf(prev) === -1) return true;
      }
    }
    return false;
  }

  function parseParamNames(list) {
    const names = [];
    const cleaned = list.replace(/^\s*\*+/, "");
    let depth = 0;
    let piece = "";

    function addPiece(value) {
      let text = value.trim();
      if (!text) return;
      if (text[0] === "*") text = text.replace(/^\*+/, "");
      const colon = text.indexOf(":");
      if (colon !== -1) text = text.slice(0, colon);
      const eq = text.indexOf("=");
      if (eq !== -1) text = text.slice(0, eq);
      const match = /^([A-Za-z_]\w*)/.exec(text.trim());
      if (match && !KEYWORDS.has(match[1])) names.push(match[1]);
    }

    for (let i = 0; i < list.length; i += 1) {
      const ch = list[i];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        addPiece(piece);
        piece = "";
      } else {
        piece += ch;
      }
    }
    addPiece(piece);
    return names;
  }

  function matchingParen(code, openIndex) {
    let depth = 0;
    for (let i = openIndex; i < code.length; i += 1) {
      if (code[i] === "(") depth += 1;
      else if (code[i] === ")") {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function identifiersIn(value) {
    const list = [];
    const re = /[A-Za-z_]\w*/g;
    let match;
    while ((match = re.exec(value))) {
      if (!KEYWORDS.has(match[0])) list.push(match[0]);
    }
    return list;
  }

  function addTargetNames(target, addName) {
    let text = target.trim();
    if (!text) return;
    if (text.indexOf("(") === 0 && text.lastIndexOf(")") === text.length - 1) {
      text = text.slice(1, -1);
    }

    let depth = 0;
    let part = "";
    const parts = [];
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        parts.push(part);
        part = "";
      } else {
        part += ch;
      }
    }
    parts.push(part);

    parts.forEach((raw) => {
      let item = raw.trim().replace(/^\*+/, "");
      if (!item) return;
      const annotation = /^([A-Za-z_]\w*)\s*:\s*.+$/.exec(item);
      if (annotation) {
        addName(annotation[1]);
        return;
      }
      if (/^[A-Za-z_]\w*$/.test(item)) {
        if (!KEYWORDS.has(item)) addName(item);
        return;
      }
      if (/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+$/.test(item)) {
        return; // attribute assignment, not a new local name
      }
      if (item.indexOf("[") !== -1 && item.indexOf(",") === -1) {
        return; // subscript assignment
      }
      identifiersIn(item).forEach(addName);
    });
  }

  function addAssignmentTargets(code, addName) {
    let depth = 0;
    let opIndex = -1;
    for (let i = 0; i < code.length; i += 1) {
      const ch = code[i];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      else if (depth === 0) {
        if (ch === "=" && code[i + 1] !== "=") {
          const prev = code[i - 1] || "";
          if ("=!<>:".indexOf(prev) === -1) {
            opIndex = i;
            break;
          }
        } else if ("+-*/%@|&^".indexOf(ch) !== -1 && code[i + 1] === "=" && code[i + 2] !== "=") {
          opIndex = i;
          break;
        }
      }
    }

    if (opIndex <= 0) return;
    let target = code.slice(0, opIndex).trim();
    const firstWord = /^([A-Za-z_]\w*)/.exec(target);
    if (firstWord && /^(if|while|elif|return|assert|raise|yield|await|del|lambda)$/.test(firstWord[1])) {
      return;
    }
    if (target.indexOf(":=") !== -1) return;
    if (/\w\s*\(/.test(target) && target[0] !== "(") return; // call keyword argument, not assignment
    addTargetNames(target, addName);
  }

  function findLineForName(maskedLines, name, startLine, endLine) {
    const re = new RegExp(`\\b${name.replace(/[$]/g, "\\$")}\\b`);
    for (let line = startLine; line <= endLine && line <= maskedLines.length; line += 1) {
      if (re.test(maskedLines[line - 1] || "")) return line;
    }
    return startLine;
  }

  function analyze(collector) {
    const text = collector.text;
    const lines = collector.lines;
    const add = collector.add;

    const maskedText = maskPython(text, add);
    const maskedLines = maskedText.split("\n");
    const depthStarts = [];
    let runningDepth = 0;
    maskedLines.forEach((line) => {
      depthStarts.push(runningDepth);
      let delta = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === "(" || ch === "[" || ch === "{") delta += 1;
        else if (ch === ")" || ch === "]" || ch === "}") delta -= 1;
      }
      runningDepth = Math.max(0, runningDepth + delta);
    });

    /* ---- Logical lines, indentation and missing colons ---- */
    const logicalLines = [];
    let current = null;
    let depth = 0;
    let backslash = false;

    for (let i = 0; i < lines.length; i += 1) {
      const maskedLine = maskedLines[i] || "";
      const originalLine = lines[i] || "";
      const continuing = current !== null && (depth > 0 || backslash);

      if (!continuing) {
        if (maskedLine.trim() === "") continue;
        const indentRaw = (/^[ \t]*/.exec(originalLine) || [""])[0];
        current = {
          startLine: i + 1,
          endLine: i + 1,
          indentRaw,
          parts: [maskedLine.trim()],
        };
        depth = 0;
        backslash = false;
      } else {
        current.endLine = i + 1;
        if (maskedLine.trim()) current.parts.push(maskedLine.trim());
      }

      for (let c = 0; c < maskedLine.length; c += 1) {
        const ch = maskedLine[c];
        if (ch === "(" || ch === "[" || ch === "{") depth += 1;
        else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      }
      backslash = /\\\s*$/.test(maskedLine);

      if (depth <= 0 && !backslash) {
        const code = current.parts.join(" ").replace(/\s+/g, " ").trim();
        const keywordMatch = /^([A-Za-z_]\w*)/.exec(code);
        const keyword = keywordMatch ? keywordMatch[1] : "";
        const colon = topLevelColon(code);
        const startsCompound = COMPOUND_RE.test(code);
        current.code = code;
        current.keyword = keyword;
        current.indent = indentWidth(current.indentRaw);
        current.hasColon = colon !== -1;
        current.opensBlock =
          startsCompound && colon !== -1 && /:\s*$/.test(code);
        logicalLines.push(current);
        current = null;
        depth = 0;
      }
    }

    if (current) {
      const code = current.parts.join(" ").replace(/\s+/g, " ").trim();
      current.code = code;
      current.keyword = (/^([A-Za-z_]\w*)/.exec(code) || ["", ""])[1];
      current.indent = indentWidth(current.indentRaw);
      current.hasColon = topLevelColon(code) !== -1;
      current.opensBlock = COMPOUND_RE.test(code) && /:\s*$/.test(code);
      logicalLines.push(current);
    }

    logicalLines.forEach((line) => {
      if (/^[ ]*\t/.test(line.indentRaw) && / /.test(line.indentRaw)) {
        add({
          line: line.startLine,
          severity: "warning",
          category: "syntax",
          rule: "py-mixed-indentation",
          title: "Mixed tabs and spaces in indentation",
          message: "This line mixes tabs and spaces in its leading indentation, which can cause TabError in Python 3.",
          suggestion: "Use spaces (four per level) or tabs consistently throughout the file.",
          confidence: "high",
        });
      }

      if (COMPOUND_RE.test(line.code) && !line.hasColon) {
        const kw = line.keyword;
        add({
          line: line.endLine,
          severity: "error",
          category: "syntax",
          rule: "py-missing-colon",
          title: "Missing colon",
          message: `The '${kw}' statement header does not contain the colon (':') that starts its block.`,
          suggestion: `Add ':' at the end of the '${kw}' header.`,
          confidence: "high",
        });
      }

      if (/^(?:if|elif|while)\b/.test(line.code)) {
        const headerEnd = line.hasColon ? topLevelColon(line.code) : line.code.length;
        const header = line.code.slice(0, headerEnd === -1 ? line.code.length : headerEnd);
        if (hasTopLevelAssignment(header)) {
          add({
            line: line.startLine,
            severity: "warning",
            category: "correctness",
            rule: "py-assignment-in-condition",
            title: "Assignment used in condition",
            message: "A single '=' assigns a value instead of comparing it; this is usually a mistake in an if/while condition.",
            suggestion: "Use '==' to compare, or ':=' if you intentionally want to assign inside the condition.",
            confidence: "high",
          });
        }
      }

      if (/^(?:async\s+)?def\b/.test(line.code) && line.code.indexOf("(") === -1) {
        add({
          line: line.endLine,
          severity: "error",
          category: "syntax",
          rule: "py-def-missing-parens",
          title: "Function definition is missing a parameter list",
          message: "A def statement must be followed by a function name and parentheses.",
          suggestion: "Add '()' after the function name (for example 'def name():').",
          confidence: "high",
        });
      }
    });

    const indentStack = [0];
    let previous = null;
    let mismatchReported = false;

    logicalLines.forEach((line) => {
      if (previous && previous.opensBlock) {
        if (line.indent <= previous.indent) {
          add({
            line: line.startLine,
            severity: "error",
            category: "syntax",
            rule: "py-expected-indented-block",
            title: "Expected an indented block",
            message: `The '${previous.keyword || "statement"}' header on line ${previous.startLine} opens a block, so the next line must be indented more than line ${previous.startLine}.`,
            suggestion: "Indent the block body by four spaces.",
            confidence: "high",
          });
          mismatchReported = true;
        } else {
          indentStack.push(line.indent);
        }
      } else if (line.indent > indentStack[indentStack.length - 1]) {
        add({
          line: line.startLine,
          severity: "error",
          category: "syntax",
          rule: "py-unexpected-indent",
          title: "Unexpected indentation",
          message: "This line is indented more than the previous statement without a block-opening colon.",
          suggestion: "Remove the extra indentation or add a block header ending with ':'.",
          confidence: "high",
        });
        indentStack.push(line.indent);
      } else if (line.indent < indentStack[indentStack.length - 1]) {
        while (indentStack.length > 1 && indentStack[indentStack.length - 1] > line.indent) {
          indentStack.pop();
        }
        if (indentStack[indentStack.length - 1] !== line.indent && !mismatchReported) {
          add({
            line: line.startLine,
            severity: "error",
            category: "syntax",
            rule: "py-unindent-mismatch",
            title: "Unindent does not match any outer indentation level",
            message: "This line dedents to a column that does not match an earlier indentation level.",
            suggestion: "Align this line with an existing block level and use consistent spaces.",
            confidence: "high",
          });
          mismatchReported = true;
        }
      }
      previous = line;
    });

    if (previous && previous.opensBlock) {
      add({
        line: previous.endLine,
        severity: "error",
        category: "syntax",
        rule: "py-expected-indented-block",
        title: "Expected an indented block at end of file",
        message: `The '${previous.keyword || "statement"}' header on line ${previous.startLine} has no indented body.`,
        suggestion: "Add the indented block body or remove the block header.",
        confidence: "high",
      });
    }

    /* ---- Imports and unused imports ---- */
    const importRanges = [];
    const imports = [];
    const importBindings = new Set();
    let starImport = false;
    let futureAnnotations = false;

    logicalLines.forEach((line) => {
      const code = line.code;
      if (/^from\s+__future__\s+import\b/.test(code)) {
        if (/\bannotations\b/.test(code)) futureAnnotations = true;
        importRanges.push({ start: line.startLine, end: line.endLine });
        return;
      }

      if (/^import\s+/.test(code)) {
        const rest = code.replace(/^import\s+/, "");
        rest.split(",").forEach((raw) => {
          const match = /^\s*([A-Za-z_][\w.]*)(?:\s+as\s+([A-Za-z_]\w*))?\s*$/.exec(raw);
          if (!match) return;
          const moduleName = match[1];
          const binding = match[2] || moduleName.split(".")[0];
          imports.push({
            name: binding,
            line: findLineForName(maskedLines, binding, line.startLine, line.endLine),
          });
          importBindings.add(binding);
        });
        importRanges.push({ start: line.startLine, end: line.endLine });
        return;
      }

      if (/^from\s+/.test(code)) {
        const match = /^from\s+([.\w]+)\s+import\s+(.+)$/.exec(code);
        if (!match) {
          if (/^from\s+\S+\s+import\b/.test(code)) {
            importRanges.push({ start: line.startLine, end: line.endLine });
          }
          return;
        }
        let items = match[2].trim().replace(/^\(/, "").replace(/\)$/, "");
        items.split(",").forEach((raw) => {
          const item = raw.trim();
          if (!item) return;
          if (item === "*") {
            starImport = true;
            return;
          }
          const aliasMatch = /^([A-Za-z_]\w*)(?:\s+as\s+([A-Za-z_]\w*))?$/.exec(item);
          if (!aliasMatch) return;
          const binding = aliasMatch[2] || aliasMatch[1];
          imports.push({
            name: binding,
            line: findLineForName(maskedLines, binding, line.startLine, line.endLine),
          });
          importBindings.add(binding);
        });
        importRanges.push({ start: line.startLine, end: line.endLine });
      }
    });

    const basename = utils.getBasename(collector.path);
    const hasAllExport = /__all__/.test(text);
    const seenImports = new Set();

    if (basename !== "__init__.py") {
      imports.forEach((item) => {
        if (seenImports.has(item.name)) return;
        seenImports.add(item.name);
        if (hasAllExport && new RegExp(`['"]${item.name}['"]`).test(text)) return;
        const re = new RegExp(`\\b${item.name}\\b`, "g");
        let used = false;
        for (let line = 1; line <= maskedLines.length; line += 1) {
          if (importRanges.some((range) => line >= range.start && line <= range.end)) continue;
          if (re.test(maskedLines[line - 1] || "")) {
            used = true;
            break;
          }
          re.lastIndex = 0;
        }
        if (!used) {
          add({
            line: item.line,
            severity: "warning",
            category: "maintainability",
            rule: "py-unused-import",
            title: `Unused import '${item.name}'`,
            message: `The imported name '${item.name}' is never used in this file.`,
            suggestion: `Remove the unused import or use '${item.name}' in the code.`,
            confidence: "medium",
          });
        }
      });
    }

    /* ---- Defined names ---- */
    const definedNames = new Set(importBindings);
    function define(name) {
      if (name && !KEYWORDS.has(name)) definedNames.add(name);
    }

    logicalLines.forEach((line) => {
      const code = line.code;

      const defMatch = /^(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(code);
      if (defMatch) {
        define(defMatch[1]);
        const open = code.indexOf("(");
        if (open !== -1) {
          const close = matchingParen(code, open);
          if (close !== -1) {
            parseParamNames(code.slice(open + 1, close)).forEach(define);
          }
        }
      }

      const classMatch = /^class\s+([A-Za-z_]\w*)/.exec(code);
      if (classMatch) define(classMatch[1]);

      let match;
      const lambdaRe = /\blambda\b([^:]*):/g;
      while ((match = lambdaRe.exec(code))) {
        parseParamNames(match[1]).forEach(define);
      }

      const forRe = /\bfor\s+([^:\n]+?)\s+in\b/g;
      while ((match = forRe.exec(code))) {
        addTargetNames(match[1], define);
      }

      if (/^(?:async\s+)?(?:with|except)\b/.test(code)) {
        const asRe = /\bas\s+([A-Za-z_]\w*)/g;
        while ((match = asRe.exec(code))) define(match[1]);
      }

      const walrusRe = /([A-Za-z_]\w*)\s*:=/g;
      while ((match = walrusRe.exec(code))) define(match[1]);

      if (/^(?:global|nonlocal)\b/.test(code)) {
        identifiersIn(code.replace(/^(?:global|nonlocal)\s+/, "")).forEach(define);
      }

      if (/^case\b/.test(code)) {
        const colon = topLevelColon(code);
        const pattern = code.slice(0, colon === -1 ? code.length : colon).replace(/^case\s+/, "");
        identifiersIn(pattern).forEach((name) => {
          if (!/^[A-Z_]/.test(name)) define(name);
        });
      }

      addAssignmentTargets(code, define);
    });

    /* ---- Undefined names (conservative, file-wide bindings) ---- */
    if (!starImport) {
      const reportedNames = new Set();
      const isImportLine = (lineNumber) =>
        importRanges.some((range) => lineNumber >= range.start && lineNumber <= range.end);

      for (let lineNumber = 1; lineNumber <= maskedLines.length; lineNumber += 1) {
        if (isImportLine(lineNumber)) continue;
        const maskedLine = maskedLines[lineNumber - 1] || "";
        if (!maskedLine.trim()) continue;
        if (/^\s*case\b/.test(maskedLine)) continue;
        if (/^\s*(?:global|nonlocal)\b/.test(maskedLine)) continue;

        let cursor = 0;
        let lineDepth = depthStarts[lineNumber - 1] || 0;
        const idRe = /[A-Za-z_]\w*/g;
        let match;
        while ((match = idRe.exec(maskedLine))) {
          const name = match[0];
          for (let c = cursor; c < match.index; c += 1) {
            const ch = maskedLine[c];
            if (ch === "(" || ch === "[" || ch === "{") lineDepth += 1;
            else if (ch === ")" || ch === "]" || ch === "}") lineDepth = Math.max(0, lineDepth - 1);
          }
          cursor = match.index;

          if (KEYWORDS.has(name) || BUILTINS.has(name) || definedNames.has(name)) continue;
          if (/^__.*__$/.test(name)) continue;
          if (reportedNames.has(name)) continue;

          let beforeIndex = match.index - 1;
          while (beforeIndex >= 0 && /\s/.test(maskedLine[beforeIndex])) beforeIndex -= 1;
          if (beforeIndex >= 0 && maskedLine[beforeIndex] === ".") continue;

          const beforeText = maskedLine.slice(0, match.index).trimEnd();
          const prevWord = (/([A-Za-z_]\w*)$/.exec(beforeText) || ["", ""])[1];
          if (/^(?:def|class|as|import|from|global|nonlocal|del)$/.test(prevWord)) continue;

          // Numeric literal suffix or identifier after a number is not a name use.
          const prevChar = beforeIndex >= 0 ? maskedLine[beforeIndex] : "";
          if (/[0-9]/.test(prevChar)) continue;

          const after = maskedLine.slice(match.index + name.length);
          if (/^\s*=(?!=)/.test(after) && lineDepth > 0) continue;

          reportedNames.add(name);
          add({
            line: lineNumber,
            column: match.index + 1,
            severity: "warning",
            category: "correctness",
            rule: "py-undefined-name",
            title: `Undefined name '${name}'`,
            message: `'${name}' is used here but is not assigned, imported, or a Python builtin anywhere in this file.`,
            suggestion: `Check the spelling, or define/import '${name}' before using it.`,
            confidence: "medium",
          });
        }
      }
    }

    /* ---- Suspicious indexing and slicing ---- */
    maskedLines.forEach((maskedLine, index) => {
      const lineNumber = index + 1;
      let match;

      const zeroStep = /\[[^\]\n:]*:[^\]\n:]*:\s*0\s*\]/.exec(maskedLine);
      if (zeroStep) {
        add({
          line: lineNumber,
          column: zeroStep.index + 1,
          severity: "error",
          category: "correctness",
          rule: "py-zero-slice-step",
          title: "Slice step cannot be zero",
          message: "A slice with step 0 raises ValueError at runtime.",
          suggestion: "Use a non-zero step such as 1 or -1, or omit the step.",
          confidence: "high",
        });
      }

      const lenIndexRe = /\b([A-Za-z_]\w*)\s*\[\s*len\s*\(\s*\1\s*\)\s*\]/g;
      while ((match = lenIndexRe.exec(maskedLine))) {
        add({
          line: lineNumber,
          column: match.index + 1,
          severity: "warning",
          category: "correctness",
          rule: "py-index-equals-len",
          title: "Index equals the length of the sequence",
          message: `'${match[1]}[len(${match[1]})]' is one past the last valid index and raises IndexError for a non-empty sequence.`,
          suggestion: `Use '${match[1]}[len(${match[1]}) - 1]' or negative indexing when you want the last item.`,
          confidence: "high",
        });
      }

      const literalRe = /([\[\(])([^\[\]\(\)]*)([\]\)])\s*\[\s*(\d+)\s*\]/g;
      while ((match = literalRe.exec(maskedLine))) {
        const inner = match[2];
        if (!inner.trim() || /\b(?:for|if|lambda)\b/.test(inner)) continue;
        const count = inner.split(",").filter((part) => part.trim() !== "").length;
        const index = Number(match[4]);
        if (index >= count) {
          add({
            line: lineNumber,
            column: match.index + 1,
            severity: "warning",
            category: "correctness",
            rule: "py-literal-index-out-of-range",
            title: "Constant index is out of range",
            message: `This literal has ${count} element(s), so index ${index} is out of range.`,
            suggestion: "Use a valid index or check the sequence length first.",
            confidence: "medium",
          });
        }
      }
    });

    /* ---- Basic input validation ---- */
    const tryRanges = [];
    logicalLines.forEach((line, index) => {
      if (line.keyword !== "try" || !line.opensBlock) return;
      let endLine = line.endLine;
      for (let next = index + 1; next < logicalLines.length; next += 1) {
        if (logicalLines[next].indent <= line.indent) break;
        endLine = logicalLines[next].endLine;
      }
      tryRanges.push({ start: line.endLine + 1, end: endLine });
    });

    const inTry = (lineNumber) =>
      tryRanges.some((range) => lineNumber >= range.start && lineNumber <= range.end);

    const argvReported = { value: false };
    maskedLines.forEach((maskedLine, index) => {
      const lineNumber = index + 1;
      let match;

      const convertRe = /\b(int|float)\s*\(\s*input\s*\(/g;
      while ((match = convertRe.exec(maskedLine))) {
        if (inTry(lineNumber)) continue;
        add({
          line: lineNumber,
          column: match.index + 1,
          severity: "warning",
          category: "validation",
          rule: "py-input-validation",
          title: "input() is converted without validation",
          message: `Calling ${match[1]}(input(...)) outside a try block raises ValueError when the user types non-numeric text.`,
          suggestion: "Wrap the conversion in try/except ValueError, or validate the input before converting it.",
          confidence: "medium",
        });
      }

      const evalRe = /\b(eval|exec)\s*\(\s*input\s*\(/g;
      while ((match = evalRe.exec(maskedLine))) {
        add({
          line: lineNumber,
          column: match.index + 1,
          severity: "warning",
          category: "security",
          rule: "py-eval-input",
          title: `${match[1]}() is called on raw input`,
          message: `${match[1]}() runs arbitrary Python code from user input, which is a serious security risk.`,
          suggestion: "Parse the input explicitly (for example with int() or a controlled mapping) instead of evaluating it.",
          confidence: "high",
        });
      }

      const argvRe = /\bsys\.argv\s*\[\s*([1-9]\d*)\s*\]/.exec(maskedLine);
      if (argvRe && !argvReported.value) {
        const guarded = maskedLines
          .slice(0, lineNumber)
          .some((value) => /\blen\s*\(\s*sys\.argv\s*\)/.test(value));
        if (!guarded) {
          argvReported.value = true;
          add({
            line: lineNumber,
            column: argvRe.index + 1,
            severity: "warning",
            category: "validation",
            rule: "py-argv-without-check",
            title: "Command-line argument used without a length check",
            message: `sys.argv[${argvRe[1]}] is accessed without checking len(sys.argv), so a missing argument raises IndexError.`,
            suggestion: `Check that len(sys.argv) > ${argvRe[1]} (or use argparse) before reading the argument.`,
            confidence: "medium",
          });
        }
      }
    });

    return collector.findings;
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.python = analyze;
})();
