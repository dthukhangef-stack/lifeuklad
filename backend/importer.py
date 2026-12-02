import base64
import io
import re
import tempfile
import uuid
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from bs4 import BeautifulSoup

COVERS_DIR = Path(__file__).resolve().parent.parent / "data" / "covers"


def _clean_text(s: str) -> str:
    s = re.sub(r"[ \t\r\f\v]+", " ", s)
    return s.strip()


def _extract_fb2_inline_text_with_notes(
    tag: Any,
    notes_map: Dict[str, str],
    footnotes_out: Dict[str, str],
    auto_counter: List[int],
) -> str:
    """
    Converts an FB2 paragraph/verse/cite tag to plain text while normalizing
    any <a type="note" l:href="#..."> or <a href="#..."> links pointing to
    entries in `notes_map` into clean `[label]` markers and storing their
    definitions in `footnotes_out`.
    """
    # Work on a shallow soup clone of the element so we don't mutate original tree unexpectedly
    clone = BeautifulSoup(str(tag), "html.parser")
    for a in clone.find_all("a"):
        href = (
            a.get("l:href")
            or a.get("xlink:href")
            or a.get("href")
            or ""
        ).strip()
        is_note_type = (a.get("type") or "").lower() == "note"
        if href.startswith("#"):
            target_id = href[1:]
            note_body = notes_map.get(target_id)
            if note_body or is_note_type:
                raw_label = _clean_text(a.get_text(" ")).strip("[]() ")
                if not raw_label:
                    auto_counter[0] += 1
                    raw_label = str(auto_counter[0])
                # Avoid collisions when different chapters reuse [1], [2]
                label = raw_label
                if label in footnotes_out and note_body and footnotes_out[label] != note_body:
                    # Create disambiguated label if needed while also keeping base if empty
                    suffix = 2
                    while f"{raw_label}.{suffix}" in footnotes_out:
                        suffix += 1
                    label = f"{raw_label}.{suffix}"
                if note_body:
                    footnotes_out[label] = note_body
                a.replace_with(f"[{label}]")
    return _clean_text(clone.get_text(" "))


