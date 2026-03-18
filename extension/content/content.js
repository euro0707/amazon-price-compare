// content.js - Amazon product detail page content script
// Responds to GET_PRODUCT_INFO messages from popup.js

"use strict";

// Scoped to buy-box containers first to avoid reference/variation prices
const PRICE_SELECTORS = [
  "#corePrice_feature_div .a-price .a-offscreen",
  "#corePriceDisplay_desktop_feature_div .a-price .a-offscreen",
  "#corePriceDisplay_desktop_feature_div .a-price-whole",
  "#apex_offerDisplay_desktop .a-price .a-offscreen",
  "#corePrice_desktop .a-price .a-offscreen",
  ".a-price .a-offscreen",   // broad fallback
  ".a-price-whole",
];

const QTY_KEYS = ["内容量", "正味量", "容量", "グラム数", "net content"];

function extractAsin() {
  const match = window.location.pathname.match(/\/(?:dp|product)\/([A-Z0-9]{10})/i);
  return match ? match[1] : null;
}

function extractTitle() {
  return document.querySelector("#productTitle")?.textContent?.trim() ?? null;
}

function extractPrice() {
  for (const selector of PRICE_SELECTORS) {
    const el = document.querySelector(selector);
    if (!el) continue;
    const raw = el.textContent ?? "";
    const cleaned = raw.replace(/[¥円,\s]/g, "");
    const value = parseFloat(cleaned);
    if (!isNaN(value) && value > 0) return value;
  }
  return null;
}

function extractQtyHint() {
  // 1. #productDetails_techSpec_section_1
  const techRows = document.querySelectorAll(
    "#productDetails_techSpec_section_1 tr"
  );
  for (const row of techRows) {
    const th = row.querySelector("th")?.textContent?.trim() ?? "";
    if (QTY_KEYS.some((k) => th.toLowerCase().includes(k.toLowerCase()))) {
      return row.querySelector("td")?.textContent?.trim() ?? null;
    }
  }

  // 2. #productDetails_detailBullets_sections1
  const bulletRows = document.querySelectorAll(
    "#productDetails_detailBullets_sections1 tr"
  );
  for (const row of bulletRows) {
    const th = row.querySelector("th")?.textContent?.trim() ?? "";
    if (QTY_KEYS.some((k) => th.toLowerCase().includes(k.toLowerCase()))) {
      return row.querySelector("td")?.textContent?.trim() ?? null;
    }
  }

  // 3. #detailBullets_feature_div li elements ("内容量 ‏ : ‎ 625グラム" format)
  const liItems = document.querySelectorAll(
    "#detailBullets_feature_div li"
  );
  for (const li of liItems) {
    const text = li.textContent ?? "";
    if (QTY_KEYS.some((k) => text.toLowerCase().includes(k.toLowerCase()))) {
      const parts = text.split(/[:\u200e\u200f]+/);
      if (parts.length >= 2) {
        return parts[parts.length - 1].trim();
      }
    }
  }

  return null;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "GET_PRODUCT_INFO") return false;

  if (!window.location.pathname.match(/\/(dp|product)\//)) {
    sendResponse({ ok: false, error: "not_product_page" });
    return true;
  }

  if (typeof window.AmazonParser === "undefined") {
    sendResponse({ ok: false, error: "parser_not_loaded" });
    return true;
  }

  const asin = extractAsin();
  const title = extractTitle();
  const price = extractPrice();

  if (price === null) {
    sendResponse({ ok: false, error: "price_not_found" });
    return true;
  }

  const qtyHint = extractQtyHint();
  const searchText = [title, qtyHint].filter(Boolean).join(" ");
  const parsed = window.AmazonParser.extractQuantity(searchText);

  if (!parsed || parsed.qty == null) {
    sendResponse({ ok: false, error: "qty_not_parseable" });
    return true;
  }

  const unitPrice =
    parsed.qty > 0
      ? Math.round((price / parsed.qty) * 1000) / 1000
      : null;

  sendResponse({
    ok: true,
    data: {
      title,
      originalTitle: title,
      price,
      asin,
      qty: parsed.qty,
      unitLabel: parsed.unitLabel,
      unitPrice,
    },
  });

  return true;
});
