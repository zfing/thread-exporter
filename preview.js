function appendInline(parent, text) {
  // 支持 **bold**, *italic*, `code`, [label](url)
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.append(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith("**")) {
      const el = document.createElement("strong");
      el.textContent = token.slice(2, -2);
      parent.append(el);
    } else if (token.startsWith("*")) {
      const el = document.createElement("em");
      el.textContent = token.slice(1, -1);
      parent.append(el);
    } else if (token.startsWith("`")) {
      const el = document.createElement("code");
      el.textContent = token.slice(1, -1);
      parent.append(el);
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (linkMatch) {
        const a = document.createElement("a");
        a.href = linkMatch[2];
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = linkMatch[1];
        parent.append(a);
      } else {
        parent.append(document.createTextNode(token));
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.append(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderMarkdown(md) {
  const root = document.createElement("div");
  root.className = "md";
  const lines = (md || "").split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 代码块
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      if (lang) code.dataset.lang = lang;
      code.textContent = buf.join("\n");
      pre.append(code);
      root.append(pre);
      continue;
    }

    // 空行
    if (!line.trim()) {
      i++;
      continue;
    }

    // 分割线
    if (/^---+$/.test(line.trim())) {
      root.append(document.createElement("hr"));
      i++;
      continue;
    }

    // 标题
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const h = document.createElement(`h${hMatch[1].length}`);
      appendInline(h, hMatch[2]);
      root.append(h);
      i++;
      continue;
    }

    // 表格
    if (line.trim().startsWith("|") && i + 1 < lines.length && /^\|\s*---/.test(lines[i + 1].trim())) {
      const parseRow = (r) =>
        r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const table = document.createElement("table");
      const thead = document.createElement("thead");
      const headTr = document.createElement("tr");
      for (const cell of parseRow(line)) {
        const th = document.createElement("th");
        appendInline(th, cell);
        headTr.append(th);
      }
      thead.append(headTr);
      table.append(thead);

      const tbody = document.createElement("tbody");
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const tr = document.createElement("tr");
        for (const cell of parseRow(lines[i])) {
          const td = document.createElement("td");
          appendInline(td, cell);
          tr.append(td);
        }
        tbody.append(tr);
        i++;
      }
      table.append(tbody);
      root.append(table);
      continue;
    }

    // 引用
    if (line.trim().startsWith(">")) {
      const buf = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const bq = document.createElement("blockquote");
      appendInline(bq, buf.join(" "));
      root.append(bq);
      continue;
    }

    // 无序/有序列表
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const isOrdered = /^\s*\d+\.\s+/.test(line);
      const list = document.createElement(isOrdered ? "ol" : "ul");
      const itemRe = isOrdered ? /^\s*\d+\.\s+(.+)$/ : /^\s*[-*]\s+(.+)$/;
      while (i < lines.length && itemRe.test(lines[i])) {
        const li = document.createElement("li");
        appendInline(li, lines[i].match(itemRe)[1]);
        list.append(li);
        i++;
      }
      root.append(list);
      continue;
    }

    // 普通段落
    const p = document.createElement("p");
    appendInline(p, line.trim());
    root.append(p);
    i++;
  }

  return root;
}

(async () => {
  const { latestExport } = await chrome.storage.local.get("latestExport");
  if (!latestExport) return;

  document.getElementById("title").textContent = latestExport.title;
  document.getElementById("meta").textContent = latestExport.url || "";
  const container = document.getElementById("turns");

  for (const turn of latestExport.turns) {
    const wrap = document.createElement("div");
    wrap.className = "turn";

    const role = document.createElement("div");
    role.className = "role";
    role.textContent = turn.role;

    wrap.append(role, renderMarkdown(turn.markdown));
    container.append(wrap);
  }

  document.getElementById("printBtn").addEventListener("click", () => window.print());
  document.getElementById("copyAllMd").addEventListener("click", async () => {
    const md = latestExport.turns
      .map((t) => `## ${t.role}\n\n${t.markdown}`)
      .join("\n\n---\n\n");
    await navigator.clipboard.writeText(`# ${latestExport.title}\n\n${md}`);
  });
})();