def parse_fb2_bytes(raw: bytes, fallback_title: str = "Без названия") -> Dict[str, Any]:
    head = raw[:500].decode("ascii", errors="ignore")
    enc_match = re.search(r'encoding=["\']([^"\']+)["\']', head, re.I)
    encoding = enc_match.group(1) if enc_match else "utf-8"
    try:
        xml_str = raw.decode(encoding)
    except Exception:
        try:
            xml_str = raw.decode("utf-8")
        except Exception:
            xml_str = raw.decode("cp1251", errors="replace")

    soup = BeautifulSoup(xml_str, "xml")
    if not soup.find("FictionBook"):
        soup = BeautifulSoup(xml_str, "html.parser")

    title_info = soup.find("title-info")
    title = fallback_title
    author = "Неизвестный автор"
    cover_url: Optional[str] = None

    if title_info:
        bt = title_info.find("book-title")
        if bt and bt.get_text(strip=True):
            title = _clean_text(bt.get_text())
        au = title_info.find("author")
        if au:
            parts = [
                _clean_text(au.find(tag).get_text())
                for tag in ("first-name", "middle-name", "last-name")
                if au.find(tag) and au.find(tag).get_text(strip=True)
            ]
            if parts:
                author = " ".join(parts)

        coverpage = title_info.find("coverpage")
        if coverpage:
            img = coverpage.find("image")
            if img:
                href = img.get("l:href") or img.get("xlink:href") or img.get("href") or ""
                if href.startswith("#"):
                    bin_id = href[1:]
                    binary = soup.find("binary", {"id": bin_id})
                    if binary and binary.get_text(strip=True):
                        try:
                            COVERS_DIR.mkdir(parents=True, exist_ok=True)
                            ext = "png" if "png" in (binary.get("content-type") or "") else "jpg"
                            fname = f"fb2_{uuid.uuid4().hex[:10]}.{ext}"
                            img_bytes = base64.b64decode(binary.get_text().strip())
                            (COVERS_DIR / fname).write_bytes(img_bytes)
                            cover_url = f"/media/covers/{fname}"
                        except Exception:
                            pass

    bodies = soup.find_all("body")
    main_body = bodies[0] if bodies else soup

    # Collect all footnote / comment sections from secondary bodies (notes, comments, etc.)
    notes_map: Dict[str, str] = {}
    for b in bodies[1:]:
        for sec in b.find_all("section"):
            sid = sec.get("id")
            if not sid:
                continue
            t_tag = sec.find("title", recursive=False)
            t_str = _clean_text(t_tag.get_text(" ")).strip(".[]() ") if t_tag else ""
            p_parts = []
            for p_el in sec.find_all(["p", "v", "cite", "subtitle"]):
                if t_tag and p_el in t_tag.descendants:
                    continue
                txt = _clean_text(p_el.get_text(" "))
                if txt:
                    p_parts.append(txt)
            body_txt = " ".join(p_parts) if p_parts else _clean_text(sec.get_text(" "))
            if t_str and body_txt.startswith(t_str):
                body_txt = body_txt[len(t_str):].lstrip(" .:-—)")
            if body_txt:
                notes_map[sid] = body_txt
                if t_str and t_str.isdigit() and t_str not in notes_map:
                    notes_map[t_str] = body_txt

    footnotes: Dict[str, str] = {}
    auto_note_counter = [0]
    chapters: List[Dict[str, Any]] = []
    paragraphs: List[Dict[str, Any]] = []

    def add_para(text: str, kind: str, ch_id: Optional[str]) -> None:
        cleaned = _clean_text(text)
        if cleaned:
            paragraphs.append({
                "para_index": len(paragraphs),
                "chapter_id": ch_id,
                "kind": kind,
                "text": cleaned,
            })

    def extract_node_text(el: Any) -> str:
        if notes_map:
            return _extract_fb2_inline_text_with_notes(el, notes_map, footnotes, auto_note_counter)
        return _clean_text(el.get_text(" "))

    def process_section(sec: Any, level: int = 0, parent_id: Optional[str] = None) -> None:
        title_tag = sec.find("title", recursive=False)
        sec_title = ""
        if title_tag:
            t_parts = [_clean_text(p.get_text(" ")) for p in title_tag.find_all("p")]
            sec_title = ". ".join(p for p in t_parts if p) or _clean_text(title_tag.get_text(" "))

        ch_id: Optional[str] = None
        start_idx = len(paragraphs)
        if sec_title:
            ch_id = f"ch_{uuid.uuid4().hex[:8]}"
            chapters.append({
                "id": ch_id,
                "parent_id": parent_id,
                "order_index": len(chapters),
                "title": sec_title,
                "level": min(level, 1),
                "start_paragraph": start_idx,
                "end_paragraph": start_idx,
            })
            add_para(sec_title, "h1" if level == 0 else "h2", ch_id)

        active_ch_id = ch_id or parent_id

        for child in sec.children:
            cname = getattr(child, "name", None)
            if not cname or cname == "title":
                continue
            if cname == "section":
                process_section(child, level + 1, active_ch_id if level == 0 else parent_id)
            elif cname == "epigraph":
                add_para(extract_node_text(child), "epigraph", active_ch_id)
            elif cname == "poem":
                lines = [extract_node_text(v) for v in child.find_all(["v", "p"])]
                if lines:
                    paragraphs.append({
                        "para_index": len(paragraphs),
                        "chapter_id": active_ch_id,
                        "kind": "verse",
                        "text": "\n".join(l for l in lines if l),
                    })
            elif cname == "cite":
                add_para(extract_node_text(child), "quote", active_ch_id)
            elif cname == "subtitle":
                add_para(extract_node_text(child), "h2", active_ch_id)
            elif cname == "p":
                add_para(extract_node_text(child), "p", active_ch_id)

        if ch_id:
            for ch in chapters:
                if ch["id"] == ch_id:
                    ch["end_paragraph"] = max(start_idx, len(paragraphs) - 1)
                    break

    top_sections = main_body.find_all("section", recursive=False)
    if top_sections:
        for sec in top_sections:
            process_section(sec, 0, None)
    else:
        ch_id = f"ch_{uuid.uuid4().hex[:8]}"
        chapters.append({
            "id": ch_id,
            "parent_id": None,
            "order_index": 0,
            "title": "Текст книги",
            "level": 0,
            "start_paragraph": 0,
            "end_paragraph": 0,
        })
        for p in main_body.find_all("p"):
            add_para(extract_node_text(p), "p", ch_id)
        chapters[0]["end_paragraph"] = max(0, len(paragraphs) - 1)

    # Also copy numeric keys from notes_map if referenced directly as [84] in plain text
    for k, v in notes_map.items():
        clean_k = re.sub(r"^(?:n_|note_|fn_|c_)", "", k)
        if clean_k not in footnotes:
            footnotes[clean_k] = v

    return {
        "title": title,
        "author": author,
        "cover_url": cover_url,
        "chapters": chapters,
        "paragraphs": paragraphs,
        "footnotes": footnotes,
        "file_format": "fb2",
    }


