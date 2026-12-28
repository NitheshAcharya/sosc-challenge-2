"use strict";

/*
  OpenSource Buddy — Repository Analyzer: HTML checks
  ---------------------------------------------------
  A small, tolerant HTML tag/attribute parser used for structural checks,
  missing document metadata, image alt attributes and references to local
  stylesheets/scripts/images that do not exist in the repository tree.
  External URLs are never fetched. Repository code is never executed.
*/

(function () {
  const utils = window.RepoCodeUtils;

  const VOID_TAGS = new Set([
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr",
  ]);

  const OPTIONAL_CLOSE = new Set([
    "p", "li", "dt", "dd", "tr", "th", "td", "thead", "tbody", "tfoot",
    "option", "optgroup", "colgroup", "rt", "rp",
  ]);

  const IMPLICIT_EOF = new Set([
    "html", "head", "body", "p", "li", "dt", "dd", "tr", "td", "th",
    "thead", "tbody", "tfoot", "option", "optgroup", "colgroup", "rt", "rp",
  ]);

  const P_CLOSERS = new Set([
    "address", "article", "aside", "blockquote", "details", "div", "dl",
    "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3",
    "h4", "h5", "h6", "header", "hgroup", "hr", "main", "menu", "nav", "ol",
    "p", "pre", "search", "section", "table", "ul",
  ]);

  const RAW_TEXT_TAGS = new Set(["script", "style", "title", "textarea"]);

  function cleanRef(value) {
    return String(value || "")
      .replace(/&amp;/gi, "&")
      .trim();
  }

  function isExternalRef(value) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value) || value[0] === "#";
  }

  function resolveLocalPath(htmlPath, ref) {
    let raw = cleanRef(ref);
    const hash = raw.indexOf("#");
    if (hash !== -1) raw = raw.slice(0, hash);
    const query = raw.indexOf("?");
    if (query !== -1) raw = raw.slice(0, query);
    if (!raw) return null;
    try {
      raw = decodeURIComponent(raw);
    } catch (error) {
      // Keep the raw path if percent-encoding is malformed.
    }
    if (/\{\{|\{%|<%|\$\{/.test(raw)) return null;
    raw = raw.replace(/\\/g, "/");
    if (raw.indexOf("\u0000") !== -1) return null;
    const absolute = raw[0] === "/";
    const base = absolute ? [] : utils.getDirname(htmlPath).split("/").filter(Boolean);
    const parts = absolute ? raw.split("/") : base.concat(raw.split("/"));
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

  function parseTag(text, start, loc) {
    let i = start + 1;
    let closing = false;
    if (text[i] === "/") {
      closing = true;
      i += 1;
    }
    const nameMatch = /^[A-Za-z][A-Za-z0-9:-]*/.exec(text.slice(i));
    if (!nameMatch) return null;
    const name = nameMatch[0].toLowerCase();
    i += nameMatch[0].length;
    const attrs = new Map();
    let selfClosing = false;
    let malformed = false;
    let closed = false;

    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i += 1;
      if (i >= text.length) break;
      if (text[i] === ">") {
        i += 1;
        closed = true;
        break;
      }
      if (text[i] === "/" && text[i + 1] === ">") {
        selfClosing = true;
        i += 2;
        closed = true;
        break;
      }
      if (text[i] === "/") {
        i += 1;
        continue;
      }
      if (text[i] === "<") {
        malformed = true;
        break;
      }
      const attrStart = i;
      while (i < text.length && !/[\s=/>]/.test(text[i])) i += 1;
      const attrName = text.slice(attrStart, i);
      if (!attrName) {
        i += 1;
        continue;
      }
      const lowerName = attrName.toLowerCase();
      while (i < text.length && /\s/.test(text[i])) i += 1;
      let value = "";
      let hasValue = false;
      let valueOffset = attrStart;
      if (text[i] === "=") {
        hasValue = true;
        i += 1;
        while (i < text.length && /\s/.test(text[i])) i += 1;
        const quote = text[i] === '"' || text[i] === "'" ? text[i] : "";
        if (quote) {
          i += 1;
          valueOffset = i;
          const end = text.indexOf(quote, i);
          if (end === -1) {
            value = text.slice(i);
            malformed = true;
            i = text.length;
          } else {
            value = text.slice(i, end);
            i = end + 1;
          }
        } else {
          valueOffset = i;
          const startValue = i;
          while (i < text.length && !/[\s>]/.test(text[i])) i += 1;
          value = text.slice(startValue, i);
        }
      }
      if (!attrs.has(lowerName)) {
        attrs.set(lowerName, {
          value,
          hasValue,
          offset: attrStart,
          line: loc.line(valueOffset),
          column: loc.column(valueOffset),
        });
      }
    }

    if (!closed) malformed = true;
    return {
      end: i,
      tag: {
        name,
        closing,
        selfClosing,
        attrs,
        start,
        line: loc.line(start),
        column: loc.column(start),
        malformed,
      },
    };
  }

  function analyze(collector, options) {
    const opts = options || {};
    const text = collector.text;
    const add = collector.add;
    const loc = {
      line(offset) {
        const starts = utils.buildLineIndex(text);
        return utils.lineAtOffset(starts, offset);
      },
      column(offset) {
        const starts = utils.buildLineIndex(text);
        return utils.columnAtOffset(starts, offset);
      },
    };
    const starts = utils.buildLineIndex(text);
    const lineAt = (offset) => utils.lineAtOffset(starts, offset);
    const columnAt = (offset) => utils.columnAtOffset(starts, offset);

    const treeFiles = opts.fileSet instanceof Set ? opts.fileSet : null;
    const tags = [];
    const tagStack = [];
    const titles = [];
    let doctypeSeen = false;
    let firstContentLine = 0;
    for (let n = 0; n < collector.lines.length; n += 1) {
      if (collector.lines[n].trim()) {
        firstContentLine = n + 1;
        break;
      }
    }

    function closeTopForOpening(name) {
      while (tagStack.length > 0) {
        const top = tagStack[tagStack.length - 1];
        if (name === "li" && top.name === "li") {
          tagStack.pop();
          continue;
        }
        if (top.name === "p" && P_CLOSERS.has(name)) {
          tagStack.pop();
          continue;
        }
        if ((name === "dt" || name === "dd") && (top.name === "dt" || top.name === "dd")) {
          tagStack.pop();
          continue;
        }
        if ((name === "td" || name === "th") && (top.name === "td" || top.name === "th")) {
          tagStack.pop();
          continue;
        }
        if (name === "tr" && (top.name === "td" || top.name === "th" || top.name === "tr")) {
          if (top.name === "tr") break;
          tagStack.pop();
          continue;
        }
        if ((name === "tbody" || name === "thead" || name === "tfoot") &&
            (top.name === "tr" || top.name === "td" || top.name === "th")) {
          tagStack.pop();
          continue;
        }
        if (name === "option" && top.name === "option") {
          tagStack.pop();
          continue;
        }
        break;
      }
    }

    function handleTag(tag) {
      tags.push(tag);
      if (tag.closing) {
        if (VOID_TAGS.has(tag.name)) {
          return;
        }
        let matchIndex = -1;
        for (let n = tagStack.length - 1; n >= 0; n -= 1) {
          if (tagStack[n].name === tag.name) {
            matchIndex = n;
            break;
          }
        }
        if (matchIndex === -1) {
          if (!OPTIONAL_CLOSE.has(tag.name)) {
            add({
              line: tag.line,
              column: tag.column,
              severity: "warning",
              category: "structure",
              rule: "html-unmatched-closing-tag",
              title: `Closing tag </${tag.name}> has no matching opening tag`,
              message: `The closing tag </${tag.name}> does not match any open element.`,
              suggestion: "Remove the stray closing tag or add the matching opening tag.",
              confidence: "medium",
            });
          }
          return;
        }
        const closedImplicitly = tagStack.splice(matchIndex);
        closedImplicitly.slice(1).forEach((open) => {
          if (OPTIONAL_CLOSE.has(open.name)) return;
          add({
            line: open.line,
            column: open.column,
            severity: "warning",
            category: "structure",
            rule: "html-unclosed-tag",
            title: `Unclosed <${open.name}> tag`,
            message: `<${open.name}> opened here is still open when </${tag.name}> closes on line ${tag.line}.`,
            suggestion: `Add </${open.name}> before </${tag.name}>.`,
            confidence: "medium",
          });
        });
        return;
      }

      if (!VOID_TAGS.has(tag.name) && !tag.selfClosing) {
        closeTopForOpening(tag.name);
        tagStack.push(tag);
      }
    }

    function findRawClose(startIndex, tagName) {
      const lower = text.slice(startIndex).toLowerCase();
      const pattern = `</${tagName}`;
      const rel = lower.indexOf(pattern);
      return rel === -1 ? -1 : startIndex + rel;
    }

    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch !== "<") {
        i += 1;
        continue;
      }
      if (text.startsWith("<!--", i)) {
        const end = text.indexOf("-->", i + 4);
        if (end === -1) {
          add({
            line: lineAt(i),
            column: columnAt(i),
            severity: "warning",
            category: "syntax",
            rule: "html-unterminated-comment",
            title: "Unterminated HTML comment",
            message: "A comment starts with <!-- but is never closed with -->.",
            suggestion: "Add --> to close the comment.",
            confidence: "high",
          });
          break;
        }
        i = end + 3;
        continue;
      }
      if (text[i + 1] === "!" || text[i + 1] === "?") {
        const end = text.indexOf(">", i + 2);
        const declaration = text.slice(i, end === -1 ? text.length : end + 1);
        if (/^<!doctype\s+html/i.test(declaration)) doctypeSeen = true;
        if (end === -1) break;
        i = end + 1;
        continue;
      }
      if (!/[A-Za-z/]/.test(text[i + 1] || "")) {
        i += 1;
        continue;
      }

      const parsed = parseTag(text, i, {
        line: lineAt,
        column: columnAt,
      });
      if (!parsed) {
        i += 1;
        continue;
      }

      const tag = parsed.tag;
      if (tag.malformed && !tag.closing) {
        add({
          line: tag.line,
          column: tag.column,
          severity: "warning",
          category: "syntax",
          rule: "html-malformed-tag",
          title: `Malformed <${tag.name}> tag`,
          message: `The <${tag.name}> tag is not properly closed with '>', or has an unterminated attribute quote.`,
          suggestion: "Close the tag and any quoted attribute values correctly.",
          confidence: "medium",
        });
      }

      if (!tag.closing && tag.name === "title" && !tag.selfClosing) {
        const bodyStart = parsed.end;
        const closeStart = findRawClose(bodyStart, "title");
        const titleText = text.slice(bodyStart, closeStart === -1 ? text.length : closeStart).trim();
        titles.push({ tag, text: titleText });
        handleTag(tag);
        i = closeStart === -1 ? text.length : closeStart;
        continue;
      }

      if (!tag.closing && RAW_TEXT_TAGS.has(tag.name) && !tag.selfClosing) {
        handleTag(tag);
        const bodyStart = parsed.end;
        const closeStart = findRawClose(bodyStart, tag.name);
        i = closeStart === -1 ? text.length : closeStart;
        continue;
      }

      handleTag(tag);
      i = parsed.end;
    }

    /* ---- Unclosed tags at EOF ---- */
    tagStack.forEach((open) => {
      if (IMPLICIT_EOF.has(open.name)) return;
      add({
        line: open.line,
        column: open.column,
        severity: "warning",
        category: "structure",
        rule: "html-unclosed-tag",
        title: `Unclosed <${open.name}> tag`,
        message: `<${open.name}> is opened here but never closed before the end of the file.`,
        suggestion: `Add the matching </${open.name}> closing tag.`,
        confidence: "medium",
      });
    });

    /* ---- Document structure and metadata ---- */
    if (!doctypeSeen) {
      const line = firstContentLine || 1;
      add({
        line,
        column: 1,
        severity: "warning",
        category: "structure",
        rule: "html-missing-doctype",
        title: "Missing HTML5 doctype",
        message: "The document does not contain <!DOCTYPE html>, so browsers may render it in quirks mode.",
        suggestion: "Start the file with <!DOCTYPE html>.",
        confidence: "high",
      });
    }

    if (titles.length === 0) {
      const head = tags.find((tag) => !tag.closing && tag.name === "head");
      const html = tags.find((tag) => !tag.closing && tag.name === "html");
      const anchor = head || html;
      add({
        line: anchor ? anchor.line : firstContentLine || 1,
        column: anchor ? anchor.column : 1,
        severity: "warning",
        category: "structure",
        rule: "html-missing-title",
        title: "Missing document title",
        message: "The HTML document has no <title> element, so browser tabs and search results have no page title.",
        suggestion: "Add <title>Page name</title> inside the <head> element.",
        confidence: "high",
      });
    } else {
      titles.forEach((title) => {
        if (!title.text) {
          add({
            line: title.tag.line,
            column: title.tag.column,
            severity: "warning",
            category: "structure",
            rule: "html-empty-title",
            title: "Empty document title",
            message: "The <title> element is present but contains no text.",
            suggestion: "Put a short descriptive page title between <title> and </title>.",
            confidence: "high",
          });
        }
      });
    }

    /* ---- Duplicate ids ---- */
    const seenIds = new Map();
    tags.forEach((tag) => {
      if (tag.closing) return;
      const idAttr = tag.attrs.get("id");
      if (!idAttr) return;
      const id = idAttr.value.trim();
      if (!id) return;
      if (seenIds.has(id)) {
        add({
          line: idAttr.line || tag.line,
          column: idAttr.column || tag.column,
          severity: "warning",
          category: "accessibility",
          rule: "html-duplicate-id",
          title: `Duplicate id "${id}"`,
          message: `The id "${id}" was already used on line ${seenIds.get(id)}; HTML ids must be unique.`,
          suggestion: "Rename one of the elements so each id appears only once.",
          confidence: "high",
        });
      } else {
        seenIds.set(id, tag.line);
      }
    });

    /* ---- Images ---- */
    tags.forEach((tag) => {
      if (tag.closing || tag.name !== "img") return;
      const alt = tag.attrs.get("alt");
      if (!alt) {
        const src = tag.attrs.get("src");
        const srcHint = src && src.value ? ` (src="${utils.truncateValue(src.value, 70)}")` : "";
        add({
          line: tag.line,
          column: tag.column,
          severity: "warning",
          category: "accessibility",
          rule: "html-img-missing-alt",
          title: "Image is missing an alt attribute",
          message: `The <img> element${srcHint} has no alt attribute, so screen readers cannot describe it.`,
          suggestion: "Add alt=\"description\" for meaningful images, or alt=\"\" for decorative images.",
          confidence: "high",
        });
      }
    });

    /* ---- References to local resources ---- */
    function reportResource(tag, attr, kind, missingEmpty) {
      const rawValue = attr && attr.hasValue ? cleanRef(attr.value) : "";
      const line = attr && attr.line ? attr.line : tag.line;
      const column = attr && attr.column ? attr.column : tag.column;

      if (!rawValue) {
        add({
          line,
          column,
          severity: "warning",
          category: "resources",
          rule: "html-empty-resource",
          title: `${kind.label} is missing a path`,
          message: `${kind.label} has an empty or missing ${kind.attribute} attribute.`,
          suggestion: missingEmpty || `Set a valid ${kind.attribute} value.`,
          confidence: "high",
        });
        return;
      }
      if (/^javascript:/i.test(rawValue)) {
        add({
          line,
          column,
          severity: "warning",
          category: "security",
          rule: "html-javascript-url",
          title: "javascript: URL used in markup",
          message: `The ${kind.attribute} uses a javascript: URL, which executes code when activated and complicates security policies.`,
          suggestion: "Use a normal URL and attach an event listener in JavaScript instead.",
          confidence: "high",
        });
        return;
      }
      if (isExternalRef(rawValue)) return;
      if (rawValue.endsWith("/")) return;

      const resolved = resolveLocalPath(collector.path, rawValue);
      if (!resolved) return;
      if (resolved.escaped) {
        add({
          line,
          column,
          severity: "warning",
          category: "resources",
          rule: "html-resource-outside-root",
          title: "Referenced path points outside the repository",
          message: `The ${kind.attribute} "${rawValue}" resolves outside of the repository root.`,
          suggestion: "Use a path inside the repository.",
          confidence: "medium",
        });
        return;
      }
      if (!treeFiles) return;
      if (treeFiles.has(resolved.path)) return;

      add({
        line,
        column,
        severity: "warning",
        category: "resources",
        rule: "html-broken-resource-path",
        title: `${kind.label} was not found in the repository`,
        message: `${kind.label} "${rawValue}" resolves to "${resolved.path}", which is not in the repository file tree.`,
        suggestion: `Fix the ${kind.attribute} path or add the missing file "${resolved.path}".`,
        confidence: "high",
      });
    }

    tags.forEach((tag) => {
      if (tag.closing) return;
      if (tag.name === "link") {
        const relAttr = tag.attrs.get("rel");
        const rel = relAttr ? relAttr.value.toLowerCase() : "";
        const href = tag.attrs.get("href");
        if (rel.split(/\s+/).includes("stylesheet")) {
          reportResource(tag, href, { label: "Referenced stylesheet", attribute: "href" }, "Set href to the stylesheet path.");
        } else if (href) {
          reportResource(tag, href, { label: "Referenced link resource", attribute: "href" });
        }
        return;
      }
      if (tag.name === "script") {
        if (tag.attrs.has("src") || !RAW_TEXT_TAGS.has("script")) {
          reportResource(tag, tag.attrs.get("src"), { label: "Referenced script", attribute: "src" }, "Set src to the script path or inline the code.");
        }
        return;
      }
      if (tag.name === "img") {
        const src = tag.attrs.get("src");
        if (src) {
          reportResource(tag, src, { label: "Referenced image", attribute: "src" });
        } else {
          add({
            line: tag.line,
            column: tag.column,
            severity: "warning",
            category: "resources",
            rule: "html-img-missing-src",
            title: "Image is missing a src attribute",
            message: "The <img> element has no src attribute, so the browser cannot load an image.",
            suggestion: "Add src=\"path/to/image\" or remove the empty <img> element.",
            confidence: "high",
          });
        }
        return;
      }
      if (tag.name === "iframe" || tag.name === "embed" || tag.name === "audio" ||
          tag.name === "video" || tag.name === "source" || tag.name === "track") {
        const src = tag.attrs.get("src");
        if (src) {
          reportResource(tag, src, { label: `Referenced ${tag.name} resource`, attribute: "src" });
        }
        if (tag.name === "video" && tag.attrs.has("poster")) {
          reportResource(tag, tag.attrs.get("poster"), { label: "Referenced video poster", attribute: "poster" });
        }
        return;
      }
      if (tag.name === "object" && tag.attrs.has("data")) {
        reportResource(tag, tag.attrs.get("data"), { label: "Referenced object resource", attribute: "data" });
        return;
      }
      if (tag.name === "a" && tag.attrs.has("href") && treeFiles) {
        const href = cleanRef(tag.attrs.get("href").value);
        if (!href || isExternalRef(href)) return;
        if (!/\.(?:html?|css|js|mjs|ts|md|txt|json|xml|pdf|png|jpe?g|svg|gif|webp)$/i.test(href.split(/[?#]/)[0])) return;
        const resolved = resolveLocalPath(collector.path, href);
        if (!resolved || resolved.escaped) return;
        if (!treeFiles.has(resolved.path)) {
          const attr = tag.attrs.get("href");
          add({
            line: attr.line || tag.line,
            column: attr.column || tag.column,
            severity: "info",
            category: "resources",
            rule: "html-broken-relative-link",
            title: "Relative link target was not found in the repository",
            message: `The link "${href}" resolves to "${resolved.path}", which is not in the repository file tree.`,
            suggestion: "Fix the link path or add the target file.",
            confidence: "medium",
          });
        }
      }
    });

    return collector.findings;
  }

  window.RepoStaticAnalyzers = window.RepoStaticAnalyzers || {};
  window.RepoStaticAnalyzers.html = analyze;
})();
