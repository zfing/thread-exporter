const statusEl = document.getElementById("status");

async function extractThread() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab");

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"]
  });

  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => window.__extractAiThread?.()
  });

  if (!result?.turns?.length) {
    throw new Error("未识别到对话块，可先在 content.js 补站点选择器");
  }
  return result;
}

document.getElementById("copyMd").addEventListener("click", async () => {
  try {
    statusEl.textContent = "提取中...";
    const data = await extractThread();
    const md = data.turns
      .map((t) => `## ${t.role}\n\n${t.markdown}`)
      .join("\n\n---\n\n");
    await navigator.clipboard.writeText(`# ${data.title}\n\n${md}`);
    statusEl.textContent = `已复制 ${data.turns.length} 段`;
  } catch (err) {
    statusEl.textContent = err.message;
  }
});

document.getElementById("openPreview").addEventListener("click", async () => {
  try {
    statusEl.textContent = "生成预览...";
    const data = await extractThread();
    await chrome.storage.local.set({ latestExport: data });
    await chrome.tabs.create({ url: chrome.runtime.getURL("preview.html") });
  } catch (err) {
    statusEl.textContent = err.message;
  }
});