def parse_epub_bytes(raw: bytes, fallback_title: str = "Без названия") -> Dict[str, Any]:
    import ebooklib
    from ebooklib import epub

    tmp_path = Path(tempfile.gettempdir()) / f"import_{uuid.uuid4().hex}.epub"
    tmp_path.write_bytes(raw)
    try:
        book = epub.read_epub(str(tmp_path))
    finally:
        tmp_path.unlink(missing_ok=True)

    title = fallback_title
    t_meta = book.get_metadata("DC", "title")
    if t_meta and t_meta[0][0]:
        title = _clean_text(str(t_meta[0][0]))

    author = "Неизвестный автор"
    a_meta = book.get_metadata("DC", "creator")
    if a_meta and a_meta[0][0]:
        author = _clean_text(str(a_meta[0][0]))

    cover_url: Optional[str] = None
    for item in book.get_items():
        itype = item.get_type()
        iname = (item.get_name() or "").lower()
        if itype == ebooklib.ITEM_COVER or (itype == ebooklib.ITEM_IMAGE and "cover" in iname):
            try:
                COVERS_DIR.mkdir(parents=True, exist_ok=True)
                ext = "png" if iname.endswith(".png") else "jpg"
                fname = f"epub_{uuid.uuid4().hex[:10]}.{ext}"
                (COVERS_DIR / fname).write_bytes(item.get_content())
                cover_url = f"/media/covers/{fname}"
                break
            except Exception:
                pass

    # First pass: collect footnote targets across all EPUB XHTML documents
    epub_notes_by_id: Dict[str, str] = {}
    doc_items = list(book.get_items_of_type(ebooklib.ITEM_DOCUMENT))
    for item in doc_items:
        soup = BeautifulSoup(item.get_content(), "html.parser")
        for el in soup.find_all(["aside", "li", "div", "p"]):
            eid = el.get("id") or ""
            etype = (el.get("epub:type") or el.get("role") or "").lower()
            if eid and ("footnote" in etype or "note" in etype or re.match(r"^(?:fn|note|n)[\d_-]+", eid, re.I)):
                txt = _clean_text(el.get_text(" "))
                txt = re.sub(r"^[↑↩\s]+|[↑↩\s]+$", "", txt)
                if txt:
                    epub_notes_by_id[eid] = txt

    footnotes: Dict[str, str] = {}
    chapters: List[Dict[str, Any]] = []
    paragraphs: List[Dict[str, Any]] = []

    for item in doc_items:
        soup = BeautifulSoup(item.get_content(), "html.parser")
        for bad in soup(["script", "style", "nav"]):
            bad.decompose()
        # Remove aside footnotes from main reading flow after capturing them
        for aside in soup.find_all("aside"):
            if "note" in (aside.get("epub:type") or aside.get("role") or "").lower():
                aside.decompose()

        for a in soup.find_all("a"):
            href = a.get("href") or ""
            frag = href.split("#", 1)[1] if "#" in href else ""
            etype = (a.get("epub:type") or a.get("role") or "").lower()
            if frag and (frag in epub_notes_by_id or "noteref" in etype):
                lbl = _clean_text(a.get_text(" ")).strip("[]() ") or str(len(footnotes) + 1)
                if frag in epub_notes_by_id:
                    footnotes[lbl] = epub_notes_by_id[frag]
                a.replace_with(f"[{lbl}]")

        heading = soup.find(["h1", "h2", "h3"])
        ch_title = _clean_text(heading.get_text(" ")) if heading else ""
        blocks = soup.find_all(["h1", "h2", "h3", "p", "blockquote", "li"])
        if not blocks:
            continue

        start_idx = len(paragraphs)
        ch_id = f"ch_{uuid.uuid4().hex[:8]}"
        if not ch_title:
            ch_title = f"Раздел {len(chapters) + 1}"

        added_in_doc = 0
        for blk in blocks:
            if (blk.get("id") or "") in epub_notes_by_id:
                continue
            txt = _clean_text(blk.get_text(" "))
            if not txt:
                continue
            tag = blk.name
            kind = "h1" if tag == "h1" else ("h2" if tag in ("h2", "h3") else ("quote" if tag == "blockquote" else "p"))
            paragraphs.append({
                "para_index": len(paragraphs),
                "chapter_id": ch_id,
                "kind": kind,
                "text": txt,
            })
            added_in_doc += 1

        if added_in_doc > 0:
            chapters.append({
                "id": ch_id,
                "parent_id": None,
                "order_index": len(chapters),
                "title": ch_title[:120],
                "level": 0,
                "start_paragraph": start_idx,
                "end_paragraph": len(paragraphs) - 1,
            })

    return {
        "title": title,
        "author": author,
        "cover_url": cover_url,
        "chapters": chapters,
        "paragraphs": paragraphs,
        "footnotes": footnotes,
        "file_format": "epub",
    }


