/**
 * parser.js — Amazon product quantity extractor & unit price calculator
 * JS port of parser.py
 * Exposed as window.AmazonParser
 */
(function () {
  // Normalize full-width chars to half-width (digits, letters, decimal point)
  function normalizeDigits(str) {
    return str
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/．/g, ".")   // full-width decimal point
      .replace(/[ｋＫ]/g, "k")
      .replace(/[ｇＧ]/g, "g")
      .replace(/[ｌＬ]/g, "l")
      .replace(/[ｍＭ]/g, "m");
  }

  // Convert amount + unit string to grams (or ml)
  function toGrams(amount, unit) {
    unit = unit.toLowerCase();
    if (unit === "kg") return amount * 1000;
    if (unit === "g") return amount;
    if (unit === "l") return amount * 1000;
    if (unit === "ml") return amount;
    return amount;
  }

  /**
   * Extract quantity from product title.
   * @param {string} title
   * @returns {{ qty: number, unitLabel: string } | null}
   */
  function extractQuantity(title) {
    const normalized = normalizeDigits(title).toLowerCase();

    // Pattern 1: "625g×6袋", "2.1kg×3本", "500ml×4本"
    // Full/half-width x variants: ×xXｘＸ×
    const multiRe =
      /(\d+(?:\.\d+)?)\s*([kgml]{1,2})\s*[×xｘＸ×]\s*(\d+)/gi;
    let m;
    while ((m = multiRe.exec(normalized)) !== null) {
      const amount = parseFloat(m[1]);
      const unit = m[2].toLowerCase();
      const count = parseInt(m[3], 10);
      if (!isValidUnit(unit)) continue;
      const total = toGrams(amount, unit) * count;
      return { qty: total, unitLabel: unitLabel(unit) };
    }

    // Pattern 2: "2.1kg", "625g", "1.5l", "500ml"
    const singleRe = /(\d+(?:\.\d+)?)\s*([kgml]{1,2})\b/gi;
    while ((m = singleRe.exec(normalized)) !== null) {
      const amount = parseFloat(m[1]);
      const unit = m[2].toLowerCase();
      if (!isValidUnit(unit)) continue;
      const total = toGrams(amount, unit);
      return { qty: total, unitLabel: unitLabel(unit) };
    }

    // Pattern 3: "40回分", "45回"
    const washRe = /(\d+)\s*(?:回分?|wash)/i;
    const wm = washRe.exec(normalized);
    if (wm) {
      return { qty: parseFloat(wm[1]), unitLabel: "円/回" };
    }

    return null;
  }

  function isValidUnit(unit) {
    return ["kg", "g", "l", "ml"].includes(unit);
  }

  function unitLabel(unit) {
    return unit === "g" || unit === "kg" ? "円/g" : "円/ml";
  }

  /**
   * Calculate unit price.
   * @param {number} price
   * @param {number} qty
   * @returns {number} rounded to 3 decimal places
   */
  function calcUnitPrice(price, qty) {
    return Math.round((price / qty) * 1000) / 1000;
  }

  window.AmazonParser = { extractQuantity, calcUnitPrice };
})();
