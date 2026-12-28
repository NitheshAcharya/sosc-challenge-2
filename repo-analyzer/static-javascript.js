"use strict";

/*
  OpenSource Buddy — Repository Analyzer: JavaScript / TypeScript checks
  ----------------------------------------------------------------------
  Browser-side static checks for a single .js/.ts file. A small lexer masks
  comments, strings, templates and regex literals (keeping offsets), checks
  delimiter balance, then applies conservative declaration/usage rules.
  Repository code is never executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const KEYWORDS = new Set([
    "await", "break", "case", "catch", "class", "const", "continue", "debugger",
    "default", "delete", "do", "else", "enum", "export", "extends", "false",
    "finally", "for", "function", "if", "import", "in", "instanceof", "let",
    "new", "null", "return", "static", "super", "switch", "this", "throw",
    "true", "try", "typeof", "var", "void", "while", "with", "yield", "as",
    "async", "from", "of", "get", "set",
  ]);

  const TS_EXTRA_KEYWORDS = new Set([
    "keyof", "infer", "satisfies", "asserts", "is", "readonly", "abstract",
    "declare", "implements", "interface", "namespace", "module", "enum",
    "public", "private", "protected", "override", "unique", "out", "type",
  ]);

  const GLOBALS = new Set([
    "undefined", "NaN", "Infinity", "globalThis", "window", "self", "document",
    "console", "arguments", "Math", "JSON", "Object", "Array", "String",
    "Number", "Boolean", "Date", "RegExp", "Error", "TypeError", "RangeError",
    "SyntaxError", "ReferenceError", "EvalError", "URIError", "Promise", "Map",
    "Set", "WeakMap", "WeakSet", "WeakRef", "FinalizationRegistry", "Symbol",
    "BigInt", "Proxy", "Reflect", "Intl", "ArrayBuffer", "SharedArrayBuffer",
    "DataView", "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array",
    "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array",
    "BigInt64Array", "BigUint64Array", "parseInt", "parseFloat", "isNaN",
    "isFinite", "encodeURI", "encodeURIComponent", "decodeURI",
    "decodeURIComponent", "escape", "unescape", "eval", "setTimeout",
    "setInterval", "clearTimeout", "clearInterval", "queueMicrotask",
    "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback",
    "cancelIdleCallback", "fetch", "XMLHttpRequest", "Headers", "Request",
    "Response", "FormData", "URL", "URLSearchParams", "AbortController",
    "AbortSignal", "DOMException", "Blob", "File", "FileReader", "Event",
    "CustomEvent", "MouseEvent", "KeyboardEvent", "PointerEvent", "TouchEvent",
    "FocusEvent", "InputEvent", "ErrorEvent", "MessageEvent", "Node", "Element",
    "HTMLElement", "HTMLInputElement", "HTMLButtonElement", "HTMLDivElement",
    "HTMLCanvasElement", "HTMLImageElement", "HTMLAnchorElement",
    "HTMLFormElement", "HTMLSelectElement", "HTMLTextAreaElement", "NodeList",
    "HTMLCollection", "DocumentFragment", "ShadowRoot", "DOMParser",
    "XMLSerializer", "MutationObserver", "IntersectionObserver",
    "ResizeObserver", "PerformanceObserver", "Image", "Audio", "Option",
    "WebSocket", "Worker", "SharedWorker", "EventSource", "Notification",
    "ImageData", "Path2D", "OffscreenCanvas", "createImageBitmap",
    "localStorage", "sessionStorage", "indexedDB", "caches", "navigator",
    "location", "history", "screen", "frames", "parent", "top", "name",
    "getComputedStyle", "matchMedia", "alert", "confirm", "prompt", "open",
    "close", "print", "stop", "focus", "blur", "scroll", "scrollTo", "scrollBy",
    "addEventListener", "removeEventListener", "dispatchEvent", "postMessage",
    "atob", "btoa", "structuredClone", "crypto", "performance", "CSS",
    "CSSStyleSheet", "MediaQueryList", "process", "Buffer", "module", "exports",
    "require", "__dirname", "__filename", "global", "setImmediate",
    "clearImmediate",
  ]);

  const TS_TYPES = new Set([
    "string", "number", "boolean", "any", "unknown", "void", "never", "object",
    "symbol", "bigint", "Record", "Partial", "Required", "Readonly", "Pick",
    "Omit", "Exclude", "Extract", "NonNullable", "ReturnType", "Parameters",
    "ConstructorParameters", "InstanceType", "ThisParameterType",
    "OmitThisParameter", "Awaited", "Uppercase", "Lowercase", "Capitalize",
    "Uncapitalize", "Iterable", "Iterator", "AsyncIterable", "AsyncIterator",
    "Generator", "AsyncGenerator", "ArrayLike", "PropertyKey", "ThisType",
    "TemplateStringsArray", "NoInfer", "Uppercase", "Disposable",
  ]);

  const CONTROL_WORDS = new Set([
    "if", "for", "while", "switch", "catch", "with", "function", "return",
    "typeof", "new", "delete", "void", "in", "of", "instanceof", "else", "do",
    "try", "finally", "throw", "case", "default", "class", "extends", "super",
    "this", "import", "export", "const", "let", "var", "await", "yield",
    "async", "static", "get", "set",
  ]);

  const REGEX_PREFIX_KEYWORDS = new Set([
    "return", "case", "throw", "else", "do", "typeof", "instanceof", "in",
    "of", "yield", "await", "void", "delete", "new",
  ]);

  const REGEX_ALLOWED_CHARS = "([{:;,=!?&|+-*%^~<>";

  function locator(text) {
    const starts = utils.buildLineIndex(text);
    return {
      line(offset) {
        return utils.lineAtOffset(starts, offset);
      },
      column(offset) {
        return utils.columnAtOffset(starts, offset);
      },
    };
  }

  function maskJavaScript(text, add) {
    const chars = text.split("");
    const masked = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const lineIndex = locator(text);
    const bracketStack = [];
    const modeStack = ["code"];
    const templateStack = [];
    let i = 0;

    let prevChar = "";
    let lastWord = "";
    let word = "";

    function flushWord() {
      if (word) {
        lastWord = word;
        word = "";
        prevChar = "";
      }
    }

    function regexAllowed() {
      flushWord();
      if (lastWord && REGEX_PREFIX_KEYWORDS.has(lastWord)) return true;
      if (lastWord) return false;
      if (!prevChar) return true;
      return REGEX_ALLOWED_CHARS.indexOf(prevChar) !== -1;
    }

    function errorAt(offset, spec) {
      add(Object.assign({
        line: lineIndex.line(offset),
        column: lineIndex.column(offset),
      }, spec));
    }

    while (i < text.length) {
      const ch = text[i];
      const mode = modeStack[modeStack.length - 1];

      if (mode === "template") {
        if (ch === "\\") {
          i += Math.min(2, text.length - i);
          continue;
        }
        if (ch === "`") {
          modeStack.pop();
          templateStack.pop();
          prevChar = "v";
          lastWord = "";
          i += 1;
          continue;
        }
        if (ch === "$" && text[i + 1] === "{") {
          bracketStack.push({ ch: "{", offset: i, templateExpr: true });
          modeStack.push("code");
          masked[i] = "$";
          masked[i + 1] = "{";
          prevChar = "{";
          lastWord = "";
          i += 2;
          continue;
        }
        i += 1;
        continue;
      }

      /* code mode */
      if (ch === "\n" || ch === "\r") {
        flushWord();
        i += 1;
        continue;
      }

      if (ch === " " || ch === "\t" || ch === "\f" || ch === "\v") {
        flushWord();
        i += 1;
        continue;
      }

      if (ch === "/" && text[i + 1] === "/") {
        while (i < text.length && text[i] !== "\n") i += 1;
        continue;
      }

      if (ch === "/" && text[i + 1] === "*") {
        const start = i;
        i += 2;
        let closed = false;
        while (i < text.length) {
          if (text[i] === "*" && text[i + 1] === "/") {
            i += 2;
            closed = true;
            break;
          }
          i += 1;
        }
        if (!closed) {
          errorAt(start, {
            severity: "error",
            category: "syntax",
            rule: "js-unterminated-comment",
            title: "Unterminated block comment",
            message: "A /* comment is never closed with */ before the end of the file.",
            suggestion: "Add the missing */ to close the comment.",
            confidence: "high",
          });
        }
        continue;
      }

      if (ch === '"' || ch === "'") {
        const start = i;
        const quote = ch;
        i += 1;
        let closed = false;
        while (i < text.length) {
          if (text[i] === "\\") {
            i += 2;
            continue;
          }
          if (text[i] === quote) {
            i += 1;
            closed = true;
            break;
          }
          if (text[i] === "\n" || text[i] === "\r") break;
          i += 1;
        }
        if (!closed) {
          errorAt(start, {
            severity: "error",
            category: "syntax",
            rule: "js-unterminated-string",
            title: "Unterminated string literal",
            message: "This string literal is not closed before the end of the line.",
            suggestion: "Add the closing quote or use a template literal for multi-line text.",
            confidence: "high",
          });
        }
        prevChar = "v";
        lastWord = "";
        continue;
      }

      if (ch === "`") {
        templateStack.push(i);
        modeStack.push("template");
        i += 1;
        continue;
      }

      if (ch === "/" && regexAllowed()) {
        const start = i;
        i += 1;
        let closed = false;
        let inClass = false;
        while (i < text.length) {
          const c = text[i];
          if (c === "\\") {
            i += 2;
            continue;
          }
          if (c === "\n" || c === "\r") break;
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) {
            i += 1;
            closed = true;
            break;
          }
          i += 1;
        }
        if (!closed) {
          errorAt(start, {
            severity: "error",
            category: "syntax",
            rule: "js-unterminated-regex",
            title: "Unterminated regular expression",
            message: "A regular expression literal is not closed before the end of the line.",
            suggestion: "Close the regular expression with '/' or use the RegExp constructor.",
            confidence: "medium",
          });
        } else {
          while (i < text.length && /[a-z]/i.test(text[i])) i += 1;
        }
        prevChar = "v";
        lastWord = "";
        continue;
      }

      if (/[A-Za-z0-9_$]/.test(ch)) {
        word += ch;
        masked[i] = ch;
        i += 1;
        continue;
      }

      flushWord();

      if (ch === "(" || ch === "[" || ch === "{") {
        bracketStack.push({ ch, offset: i, templateExpr: false });
        masked[i] = ch;
        prevChar = ch;
        lastWord = "";
        i += 1;
        continue;
      }

      if (ch === ")" || ch === "]" || ch === "}") {
        const pairs = { ")": "(", "]": "[", "}": "{" };
        if (bracketStack.length === 0) {
          errorAt(i, {
            severity: "error",
            category: "syntax",
            rule: "js-unmatched-bracket",
            title: "Unmatched closing bracket",
            message: `Closing '${ch}' has no matching opening bracket.`,
            suggestion: "Remove the extra bracket or add the missing opening bracket.",
            confidence: "high",
          });
        } else if (bracketStack[bracketStack.length - 1].ch !== pairs[ch]) {
          const top = bracketStack[bracketStack.length - 1];
          errorAt(i, {
            severity: "error",
            category: "syntax",
            rule: "js-mismatched-bracket",
            title: "Mismatched bracket",
            message: `Closing '${ch}' does not match '${top.ch}' opened on line ${lineIndex.line(top.offset)}.`,
            suggestion: "Check that every opening bracket has the matching closing bracket.",
            confidence: "high",
          });
          bracketStack.pop();
        } else {
          const closed = bracketStack.pop();
          if (closed.templateExpr) {
            if (modeStack[modeStack.length - 1] === "code") modeStack.pop();
            if (modeStack[modeStack.length - 1] === "template") {
              // The next character is handled in template mode.
              prevChar = "v";
              lastWord = "";
              masked[i] = "}";
              i += 1;
              continue;
            }
          }
          masked[i] = ch;
        }
        prevChar = ch;
        lastWord = "";
        i += 1;
        continue;
      }

      if (ch !== " " && ch !== "\t") {
        prevChar = ch;
        lastWord = "";
      }
      masked[i] = ch;
      i += 1;
    }

    templateStack.forEach((offset) => {
      errorAt(offset, {
        severity: "error",
        category: "syntax",
        rule: "js-unterminated-template",
        title: "Unterminated template literal",
        message: "A template literal starts with ` but is never closed before the end of the file.",
        suggestion: "Add the closing backtick.",
        confidence: "high",
      });
    });

    bracketStack.slice(-5).forEach((entry) => {
      if (entry.templateExpr && templateStack.length > 0) return;
      errorAt(entry.offset, {
        severity: "error",
        category: "syntax",
        rule: "js-unclosed-bracket",
        title: "Unclosed bracket",
        message: `Opening '${entry.ch}' is never closed.`,
        suggestion: "Add the matching closing bracket.",
        confidence: "high",
      });
    });

    return masked.join("");
  }

  function findMatching(text, openIndex, openChar, closeChar) {
    let depth = 0;
    for (let i = openIndex; i < text.length; i += 1) {
      if (text[i] === openChar) depth += 1;
      else if (text[i] === closeChar) {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function splitTopLevel(value, separator) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < value.length; i += 1) {
      const ch = value[i];
      if (ch === "(" || ch === "[" || ch === "{" || ch === "<") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}" || ch === ">") depth = Math.max(0, depth - 1);
      if (ch === separator && depth === 0) {
        parts.push({ text: value.slice(start, i), offset: start });
        start = i + 1;
      }
    }
    parts.push({ text: value.slice(start), offset: start });
    return parts;
  }

  function topLevelIndex(value, target) {
    let depth = 0;
    for (let i = 0; i < value.length; i += 1) {
      const ch = value[i];
      if (ch === "(" || ch === "[" || ch === "{" || ch === "<") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}" || ch === ">") depth = Math.max(0, depth - 1);
      else if (ch === target && depth === 0) return i;
    }
    return -1;
  }

  function patternBindings(pattern, baseOffset, output) {
    const text = pattern.trim();
    if (!text) return;
    const leading = pattern.length - pattern.trimStart().length;
    const offset = baseOffset + leading;

    if (text[0] === "{") {
      const close = findMatching(text, 0, "{", "}");
      const inner = close === -1 ? text.slice(1) : text.slice(1, close);
      splitTopLevel(inner, ",").forEach((part) => {
        let item = part.text;
        let itemOffset = offset + 1 + part.offset;
        const lead = item.length - item.trimStart().length;
        item = item.trim();
        itemOffset += lead;
        if (!item || item === "...") return;
        if (item.indexOf("...") === 0) {
          patternBindings(item.slice(3), itemOffset + 3, output);
          return;
        }
        const colon = topLevelIndex(item, ":");
        if (colon !== -1) {
          patternBindings(item.slice(colon + 1), itemOffset + colon + 1, output);
        } else {
          const eq = topLevelIndex(item, "=");
          patternBindings(eq === -1 ? item : item.slice(0, eq), itemOffset, output);
        }
      });
      return;
    }

    if (text[0] === "[") {
      const close = findMatching(text, 0, "[", "]");
      const inner = close === -1 ? text.slice(1) : text.slice(1, close);
      splitTopLevel(inner, ",").forEach((part) => {
        let item = part.text;
        let itemOffset = offset + 1 + part.offset;
        const lead = item.length - item.trimStart().length;
        item = item.trim();
        itemOffset += lead;
        if (!item || item === "...") return;
        if (item.indexOf("...") === 0) {
          patternBindings(item.slice(3), itemOffset + 3, output);
          return;
        }
        const eq = topLevelIndex(item, "=");
        patternBindings(eq === -1 ? item : item.slice(0, eq), itemOffset, output);
      });
      return;
    }

    let candidate = text;
    const eq = topLevelIndex(candidate, "=");
    if (eq !== -1) candidate = candidate.slice(0, eq);
    const colon = topLevelIndex(candidate, ":");
    if (colon !== -1) candidate = candidate.slice(0, colon);
    const match = /^\s*([A-Za-z_$][\w$]*)/.exec(candidate);
    if (match) {
      output.push({ name: match[1], offset: offset + match[0].indexOf(match[1]) });
    }
  }

  function parseBindingAt(text, pos, output) {
    let index = pos;
    while (index < text.length && /\s/.test(text[index])) index += 1;
    if (index >= text.length) return index;
    const ch = text[index];
    if (ch === "{" || ch === "[") {
      const close = findMatching(text, index, ch, ch === "{" ? "}" : "]");
      if (close === -1) return text.length;
      patternBindings(text.slice(index, close + 1), index, output);
      return close + 1;
    }
    const match = /^[A-Za-z_$][\w$]*/.exec(text.slice(index));
    if (match) {
      output.push({ name: match[0], offset: index });
      return index + match[0].length;
    }
    return index;
  }

  function parseParamString(text, baseOffset, output) {
    splitTopLevel(text, ",").forEach((part) => {
      let item = part.text;
      if (!item.trim()) return;
      const offset = baseOffset + part.offset;
      // Remove TypeScript parameter modifiers.
      item = item.replace(/^\s*(?:public|private|protected|readonly|override)\s+/, (m) => " ".repeat(m.length));
      const colon = topLevelIndex(item, ":");
      const eq = topLevelIndex(item, "=");
      const stop = Math.min(
        colon === -1 ? item.length : colon,
        eq === -1 ? item.length : eq
      );
      patternBindings(item.slice(0, stop), offset, output);
    });
  }

  function skipTypeAnnotation(text, pos) {
    let index = pos;
    let depth = 0;
    let angle = 0;
    while (index < text.length) {
      const ch = text[index];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") {
        if (depth === 0) break;
        depth -= 1;
      } else if (ch === "<") angle += 1;
      else if (ch === ">") {
        if (angle === 0) break;
        angle -= 1;
      } else if (depth === 0 && angle === 0 && (ch === "=" || ch === ";" || ch === "," || ch === "\n")) {
        break;
      }
      index += 1;
    }
    return index;
  }

  function skipInitializer(text, pos) {
    let index = pos;
    let depth = 0;
    let lastSignificant = "=";
    while (index < text.length) {
      const ch = text[index];
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") {
        if (depth === 0) break;
        depth -= 1;
      }
      if (depth === 0 && (ch === ";" || ch === ",")) break;
      if (ch === "\n" && depth === 0) {
        if (!/[=+\-*/%&|^?:.,([{]/.test(lastSignificant)) break;
      }
      if (!/\s/.test(ch)) lastSignificant = ch;
      index += 1;
    }
    return index;
  }

  function analyze(collector, options) {
    const opts = options || {};
    const isTs = collector.language === "typescript";
    const text = collector.text;
    const add = collector.add;
    const loc = locator(text);

    const maskedText = maskJavaScript(text, add);
    const maskedLines = maskedText.split("\n");
    const lineStarts = utils.buildLineIndex(text);

    const defined = new Set();
    const allGlobals = new Set(GLOBALS);
    if (isTs) {
      TS_TYPES.forEach((name) => allGlobals.add(name));
      TS_EXTRA_KEYWORDS.forEach((name) => allGlobals.add(name));
    }

    function define(name) {
      if (name && !KEYWORDS.has(name) && !allGlobals.has(name)) defined.add(name);
      else if (name && !KEYWORDS.has(name)) defined.add(name);
    }

    // Import/export clauses and their ranges.
    const clauseRanges = [];
    const importRe = /\bimport\b(?!\s*[.(])/g;
    let match;

    while ((match = importRe.exec(maskedText))) {
      const start = match.index;
      let index = start + 6;
      let depth = 0;
      while (index < maskedText.length) {
        const ch = maskedText[index];
        if (ch === "{" || ch === "(" || ch === "[") depth += 1;
        else if (ch === "}" || ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
        if (depth === 0 && (ch === ";" || ch === "\n")) break;
        index += 1;
      }
      const end = index;
      clauseRanges.push({ start, end });

      let clause = maskedText.slice(start + 6, end);
      clause = clause.replace(/^\s*type\s+/, " ");
      const fromMatch = /\bfrom\b/.exec(clause);
      if (fromMatch) {
        clause = clause.slice(0, fromMatch.index);
      }
      const addBinding = (name) => {
        if (name && !KEYWORDS.has(name)) defined.add(name);
      };

      const nsMatch = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(clause);
      if (nsMatch) addBinding(nsMatch[1]);

      const braceMatch = /\{([\s\S]*?)\}/.exec(clause);
      if (braceMatch) {
        splitTopLevel(braceMatch[1], ",").forEach((part) => {
          let item = part.text.trim();
          if (!item) return;
          item = item.replace(/^type\s+/, "");
          const alias = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)/.exec(item);
          if (alias) addBinding(alias[2]);
          else {
            const simple = /^([A-Za-z_$][\w$]*)/.exec(item);
            if (simple) addBinding(simple[1]);
          }
        });
      }

      const withoutBraces = clause.replace(/\{[\s\S]*?\}/g, " ");
      const defaultMatch = /^\s*([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(withoutBraces);
      if (defaultMatch && !/\*\s+as/.test(withoutBraces.slice(0, defaultMatch.index + defaultMatch[0].length))) {
        addBinding(defaultMatch[1]);
      }

      importRe.lastIndex = Math.max(importRe.lastIndex, end);
    }

    const exportRanges = [];
    const exportRangeRe = /\bexport\s*(?:\{[^}]*\}|\*[^;\n]*)/g;
    while ((match = exportRangeRe.exec(maskedText))) {
      const range = { start: match.index, end: match.index + match[0].length };
      exportRanges.push(range);
      clauseRanges.push(range);
    }

    clauseRanges.sort((a, b) => a.start - b.start);

    function inClause(index) {
      for (let i = 0; i < clauseRanges.length; i += 1) {
        if (index >= clauseRanges[i].start && index < clauseRanges[i].end) return true;
        if (clauseRanges[i].start > index) break;
      }
      return false;
    }

    function inExportRange(index) {
      return exportRanges.some((range) => index >= range.start && index < range.end);
    }

    /* ---- Declarations, parameters and other bindings ---- */
    const records = [];
    const declRe = /\b(var|let|const)\s+/g;

    while ((match = declRe.exec(maskedText))) {
      if (match.index > 0 && maskedText[match.index - 1] === ".") continue;
      const keyword = match[1];
      let pos = match.index + match[0].length;
      let guard = 0;

      while (pos < maskedText.length && guard < 200) {
        guard += 1;
        const bindings = [];
        const next = parseBindingAt(maskedText, pos, bindings);
        if (next <= pos) break;
        pos = next;

        bindings.forEach((binding) => {
          define(binding.name);
          const before = maskedText.slice(Math.max(0, match.index - 24), match.index);
          const exported = /export\s+(?:default\s+)?$/.test(before);
          records.push({
            name: binding.name,
            kind: keyword,
            line: loc.line(binding.offset),
            column: loc.column(binding.offset),
            offset: binding.offset,
            exported,
          });
        });

        while (pos < maskedText.length && /[ \t]/.test(maskedText[pos])) pos += 1;
        if (maskedText[pos] === "!" || maskedText[pos] === "?") {
          if (maskedText[pos] === "?" && maskedText[pos + 1] !== ":") {
            // optional property marker
          }
          pos += 1;
        }
        if (maskedText[pos] === ":") {
          pos = skipTypeAnnotation(maskedText, pos + 1);
        }
        while (pos < maskedText.length && /[ \t]/.test(maskedText[pos])) pos += 1;
        if (/^(?:of|in)\b/.test(maskedText.slice(pos))) break;
        if (maskedText[pos] === "=") {
          pos = skipInitializer(maskedText, pos + 1);
        }
        while (pos < maskedText.length && /[ \t]/.test(maskedText[pos])) pos += 1;
        if (maskedText[pos] === ",") {
          pos += 1;
          continue;
        }
        break;
      }
    }

    const bindingOffsetsByName = new Map();
    records.forEach((record) => {
      if (!bindingOffsetsByName.has(record.name)) bindingOffsetsByName.set(record.name, new Set());
      bindingOffsetsByName.get(record.name).add(record.offset);
    });

    const functionRe = /\bfunction\b\s*\*?\s*([A-Za-z_$][\w$]*)?\s*(?:<[^<>()]*>)?\s*\(/g;
    while ((match = functionRe.exec(maskedText))) {
      if (match[1]) define(match[1]);
      const open = match.index + match[0].lastIndexOf("(");
      const close = findMatching(maskedText, open, "(", ")");
      if (close !== -1) {
        const params = [];
        parseParamString(maskedText.slice(open + 1, close), open + 1, params);
        params.forEach((item) => define(item.name));
      }
    }

    const methodRe = /\b([A-Za-z_$][\w$]*)\s*(?:<[^<>()]*>)?\s*\(([^()]*)\)\s*\{/g;
    while ((match = methodRe.exec(maskedText))) {
      const name = match[1];
      if (CONTROL_WORDS.has(name)) continue;
      define(name);
      const open = match.index + match[0].indexOf("(");
      const params = [];
      parseParamString(match[2], open + 1, params);
      params.forEach((item) => define(item.name));
    }

    const arrowParenRe = /\(([^()]*)\)\s*=>/g;
    while ((match = arrowParenRe.exec(maskedText))) {
      const open = match.index;
      const params = [];
      parseParamString(match[1], open + 1, params);
      params.forEach((item) => define(item.name));
    }

    const arrowSingleRe = /([A-Za-z_$][\w$]*)\s*=>/g;
    while ((match = arrowSingleRe.exec(maskedText))) {
      const before = maskedText.slice(Math.max(0, match.index - 1), match.index);
      if (before && /[.\w$]/.test(before)) continue;
      define(match[1]);
    }

    const catchRe = /\bcatch\s*\(([^()]*)\)/g;
    while ((match = catchRe.exec(maskedText))) {
      const params = [];
      parseParamString(match[1], match.index + match[0].indexOf("(") + 1, params);
      params.forEach((item) => define(item.name));
    }

    const classRe = /\bclass\s+([A-Za-z_$][\w$]*)/g;
    while ((match = classRe.exec(maskedText))) define(match[1]);

    const tsDeclRe = /\b(?:interface|type|enum|namespace|module)\s+([A-Za-z_$][\w$]*)/g;
    while ((match = tsDeclRe.exec(maskedText))) define(match[1]);

    if (isTs) {
      const genericRe = /\b(?:function|class|interface|type)\s+[A-Za-z_$][\w$]*\s*<([^<>]*)>/g;
      while ((match = genericRe.exec(maskedText))) {
        splitTopLevel(match[1], ",").forEach((part) => {
          const id = /^\s*([A-Za-z_$][\w$]*)/.exec(part.text);
          if (id) define(id[1]);
        });
      }

      const enumRe = /\benum\s+[A-Za-z_$][\w$]*\s*\{([^}]*)\}/g;
      while ((match = enumRe.exec(maskedText))) {
        splitTopLevel(match[1], ",").forEach((part) => {
          const id = /^\s*([A-Za-z_$][\w$]*)/.exec(part.text);
          if (id) define(id[1]);
        });
      }

      const signatureRe = /\b([A-Za-z_$][\w$]*)\s*\??\s*\([^()]*\)\s*:\s*[^;{]+(?=[;}\n])/g;
      while ((match = signatureRe.exec(maskedText))) {
        if (!CONTROL_WORDS.has(match[1])) define(match[1]);
      }
    }

    const fieldRe = /^[ \t]+(?:static\s+)?(?:public\s+|private\s+|protected\s+|readonly\s+|declare\s+|abstract\s+)*([A-Za-z_$][\w$]*)\s*(?:=|;|:)(?![=:])/gm;
    while ((match = fieldRe.exec(maskedText))) {
      if (!CONTROL_WORDS.has(match[1])) define(match[1]);
    }

    /* ---- Syntax heuristics ---- */
    maskedLines.forEach((line, index) => {
      const lineNumber = index + 1;
      const constMissing = /\bconst\s+(?:[A-Za-z_$][\w$]*|\{[^}]*\}|\[[^\]]*\])\s*(?:;|$)/.exec(line);
      if (constMissing) {
        add({
          line: lineNumber,
          column: constMissing.index + 1,
          severity: "error",
          category: "syntax",
          rule: "js-const-missing-initializer",
          title: "Missing initializer in const declaration",
          message: "A const declaration must be initialized with a value.",
          suggestion: "Add '= value' after the name, or use let if the value changes later.",
          confidence: "high",
        });
      }

      const anonFn = /^\s*(?:async\s+)?function\s*(?:<[^<>]*>)?\s*\(/.exec(line);
      if (anonFn) {
        add({
          line: lineNumber,
          column: anonFn.index + anonFn[0].indexOf("function") + 1,
          severity: "error",
          category: "syntax",
          rule: "js-anonymous-function-declaration",
          title: "Function declaration is missing a name",
          message: "A function declaration at the start of a statement must have a name.",
          suggestion: "Give the function a name, or assign the anonymous function expression to a variable.",
          confidence: "high",
        });
      }

      const condRe = /\b(?:if|while)\s*\(([^)]*)\)/g;
      let condMatch;
      while ((condMatch = condRe.exec(line))) {
        const condition = condMatch[1];
        if (/(?:^|[^=!<>])=(?![=>])/.test(condition)) {
          add({
            line: lineNumber,
            column: condMatch.index + 1,
            severity: "warning",
            category: "correctness",
            rule: "js-assignment-in-condition",
            title: "Assignment used in condition",
            message: "A single '=' assigns a value inside the condition instead of comparing it.",
            suggestion: "Use '===' for comparison unless assigning inside the condition is intentional.",
            confidence: "medium",
          });
        }
      }
    });

    /* ---- Unused variables ---- */
    const unusedChecked = new Set();
    records.forEach((record) => {
      if (record.exported) return;
      if (/^_/.test(record.name)) return;
      if (unusedChecked.has(record.name)) return;
      unusedChecked.add(record.name);

      const re = new RegExp(`(?<![\\w$])${record.name.replace(/\$/g, "\\$")}(?![\\w$])`, "g");
      let used = false;
      let token;
      const own = bindingOffsetsByName.get(record.name) || new Set();

      while ((token = re.exec(maskedText))) {
        if (own.has(token.index)) continue;
        if (inClause(token.index)) {
          if (inExportRange(token.index)) {
            used = true;
            break;
          }
          continue;
        }
        let before = token.index - 1;
        while (before >= 0 && /\s/.test(maskedText[before])) before -= 1;
        if (before >= 0 && (maskedText[before] === "." || maskedText[before] === "#")) continue;
        let after = token.index + record.name.length;
        while (after < maskedText.length && /\s/.test(maskedText[after])) after += 1;
        if (maskedText[after] === ":" && maskedText[after + 1] !== ":") continue;
        used = true;
        break;
      }

      if (!used) {
        add({
          line: record.line,
          column: record.column,
          severity: "warning",
          category: "maintainability",
          rule: "js-unused-variable",
          title: `Unused variable '${record.name}'`,
          message: `'${record.name}' is declared with ${record.kind} but never read in this file.`,
          suggestion: `Remove the unused ${record.kind} declaration or use '${record.name}'.`,
          confidence: "medium",
        });
      }
    });

    /* ---- Undefined variables ---- */
    const reportedUndefined = new Set();
    const idRe = /[A-Za-z_$][\w$]*/g;

    while ((match = idRe.exec(maskedText))) {
      const name = match[0];
      if (KEYWORDS.has(name) || allGlobals.has(name) || defined.has(name)) continue;
      if (isTs && (TS_EXTRA_KEYWORDS.has(name) || TS_TYPES.has(name))) continue;
      if (inClause(match.index)) continue;
      if (reportedUndefined.has(name)) continue;

      let before = match.index - 1;
      while (before >= 0 && /\s/.test(maskedText[before])) before -= 1;
      if (before >= 0 && (maskedText[before] === "." || maskedText[before] === "#")) continue;

      const beforeSlice = maskedText.slice(Math.max(0, match.index - 40), match.index);
      const prevWord = (/([A-Za-z_$][\w$]*)\s*$/.exec(beforeSlice) || ["", ""])[1];
      if (prevWord === "typeof") continue;
      if (prevWord === "break" || prevWord === "continue") continue;
      if (/^(?:function|class|var|let|const|import|export)$/.test(prevWord)) continue;

      let after = match.index + name.length;
      while (after < maskedText.length && /\s/.test(maskedText[after])) after += 1;
      if (maskedText[after] === ":" && maskedText[after + 1] !== ":") continue;
      if (maskedText[after] === "?" && (maskedText[after + 1] === ":" || /^\s*\(/.test(maskedText.slice(after + 1)))) continue;

      reportedUndefined.add(name);
      add({
        line: loc.line(match.index),
        column: loc.column(match.index),
        severity: "warning",
        category: "correctness",
        rule: isTs ? "ts-undefined-name" : "js-undefined-variable",
        title: `Undefined variable '${name}'`,
        message: `'${name}' is used here but is not declared or a known browser/Node global. This can cause a ReferenceError at runtime.`,
        suggestion: `Declare or import '${name}', or fix the spelling.`,
        confidence: "medium",
      });
    }

    /* ---- Error-handling checks ---- */
    const tryRanges = [];
    const tryRe = /\btry\s*\{/g;
    while ((match = tryRe.exec(maskedText))) {
      const open = match.index + match[0].lastIndexOf("{");
      const close = findMatching(maskedText, open, "{", "}");
      if (close !== -1) tryRanges.push({ start: open + 1, end: close });
    }

    function inTry(offset) {
      return tryRanges.some((range) => offset >= range.start && offset <= range.end);
    }

    function addCallFinding(offset, spec) {
      add(Object.assign({
        line: loc.line(offset),
        column: loc.column(offset),
      }, spec));
    }

    const jsonRe = /\bJSON\.parse\s*\(/g;
    while ((match = jsonRe.exec(maskedText))) {
      if (inTry(match.index)) continue;
      addCallFinding(match.index, {
        severity: "warning",
        category: "error-handling",
        rule: "js-unhandled-json-parse",
        title: "JSON.parse() is not inside error handling",
        message: "JSON.parse() throws SyntaxError on invalid JSON, and this call is not inside a try block.",
        suggestion: "Wrap the call in try/catch or validate the JSON string before parsing it.",
        confidence: "medium",
      });
    }

    const syncCallRe = /\b(readFileSync|writeFileSync|readdirSync|unlinkSync|statSync|execSync)\s*\(/g;
    while ((match = syncCallRe.exec(maskedText))) {
      if (inTry(match.index)) continue;
      addCallFinding(match.index, {
        severity: "warning",
        category: "error-handling",
        rule: "js-unhandled-sync-call",
        title: `${match[1]}() is not inside error handling`,
        message: `${match[1]}() throws when the filesystem or process operation fails, and this call is not inside a try block.`,
        suggestion: "Wrap the call in try/catch, or use the asynchronous version with .catch().",
        confidence: "medium",
      });
    }

    const thenRe = /\.then\s*\(/g;
    while ((match = thenRe.exec(maskedText))) {
      if (inTry(match.index)) continue;
      let index = match.index + 1;
      let depth = 0;
      while (index < maskedText.length) {
        const ch = maskedText[index];
        if (ch === "(" || ch === "[" || ch === "{") depth += 1;
        else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
        if (depth === 0 && ch === ";") break;
        if (depth === 0 && ch === "\n") {
          let next = index + 1;
          while (next < maskedText.length && /\s/.test(maskedText[next])) next += 1;
          if (maskedText[next] !== ".") break;
        }
        index += 1;
      }
      const chain = maskedText.slice(match.index, index);
      if (!/\.catch\s*\(/.test(chain)) {
        addCallFinding(match.index, {
          severity: "warning",
          category: "error-handling",
          rule: "js-then-without-catch",
          title: "Promise .then() chain has no .catch() handler",
          message: "A rejected promise in this .then() chain has no .catch() handler, which can lead to an unhandled promise rejection.",
          suggestion: "Add .catch(error => ...) to the chain, or use async/await inside try/catch.",
          confidence: "low",
        });
      }
    }

    /* ---- Suspicious API calls ---- */
    const evalRe = /(?<![.\w$])eval\s*\(/g;
    while ((match = evalRe.exec(maskedText))) {
      addCallFinding(match.index, {
        severity: "warning",
        category: "security",
        rule: "js-eval-call",
        title: "eval() executes arbitrary code",
        message: "eval() runs the supplied string as JavaScript, which is dangerous with untrusted input.",
        suggestion: "Avoid eval(); use JSON.parse() for data or explicit functions for behaviour.",
        confidence: "high",
      });
    }

    const newFunctionRe = /\bnew\s+Function\s*\(/g;
    while ((match = newFunctionRe.exec(maskedText))) {
      addCallFinding(match.index, {
        severity: "warning",
        category: "security",
        rule: "js-new-function",
        title: "new Function() builds code from a string",
        message: "new Function() evaluates string code, similar to eval(), and can enable code injection.",
        suggestion: "Use a normal function or JSON.parse() instead of generating code from strings.",
        confidence: "high",
      });
    }

    const htmlSinkRe = /\.(innerHTML|outerHTML)\s*=(?!=)/g;
    while ((match = htmlSinkRe.exec(maskedText))) {
      addCallFinding(match.index, {
        severity: "warning",
        category: "security",
        rule: "js-dangerous-html-assignment",
        title: `Direct ${match[1]} assignment can enable XSS`,
        message: `Assigning to ${match[1]} interprets the value as HTML. Untrusted content can inject scripts or markup.`,
        suggestion: "Prefer textContent, or sanitise the HTML with a trusted library before assigning it.",
        confidence: "medium",
      });
    }

    const docWriteRe = /\bdocument\.write(?:ln)?\s*\(/g;
    while ((match = docWriteRe.exec(maskedText))) {
      addCallFinding(match.index, {
        severity: "warning",
        category: "security",
        rule: "js-document-write",
        title: "document.write() can inject unsafe HTML",
        message: "document.write() inserts raw HTML into the page and can overwrite the document.",
        suggestion: "Build DOM nodes with createElement/textContent instead.",
        confidence: "medium",
      });
    }

    const parseIntRe = /\bparseInt\s*\(/g;
    while ((match = parseIntRe.exec(maskedText))) {
      const open = maskedText.indexOf("(", match.index);
      const close = findMatching(maskedText, open, "(", ")");
      if (close === -1) continue;
      const args = splitTopLevel(maskedText.slice(open + 1, close), ",");
      if (args.length < 2) {
        addCallFinding(match.index, {
          severity: "info",
          category: "correctness",
          rule: "js-parseint-radix",
          title: "parseInt() called without an explicit radix",
          message: "Without a radix, parseInt() may guess the base (for example hexadecimal for strings starting with 0x).",
          suggestion: "Pass an explicit radix such as parseInt(value, 10).",
          confidence: "medium",
        });
      }
    }

    /* String timers need the original text because string contents are masked. */
    maskedLines.forEach((line, index) => {
      const original = collector.lines[index] || "";
      const timerMatch = /\b(setTimeout|setInterval)\s*\(\s*(['"])/.exec(original);
      if (timerMatch && line.trim()) {
        const maskedAt = line.indexOf(timerMatch[1]);
        if (maskedAt !== -1) {
          add({
            line: index + 1,
            column: maskedAt + 1,
            severity: "warning",
            category: "security",
            rule: "js-string-timer",
            title: `${timerMatch[1]}() is passed a string`,
            message: `Passing a string to ${timerMatch[1]}() evaluates it like eval() after a delay.`,
            suggestion: "Pass a function instead of a string.",
            confidence: "high",
          });
        }
      }
    });

    /* ---- Potential null/undefined access ---- */
    const nullableSources = "(?:document|window\\.document)\\.(?:getElementById|querySelector)|(?:localStorage|sessionStorage)\\.getItem";
    const directChainRe = new RegExp(
      `(?:(?:${nullableSources})\\s*\\([^)\\n]*\\)|(?:\\.[A-Za-z_$][\\w$]*|\\b[A-Za-z_$][\\w$]*)\\.(?:find|pop|shift|match|exec)\\s*\\([^)\\n]*\\))\\s*(?:\\.|\\[)`,
      "g"
    );
    while ((match = directChainRe.exec(maskedText))) {
      const access = match[0].slice(-1);
      addCallFinding(match.index, {
        severity: "warning",
        category: "correctness",
        rule: "js-possible-null-access",
        title: "Possible null/undefined property access",
        message: `The value returned by ${match[0].slice(0, match[0].lastIndexOf(")" ) + 1).trim()} can be null or undefined, so accessing it with '${access}' can throw TypeError.`,
        suggestion: "Check the value for null/undefined first, or use optional chaining (?.).",
        confidence: "medium",
      });
    }

    const nullableDeclRe = new RegExp(
      `\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*((?:${nullableSources})\\s*\\([^;\\n]*\\)|[A-Za-z_$][\\w$.]*\\.(?:find|pop|shift|match|exec)\\s*\\([^;\\n]*\\))`,
      "g"
    );
    while ((match = nullableDeclRe.exec(maskedText))) {
      const name = match[1];
      const declLine = loc.line(match.index);
      const nameRe = new RegExp(`(?<![\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`);
      let reported = false;
      for (let lineIndex = declLine; lineIndex < maskedLines.length && !reported; lineIndex += 1) {
        if (lineIndex === declLine - 1) continue;
        const line = maskedLines[lineIndex];
        const accessRe = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}\\s*(?:\\.|\\[)`);
        if (!accessRe.test(line)) continue;
        if (new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}\\s*\\?\\.`).test(line)) continue;
        const context = [maskedLines[lineIndex - 1] || "", line, maskedLines[lineIndex - 2] || ""].join("\n");
        const guard = new RegExp(
          `\\bif\\s*\\(\\s*!?\\s*${name.replace(/\$/g, "\\$")}\\b|\\b${name.replace(/\$/g, "\\$")}\\s*(?:&&|\\?|\\|\\||\\?\\?|===|!==|==|!=)`
        );
        if (guard.test(context)) continue;
        reported = true;
        const column = line.search(nameRe);
        add({
          line: lineIndex + 1,
          column: column === -1 ? null : column + 1,
          severity: "warning",
          category: "correctness",
          rule: "js-possible-null-variable",
          title: `'${name}' may be null or undefined`,
          message: `'${name}' is assigned from an API that can return null/undefined, then accessed without a null check.`,
          suggestion: `Check '${name}' before accessing it, or use optional chaining (${name}?.property).`,
          confidence: "medium",
        });
      }
    }

    return collector.findings;
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.javascript = analyze;
  window.RepoStaticAnalyzers.typescript = analyze;
})();