def parse_pdf_bytes(raw: bytes, fallback_title: str = "Без названия") -> Dict[str, Any]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(raw))
    meta = reader.metadata
    title = _clean_text(meta.title) if meta and getattr(meta, "title", None) else fallback_title
    author = _clean_text(meta.author) if meta and getattr(meta, "author", None) else "Неизвестный автор"

    chapters: List[Dict[str, Any]] = []
    paragraphs: List[Dict[str, Any]] = []

    chunk_size = 12
    total_pages = len(reader.pages)
    for start_page in range(0, total_pages, chunk_size):
        end_page = min(total_pages, start_page + chunk_size)
        ch_id = f"ch_{uuid.uuid4().hex[:8]}"
        start_idx = len(paragraphs)
        ch_title = f"Страницы {start_page + 1}–{end_page}"

        for pno in range(start_page, end_page):
            raw_txt = reader.pages[pno].extract_text() or ""
            blocks = re.split(r"\n\s*\n", raw_txt)
            for blk in blocks:
                cleaned = _clean_text(blk.replace("-\n", ""))
                if len(cleaned) > 2:
                    paragraphs.append({
                        "para_index": len(paragraphs),
                        "chapter_id": ch_id,
                        "kind": "p",
                        "text": cleaned,
                    })

        if len(paragraphs) > start_idx:
            chapters.append({
                "id": ch_id,
                "parent_id": None,
                "order_index": len(chapters),
                "title": ch_title,
                "level": 0,
                "start_paragraph": start_idx,
                "end_paragraph": len(paragraphs) - 1,
            })

    return {
        "title": title,
        "author": author,
        "cover_url": None,
        "chapters": chapters,
        "paragraphs": paragraphs,
        "footnotes": {},
        "file_format": "pdf",
    }


