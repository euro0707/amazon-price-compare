"""Amazon product unit-price comparator — just paste URLs."""
import sys

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import argparse
from rich.console import Console
from rich.table import Table
from rich import box

from scraper import fetch_products_by_urls
from parser import enrich


console = Console()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Amazon JP 単価比較 — URLを並べて貼るだけ",
        usage="python main.py <URL1> <URL2> ... [--no-headless]",
    )
    parser.add_argument("urls", nargs="+", help="比較したい Amazon 商品の URL")
    parser.add_argument("--no-headless", action="store_true", help="ブラウザを表示する")
    args = parser.parse_args()

    headless = not args.no_headless

    console.print(f"\n[bold cyan]{len(args.urls)} 件の商品を取得中...[/]\n")
    raw = fetch_products_by_urls(args.urls, headless=headless)

    if not raw:
        console.print("[red]商品を取得できませんでした。--no-headless を試してください。[/]")
        sys.exit(1)

    products = enrich(raw)
    if not products:
        console.print("[yellow]容量情報を解析できた商品がありませんでした。[/]")
        for p in raw:
            console.print(f"  [dim]{p['title'][:80]}[/]")
        sys.exit(1)

    # Group by unit and sort cheapest first
    by_unit: dict[str, list] = {}
    for p in products:
        by_unit.setdefault(p["unit_label"], []).append(p)

    for unit_label, items in by_unit.items():
        items.sort(key=lambda x: x["unit_price"])
        _print_table(items, unit_label)


def _print_table(items: list[dict], unit_label: str) -> None:
    table = Table(
        title=f"[bold]単価比較 ({unit_label})[/]",
        box=box.SIMPLE_HEAD,
        show_lines=False,
        expand=True,
    )
    table.add_column("順位", justify="right", style="dim", width=4)
    table.add_column("商品名", style="white", ratio=6)
    table.add_column("価格 (円)", justify="right", style="yellow", width=10)
    table.add_column("容量", justify="right", style="cyan", width=12)
    table.add_column(unit_label, justify="right", style="bold green", width=10)
    table.add_column("URL", style="dim blue", ratio=3)

    for rank, p in enumerate(items, start=1):
        qty_str = _fmt_qty(p["quantity"], p["unit_label"])
        display_title = p.get("original_title", p["title"])
        url = f"https://www.amazon.co.jp/dp/{p['asin']}" if p["asin"] else ""
        table.add_row(
            str(rank),
            _truncate(display_title, 55),
            f"{p['price']:,.0f}",
            qty_str,
            f"{p['unit_price']:.3f}",
            url,
        )

    console.print(table)


def _fmt_qty(qty: float, unit_label: str) -> str:
    if unit_label == "円/g":
        return f"{qty/1000:.3f} kg" if qty >= 1000 else f"{qty:.0f} g"
    if unit_label == "円/ml":
        return f"{qty/1000:.3f} L" if qty >= 1000 else f"{qty:.0f} ml"
    return f"{qty:.0f} 回"


def _truncate(text: str, max_len: int) -> str:
    return text if len(text) <= max_len else text[: max_len - 1] + "..."


if __name__ == "__main__":
    main()
