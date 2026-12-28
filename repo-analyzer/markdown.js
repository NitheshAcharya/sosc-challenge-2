"use strict";

/*
  OpenSource Buddy — Repository Analyzer: safe README renderer
  ------------------------------------------------------------
  Converts a small, common subset of Markdown into DOM nodes using only
  createElement and textContent. API text is never assigned as HTML.
*/

(function () {
  const MAX_LINES = 1200;

  function safeHttpUrl(rawUrl) {
    const value = String(rawUrl || "").trim();

    if (!value) {
      return "";
    }

    if (/^(https?:|mailto:)/i.test(value)) {
      return value;
    }

    return "";
  }

  function stripBadges(line) {
    return line
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/<img\b[^>]*>/gi, "")
      .replace(/<a\b[^>]*>\s*<\/a>/gi, "")
      .trim();
  }

  function appendInline(parent, text, options, depth) {
    const level = depth || 0;
    const input = String(text || "");

    if (!input) {
      return;
    }

    if (level > 4) {
      parent.appendChild(document.createTextNode(input));
      return;
    }

    const pattern =
      /(`([^`\n]+)`)|(\*\*([^*\n]+)\*\*)|(__([^_\n]+)__)|(\*([^*\n]+)\*)|(\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\))|(<((?:https?:\/\/|mailto:)[^>\s]+)>)/g;
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(input)) !== null) {
      if (match.index > lastIndex) {
        const plain = input.slice(lastIndex, match.index).replace(/<[^>]+>/g, "");
        if (plain) {
          parent.appendChild(document.createTextNode(plain));
        }
      }

      if (match[2] !== undefined) {
        const code = document.createElement("code");
        code.textContent = match[2];
        parent.appendChild(code);
      } else if (match[4] !== undefined) {
        const strong = document.createElement("strong");
        appendInline(strong, match[4], options, level + 1);
        parent.appendChild(strong);
      } else if (match[6] !== undefined) {
        const strong = document.createElement("strong");
        appendInline(strong, match[6], options, level + 1);
        parent.appendChild(strong);
      } else if (match[8] !== undefined) {
        const em = document.createElement("em");
        appendInline(em, match[8], options, level + 1);
        parent.appendChild(em);
      } else if (match[10] !== undefined) {
        const label = match[10];
        const href = safeHttpUrl(match[11]);

        if (href) {
          const link = document.createElement("a");
          link.href = href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          appendInline(link, label, options, level + 1);
          parent.appendChild(link);
        } else {
          appendInline(parent, label, options, level + 1);
        }
      } else if (match[13] !== undefined) {
        const href = safeHttpUrl(match[13]);

        if (href) {
          const link = document.createElement("a");
          link.href = href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = match[13];
          parent.appendChild(link);
        } else {
          parent.appendChild(document.createTextNode(match[13]));
        }
      }

      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < input.length) {
      const tail = input.slice(lastIndex).replace(/<[^>]+>/g, "");
      if (tail) {
        parent.appendChild(document.createTextNode(tail));
      }
    }
  }

  function isBlockStart(line) {
    return (
      /^(```|~~~)/.test(line) ||
      /^#{1,6}\s+/.test(line) ||
      /^>\s?/.test(line) ||
      /^\s*([-*+]|\d+[.)])\s+/.test(line) ||
      /^\|/.test(line) ||
      /^([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)
    );
  }

  function splitTableRow(line) {
    let value = line.trim();

    if (value.startsWith("|")) {
      value = value.slice(1);
    }

    if (value.endsWith("|")) {
      value = value.slice(0, -1);
    }

    return value.split("|").map((cell) => cell.trim());
  }

  function renderMarkdown(container, markdown, options) {
    const opts = options || {};
    container.replaceChildren();

    if (typeof markdown !== "string" || !markdown.trim()) {
      return;
    }

    const rawLines = markdown.replace(/\r\n?/g, "\n").split("\n");
    const lines = rawLines.slice(0, MAX_LINES);
    let index = 0;

    while (index < lines.length) {
      let line = lines[index];
      const trimmed = line.trim();

      if (!trimmed) {
        index += 1;
        continue;
      }

      // Fenced code blocks
      if (/^(```|~~~)/.test(trimmed)) {
        const fence = trimmed.slice(0, 3);
        const codeLines = [];
        index += 1;

        while (index < lines.length && !lines[index].trim().startsWith(fence)) {
          codeLines.push(lines[index]);
          index += 1;
        }

        if (index < lines.length) {
          index += 1;
        }

        const pre = document.createElement("pre");
        pre.className = "ra-md-code";
        const code = document.createElement("code");
        code.textContent = codeLines.join("\n");
        pre.appendChild(code);
        container.appendChild(pre);
        continue;
      }

      // Headings
      const headingMatch = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(trimmed);

      if (headingMatch) {
        const level = Math.min(6, Math.max(3, headingMatch[1].length + 1));
        const heading = document.createElement(`h${level}`);
        appendInline(heading, stripBadges(headingMatch[2]), opts, 0);
        container.appendChild(heading);
        index += 1;
        continue;
      }

      // Horizontal rule
      if (/^([-*_])\s*\1\s*\1[\s\-*_]*$/.test(trimmed)) {
        container.appendChild(document.createElement("hr"));
        index += 1;
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(trimmed)) {
        const quoteLines = [];

        while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
          quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
          index += 1;
        }

        const quote = document.createElement("blockquote");
        const paragraph = document.createElement("p");
        appendInline(paragraph, stripBadges(quoteLines.join(" ")), opts, 0);
        quote.appendChild(paragraph);
        container.appendChild(quote);
        continue;
      }

      // Tables
      if (/^\|/.test(trimmed)) {
        const tableLines = [];

        while (index < lines.length && /^\|/.test(lines[index].trim())) {
          tableLines.push(lines[index].trim());
          index += 1;
        }

        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const tbody = document.createElement("tbody");
        let headerDone = false;

        tableLines.forEach((rowLine) => {
          if (/^\s*\|?[\s:|-]+\|?\s*$/.test(rowLine) && rowLine.includes("-")) {
            return;
          }

          const cells = splitTableRow(rowLine);
          const row = document.createElement("tr");

          cells.forEach((cell) => {
            const cellElement = document.createElement(headerDone ? "td" : "th");
            appendInline(cellElement, stripBadges(cell), opts, 0);
            row.appendChild(cellElement);
          });

          if (!headerDone) {
            thead.appendChild(row);
            headerDone = true;
          } else {
            tbody.appendChild(row);
          }
        });

        table.appendChild(thead);
        if (tbody.children.length > 0) {
          table.appendChild(tbody);
        }

        const wrap = document.createElement("div");
        wrap.className = "ra-md-table-wrap";
        wrap.appendChild(table);
        container.appendChild(wrap);
        continue;
      }

      // Lists (unordered or ordered)
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const list = document.createElement(ordered ? "ol" : "ul");

        while (index < lines.length) {
          const itemLine = lines[index];

          if (!itemLine.trim()) {
            index += 1;
            if (index < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[index])) {
              continue;
            }
            break;
          }

          if (!/^\s*([-*+]|\d+[.)])\s+/.test(itemLine)) {
            break;
          }

          const isOrderedItem = /^\s*\d+[.)]\s+/.test(itemLine);

          if (isOrderedItem !== ordered) {
            break;
          }

          let itemText = itemLine.replace(/^\s*([-*+]|\d+[.)])\s+/, "");
          itemText = itemText.replace(/^\[ \]\s+/, "\u2610 ").replace(/^\[[xX]\]\s+/, "\u2611 ");
          const item = document.createElement("li");
          appendInline(item, stripBadges(itemText), opts, 0);
          list.appendChild(item);
          index += 1;
        }

        container.appendChild(list);
        continue;
      }

      // Paragraph: collect consecutive plain lines.
      const paragraphLines = [];

      while (index < lines.length) {
        const current = lines[index];
        const currentTrimmed = current.trim();

        if (!currentTrimmed) {
          break;
        }

        if (paragraphLines.length > 0 && isBlockStart(current)) {
          break;
        }

        const cleaned = stripBadges(currentTrimmed);

        if (cleaned) {
          paragraphLines.push(cleaned);
        }

        index += 1;
      }

      if (paragraphLines.length > 0) {
        const paragraph = document.createElement("p");
        appendInline(paragraph, paragraphLines.join(" "), opts, 0);

        if (paragraph.childNodes.length > 0) {
          container.appendChild(paragraph);
        }
      }
    }

    if (rawLines.length > MAX_LINES) {
      const note = document.createElement("p");
      note.className = "ra-md-note";
      note.textContent = `README display was shortened to the first ${MAX_LINES} lines. Open the file on GitHub to read all of it.`;
      container.appendChild(note);
    }
  }

  window.RepoMarkdown = Object.freeze({ renderMarkdown });
})();
