"use strict";

/*
  OpenSource Buddy — Repository Analyzer: PHP checks
  --------------------------------------------------
  Browser-side basic checks for .php files. Comments and strings are masked
  before structure and call checks. This is not a PHP parser, PHP lint or
  PHPStan run; only deterministic syntax-shape and suspicious-pattern checks
  are performed. Repository code is never executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const DANGEROUS_CALLS = {
    eval: "eval() executes arbitrary PHP code",
    exec: "exec() runs an external command",
    system: "system() runs an external command",
    shell_exec: "shell_exec() runs a shell command",
    passthru: "passthru() runs an external command",
    popen: "popen() runs an external command",
    proc_open: "proc_open() runs an external command",
    pcntl_exec: "pcntl_exec() replaces the process with another program",
    create_function: "create_function() builds executable code dynamically and is removed in modern PHP",
  };

  function maskPhp(text, add) {
    const chars = text.split("");
    const masked = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const noComments = chars.map((ch) => (ch === "\n" ? "\n" : " "));
    const starts = utils.buildLineIndex(text);
    let i = 0;
    let inPhp = false;

    function reportAt(offset, spec) {
      add(Object.assign({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
      }, spec));
    }

    while (i < chars.length) {
      if (!inPhp) {
        if (chars[i] === "<" && chars[i + 1] === "?") {
          const rest = text.slice(i, i + 6);
          const shortEcho = rest.startsWith("<?=");
          const longOpen = /^<\?php(?:\s|$)/i.test(rest);
          if (shortEcho || longOpen) {
            const length = shortEcho ? 3 : 5;
            for (let k = 0; k < length; k += 1) {
              masked[i + k] = chars[i + k];
              noComments[i + k] = chars[i + k];
            }
            i += length;
            inPhp = true;
            continue;
          }
        }
        i += 1;
        continue;
      }

      const ch = chars[i];

      /* A closing tag outside strings/comments returns to HTML mode. */
      if (ch === "?" && chars[i + 1] === ">") {
        masked[i] = "?";
        masked[i + 1] = ">";
        noComments[i] = "?";
        noComments[i + 1] = ">";
        i += 2;
        inPhp = false;
        continue;
      }

      if (ch === "/" && chars[i + 1] === "/") {
        while (i < chars.length && chars[i] !== "\n") i += 1;
        continue;
      }

      if (ch === "#" && chars[i + 1] !== "[") {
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
            rule: "php-unterminated-comment",
            title: "Unterminated PHP block comment",
            message: "A /* comment is never closed with */ before the end of the file.",
            suggestion: "Add the missing */ to close the comment.",
            confidence: "high",
          });
        }
        continue;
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
            rule: "php-unterminated-string",
            title: "Unterminated PHP string",
            message: `A ${quote === "`" ? "backtick shell string" : "quoted string"} is never closed before the end of the file.`,
            suggestion: "Add the matching closing quote.",
            confidence: "high",
          });
        }
        if (quote === "`" && closed) {
          reportAt(startOffset, {
            severity: "warning",
            category: "security",
            rule: "php-backtick-shell",
            title: "Backtick operator executes a shell command",
            message: "Backticks in PHP run their contents as a shell command, which is dangerous if any value comes from a user.",
            suggestion: "Avoid shell execution or use a carefully escaped, allow-listed process call with safe arguments.",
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

  function braceDepthAt(masked, offset) {
    let depth = 0;
    for (let i = 0; i < offset && i < masked.length; i += 1) {
      if (masked[i] === "{") depth += 1;
      else if (masked[i] === "}") depth = Math.max(0, depth - 1);
    }
    return depth;
  }

  function analyze(collector) {
    const text = collector.text;
    const add = collector.add;
    const starts = utils.buildLineIndex(text);
    const maskedResult = maskPhp(text, add);
    const masked = maskedResult.masked;
    const noComments = maskedResult.noComments;

    /* Opening PHP tag presence */
    if (!/<\?(?:php|=)/i.test(masked)) {
      add({
        line: 1,
        column: 1,
        severity: "warning",
        category: "structure",
        rule: "php-missing-open-tag",
        title: "PHP file has no opening tag",
        message: "No <?php or <?= opening tag was found in this .php file; PHP will output the text as-is unless short_open_tag is enabled.",
        suggestion: "Start the file with <?php if it is meant to contain PHP code.",
        confidence: "medium",
      });
    }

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
            rule: "php-unmatched-delimiter",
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
              rule: "php-mismatched-delimiter",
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
          rule: "php-unclosed-delimiter",
          title: `Unclosed ${item.ch}`,
          message: `An opening ${item.ch} is never closed in this file.`,
          suggestion: `Add the matching closing delimiter for ${item.ch}.`,
          confidence: "high",
        });
      });
    }

    /* Unused namespace imports at top level */
    const importPattern = /^[ \t]*use\s+([^;]+);/gm;
    let importMatch;
    while ((importMatch = importPattern.exec(masked)) !== null) {
      const offset = importMatch.index;
      if (braceDepthAt(masked, offset) !== 0) continue;
      const clause = importMatch[1].trim();
      // Group imports and bare trait/class uses inside namespaces are skipped
      // to stay conservative; namespace imports with a directory separator are checked.
      if (!clause || clause.includes("{") || clause.includes("}")) continue;
      if (clause.indexOf("\\") === -1 && !/\bas\b/i.test(clause)) continue;
      const cleanClause = clause.replace(/^(?:function|const)\s+/i, "");
      const asMatch = /\s+as\s+([A-Za-z_][A-Za-z0-9_]*)$/i.exec(cleanClause);
      const alias = asMatch
        ? asMatch[1]
        : cleanClause.split("\\").pop().trim();
      if (!alias || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) continue;
      const rest = masked.slice(offset + importMatch[0].length);
      const used = new RegExp(`\\b${alias}\\b`).test(rest);
      if (!used) {
        add({
          line: utils.lineAtOffset(starts, offset),
          column: utils.columnAtOffset(starts, offset) + importMatch[0].indexOf("use"),
          severity: "warning",
          category: "maintainability",
          rule: "php-unused-import",
          title: `Unused import '${alias}'`,
          message: `The imported name '${alias}' is never referenced after this use statement.`,
          suggestion: "Remove the unused import or use it in the file.",
          confidence: "medium",
        });
      }
    }

    /* Dangerous calls and security-sensitive constructs */
    const callPattern = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
    let callMatch;
    while ((callMatch = callPattern.exec(masked)) !== null) {
      const name = callMatch[1].toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(DANGEROUS_CALLS, name)) continue;
      const functionOffset = callMatch.index;
      const line = utils.lineAtOffset(starts, functionOffset);
      const lineText = collector.lines[line - 1] || "";
      add({
        line,
        column: utils.columnAtOffset(starts, functionOffset),
        severity: name === "eval" || name === "create_function" ? "error" : "warning",
        category: "security",
        rule: `php-dangerous-${name.replace(/_/g, "-")}`,
        title: `Dangerous PHP function ${name}()`,
        message: `${DANGEROUS_CALLS[name]}. If any argument contains user input, this can lead to code execution or command injection.`,
        evidence: lineText,
        suggestion: "Replace this call with a safer API, avoid dynamic code, and validate/escape every argument.",
        confidence: "medium",
      });
    }

    const unsafePatterns = [
      {
        regex: /\bunserialize\s*\(/g,
        rule: "php-unsafe-unserialize",
        title: "unserialize() on untrusted data can create objects",
        message: "Unserialising attacker-controlled data can trigger object injection or unexpected behaviour.",
        suggestion: "Use json_decode() for plain data or restrict classes with allowed_classes and validate input.",
      },
      {
        regex: /\b(?:include|require)(?:_once)?\s*\(?\s*\$|\b(?:include|require)(?:_once)?\s*\(?\s*\$_(?:GET|POST|REQUEST|COOKIE|FILES)\b/g,
        rule: "php-dynamic-include",
        title: "Included file path is dynamic",
        message: "Including a variable path can allow local or remote file inclusion if the value comes from a user.",
        suggestion: "Choose from a fixed allow-list of files instead of including a request-controlled path.",
      },
    ];

    unsafePatterns.forEach((pattern) => {
      let match;
      while ((match = pattern.regex.exec(masked)) !== null) {
        const offset = match.index;
        const line = utils.lineAtOffset(starts, offset);
        add({
          line,
          column: utils.columnAtOffset(starts, offset),
          severity: "warning",
          category: "security",
          rule: pattern.rule,
          title: pattern.title,
          message: pattern.message,
          evidence: collector.lines[line - 1] || "",
          suggestion: pattern.suggestion,
          confidence: "medium",
        });
      }
    });

    /* SQL queries built with interpolated PHP variables */
    const lines = collector.lines;
    const sqlPattern = /\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[\s\S]*\$(?:_GET|_POST|_REQUEST|_COOKIE|[A-Za-z_])/i;
    lines.forEach((lineText, index) => {
      if (!/['"]/.test(lineText)) return;
      if (!/\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b/i.test(lineText)) return;
      if (!sqlPattern.test(lineText)) return;
      const line = index + 1;
      add({
        line,
        column: 1,
        severity: "warning",
        category: "security",
        rule: "php-sql-interpolation",
        title: "SQL query contains an interpolated variable",
        message: "A SQL statement appears to include a PHP variable directly in the string, which can enable SQL injection.",
        evidence: collector.lines[line - 1] || "",
        suggestion: "Use prepared statements with bound parameters instead of concatenating values into SQL.",
        confidence: "medium",
      });
    });

    /* Common correctness shortcut: strpos() compared with loose equality */
    lines.forEach((lineText, index) => {
      if (/\bstrpos\s*\([^;\n]*\)\s*(?:==|!=)(?!=)/.test(lineText)) {
        const line = index + 1;
        add({
          line,
          column: Math.max(1, lineText.indexOf("strpos") + 1),
          severity: "warning",
          category: "correctness",
          rule: "php-strpos-loose-comparison",
          title: "Loose comparison with strpos() result",
          message: "strpos() returns 0 when the needle is at the start and false when missing; == treats 0 as false and can hide that bug.",
          evidence: collector.lines[line - 1] || "",
          suggestion: "Compare strictly with === false or !== false.",
          confidence: "high",
        });
      }
    });

    /* Empty catch blocks swallow failures */
    const emptyCatch = /\bcatch\s*\([^)]*\)\s*\{\s*\}/g;
    let catchMatch;
    while ((catchMatch = emptyCatch.exec(masked)) !== null) {
      const offset = catchMatch.index;
      add({
        line: utils.lineAtOffset(starts, offset),
        column: utils.columnAtOffset(starts, offset),
        severity: "warning",
        category: "error-handling",
        rule: "php-empty-catch",
        title: "Empty catch block silently ignores errors",
        message: "This catch block contains no handling, logging or rethrow, so failures disappear.",
        suggestion: "Handle the error, log it, or rethrow it with context.",
        confidence: "high",
      });
    }

    /* Leftover debug output */
    const debugPattern = /\b(var_dump|print_r|debug_zval_dump)\s*\(/g;
    let debugMatch;
    while ((debugMatch = debugPattern.exec(masked)) !== null) {
      const offset = debugMatch.index;
      const line = utils.lineAtOffset(starts, offset);
      add({
        line,
        column: utils.columnAtOffset(starts, offset),
        severity: "info",
        category: "maintainability",
        rule: "php-debug-output",
        title: `Debug output ${debugMatch[1]}() left in source`,
        message: "Debugging helpers can expose internal values or clutter production output.",
        suggestion: "Confirm this debug output is intentional; remove it or use a proper logger.",
        confidence: "medium",
      });
    }
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.php = analyze;
})();
