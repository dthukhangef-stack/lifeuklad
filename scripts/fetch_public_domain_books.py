#!/usr/bin/env python3
"""Manually refresh the bundled Russian public-domain reading texts from Wikisource.

The application itself never performs network requests for books at startup. This
script fetches the chapter pages, keeps the literary text, and writes Markdown files
under data/public_domain/.
"""
from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Iterable
from urllib.parse import quote

import requests
from bs4 import BeautifulSoup, NavigableString, Tag

ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "data" / "public_domain"
WIKISOURCE_RAW = "https://ru.wikisource.org/w/index.php?title={title}&action=raw"
WIKISOURCE_RENDER = "https://ru.wikisource.org/w/index.php?title={title}&action=render"
USER_AGENT = "LifeOSReader/1.0 (manual public-domain text import; local reading library)"

BOOKS = [
    {
        "slug": "crime-and-punishment",
        "title": "Преступление и наказание",
        "author": "Фёдор Михайлович Достоевский",
        "index_title": "Преступление и наказание (Достоевский)",
        "index_url": "https://ru.wikisource.org/wiki/Преступление_и_наказание_(Достоевский)",
        "first_published": 1866,
        "author_died": 1881,
        "expected_pages": 41,
        "minimum_chars": 850_000,
        "ending_marker": "теперешний рассказ наш окончен",
        "kind": "crime",
    },
    {
        "slug": "fathers-and-sons",
        "title": "Отцы и дети",
        "author": "Иван Сергеевич Тургенев",
        "index_title": "Отцы и дети (Тургенев)",
        "index_url": "https://ru.wikisource.org/wiki/Отцы_и_дети_(Тургенев)",
        "first_published": 1862,
        "author_died": 1883,
        "expected_pages": 28,
        "minimum_chars": 280_000,
        "ending_marker": "жизни бесконечной",
        "kind": "fathers",
    },
    {
        "slug": "notes-from-underground",
        "title": "Записки из подполья",
        "author": "Фёдор Михайлович Достоевский",
        "index_title": "Записки из подполья (Достоевский)",
        "index_url": "https://ru.wikisource.org/wiki/Записки_из_подполья_(Достоевский)",
        "first_published": 1864,
        "author_died": 1881,
        "expected_pages": 21,
        "minimum_chars": 160_000,
        "ending_marker": "не хочу я больше писать",
        "kind": "underground",
    },
]