def parse_text_bytes(raw: bytes, fallback_title: str = "Без названия", ext: str = "txt") -> Dict[str, Any]:
    try:
        text = raw.decode("utf-8")
    except Exception:
        text = raw.decode("cp1251", errors="replace")

    # Normalize Markdown [^1] references to [1]
    footnotes: Dict[str, str] = {}
    fn_def_re = re.compile(r"^\[\^?([^\]]+)\]:\s+(.+)$")

    lines = text.splitlines()
    chapters: List[Dict[str, Any]] = []
    paragraphs: List[Dict[str, Any]] = []

    current_ch_id = f"ch_{uuid.uuid4().hex[:8]}"
    current_ch_title = "Начало"
    current_ch_start = 0

    heading_re = re.compile(r"^(#{1,3}\s+.+|(?:Глава|ГЛАВА|Часть|ЧАСТЬ|Раздел|Chapter)\s+[\dIVXLCDM]+.*)$")
    buf: List[str] = []

    def flush_buf() -> None:
        if not buf:
            return
        joined = _clean_text(" ".join(buf))
        joined = re.sub(r"\[\^([^\]]+)\]", r"[\1]", joined)
        buf.clear()
        if joined:
            paragraphs.append({
                "para_index": len(paragraphs),
                "chapter_id": current_ch_id,
                "kind": "p",
                "text": joined,
            })

    for line in lines:
        stripped = line.strip()
        if not stripped:
            flush_buf()
            continue
        fn_match = fn_def_re.match(stripped)
        if fn_match:
            flush_buf()
            footnotes[fn_match.group(1).strip()] = _clean_text(fn_match.group(2))
            continue
        if heading_re.match(stripped) and len(stripped) < 120:
            flush_buf()
            if len(paragraphs) > current_ch_start:
                chapters.append({
                    "id": current_ch_id,
                    "parent_id": None,
                    "order_index": len(chapters),
                    "title": current_ch_title,
                    "level": 1 if stripped.startswith("##") and not stripped.startswith("# ") else 0,
                    "start_paragraph": current_ch_start,
                    "end_paragraph": len(paragraphs) - 1,
                })
            current_ch_id = f"ch_{uuid.uuid4().hex[:8]}"
            current_ch_title = re.sub(r"^#{1,3}\s+", "", stripped)
            current_ch_start = len(paragraphs)
            paragraphs.append({
                "para_index": len(paragraphs),
                "chapter_id": current_ch_id,
                "kind": "h2" if stripped.startswith("##") else "h1",
                "text": current_ch_title,
            })
        else:
            buf.append(stripped)

    flush_buf()
    if len(paragraphs) > current_ch_start:
        chapters.append({
            "id": current_ch_id,
            "parent_id": None,
            "order_index": len(chapters),
            "title": current_ch_title,
            "level": 0,
            "start_paragraph": current_ch_start,
            "end_paragraph": len(paragraphs) - 1,
        })

    return {
        "title": fallback_title,
        "author": "Импортированная книга",
        "cover_url": None,
        "chapters": chapters,
        "paragraphs": paragraphs,
        "footnotes": footnotes,
        "file_format": ext,
    }


def import_book_file(filename: str, raw: bytes) -> Dict[str, Any]:
    lower = filename.lower()
    stem = Path(filename).stem
    if lower.endswith(".fb2.zip") or lower.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            for name in zf.namelist():
                if name.lower().endswith(".fb2"):
                    return parse_fb2_bytes(zf.read(name), Path(name).stem)
    if lower.endswith(".fb2"):
        return parse_fb2_bytes(raw, stem)
    if lower.endswith(".epub"):
        return parse_epub_bytes(raw, stem)
    if lower.endswith(".pdf"):
        return parse_pdf_bytes(raw, stem)
    ext = "md" if lower.endswith(".md") else "txt"
    return parse_text_bytes(raw, stem, ext)
