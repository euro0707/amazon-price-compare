"""Unit tests for quantity parser."""
import pytest
from parser import extract_quantity, calc_unit_price


@pytest.mark.parametrize("title, expected_g, expected_label", [
    # 掛け算パターン
    ("アリエール 超抗菌プレミアム 625g×6袋", 3750.0, "円/g"),
    ("ボールド 洗濯洗剤 液体 1.5kg×3本", 4500.0, "円/g"),
    ("アタック 洗濯洗剤 500ml×4本", 2000.0, "円/ml"),
    # 単体パターン
    ("ナノックス 洗濯洗剤 液体 2.1kg", 2100.0, "円/g"),
    ("アリエール 洗濯洗剤 液体 770g", 770.0, "円/g"),
    ("花王 アタック ゼロ 1L", 1000.0, "円/ml"),
    ("ダウニー 柔軟剤 750ml", 750.0, "円/ml"),
    # 回数パターン
    ("アリエール 洗濯洗剤 40回分", 40.0, "円/回"),
])
def test_extract_quantity(title, expected_g, expected_label):
    qty, label = extract_quantity(title)
    assert label == expected_label, f"label mismatch for: {title!r}"
    assert qty == pytest.approx(expected_g, rel=0.01), f"qty mismatch for: {title!r}"


def test_extract_quantity_no_unit():
    qty, label = extract_quantity("洗濯洗剤 詰め替え用")
    assert qty is None
    assert label == ""


def test_calc_unit_price():
    assert calc_unit_price(1000, 2000) == pytest.approx(0.5, rel=0.01)
    assert calc_unit_price(598, 770) == pytest.approx(0.776, rel=0.01)