ROMAN_NUMERALS = {
    "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI",
    "7": "VII", "8": "VIII", "9": "IX", "10": "X", "11": "XI",
    "12": "XII", "13": "XIII", "14": "XIV", "15": "XV", "16": "XVI",
    "17": "XVII", "18": "XVIII", "19": "XIX", "20": "XX", "21": "XXI",
    "22": "XXII", "23": "XXIII", "24": "XXIV", "25": "XXV", "26": "XXVI",
    "27": "XXVII", "28": "XXVIII",
}

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": USER_AGENT, "Accept": "text/html, text/plain;q=0.9, */*;q=0.8"})


def request_text(template: str, title: str) -> str:
    url = template.format(title=quote(title, safe=""))
    for attempt in range(5):
        response = SESSION.get(url, timeout=45)
        if response.status_code in (429, 503) and attempt < 4:
            retry_after = response.headers.get("Retry-After", "")
            try:
                delay = max(2.0, float(retry_after))
            except ValueError:
                delay = 2.0 * (attempt + 1)
            time.sleep(delay)
            continue
        response.raise_for_status()
        return response.text
    raise RuntimeError(f"Unable to fetch Wikisource page after retries: {title}")


def canonical_page_title(index_title: str, target: str) -> str:
    target = target.strip().split("#", 1)[0].replace("_", " ")
    if target.startswith("/"):
        target = index_title + target
    elif target.startswith("./"):
        target = index_title + "/" + target[2:]
    return re.sub(r"/+", "/", target).strip()


def chapter_pages(book: dict, index_raw: str) -> list[tuple[str, str]]:
    links = re.findall(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", index_raw)
    selected: list[tuple[str, str]] = []
    seen: set[str] = set()
    for target, label in links:
        normalized_target = target.strip().replace("_", " ")
        searchable = f"{normalized_target} {label}".casefold()
        is_chapter = bool(re.search(r"/глава\s+[ivxlc0-9]+\s*$", normalized_target, re.I))
        is_numbered_chapter = bool(re.search(r"/глава\s*\d+\s*$", normalized_target, re.I))
        is_epilogue_chapter = "/эпилог/" in normalized_target.casefold()
        if not (is_chapter or is_numbered_chapter or is_epilogue_chapter):
            continue
        page_title = canonical_page_title(book["index_title"], target)
        if page_title in seen:
            continue
        seen.add(page_title)
        selected.append((page_title, label.strip()))
    if len(selected) != book["expected_pages"]:
        raise RuntimeError(
            f"Unexpected chapter-page count for {book['title']}: "
            f"expected {book['expected_pages']}, found {len(selected)}"
        )
    return selected


def roman_for_path(page_title: str, prefix: str) -> str:
    match = re.search(prefix + r"\s+([IVXLC]+|\d+)", page_title, re.I)
    if not match:
        return "I"
    value = match.group(1).upper()
    return ROMAN_NUMERALS.get(value, value)


def chapter_heading(book: dict, page_title: str, label: str, previous_group: str | None) -> tuple[list[str], str]:
    lowered = page_title.casefold()
    if "/эпилог/" in lowered:
        group = "Эпилог"
        roman_match = re.search(r"/Эпилог/([IVXLC]+|\d+)$", page_title, re.I)
        number = roman_match.group(1).upper() if roman_match else (label or "I")
        number = ROMAN_NUMERALS.get(number, number)
        heading = f"## Глава {number}"
    else:
        part_match = re.search(r"/Часть\s+([IVXLC]+|\d+)", page_title, re.I)
        if part_match:
            raw_part = part_match.group(1).upper()
            part = ROMAN_NUMERALS.get(raw_part, raw_part)
            if book["kind"] == "underground":
                subtitle = "Подполье" if part == "I" else "По поводу мокрого снега"
                group = f"Часть {part} · {subtitle}"
            else:
                group = f"Часть {part}"
        else:
            group = ""

        chapter_match = re.search(r"/Глава\s+([IVXLC]+|\d+)$", page_title, re.I)
        if not chapter_match:
            chapter_match = re.search(r"/Глава\s*(\d+)$", page_title, re.I)
        number = chapter_match.group(1).upper() if chapter_match else "I"
        number = ROMAN_NUMERALS.get(number, number)
        heading = f"## Глава {number}"

    prefix_lines: list[str] = []
    if group and group != previous_group:
        prefix_lines.extend([f"# {group}", ""])
    prefix_lines.extend([heading, ""])
    return prefix_lines, group


def normalized_text(value: str) -> str:
    value = value.replace("\u00a0", " ").replace("\u202f", " ").replace("\u2007", " ")
    value = value.replace("\u00ad", "")
    return re.sub(r"\s+", " ", value).strip()


def element_text(element: Tag) -> str:
    clone = BeautifulSoup(str(element), "html.parser")
    for selector in ("sup.reference", ".mw-editsection", ".reference", ".mw-cite-backlink", ".ws-noexport"):
        for found in clone.select(selector):
            found.decompose()
    return normalized_text(clone.get_text(" ", strip=True))


def poem_lines(element: Tag) -> list[str]:
    clone = BeautifulSoup(str(element), "html.parser")
    for selector in ("sup.reference", ".mw-editsection", ".reference", ".mw-cite-backlink", ".ws-noexport"):
        for found in clone.select(selector):
            found.decompose()
    raw = clone.get_text("\n", strip=True)
    return [normalized_text(line) for line in raw.splitlines() if normalized_text(line)]


def collect_text_blocks(container: Tag) -> list[str]:
    blocks: list[str] = []
    skip_classes = {"ws-noexport", "mw-references-wrap", "references", "reference-list", "noprint", "catlinks"}

    def visit(node: Tag | NavigableString) -> None:
        if isinstance(node, NavigableString):
            return
        classes = set(node.get("class", []))
        if classes & skip_classes or any(c.startswith("mw-heading") for c in classes):
            return
        if node.name in {"h1", "h2", "h3", "h4", "h5", "h6", "hr", "style", "script", "sup"}:
            return
        if node.name in {"p", "blockquote"}:
            text = element_text(node)
            if text:
                blocks.append(text)
            return
        if "poem" in classes or "stih" in classes:
            blocks.extend(poem_lines(node))
            return
        for child in node.children:
            visit(child)

    visit(container)
    return blocks


def fetch_chapter(book: dict, page_title: str) -> list[str]:
    html = request_text(WIKISOURCE_RENDER, page_title)
    soup = BeautifulSoup(html, "html.parser")
    parser_output = soup.select_one(".mw-parser-output")
    if parser_output is None:
        raise RuntimeError(f"No parsed text container for page: {page_title}")

    if book["kind"] == "fathers":
        content = parser_output.select_one("div.indent")
    else:
        content = parser_output.select_one("div.text")
    if content is None:
        content = parser_output.select_one("div.indent")
    if content is None:
        raise RuntimeError(f"No literary body found for page: {page_title}")

    blocks: list[str] = []
    if book["kind"] == "fathers" and page_title.endswith("/Глава 1"):
        epigraph = parser_output.select_one("div.epigraph2")
        if epigraph:
            epigraph_text = element_text(epigraph)
            if epigraph_text:
                blocks.append(epigraph_text)
    blocks.extend(collect_text_blocks(content))
    # The transcription page appends publication/editorial material after the literary endings.
    if book["kind"] == "fathers" and page_title.endswith("/Глава 28") and blocks and blocks[-1] == "1862":
        blocks.pop()
    if book["kind"] == "crime" and page_title.endswith("/Эпилог/II") and blocks and blocks[-1] == "1866":
        blocks.pop()
    if book["kind"] == "underground" and "/Часть 2/Глава 10" in page_title:
        ending_index = next((i for i, block in enumerate(blocks) if "не хочу я больше писать" in block.casefold()), None)
        if ending_index is None:
            tail = blocks[-1][-240:] if blocks else "no text blocks"
            raise RuntimeError(f"Could not locate the original ending of Записки из подполья at {page_title}; tail={tail}")
        blocks = blocks[:ending_index + 1]
    if not blocks or sum(map(len, blocks)) < 500:
        raise RuntimeError(f"Extracted too little literary text from {page_title}")
    return blocks


def word_count(blocks: Iterable[str]) -> int:
    return sum(len(re.findall(r"\S+", block)) for block in blocks)


def build_markdown(book: dict, pages: list[tuple[str, str]], page_blocks: list[list[str]]) -> str:
    lines = [f"# {book['title']}", "", f"*{book['author']} · первая публикация {book['first_published']}*", ""]
    previous_group: str | None = None
    for (page_title, label), blocks in zip(pages, page_blocks):
        heading_lines, previous_group = chapter_heading(book, page_title, label, previous_group)
        lines.extend(heading_lines)
        for block in blocks:
            lines.append(block)
            lines.append("")
    markdown = "\n".join(lines).strip() + "\n"
    markdown = re.sub(r"\n{3,}", "\n\n", markdown)
    return markdown


def refresh_book(book: dict) -> dict:
    index_raw = request_text(WIKISOURCE_RAW, book["index_title"])
    pages = chapter_pages(book, index_raw)
    all_blocks: list[list[str]] = []
    for number, (page_title, _) in enumerate(pages, start=1):
        for attempt in range(3):
            try:
                chapter_blocks = fetch_chapter(book, page_title)
                break
            except RuntimeError as error:
                # A cached/partial render can occasionally omit the last line; retry after a pause.
                if "ending" not in str(error).casefold() or attempt == 2:
                    raise
                time.sleep(1.0 + attempt)
        all_blocks.append(chapter_blocks)
        if number < len(pages):
            time.sleep(0.85)

    markdown = build_markdown(book, pages, all_blocks)
    if len(markdown) < book["minimum_chars"]:
        raise RuntimeError(f"Unexpectedly short text for {book['title']}: {len(markdown):,} chars")
    if book.get("ending_marker") and book["ending_marker"].casefold() not in markdown.casefold():
        raise RuntimeError(f"Could not verify the literary ending of {book['title']}")

    output_path = OUTPUT_DIR / f"{book['slug']}.md"
    output_path.write_text(markdown, encoding="utf-8")
    return {
        "title": book["title"],
        "path": output_path.name,
        "chapters": len(pages),
        "paragraphs": sum(len(blocks) for blocks in all_blocks),
        "characters": len(markdown),
        "words": word_count(block for page in all_blocks for block in page),
        "ending": next((block[-180:] for block in reversed([b for page in all_blocks for b in page]) if block), ""),
    }


def write_sources(results: list[dict]) -> None:
    lines = [
        "# Источники полных произведений",
        "",
        "В библиотеку включён основной литературный текст главами, без современных редакторских статей и комментариев.",
        "Тексты вручную обновляются скриптом `scripts/fetch_public_domain_books.py`; приложение при запуске не обращается к сети.",
        "Wikisource помечает эти произведения как общественное достояние (PD-old-70 / public domain). Достоевский умер в 1881 году, Тургенев — в 1883 году; оригинальные произведения XIX века находятся за пределами срока охраны life+70 в Нидерландах/ЕС.",
        "Это описание статуса оригиналов, а не юридическое заключение: самостоятельные права на конкретную цифровую транскрипцию отдельно не аудировались. Локальная копия содержит только литературный текст; комментарии и редакторские материалы не включены.",
        "",
    ]
    result_by_slug = {result["slug"]: result for result in results}
    for book in BOOKS:
        result = result_by_slug[book["slug"]]
        lines.extend([
            f"## {book['title']}",
            f"- Автор: {book['author']} (умер в {book['author_died']} году)",
            f"- Первая публикация: {book['first_published']}",
            f"- Страница произведения и PD-метка: {book['index_url']}",
            f"- Полные главы загружены с Wikisource; глав/эпилогов: {result['chapters']}",
            f"- Локальный файл: `{result['path']}`",
            f"- Проверка объёма: {result['words']:,} слов, {result['characters']:,} знаков, {result['paragraphs']:,} текстовых блоков",
            "",
        ])
    (OUTPUT_DIR / "SOURCES.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    results: list[dict] = []
    for book in BOOKS:
        result = refresh_book(book)
        result["slug"] = book["slug"]
        results.append(result)
        print(
            f"{result['path']}: {result['chapters']} chapters, "
            f"{result['words']:,} words, {result['characters']:,} chars "
            f"(~{result['words'] / 180:.0f} min at 180 wpm)"
        )
    write_sources(results)


if __name__ == "__main__":
    main()
