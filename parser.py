"""Extract quantity/weight from product titles and calculate unit price."""
import re


# Unit conversion to grams
UNIT_TO_G = {
    "kg": 1000,
    "g": 1,
    "l": 1000,    # 1L = 1000ml (density ~1 for liquid detergent)
    "ml": 1,
    "ml": 1,
}

# Patterns for quantity extraction from title
# Handles: 625g, 2.1kg, 1.5L, 500ml, 3枚, 45回
_AMOUNT_PATTERN = re.compile(
    r"""
    (?:
        # e.g. 625g×6袋, 2.1kg×3本, 500ml×4本 (full/half-width x and ×)
        (\d+(?:\.\d+)?)\s*([kKgGlLmM][gGlL]?)\s*[×xXｘＸ×]\s*(\d+)
        |
        # e.g. 2.1kg, 625g, 1.5L, 500ml
        (\d+(?:\.\d+)?)\s*([kKgGlLmM][gGlL]?)
    )
    """,
    re.VERBOSE,
)

_COUNT_PATTERN = re.compile(r"(\d+)\s*(?:枚|個|包|袋|本|缶|ボトル)(?:[入り]?)")
_WASH_PATTERN = re.compile(r"(\d+)\s*(?:回分?|wash)")


def extract_quantity(title: str) -> tuple[float | None, str]:
    """
    Returns (total_grams, unit_label).
    unit_label is like '円/g' or '円/ml' or '円/回'.
    Returns (None, '') if cannot parse.
    """
    lower = title.lower()

    # Try "Xg × N" or "XL × N" pattern first
    for m in _AMOUNT_PATTERN.finditer(lower):
        if m.group(1) and m.group(2) and m.group(3):
            # multiplied pattern
            amount = float(m.group(1))
            unit = m.group(2).lower()
            count = int(m.group(3))
            total_g = _to_grams(amount, unit) * count
            label = "円/g" if unit in ("g", "kg") else "円/ml"
            return total_g, label
        elif m.group(4) and m.group(5):
            # single amount
            amount = float(m.group(4))
            unit = m.group(5).lower()
            total_g = _to_grams(amount, unit)
            label = "円/g" if unit in ("g", "kg") else "円/ml"
            return total_g, label

    # Fallback: 回分
    wash_m = _WASH_PATTERN.search(lower)
    if wash_m:
        return float(wash_m.group(1)), "円/回"

    return None, ""


def _to_grams(amount: float, unit: str) -> float:
    unit = unit.lower().replace(" ", "")
    if unit == "kg":
        return amount * 1000
    if unit == "g":
        return amount
    if unit == "l":
        return amount * 1000
    if unit in ("ml",):
        return amount
    return amount


def calc_unit_price(price: float, quantity: float) -> float:
    return round(price / quantity, 3)


def enrich(products: list[dict]) -> list[dict]:
    """Add quantity_g, unit_label, unit_price to each product dict."""
    enriched = []
    for p in products:
        qty, label = extract_quantity(p["title"])
        if qty is None or qty == 0:
            continue
        unit_price = calc_unit_price(p["price"], qty)
        enriched.append({**p, "quantity": qty, "unit_label": label, "unit_price": unit_price})
    return enriched
