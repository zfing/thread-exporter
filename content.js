(() => {
  if (window.__aiExporterLoaded) return;
  window.__aiExporterLoaded = true;

  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "SVG",
    "BUTTON",
    "NAV",
    "FOOTER",
    "INPUT",
    "TEXTAREA"
  ]);

  const NOISE_TEXT_RE = /^(copy|copied|regenerate|retry|like|dislike|share|编辑|重新生成|复制|请求中\.{0,3}|loading\.{0,3})$/i;

  function escapeTableCell(str) {
    return (str || "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
  }

  function getCodeLang(codeEl) {
    const cls = `${codeEl?.className || ""} ${codeEl?.parentElement?.className || ""}`;
    const m = cls.match(/(?:language-|lang-|code-)([\w#+-]+)/i);
    return m ? m[1].toLowerCase() : "";
  }

  function nodeToMd(node, ctx = { listDepth: 0 }) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue.replace(/\s+/g, " ");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const tag = node.tagName.toUpperCase();
    if (SKIP_TAGS.has(tag)) return "";
    if (node.closest?.("[aria-hidden='true']")) return "";

    if (tag === "PRE") {
      const codeEl = node.querySelector("code") || node;
      const lang = getCodeLang(codeEl);
      const raw = (codeEl.textContent || "").replace(/\n$/, "");
      return `\n\n\`\`\`${lang}\n${raw}\n\`\`\`\n\n`;
    }

    if (tag === "TABLE") {
      const rows = [...node.querySelectorAll("tr")];
      if (!rows.length) return "";
      const mdRows = rows.map((tr) =>
        [...tr.querySelectorAll("th, td")].map((cell) => escapeTableCell(cell.textContent))
      );
      const colCount = Math.max(...mdRows.map((r) => r.length));
      const pad = (r) => [...r, ...Array(colCount - r.length).fill("")];
      const header = `| ${pad(mdRows[0]).join(" | ")} |`;
      const sep = `| ${Array(colCount).fill("---").join(" | ")} |`;
      const body = mdRows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`);
      return `\n\n${[header, sep, ...body].join("\n")}\n\n`;
    }

    if (tag === "UL" || tag === "OL") {
      const items = [...node.children].filter((el) => el.tagName?.toUpperCase() === "LI");
      const indent = "  ".repeat(ctx.listDepth);
      const lines = items.map((li, idx) => {
        const marker = tag === "OL" ? `${idx + 1}. ` : "- ";
        const inner = [...li.childNodes]
          .map((c) => nodeToMd(c, { listDepth: ctx.listDepth + 1 }))
          .join("")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        return `${indent}${marker}${inner}`;
      });
      return ctx.listDepth === 0 ? `\n\n${lines.join("\n")}\n\n` : `\n${lines.join("\n")}`;
    }

    const childrenMd = [...node.childNodes].map((c) => nodeToMd(c, ctx)).join("");

    switch (tag) {
      case "H1":
        return `\n\n# ${childrenMd.trim()}\n\n`;
      case "H2":
        return `\n\n## ${childrenMd.trim()}\n\n`;
      case "H3":
        return `\n\n### ${childrenMd.trim()}\n\n`;
      case "H4":
      case "H5":
      case "H6":
        return `\n\n#### ${childrenMd.trim()}\n\n`;
      case "P":
      case "DIV":
        return childrenMd.trim() ? `\n\n${childrenMd.trim()}\n\n` : "";
      case "BR":
        return "\n";
      case "HR":
        return "\n\n---\n\n";
      case "STRONG":
      case "B":
        return childrenMd.trim() ? `**${childrenMd.trim()}**` : "";
      case "EM":
      case "I":
        return childrenMd.trim() ? `*${childrenMd.trim()}*` : "";
      case "CODE":
        return `\`${(node.textContent || "").replace(/`/g, "\\`")}\``;
      case "A": {
        const href = node.getAttribute("href") || "";
        const label = childrenMd.trim() || href;
        return /^https?:\/\//i.test(href) ? `[${label}](${href})` : label;
      }
      case "BLOCKQUOTE": {
        const quoted = childrenMd
          .trim()
          .split("\n")
          .map((l) => `> ${l}`)
          .join("\n");
        return `\n\n${quoted}\n\n`;
      }
      default:
        return childrenMd;
    }
  }

  function cleanMd(md) {
    const lines = md
      .replace(/[ \t]+\n/g, "\n")
      .split("\n")
      .filter((line) => !NOISE_TEXT_RE.test(line.trim()));
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function extractChatTurns() {
    // 1. ChatGPT 风格
    const roleNodes = [...document.querySelectorAll("[data-message-author-role]")];
    if (roleNodes.length) {
      return roleNodes
        .map((el) => {
          const role =
            el.getAttribute("data-message-author-role") === "user" ? "User" : "Assistant";
          const markdown = cleanMd(nodeToMd(el));
          return markdown ? { role, markdown } : null;
        })
        .filter(Boolean);
    }

    // 2. Claude 风格（常见对话块兜底）
    const claudeNodes = [
      ...document.querySelectorAll("[data-testid='user-message'], .font-claude-response")
    ];
    if (claudeNodes.length) {
      return claudeNodes
        .map((el) => {
          const isUser = el.matches("[data-testid='user-message']");
          const markdown = cleanMd(nodeToMd(el));
          return markdown ? { role: isUser ? "User" : "Assistant", markdown } : null;
        })
        .filter(Boolean);
    }

    // 3. Gemini 风格（常见轮次容器兜底）
    const geminiTurns = [...document.querySelectorAll("user-query, model-response")];
    if (geminiTurns.length) {
      return geminiTurns
        .map((el) => {
          const role = el.tagName.toLowerCase() === "user-query" ? "User" : "Assistant";
          const markdown = cleanMd(nodeToMd(el));
          return markdown ? { role, markdown } : null;
        })
        .filter(Boolean);
    }

    return [];
  }

  window.__extractAiThread = function () {
    const title = document.title || "AI Thread Export";
    const turns = extractChatTurns();
    return {
      title,
      url: location.href,
      turns,
      unsupported: turns.length === 0
    };
  };
})();