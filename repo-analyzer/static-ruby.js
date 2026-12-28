"use strict";

/*
  OpenSource Buddy — Repository Analyzer: Ruby checks
  ---------------------------------------------------
  Browser-side basic checks for .rb files. Comments and string literals are
  masked before delimiter, block and call checks. This is not `ruby -c`,
  RuboCop or Brakeman; repository code is never executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const DANGEROUS_CALLS = {
    eval: "eval() executes a string as Ruby code",
    instance_eval: "instance_eval() executes a string as Ruby code in an object's context",
    class_eval: "class_eval() executes a string as Ruby code in a class context",
    module_eval: "module_eval() executes a string as Ruby code in a module context",
    system: "system() runs an external command through the shell",
    exec: "exec() replaces the process with an external command",
  };

  const UNSAFE_LOADS = {
    "Marshal.load": "Marshal.load() can instantiate arbitrary Ruby objects from untrusted bytes",
    "YAML.load": "YAML.load() can instantiate arbitrary objects from YAML input in older Ruby/Psych versions",
    "YAML.unsafe_load": "YAML.unsafe_load() can instantiate arbitrary objects from YAML input",
    "Psych.load": "Psych.load() may instantiate arbitrary objects from YAML input",
  };

  function maskRuby(text, add) {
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

    const atLineStart = (offset) => {
      let cursor = offset - 1;
      while (cursor >= 0 && (chars[cursor] === " " || chars[cursor] === "\t")) cursor -= 1;
      return cursor < 0 || chars[cursor] === "\n";
    };

    while (i < chars.length) {
      const ch = chars[i];

      if (ch === "#") {
        while (i < chars.length && chars[i] !== "\n") i += 1;
        continue;
      }

      /* Everything after a line containing only __END__ is data, not Ruby code. */
      if (ch === "_" && atLineStart(i) && /^__END__[ \t]*(?:\r?\n|$)/.test(text.slice(i, i + 16))) {
        for (let cursor = i; cursor < chars.length; cursor += 1) {
          if (chars[cursor] !== "\n") {
            masked[cursor] = " ";
            noComments[cursor] = " ";
          }
        }
        break;
      }

      /* =begin ... =end block comments occupy whole lines in Ruby. */
      if (ch === "=" && atLineStart(i) && text.slice(i, i + 6) === "=begin" && /[\s]/.test(text[i + 6] || " ") ) {
        const startOffset = i;
        let cursor = i;
        let closed = false;
        while (cursor < chars.length) {
          if ((cursor === startOffset || chars[cursor - 1] === "\n") &&
              text.slice(cursor, cursor + 4) === "=end" && /[\s]/.test(text[cursor + 4] || " ")) {
            const lineEnd = text.indexOf("\n", cursor);
            i = lineEnd === -1 ? chars.length : lineEnd;
            closed = true;
            break;
          }
          if (chars[cursor] !== "\n") {
            masked[cursor] = " ";
            noComments[cursor] = " ";
          }
          cursor += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "warning",
            category: "syntax",
            rule: "ruby-unterminated-block-comment",
            title: "Unterminated Ruby =begin block comment",
            message: "A =begin block comment has no matching =end line.",
            suggestion: "Add a matching =end line or remove the =begin marker.",
            confidence: "medium",
          });
          i = chars.length;
        }
        continue;
      }

      /* Mask regex literals so slashes, brackets and parentheses inside them
         are not mistaken for Ruby operators or delimiters. */
      if (ch === "/" && chars[i + 1] !== "/" && chars[i + 1] !== "*") {
        let cursor = i - 1;
        while (cursor >= 0 && (chars[cursor] === " " || chars[cursor] === "\t")) cursor -= 1;
        const prev = cursor >= 0 ? chars[cursor] : "";
        const before = cursor >= 0 ? text.slice(Math.max(0, cursor - 8), cursor + 1) : "";
        const startsRegex = cursor < 0 || chars[cursor] === "\n" ||
          "=(:,[!&|{;~".indexOf(prev) !== -1 ||
          /\b(?:if|unless|while|when|return|and|or|not|match)\s*$/.test(before);
        if (startsRegex) {
          const startOffset = i;
          i += 1;
          let inClass = false;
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
            if (chars[i] === "[") inClass = true;
            else if (chars[i] === "]") inClass = false;
            if (chars[i] === "/" && !inClass) {
              i += 1;
              closed = true;
              break;
            }
            if (chars[i] === "\n") break;
            masked[i] = " ";
            noComments[i] = chars[i];
            i += 1;
          }
          if (closed) continue;
          // Not a closed regex literal: fall back to treating the slash as code.
          for (let k = startOffset; k < i; k += 1) {
            masked[k] = chars[k] === "\n" ? "\n" : " ";
          }
          masked[startOffset] = "/";
          noComments[startOffset] = "/";
          i = startOffset + 1;
          continue;
        }
      }

      if (ch === "'" || ch === '"' || ch === "`") {
        const quote = ch;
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
          if (chars[i] !== "\n") masked[i] = " ";
          noComments[i] = chars[i];
          i += 1;
        }
        if (!closed) {
          reportAt(startOffset, {
            severity: "error",
            category: "syntax",
            rule: "ruby-unterminated-string",
            title: "Unterminated Ruby string",
            message: "A quoted string is never closed. Multi-line strings in Ruby still need a closing quote.",
            suggestion: "Add the matching closing quote or use a heredoc.",
            confidence: "medium",
          });
        }
        if (quote === "`" && closed) {
          reportAt(startOffset, {
            severity: "warning",
            category: "security",
            rule: "ruby-backtick-shell",
            title: "Backtick command execution",
            message: "Backticks run their contents as a shell command, which is risky if any part is user-controlled.",
            suggestion: "Avoid shell interpolation; use an allow-listed command with separate arguments, for example through Open3.",
            confidence: "medium",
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
    const maskedResult = maskRuby(text, add);
    const masked = maskedResult.masked;
    const noComments = maskedResult.noComments;

    /* Delimiter balance (ignores comments and strings) */
    const pairs = { ")": "(", "]": "[", "}": "{" };
    const stack = [];
    let reported = 0;
    for (let i = 0; i < masked.length && reported < 6; i += 1) {
      const ch = masked[i];
      if (ch === "(" || ch === "[" || ch === "{") {
        stack.push({ ch, offset: i });
      } else if (pairs[ch]) {
        if (stack.length === 0) {
          add({
            line: utils.lineAtOffset(starts, i),
            column: utils.columnAtOffset(starts, i),
            severity: "error",
            category: "syntax",
            rule: "ruby-unmatched-delimiter",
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
              rule: "ruby-mismatched-delimiter",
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
          rule: "ruby-unclosed-delimiter",
          title: `Unclosed ${item.ch}`,
          message: `An opening ${item.ch} is never closed in this file.`,
          suggestion: `Add the matching closing delimiter for ${item.ch}.`,
          confidence: "high",
        });
      });
    }

    /* Conservative block balance: line-leading openers and clear `do` blocks. */
    const maskedLines = masked.split("\n");
    const blockStack = [];
    const OPENERS = /^\s*(?:(?:private|protected|public|module_function)\s+)?(if|unless|while|until|for|case|begin|def|class|module)\b/;
    const END_LINE = /^\s*end\b/;
    let ambiguousBlocks = false;

    maskedLines.forEach((lineText, index) => {
      if (!lineText.trim()) return;
      if (END_LINE.test(lineText)) {
        if (blockStack.length > 0) {
          blockStack.pop();
        } else {
          add({
            line: index + 1,
            column: Math.max(1, lineText.indexOf("end") + 1),
            severity: "error",
            category: "syntax",
            rule: "ruby-unmatched-end",
            title: "Unexpected `end` with no matching block",
            message: "A line beginning with `end` has no matching open block in this file.",
            suggestion: "Remove the extra `end` or add the block opener (def, class, if, do, etc.).",
            confidence: "medium",
          });
        }
        return;
      }

      const opener = OPENERS.exec(lineText);
      if (opener) {
        // Endless method definitions (`def foo = expr`, `def foo(x) = expr`) have no `end`.
        // Setter methods such as `def name=(value)` and default arguments such as
        // `def foo(a = 1)` still have a block and must not be mistaken for endless defs.
        if (opener[1] === "def" &&
            /^\s*(?:(?:private|protected|public|module_function)\s+)?def\s+(?:self\.)?[A-Za-z_][A-Za-z0-9_]*[?!]?(?:\s*\([^)]*\)\s*=\s*\S|\s+=\s+\S)/.test(lineText)) {
          return;
        }
        // `if`/`unless`/`while`/`until` used as modifiers at line end are not openers.
        if (/\b(?:if|unless|while|until)\s*$/.test(lineText) && !/\b(?:then|do)\s*$/.test(lineText)) {
          return;
        }
        blockStack.push({ keyword: opener[1], line: index + 1 });
        if (/\bend\s*$/.test(lineText)) {
          // One-line blocks such as `def x; end` or `if ready then go end`.
          blockStack.pop();
        } else if (opener[1] !== "def" && opener[1] !== "class" && opener[1] !== "module" &&
            /\bdo\s*(?:\|[^|]*\|)?\s*$/.test(lineText)) {
          // Multiple block forms on one line cannot be balanced conservatively.
          ambiguousBlocks = true;
        }
        return;
      }

      if (/\bdo\s*(?:\|[^|]*\|)?\s*$/.test(lineText)) {
        if (/^\s*(?:while|until|for)\b/.test(lineText)) return;
        blockStack.push({ keyword: "do", line: index + 1 });
        if (/\bend\s*$/.test(lineText)) blockStack.pop();
        return;
      }

      /* Count inline `... end` only when not paired with an opener on the line. */
      if (/\bend\b/.test(lineText) && !/^\s*#/.test(lineText)) {
        ambiguousBlocks = true;
      }
    });

    if (!ambiguousBlocks) {
      blockStack.slice(0, 4).forEach((item) => {
        add({
          line: item.line,
          column: 1,
          severity: "error",
          category: "syntax",
          rule: "ruby-unclosed-block",
          title: `Block opened with \`${item.keyword}\` is never closed`,
          message: `The ${item.keyword} block starting on line ${item.line} has no matching end in this file.`,
          suggestion: "Add the missing `end`, or confirm the file loads cleanly with `ruby -c`.",
          confidence: "medium",
        });
      });
    }

    /* Dangerous calls */
    const callPattern = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    let callMatch;
    while ((callMatch = callPattern.exec(masked)) !== null) {
      const name = callMatch[1];
      if (!Object.prototype.hasOwnProperty.call(DANGEROUS_CALLS, name)) continue;
      const offset = callMatch.index;
      add({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
        severity: name === "eval" || /_eval$/.test(name) ? "error" : "warning",
        category: "security",
        rule: `ruby-dangerous-${name.replace(/_/g, "-")}`,
        title: `Dangerous Ruby call ${name}()`,
        message: `${DANGEROUS_CALLS[name]}. This is dangerous when any argument can be influenced by a user.`,
        suggestion: "Avoid dynamic code or shell execution; pass fixed arguments through a safe API and validate input.",
        confidence: "medium",
      });
    }

    /* Prefer `system("...")` style; parenthesized calls are covered above. */
    const systemNoParen = /\b(system|exec)\s+[^\n]*\$\{|\b(system|exec)\s+[^\n]*#\{/g;
    let systemMatch;
    while ((systemMatch = systemNoParen.exec(noComments)) !== null) {
      const offset = systemMatch.index;
      add({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
        severity: "warning",
        category: "security",
        rule: "ruby-shell-interpolation",
        title: `${systemMatch[2] || systemMatch[1]}() runs a shell command with interpolation`,
        message: "Interpolating values into a shell command can allow command injection.",
        suggestion: "Pass command and arguments as separate array elements or use Open3 with allow-listed arguments.",
        confidence: "medium",
      });
    }

    /* Unsafe deserialization */
    Object.keys(UNSAFE_LOADS).forEach((api) => {
      const escaped = api.replace(/\./g, "\\.");
      const pattern = new RegExp(`\\b${escaped}\\b`, "g");
      let match;
      while ((match = pattern.exec(masked)) !== null) {
        const offset = match.index;
        add({
          line: utils.lineAtOffset(starts, offset),
          column: utils.columnAtOffset(starts, offset),
          severity: "warning",
          category: "security",
          rule: "ruby-unsafe-deserialization",
          title: `Unsafe deserialization with ${api}`,
          message: `${UNSAFE_LOADS[api]}. Never load data from untrusted input with this API.`,
          suggestion: "Use JSON parsing, or YAML.safe_load with an explicit permitted_classes allow-list for trusted data.",
          confidence: "medium",
        });
      }
    });

    /* SQL built with Ruby string interpolation */
    collector.lines.forEach((lineText, index) => {
      if (!/\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b/i.test(lineText)) return;
      if (!/#\{/.test(lineText)) return;
      add({
        line: index + 1,
        column: Math.max(1, lineText.search(/\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b/i) + 1),
        severity: "warning",
        category: "security",
        rule: "ruby-sql-interpolation",
        title: "SQL query uses Ruby string interpolation",
        message: "Embedding #{...} directly in a SQL string can allow SQL injection.",
        suggestion: "Use parameterized queries with placeholders and bind values separately.",
        confidence: "medium",
      });
    });

    /* Broad or silent exception handling */
    const rescuePattern = /\brescue\b([^\n]*)/g;
    let rescueMatch;
    while ((rescueMatch = rescuePattern.exec(masked)) !== null) {
      const rest = rescueMatch[1] || "";
      const line = utils.lineAtOffset(starts, rescueMatch.index);
      if (/\bException\b/.test(rest)) {
        add({
          line,
          column: utils.columnAtOffset(starts, rescueMatch.index),
          severity: "warning",
          category: "error-handling",
          rule: "ruby-rescue-exception",
          title: "rescue Exception catches far more than application errors",
          message: "Rescuing Exception also catches syntax errors, signals and system exits, which hides serious failures.",
          suggestion: "Rescue specific error classes (for example StandardError or a custom error), or re-raise after logging.",
          confidence: "high",
        });
      }
    }

    const silentRescue = /\brescue\s*(?:=>\s*\w+\s*)?(?:\r?\n\s*)+end\b/g;
    let silentMatch;
    while ((silentMatch = silentRescue.exec(masked)) !== null) {
      add({
        line: utils.lineAtOffset(starts, silentMatch.index),
        column: 1,
        severity: "warning",
        category: "error-handling",
        rule: "ruby-empty-rescue",
        title: "Empty rescue swallows an exception",
        message: "This rescue block contains no handling and immediately ends, so failures disappear silently.",
        suggestion: "Handle the error, log it with context, or re-raise it.",
        confidence: "high",
      });
    }

    /* Leftover debug statements */
    const debugPattern = /\b(binding\.pry|byebug|debugger)\b/g;
    let debugMatch;
    while ((debugMatch = debugPattern.exec(masked)) !== null) {
      const offset = debugMatch.index;
      add({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
        severity: "warning",
        category: "maintainability",
        rule: "ruby-debug-statement",
        title: `Debugger statement '${debugMatch[1]}' left in source`,
        message: "A debugging breakpoint left in committed code can pause or hang execution when that path runs.",
        suggestion: "Remove the debugger statement before committing, or guard it behind an explicit development-only flag.",
        confidence: "high",
      });
    }

    /* Weak hash algorithms */
    const weakCrypto = /\b(?:Digest::(?:MD5|SHA1)|OpenSSL::Digest::(?:MD5|SHA1))\b/g;
    let cryptoMatch;
    while ((cryptoMatch = weakCrypto.exec(masked)) !== null) {
      const offset = cryptoMatch.index;
      add({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
        severity: "warning",
        category: "security",
        rule: "ruby-weak-crypto",
        title: `Weak hash algorithm referenced: ${cryptoMatch[0]}`,
        message: "MD5 and SHA-1 are unsuitable for security-sensitive hashing and password storage.",
        suggestion: "Use SHA-256 or stronger for integrity, and bcrypt/scrypt/Argon2 for passwords.",
        confidence: "high",
      });
    }
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.ruby = analyze;
})();
