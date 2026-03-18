/**
 * service_worker.js — MV3 background service worker
 * Manages compareList in chrome.storage.local
 */

const STORAGE_KEY = "compareList";
const MENU_ID = "add-to-compare";

// Context menu setup
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "グラム単価チェッカー：リストに追加",
      contexts: ["page"],
      documentUrlPatterns: [
        "https://*.amazon.co.jp/dp/*",
        "https://*.amazon.co.jp/*/dp/*",
        "https://*.amazon.co.jp/gp/product/*",
      ],
    });
  });
});

chrome.contextMenus.onClicked.addListener((_info, tab) => {
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "GET_PRODUCT_INFO" }, (res) => {
    if (chrome.runtime.lastError || !res?.ok) return;
    handleAdd(res.data);
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const { type } = message;

  const dispatch = async () => {
    if (type === "ADD_PRODUCT") return handleAdd(message.data);
    if (type === "GET_LIST")    return handleGet();
    if (type === "REMOVE_PRODUCT") return handleRemove(message.asin);
    if (type === "CLEAR_LIST") return handleClear();
    if (type === "EXPORT_TO_SHEETS") return handleExportToSheets(message.spreadsheetId);
    return null; // unknown — no response
  };

  const result = dispatch();
  if (result === null) return false; // synchronous null = unknown type

  result
    .then((res) => { if (res !== null) sendResponse(res); })
    .catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true; // keep channel open for async sendResponse
});

async function getList() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] ?? [];
}

async function handleAdd(product) {
  const list = await getList();
  if (list.some((p) => p.asin === product.asin)) {
    return { ok: false, error: "duplicate" };
  }
  list.push(product);
  await chrome.storage.local.set({ [STORAGE_KEY]: list });
  return { ok: true };
}

async function handleGet() {
  const list = await getList();
  return { ok: true, list };
}

async function handleRemove(asin) {
  const list = await getList();
  await chrome.storage.local.set({
    [STORAGE_KEY]: list.filter((p) => p.asin !== asin),
  });
  return { ok: true };
}

async function handleClear() {
  await chrome.storage.local.set({ [STORAGE_KEY]: [] });
  return { ok: true };
}

async function handleExportToSheets(spreadsheetId) {
  // 1. Authenticate
  let token;
  try {
    token = await new Promise((resolve, reject) => {
      chrome.identity.getAuthToken({ interactive: true }, (t) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(t);
      });
    });
  } catch (_) {
    return { ok: false, error: "auth_failed", detail: "Google認証に失敗しました" };
  }

  // 2. Get compare list
  const list = await getList();
  if (list.length === 0) {
    return { ok: false, error: "empty_list", detail: "比較リストが空です" };
  }

  // 3. Build rows: [記録日時, 商品名, 価格(円), 容量, 単位, 単価, URL]
  const now = new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
  const rows = list.map((item) => [
    now,
    item.originalTitle,
    item.price,
    item.qty,
    item.unitLabel,
    item.unitPrice,
    item.url ?? "",
  ]);

  // 4. Call Sheets API values.append
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/A1:G1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values: rows }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    return { ok: false, error: "api_error", detail };
  }

  return { ok: true, count: rows.length };
}
