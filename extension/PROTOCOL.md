# Message Protocol (全エージェント共通インターフェース)

## popup.js → content.js (chrome.tabs.sendMessage)

### GET_PRODUCT_INFO
現在開いているAmazonページから商品情報を取得する。

Request:
```json
{ "type": "GET_PRODUCT_INFO" }
```

Response (成功):
```json
{
  "ok": true,
  "data": {
    "title": "アリエール 洗濯洗剤 液体 詰め替え 860g×6袋",
    "originalTitle": "アリエール 洗濯洗剤 液体 詰め替え 860g×6袋",
    "price": 2442,
    "asin": "B0CSFNT7WH",
    "qty": 5160,
    "unitLabel": "円/g",
    "unitPrice": 0.473
  }
}
```

Response (失敗 / 容量解析不可):
```json
{
  "ok": false,
  "error": "price_not_found" | "qty_not_parseable" | "not_product_page"
}
```

---

## popup.js → service_worker.js (chrome.runtime.sendMessage)

### ADD_PRODUCT
```json
{
  "type": "ADD_PRODUCT",
  "data": { ...GET_PRODUCT_INFO の data と同じ形式 }
}
```
Response: `{ "ok": true }` または `{ "ok": false, "error": "duplicate" }`

### GET_LIST
```json
{ "type": "GET_LIST" }
```
Response: `{ "ok": true, "list": [ ...data配列... ] }`

### REMOVE_PRODUCT
```json
{ "type": "REMOVE_PRODUCT", "asin": "B0CSFNT7WH" }
```
Response: `{ "ok": true }`

### CLEAR_LIST
```json
{ "type": "CLEAR_LIST" }
```
Response: `{ "ok": true }`

---

## Storage スキーマ

chrome.storage.local キー: `"compareList"`
値: 上記 data オブジェクトの配列

---

## parser.js エクスポート (lib/parser.js)

```javascript
// グローバルに公開（content.js, test_parser.html から window.AmazonParser で参照）
window.AmazonParser = {
  extractQuantity(title),   // returns { qty: number, unitLabel: string } | null
  calcUnitPrice(price, qty) // returns number (3桁丸め)
};
```
