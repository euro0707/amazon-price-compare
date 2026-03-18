// popup.js

let currentTab = null;

document.addEventListener("DOMContentLoaded", async () => {
  // 1. Get current tab URL
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;

  // 2. Show "add" button only on Amazon /dp/ pages
  if (tab.url?.match(/amazon\.co\.jp(\/dp\/|.*\/(dp|product)\/)/)) {
    document.getElementById("add-section").style.display = "flex";
  }

  // 3. Restore saved spreadsheet ID
  const stored = await chrome.storage.local.get("sheetsConfig");
  if (stored.sheetsConfig?.spreadsheetId) {
    document.getElementById("input-sheet-id").value = stored.sheetsConfig.spreadsheetId;
  }

  // 4. Render existing list
  await refreshTable();
});

// "Add this product" button
document.getElementById("btn-add").addEventListener("click", async () => {
  const btnAdd = document.getElementById("btn-add");
  const statusMsg = document.getElementById("status-msg");

  // 1. Disable button
  btnAdd.disabled = true;
  statusMsg.textContent = "";
  statusMsg.className = "";

  try {
    // 2. Ask content.js for product info
    const res = await chrome.tabs.sendMessage(currentTab.id, { type: "GET_PRODUCT_INFO" });

    // 3. Handle error responses
    if (!res || res.ok === false) {
      const errorCode = res?.error ?? "unknown";
      const errorMessages = {
        price_not_found: "価格を取得できませんでした",
        qty_not_parseable: "容量を解析できませんでした。商品名に「625g」のような記載が必要です",
        not_product_page: "Amazon商品ページで使用してください",
        parser_not_loaded: "ページを再読み込みしてください",
      };
      statusMsg.textContent = errorMessages[errorCode] ?? "不明なエラーが発生しました";
      statusMsg.className = "error";
      return;
    }

    // 4. Send product data to background
    const addRes = await chrome.runtime.sendMessage({ type: "ADD_PRODUCT", data: res.data });

    // 5. Handle duplicate
    if (addRes?.error === "duplicate") {
      statusMsg.textContent = "この商品は既に追加済みです";
      statusMsg.className = "error";
      return;
    }

    // 6. Success: refresh table
    statusMsg.textContent = "追加しました";
    statusMsg.className = "success";
    await refreshTable();
  } catch (err) {
    document.getElementById("status-msg").textContent = "エラーが発生しました";
    document.getElementById("status-msg").className = "error";
  } finally {
    // 7. Re-enable button
    btnAdd.disabled = false;
  }
});

// Refresh the comparison table
async function refreshTable() {
  const res = await chrome.runtime.sendMessage({ type: "GET_LIST" });
  const list = res?.list ?? [];

  const tbody = document.getElementById("compare-tbody");
  const emptyMsg = document.getElementById("empty-msg");

  tbody.innerHTML = "";

  if (list.length === 0) {
    emptyMsg.style.display = "block";
    return;
  }

  emptyMsg.style.display = "none";

  // Sort by unit price ascending
  list.sort((a, b) => a.unitPrice - b.unitPrice);

  // Render table rows
  list.forEach((item, index) => {
    const rank = index + 1;
    const isTop = rank === 1;
    const truncatedTitle = item.originalTitle.length > 55
      ? item.originalTitle.slice(0, 55) + "…"
      : item.originalTitle;

    const tr = document.createElement("tr");
    if (isTop) tr.classList.add("rank-top");

    tr.innerHTML = `
      <td>${rank}</td>
      <td class="col-title" title="${escapeHtml(item.originalTitle)}">${escapeHtml(truncatedTitle)}</td>
      <td>${item.price.toLocaleString()}円</td>
      <td>${fmtQty(item.qty, item.unitLabel)}</td>
      <td class="col-unit-price">${item.unitPrice.toFixed(2)} ${escapeHtml(item.unitLabel)}</td>
      <td><button class="btn-remove" data-asin="${escapeHtml(item.asin)}">削除</button></td>
    `;

    tbody.appendChild(tr);
  });
}

// Format quantity for display
function fmtQty(qty, unitLabel) {
  if (unitLabel === "円/g") return qty >= 1000 ? `${(qty / 1000).toFixed(3)} kg` : `${qty} g`;
  if (unitLabel === "円/ml") return qty >= 1000 ? `${(qty / 1000).toFixed(3)} L` : `${qty} ml`;
  return `${qty} 回`;
}

// Escape HTML special characters
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Delete button (event delegation)
document.getElementById("compare-table").addEventListener("click", async (e) => {
  if (e.target.classList.contains("btn-remove")) {
    await chrome.runtime.sendMessage({ type: "REMOVE_PRODUCT", asin: e.target.dataset.asin });
    await refreshTable();
  }
});

// Clear list button
document.getElementById("btn-clear").addEventListener("click", async () => {
  if (confirm("比較リストをクリアしますか？")) {
    await chrome.runtime.sendMessage({ type: "CLEAR_LIST" });
    await refreshTable();
  }
});

// Sheets: export button
document.getElementById("btn-export-sheets").addEventListener("click", async () => {
  const sheetsMsg = document.getElementById("sheets-msg");
  const btnExport = document.getElementById("btn-export-sheets");

  sheetsMsg.textContent = "";
  sheetsMsg.className = "";

  const stored = await chrome.storage.local.get("sheetsConfig");
  const spreadsheetId = stored.sheetsConfig?.spreadsheetId;

  if (!spreadsheetId) {
    sheetsMsg.textContent = "スプレッドシートIDを設定してください（⚙ボタン）";
    sheetsMsg.className = "error";
    return;
  }

  btnExport.disabled = true;
  sheetsMsg.textContent = "書き出し中...";

  const res = await chrome.runtime.sendMessage({ type: "EXPORT_TO_SHEETS", spreadsheetId });

  btnExport.disabled = false;

  if (res?.ok) {
    sheetsMsg.textContent = `${res.count}件を書き出しました`;
    sheetsMsg.className = "success";
  } else {
    const messages = {
      auth_failed: "Google認証に失敗しました",
      empty_list: "比較リストが空です",
      api_error: `APIエラー: ${res?.detail ?? ""}`,
    };
    sheetsMsg.textContent = messages[res?.error] ?? "エラーが発生しました";
    sheetsMsg.className = "error";
  }
});

// Sheets: config toggle button
document.getElementById("btn-config-sheets").addEventListener("click", () => {
  const configPanel = document.getElementById("sheets-config");
  const isVisible = configPanel.style.display === "flex";
  configPanel.style.display = isVisible ? "none" : "flex";
});

// Sheets: save ID button
document.getElementById("btn-save-sheet-id").addEventListener("click", async () => {
  const id = document.getElementById("input-sheet-id").value.trim();
  if (id) {
    await chrome.storage.local.set({ sheetsConfig: { spreadsheetId: id } });
  }
  document.getElementById("sheets-config").style.display = "none";
});

// Sheets: cancel button
document.getElementById("btn-cancel-sheet-id").addEventListener("click", () => {
  document.getElementById("sheets-config").style.display = "none";
});
