"""Amazon product scraper using Selenium (real Chrome browser)."""
import re
import time
import random
from bs4 import BeautifulSoup
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


BASE_URL = "https://www.amazon.co.jp"


def _make_driver(headless: bool = True) -> webdriver.Chrome:
    opts = Options()
    if headless:
        opts.add_argument("--headless=new")
    opts.add_argument("--lang=ja-JP")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-blink-features=AutomationControlled")
    opts.add_experimental_option("excludeSwitches", ["enable-automation"])
    opts.add_experimental_option("useAutomationExtension", False)
    opts.add_argument(
        "user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/123.0.0.0 Safari/537.36"
    )
    driver = webdriver.Chrome(options=opts)
    driver.execute_script(
        "Object.defineProperty(navigator, 'webdriver', {get: () => undefined})"
    )
    return driver


def search_amazon(keyword: str, pages: int = 2, headless: bool = True) -> list[dict]:
    """Search Amazon Japan and return raw product dicts."""
    driver = _make_driver(headless=headless)
    results = []

    try:
        for page in range(1, pages + 1):
            from urllib.parse import quote
            url = f"{BASE_URL}/s?k={quote(keyword)}&page={page}"
            driver.get(url)

            # Wait for search results to load
            try:
                WebDriverWait(driver, 10).until(
                    EC.presence_of_element_located(
                        (By.CSS_SELECTOR, '[data-component-type="s-search-result"]')
                    )
                )
            except Exception:
                print(f"[warn] Page {page}: results did not load (possible block)")
                break

            # Check for CAPTCHA
            if _is_blocked(driver):
                print("[warn] Amazon detected automation. Try running with --no-headless.")
                break

            soup = BeautifulSoup(driver.page_source, "html.parser")
            items = soup.select('[data-component-type="s-search-result"]')

            for item in items:
                product = _parse_item(item)
                if product:
                    results.append(product)

            time.sleep(random.uniform(1.5, 3.0))
    finally:
        driver.quit()

    return results


def _is_blocked(driver: webdriver.Chrome) -> bool:
    title = driver.title.lower()
    return "robot" in title or "captcha" in title or "sorry" in title


def _parse_item(item) -> dict | None:
    """Extract title and price from a search result item."""
    # Amazon search result title: prefer data-cy="title-recipe" span, fallback to .a-text-normal
    title_el = item.select_one('[data-cy="title-recipe"] span') or item.select_one(".a-text-normal")
    if not title_el:
        return None
    title = title_el.get_text(strip=True)

    price_whole = item.select_one(".a-price-whole")
    price_frac = item.select_one(".a-price-fraction")
    if not price_whole:
        return None

    price_str = price_whole.get_text(strip=True).replace(",", "").replace(".", "")
    frac_str = price_frac.get_text(strip=True) if price_frac else "0"
    try:
        price = float(price_str) + float(frac_str) / 100
    except ValueError:
        return None

    asin = item.get("data-asin", "")

    return {"title": title, "price": price, "asin": asin}


# ---- URL-based product fetching ----

_ASIN_RE = re.compile(r"/dp/([A-Z0-9]{10})")


def extract_asin(url: str) -> str | None:
    """Extract ASIN from an Amazon product URL."""
    m = _ASIN_RE.search(url)
    return m.group(1) if m else None


def fetch_products_by_urls(urls: list[str], headless: bool = True) -> list[dict]:
    """Fetch product info (title, price, quantity hint) from individual product URLs."""
    driver = _make_driver(headless=headless)
    results = []

    try:
        for url in urls:
            asin = extract_asin(url)
            # Normalize URL to clean dp page
            clean_url = f"{BASE_URL}/dp/{asin}" if asin else url

            driver.get(clean_url)
            try:
                WebDriverWait(driver, 12).until(
                    EC.presence_of_element_located((By.ID, "productTitle"))
                )
            except Exception:
                print(f"[warn] Could not load: {clean_url}")
                continue

            if _is_blocked(driver):
                print("[warn] Amazon blocked the request.")
                break

            soup = BeautifulSoup(driver.page_source, "html.parser")
            product = _parse_product_page(soup, asin or "")
            if product:
                results.append(product)

            time.sleep(random.uniform(1.5, 2.5))
    finally:
        driver.quit()

    return results


def _parse_product_page(soup: BeautifulSoup, asin: str) -> dict | None:
    """Extract title, price, and quantity hint from a product detail page."""
    # Title
    title_el = soup.select_one("#productTitle")
    if not title_el:
        return None
    title = title_el.get_text(strip=True)

    # Price: try multiple selectors in order of preference
    price = _extract_price(soup)
    if price is None:
        return None

    # Quantity hint: try product detail table first ("内容量", "正味量", "容量", "グラム数")
    qty_hint = _extract_qty_from_details(soup)

    # Build title with qty_hint appended if found (helps parser.py)
    enriched_title = f"{title} {qty_hint}" if qty_hint else title

    return {"title": enriched_title, "price": price, "asin": asin, "original_title": title}


def _extract_price(soup: BeautifulSoup) -> float | None:
    """Try various Amazon price selectors."""
    selectors = [
        "#priceblock_dealprice",
        "#priceblock_ourprice",
        ".a-price .a-offscreen",   # screen-reader price (clean format)
        "#corePriceDisplay_desktop_feature_div .a-price-whole",
        ".a-price-whole",
    ]
    for sel in selectors:
        el = soup.select_one(sel)
        if not el:
            continue
        text = el.get_text(strip=True).replace(",", "").replace("¥", "").replace("円", "").strip()
        # ".a-offscreen" may give "¥1,234" → strip non-digit except dot
        text = re.sub(r"[^\d.]", "", text)
        if not text:
            continue
        try:
            return float(text)
        except ValueError:
            continue
    return None


_DETAIL_KEYWORDS = ["内容量", "正味量", "容量", "グラム数", "net content", "capacity", "liquid volume"]


def _extract_qty_from_details(soup: BeautifulSoup) -> str:
    """Look for quantity info in product detail tables."""
    # Check both tech-spec table and detail bullets table
    for table in soup.select("#productDetails_techSpec_section_1, #productDetails_detailBullets_sections1, .a-keyvalue"):
        for row in table.select("tr"):
            cells = row.select("th, td")
            if len(cells) < 2:
                continue
            key = cells[0].get_text(strip=True).lower()
            if any(kw in key for kw in _DETAIL_KEYWORDS):
                return cells[1].get_text(strip=True)

    # Fallback: detail bullets list (newer page layout)
    for li in soup.select("#detailBullets_feature_div li"):
        text = li.get_text(" ", strip=True)
        if any(kw in text for kw in _DETAIL_KEYWORDS):
            # e.g. "内容量 ‏ : ‎ 625グラム" → extract value after colon
            parts = re.split(r"[:\uff1a]", text, maxsplit=1)
            if len(parts) == 2:
                return parts[1].strip()

    return ""
