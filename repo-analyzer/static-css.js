"use strict";

/*
  OpenSource Buddy — Repository Analyzer: CSS checks
  --------------------------------------------------
  Browser-side static checks for a single .css file. Comments and strings are
  masked before parsing so braces, declarations and URLs are not confused by
  their contents. Local url() and @import references are checked against the
  repository file tree; external URLs are never fetched. Code is never run.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const CONDITIONAL_AT_RULES = /^@(?:media|supports|layer|container|document|scope)\b/i;
  const DECLARATION_BLOCK_AT_RULES = /^@(?:font-face|page|property|counter-style|viewport|(-[a-z]+-)?viewport|font-feature-values)\b/i;
  const KEYFRAMES_AT_RULE = /^@(?:-[a-z]+-)?keyframes\b/i;

  const LENGTH_PROPERTIES = /^(?:width|height|min-width|max-width|min-height|max-height|top|right|bottom|left|margin|margin-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end)|padding|padding-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end)|gap|row-gap|column-gap|border-radius|border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius|font-size|letter-spacing|word-spacing|text-indent|outline-width|outline-offset|border-width|border-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end)-width|flex-basis|stroke-width|inset|inset-(?:block|inline|block-start|block-end|inline-start|inline-end)|column-width|column-gap|translate|perspective|scroll-margin|scroll-padding|text-underline-offset)$/i;

  const SUSPICIOUS_VALUES = {
    position: new Set(["static", "relative", "absolute", "fixed", "sticky", "-webkit-sticky", "inherit", "initial", "revert", "revert-layer", "unset"]),
    float: new Set(["left", "right", "none", "inline-start", "inline-end", "inherit", "initial", "unset"]),
    "text-align": new Set(["left", "right", "center", "justify", "start", "end", "match-parent", "inherit", "initial", "unset"]),
    "vertical-align": new Set(["baseline", "sub", "super", "text-top", "text-bottom", "middle", "top", "bottom", "inherit", "initial", "unset"]),
  };

  function cleanUrlValue(raw) {
    let value = String(raw || "").trim();
    if (
      (value[0] === '"' && value[value.length - 1] === '"') ||
      (value[0] === "'" && value[value.length - 1] === "'")
    ) {
      value = value.slice(1, -1);
    }
    return value.replace(/&amp;/gi, "&").trim();
  }

  function resolveLocalPath(cssPath, ref) {
    let raw = String(ref || "").trim();
    if (!raw) return null;
    const hash = raw.indexOf("#");
    if (hash === 0) return null;
    let pathPart = raw;
    if (hash !== -1) pathPart = pathPart.slice(0, hash);
    const query = pathPart.indexOf("?");
    if (query !== -1) pathPart = pathPart.slice(0, query);
    if (!pathPart) return null;
    try {
      pathPart = decodeURIComponent(pathPart);
    } catch (error) {
      // Keep the raw path when percent-encoding is malformed.
    }
    if (/\{\{|<[%?]|\$\{/.test(pathPart) || pathPart.indexOf("\u0000") !== -1) return null;
    pathPart = pathPart.replace(/\\/g, "/");
    const absolute = pathPart[0] === "/";
    const base = absolute ? [] : utils.getDirname(cssPath).split("/").filter(Boolean);
    const parts = absolute ? pathPart.split("/") : base.concat(pathPart.split("/"));
    const resolved = [];
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!part || part === ".") continue;
      if (part === "..") {
        if (resolved.length === 0) return { escaped: true, path: "" };
        resolved.pop();
      } else {
        resolved.push(part);
      }
    }
    return { escaped: false, path: resolved.join("/") };
  }

  function maskCss(text, add) {
    const chars = text.split("");
    const masked = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const noComments = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const starts = utils.buildLineIndex(text);
    let i = 0;

    while (i < chars.length) {
      const ch = chars[i];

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
          if (chars[i] !== "\n") masked[i] = " ";
          if (chars[i] !== "\n") noComments[i] = " ";
          i += 1;
        }
        if (!closed) {
          add({
            line: utils.lineAtOffset(starts, startOffset),
            column: utils.columnAtOffset(starts, startOffset),
            severity: "error",
            category: "syntax",
            rule: "css-unterminated-comment",
            title: "Unterminated CSS comment",
            message: "A /* comment is never closed with */.",
            suggestion: "Add */ to close the comment.",
            confidence: "high",
          });
        }
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        const startOffset = i;
        i += 1;
        let closed = false;
        while (i < chars.length) {
          if (chars[i] === "\\") {
            if (chars[i + 1] === "\n") {
              // Escaped newline inside a CSS string.
              if (i < chars.length) masked[i] = " ";
              if (i + 1 < chars.length) masked[i + 1] = "\n";
              noComments[i] = chars[i];
              if (i + 1 < chars.length) noComments[i + 1] = chars[i + 1];
              i += 2;
              continue;
            }
            if (i < chars.length) masked[i] = " ";
            noComments[i] = chars[i];
            i += 1;
            if (i < chars.length) {
              if (chars[i] !== "\n") masked[i] = " ";
              noComments[i] = chars[i];
              i += 1;
            }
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
          add({
            line: utils.lineAtOffset(starts, startOffset),
            column: utils.columnAtOffset(starts, startOffset),
            severity: "error",
            category: "syntax",
            rule: "css-unterminated-string",
            title: "Unterminated CSS string",
            message: "This string is not closed before the end of the line or file.",
            suggestion: "Add the matching closing quote.",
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

  function analyze(collector, options) {
    const opts = options || {};
    const text = collector.text;
    const add = collector.add;
    const starts = utils.buildLineIndex(text);
    const lineAt = (offset) => utils.lineAtOffset(starts, offset);
    const columnAt = (offset) => utils.columnAtOffset(starts, offset);

    const maskedResult = maskCss(text, add);
    const masked = maskedResult.masked;
    const noComments = maskedResult.noComments;
    const treeFiles = opts.fileSet instanceof Set ? opts.fileSet : null;

    /* ---- Brace matching ---- */
    const braceStack = [];
    const matchBrace = {};
    for (let i = 0; i < masked.length; i += 1) {
      if (masked[i] === "{") {
        braceStack.push(i);
      } else if (masked[i] === "}") {
        if (braceStack.length === 0) {
          add({
            line: lineAt(i),
            column: columnAt(i),
            severity: "error",
            category: "syntax",
            rule: "css-unmatched-closing-brace",
            title: "Unmatched closing brace",
            message: "This '}' has no matching opening '{'.",
            suggestion: "Remove the extra brace or add the opening brace for its rule block.",
            confidence: "high",
          });
        } else {
          const open = braceStack.pop();
          matchBrace[open] = i;
        }
      }
    }
    braceStack.slice(-5).forEach((openOffset) => {
      add({
        line: lineAt(openOffset),
        column: columnAt(openOffset),
        severity: "error",
        category: "syntax",
        rule: "css-unclosed-brace",
        title: "Unclosed brace block",
        message: "This '{' is never closed with '}'.",
        suggestion: "Add the missing closing brace.",
        confidence: "high",
      });
    });

    const reportedUrls = new Set();

    function checkLocalReference(rawValue, offset, kind) {
      const value = cleanUrlValue(rawValue);
      if (!value) return;
      if (/^(?:data:|https?:|\/\/|#)/i.test(value)) return;
      if (/^(?:var|env|attr)\s*\(/i.test(value)) return;
      if (/^(?:[a-z][a-z0-9+.-]*:)/i.test(value)) return;
      if (/\{\{|\$\{|<[%?]/.test(value)) return;

      const resolved = resolveLocalPath(collector.path, value);
      if (!resolved) return;
      const key = `${kind}:${value}:${resolved.path}`;
      if (reportedUrls.has(key)) return;
      reportedUrls.add(key);

      if (resolved.escaped) {
        add({
          line: lineAt(offset),
          column: columnAt(offset),
          severity: "warning",
          category: "resources",
          rule: kind === "import" ? "css-import-outside-root" : "css-asset-outside-root",
          title: "Referenced path points outside the repository",
          message: `"${value}" resolves outside of the repository root.`,
          suggestion: "Use a path inside the repository.",
          confidence: "medium",
        });
        return;
      }

      if (!treeFiles) return;
      if (treeFiles.has(resolved.path)) return;

      if (kind === "import") {
        add({
          line: lineAt(offset),
          column: columnAt(offset),
          severity: "warning",
          category: "resources",
          rule: "css-missing-import",
          title: "Imported stylesheet was not found in the repository",
          message: `@import "${value}" resolves to "${resolved.path}", which is not in the repository file tree.`,
          suggestion: `Fix the @import path or add the missing stylesheet "${resolved.path}".`,
          confidence: "high",
        });
      } else {
        add({
          line: lineAt(offset),
          column: columnAt(offset),
          severity: "warning",
          category: "resources",
          rule: "css-missing-asset",
          title: "Referenced asset was not found in the repository",
          message: `url(${value}) resolves to "${resolved.path}", which is not in the repository file tree.`,
          suggestion: `Fix the asset path or add the missing file "${resolved.path}".`,
          confidence: "high",
        });
      }
    }

    function handleAtRule(startOffset, endOffset) {
      const original = text.slice(startOffset, endOffset);
      const stripped = original.replace(/\/\*[\s\S]*?\*\//g, " ");
      const importMatch = /^\s*@import\s+([\s\S]+)$/i.exec(stripped);
      if (!importMatch) return;
      const rest = importMatch[1];
      const urlMatch = /url\s*\(\s*([^)]*)\s*\)/i.exec(rest);
      let raw = "";
      let valueOffset = startOffset + original.indexOf("@import") + 7;
      if (urlMatch) {
        raw = urlMatch[1].trim();
        valueOffset = startOffset + original.indexOf(urlMatch[0]) + urlMatch[0].indexOf("(");
      } else {
        const quoteMatch = /^\s*(?:"([^"]*)"|'([^']*)')/.exec(rest);
        if (!quoteMatch) return;
        raw = quoteMatch[1] !== undefined ? quoteMatch[1] : quoteMatch[2];
        valueOffset = startOffset + original.indexOf(quoteMatch[0].trim());
      }
      const quote = raw[0] === '"' || raw[0] === "'" ? raw[0] : "";
      const cleaned = quote && raw[raw.length - 1] === quote ? raw.slice(1, -1) : raw;
      checkLocalReference(cleaned, valueOffset, "import");
    }

    function processDeclarations(header, headerOffset, start, end) {
      const trimmedHeader = header.trim();
      const isAtRule = trimmedHeader[0] === "@";
      const headerStart = start - header.length - 1;

      if (!isAtRule && !trimmedHeader) {
        const offset = Math.max(headerOffset, 0);
        add({
          line: lineAt(offset),
          column: columnAt(offset),
          severity: "warning",
          category: "syntax",
          rule: "css-empty-selector",
          title: "Rule block has an empty selector",
          message: "This block starts with '{' without a selector before it.",
          suggestion: "Add a selector such as .class or #id before the opening brace.",
          confidence: "high",
        });
      }

      const contentLength = end - start;
      const content = masked.slice(start, end);
      if (!content.trim()) {
        if (!isAtRule && trimmedHeader) {
          add({
            line: lineAt(Math.max(headerStart, 0)),
            column: columnAt(Math.max(headerStart, 0)),
            severity: "info",
            category: "maintainability",
            rule: "css-empty-rule",
            title: "Rule block has no declarations",
            message: `The rule "${utils.truncateValue(trimmedHeader, 80)}" has an empty body.`,
            suggestion: "Remove the empty rule or add the intended declarations.",
            confidence: "medium",
          });
        }
        return;
      }

      const declarations = [];
      let segStart = 0;
      let depth = 0;
      for (let i = 0; i <= contentLength; i += 1) {
        const ch = i < contentLength ? content[i] : ";";
        if (ch === "(" || ch === "[") depth += 1;
        else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
        if (ch === ";" && depth === 0) {
          const segment = content.slice(segStart, i);
          if (segment.trim()) {
            let lead = 0;
            while (lead < segment.length && /\s/.test(segment[lead])) lead += 1;
            let trail = segment.length;
            while (trail > lead && /\s/.test(segment[trail - 1])) trail -= 1;
            declarations.push({
              text: segment.slice(lead, trail),
              start: start + segStart + lead,
              end: start + segStart + trail,
            });
          }
          segStart = i + 1;
        }
      }

      const seenProps = new Map();

      declarations.forEach((decl) => {
        const raw = decl.text;
        let depthValue = 0;
        let colon = -1;
        for (let i = 0; i < raw.length; i += 1) {
          const ch = raw[i];
          if (ch === "(" || ch === "[") depthValue += 1;
          else if (ch === ")" || ch === "]") depthValue = Math.max(0, depthValue - 1);
          else if (ch === ":" && depthValue === 0) {
            colon = i;
            break;
          }
        }

        if (colon === -1) {
          if (!isAtRule || !/^@/.test(raw)) {
            add({
              line: lineAt(decl.start),
              column: columnAt(decl.start),
              severity: "warning",
              category: "syntax",
              rule: "css-missing-colon",
              title: "Declaration is missing a colon",
              message: `"${utils.truncateValue(raw, 80)}" does not contain ':' between the property name and value.`,
              suggestion: "Write the declaration as property: value; (for example color: red;).",
              confidence: "high",
            });
          }
          return;
        }

        const prop = raw.slice(0, colon).trim();
        const valueRaw = raw.slice(colon + 1).trim();
        const isCustomProperty = prop.indexOf("--") === 0;
        const validProp = /^(?:--[\w-]+|-?[A-Za-z][\w-]*)$/.test(prop);

        if (!validProp) {
          add({
            line: lineAt(decl.start),
            column: columnAt(decl.start),
            severity: "warning",
            category: "syntax",
            rule: "css-invalid-property",
            title: `Invalid property name "${utils.truncateValue(prop, 60)}"`,
            message: "A CSS property name may only contain letters, digits, hyphens and underscores (custom properties start with --).",
            suggestion: "Check the property name for typos or stray characters.",
            confidence: "medium",
          });
          return;
        }

        if (isAtRule) return;

        if (!valueRaw) {
          add({
            line: lineAt(decl.start),
            column: columnAt(decl.start),
            severity: "warning",
            category: "syntax",
            rule: "css-empty-value",
            title: `Property "${prop}" has an empty value`,
            message: `"${prop}:" is followed by no value, so browsers ignore the declaration.`,
            suggestion: `Add a valid value after "${prop}:" or remove the declaration.`,
            confidence: "high",
          });
          return;
        }

        // Detect a missing semicolon when a second declaration starts inside
        // this segment (for example: "color: red\n  background: blue").
        if (!isCustomProperty && /[ \t]*[A-Za-z-]+\s*:/.test(valueRaw)) {
          const inner = /(?:^|\s)(-?[A-Za-z][\w-]*)\s*:/.exec(` ${valueRaw}`);
          if (inner) {
            const secondName = inner[1];
            const secondOffset = decl.start + colon + 1 + Math.max(0, valueRaw.indexOf(inner[0].trim()));
            const knownSecond = /^(?:color|background|background-color|font|font-size|font-family|font-weight|margin|padding|width|height|display|position|top|left|right|bottom|border|border-radius|text-align|line-height|flex|gap|z-index|opacity|overflow|max-width|min-width|max-height|min-height)$/i.test(secondName);
            if (knownSecond) {
              add({
                line: lineAt(secondOffset),
                column: columnAt(secondOffset),
                severity: "warning",
                category: "syntax",
                rule: "css-missing-semicolon",
                title: "Declaration is missing a semicolon",
                message: `A new declaration "${secondName}:" starts before the previous declaration ends, so both may be ignored.`,
                suggestion: "Add ';' at the end of the previous declaration.",
                confidence: "high",
              });
            }
          }
        }

        // Hex colour validation.
        if (!isCustomProperty) {
          const withoutUrls = valueRaw.replace(/url\s*\([^)]*\)/gi, "url()");
          const hexRe = /#([0-9A-Za-z]+)\b/g;
          let hexMatch;
          while ((hexMatch = hexRe.exec(withoutUrls))) {
            const hex = hexMatch[1];
            if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(hex)) {
              add({
                line: lineAt(decl.start),
                column: columnAt(decl.start + colon + 1),
                severity: "warning",
                category: "syntax",
                rule: "css-invalid-hex-color",
                title: `Invalid hex colour "#${hex}"`,
                message: `#${hex} is not a valid 3, 4, 6 or 8 digit hexadecimal colour.`,
                suggestion: "Use a valid hex colour such as #fff, #ffffff or #ffffffff.",
                confidence: "high",
              });
              break;
            }
          }

          // Length values without a unit.
          if (LENGTH_PROPERTIES.test(prop) && !/(?:var|calc|env|clamp)\s*\(/i.test(valueRaw)) {
            const unitless = /(?:^|[\s(,])-?(?:\d+\.?\d*|\.\d+)(?![\w.%])(?=$|[\s),;!])/.exec(valueRaw);
            if (unitless) {
              const token = (/-?(?:\d+\.?\d*|\.\d+)/.exec(unitless[0]) || [""])[0];
              if (token && Number(token) !== 0) {
                add({
                  line: lineAt(decl.start),
                  column: columnAt(decl.start + colon + 1),
                  severity: "warning",
                  category: "syntax",
                  rule: "css-unitless-length",
                  title: `Non-zero length without a unit in "${prop}"`,
                  message: `"${token}" is used as a length for "${prop}" without a unit (such as px, rem or %), so browsers will ignore it.`,
                  suggestion: `Add a unit, for example ${token}px or ${token}rem.`,
                  confidence: "medium",
                });
              }
            }
          }

          // Suspicious keyword values.
          if (Object.prototype.hasOwnProperty.call(SUSPICIOUS_VALUES, prop)) {
            const allowed = SUSPICIOUS_VALUES[prop];
            const first = (valueRaw.split(/\s+/)[0] || "").toLowerCase();
            if (first && first[0] !== "-" && !allowed.has(first) && !/^(?:calc|var|inherit|initial|unset)$/i.test(valueRaw)) {
              add({
                line: lineAt(decl.start),
                column: columnAt(decl.start),
                severity: "warning",
                category: "correctness",
                rule: "css-suspicious-value",
                title: `Suspicious value "${first}" for "${prop}"`,
                message: `"${first}" is not a typical value for the CSS property "${prop}".`,
                suggestion: `Check the spelling and use a valid value such as ${Array.from(allowed).slice(0, 4).join(", ")}.`,
                confidence: "low",
              });
            }
          }
        }

        const normalized = valueRaw.replace(/\s+/g, " ").toLowerCase();
        const previous = seenProps.get(prop);
        if (previous !== undefined && previous === normalized) {
          add({
            line: lineAt(decl.start),
            column: columnAt(decl.start),
            severity: "info",
            category: "maintainability",
            rule: "css-duplicate-declaration",
            title: `Duplicate declaration for "${prop}"`,
            message: `"${prop}: ${utils.truncateValue(valueRaw, 60)}" is declared more than once with the same value in this rule.`,
            suggestion: "Remove the duplicate declaration or consolidate them.",
            confidence: "high",
          });
        } else {
          seenProps.set(prop, normalized);
        }
      });
    }

    function parseRules(start, end, topLevel) {
      let pos = start;
      let stmtStart = start;

      while (pos < end) {
        const ch = masked[pos];

        if (ch === ";") {
          if (topLevel) handleAtRule(stmtStart, pos);
          pos += 1;
          stmtStart = pos;
          continue;
        }

        if (ch === "{") {
          const close = matchBrace[pos];
          if (close === undefined || close >= end) break;
          const headerRaw = masked.slice(stmtStart, pos);
          const header = headerRaw.trim();
          const headerStart = stmtStart + headerRaw.indexOf(header);
          const safeHeaderStart = headerStart === -1 ? stmtStart : headerStart;

          if (CONDITIONAL_AT_RULES.test(header)) {
            parseRules(pos + 1, close, false);
          } else if (KEYFRAMES_AT_RULE.test(header)) {
            parseRules(pos + 1, close, false);
          } else if (DECLARATION_BLOCK_AT_RULES.test(header)) {
            processDeclarations(header, safeHeaderStart, pos + 1, close);
          } else if (header[0] === "@") {
            // Unknown at-rule with a block: check as a declaration block.
            processDeclarations(header, safeHeaderStart, pos + 1, close);
          } else {
            processDeclarations(header, safeHeaderStart, pos + 1, close);
          }

          pos = close + 1;
          stmtStart = pos;
          continue;
        }

        pos += 1;
      }

      if (topLevel) {
        handleAtRule(stmtStart, end);
      }
    }

    parseRules(0, masked.length, true);

    /* ---- url(...) references anywhere in declaration blocks ---- */
    const urlRe = /url\s*\(/gi;
    let urlMatch;
    while ((urlMatch = urlRe.exec(masked))) {
      const open = urlMatch.index + urlMatch[0].lastIndexOf("(");
      let depth = 0;
      let close = -1;
      for (let i = open; i < masked.length; i += 1) {
        if (masked[i] === "(") depth += 1;
        else if (masked[i] === ")") {
          depth -= 1;
          if (depth === 0) {
            close = i;
            break;
          }
        }
      }
      if (close === -1) continue;
      const before = masked.slice(Math.max(0, urlMatch.index - 8), urlMatch.index);
      if (/@import\s*$/i.test(before) || /@import\s+$/.test(before)) continue;
      const rawValue = text.slice(open + 1, close).trim();
      checkLocalReference(rawValue, urlMatch.index, "asset");
      urlRe.lastIndex = close + 1;
    }

    /* ---- Stray top-level declarations ---- */
    const topLevelStripped = noComments;
    if (/^[ \t]*[A-Za-z-]+\s*:\s*[^;{}]+;/m.test(masked) && masked.indexOf("{") === -1) {
      const match = /^[ \t]*[A-Za-z-]+\s*:\s*[^;{}]+;/m.exec(masked);
      if (match) {
        add({
          line: lineAt(match.index),
          column: columnAt(match.index),
          severity: "warning",
          category: "structure",
          rule: "css-declaration-outside-rule",
          title: "Declaration appears outside a rule block",
          message: "A CSS property declaration is written at the top level without a selector and braces.",
          suggestion: "Wrap the declaration in a selector block, for example body { ... }.",
          confidence: "medium",
        });
      }
    }

    return collector.findings;
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.css = analyze;
})();
