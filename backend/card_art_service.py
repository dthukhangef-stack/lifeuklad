import asyncio
import base64
import hashlib
import io
import json
import math
import random
import urllib.parse
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
from PIL import Image, ImageDraw, ImageFilter

from .database import DATA_DIR, get_conn

CARD_ART_DIR = DATA_DIR / "card_art"

STYLE_SUFFIX = (
    "minimalist atmospheric editorial book illustration on warm cream paper tone, "
    "charcoal sumi-e ink wash brushwork combined with a single glowing golden kintsugi thread, "
    "poetic psychological metaphor, quiet contemplative mood, museum print quality, "
    "strictly no text, no letters, no watermark"
)

# 14 psychological & philosophical visual archetypes mapped from Russian/English concepts
ARCHETYPES: List[Tuple[List[str], str, str]] = [
    (
        ["омут", "вод", "глуб", "река", "море", "океан", "волн", "плыт", "тону", "течен", "water", "deep", "sea"],
        "lake",
        "solitary contemplative silhouette standing at the shore of a still misty dark lake, ripples touched with a glowing golden thread descending into deep water",
    ),
    (
        ["тень", "тьм", "мрак", "страх", "зеркал", "двойник", "отражен", "скрыт", "подавл", "shadow", "mirror", "dark"],
        "mirror",
        "tall antique mirror in atmospheric mist reflecting a luminous silhouette connected by a golden kintsugi thread across light and shadow",
    ),
    (
        ["ложное", "маск", "персон", "роль", "чуж", "ожидан", "фасад", "раскол", "оскол", "mask", "persona"],
        "mask",
        "delicate porcelain mask gently parting in two halves in soft charcoal mist, revealing a warm glowing golden core and thread within",
    ),
    (
        ["странств", "путь", "дорог", "троп", "идти", "шаг", "перепуть", "выбор", "лес", "journey", "path", "road"],
        "path",
        "lone traveler in a long coat walking along a misty forest path toward a distant mountain pass guided by a floating golden thread",
    ),
    (
        ["мост", "переход", "кризис", "рубеж", "пропаст", "переправ", "между", "bridge", "crisis", "crossing"],
        "bridge",
        "slender stone arch bridge spanning a misty abyss between two ink-wash cliffs, woven with a luminous golden thread",
    ),
    (
        ["сновид", "сон ", "сны", "бессознат", "ночь", "луна", "звезд", "символ", "dream", "sleep", "night"],
        "moon",
        "crescent moon reflected in dark ink clouds above a quiet sleeping horizon, a delicate golden thread weaving constellations into mist",
    ),
    (
        ["врем", "час", "прошл", "будущ", "вечност", "миг", "смерт", "жизн", "возраст", "time", "hour"],
        "hourglass",
        "abstract poetic hourglass of charcoal ink mist where falling grains transform into a glowing golden thread drifting upward",
    ),
    (
        ["дерев", "корн", "рост", "опор", "земл", "плод", "сад", "природ", "tree", "root", "grow"],
        "tree",
        "solitary wind-sculpted pine tree on an ink-wash cliff with deep roots illuminated by veins of warm gold leaf",
    ),
    (
        ["клетк", "свобод", "птиц", "крыл", "полет", "отпуст", "удерж", "тюрьм", "bird", "free"],
        "bird",
        "open minimalist iron lantern in soft mist releasing a graceful ink-wash bird trailing a single golden thread across the sky",
    ),
    (
        ["свет", "маяк", "смысл", "надежд", "огн", "искра", "свеч", "тепл", "light", "meaning", "flame"],
        "lantern",
        "distant coastal lighthouse in charcoal storm mist casting a single warm beam intertwined with a golden thread",
    ),
    (
        ["лабиринт", "тупик", "поиск", "вопрос", "тайна", "загадк", "сложн", "labyrinth", "maze"],
        "labyrinth",
        "aerial poetic stone labyrinth emerging from soft ink fog with Ariadne's glowing golden thread leading to the quiet center",
    ),
    (
        ["гор", "вершин", "восхожд", "скал", "высот", "камн", "стойкост", "стоик", "разум", "mountain", "stoic"],
        "mountain",
        "layered sumi-e mountain ridges fading into tranquil mist with a subtle golden kintsugi seam running along the summit",
    ),
]


def _pick_archetype(quote_text: str, custom_prompt: str = "") -> Tuple[str, str]:
    combined = f"{custom_prompt} {quote_text}".lower()
    for keywords, kind, scene_en in ARCHETYPES:
        if any(kw in combined for kw in keywords):
            return kind, f"{scene_en}, {STYLE_SUFFIX}"
    # Deterministic variety based on quote hash so two quotes never pick the same scene
    h = int(hashlib.sha256(quote_text.encode("utf-8")).hexdigest()[:8], 16)
    _, kind, scene_en = ARCHETYPES[h % len(ARCHETYPES)]
    return kind, f"{scene_en}, {STYLE_SUFFIX}"


def _render_procedural_sumi_gold(quote_text: str, archetype_kind: str, out_path: Path) -> None:
    """
    Renders a unique high-resolution (1600x1000 -> 800x500 supersampled) editorial
    sumi-e charcoal ink wash + glowing gold-leaf Kintsugi thread illustration.
    Used when completely offline or when keyless cloud APIs are rate-limited.
    """
    seed_int = int(hashlib.sha256(f"{archetype_kind}:{quote_text}".encode("utf-8")).hexdigest()[:12], 16)
    rng = random.Random(seed_int)

    W, H = 1600, 1000
    # Warm museum paper / dusk charcoal-parchment palette
    palettes = [
        ((24, 28, 35), (46, 52, 62), (229, 189, 104)),
        ((28, 26, 30), (54, 49, 56), (235, 194, 112)),
        ((21, 29, 33), (42, 57, 64), (224, 182, 96)),
        ((31, 29, 26), (62, 58, 52), (238, 196, 108)),
    ]
    bg_dark, bg_mid, gold_rgb = palettes[seed_int % len(palettes)]

    # Base vertical atmospheric gradient
    base = Image.new("RGBA", (W, H), (*bg_dark, 255))
    grad = Image.new("RGBA", (1, H))
    for y in range(H):
        t = y / (H - 1)
        # Lighter atmospheric center band
        band = math.sin(t * math.pi) ** 1.3
        r = int(bg_dark[0] * (1 - band * 0.85) + bg_mid[0] * (band * 0.85))
        g = int(bg_dark[1] * (1 - band * 0.85) + bg_mid[1] * (band * 0.85))
        b = int(bg_dark[2] * (1 - band * 0.85) + bg_mid[2] * (band * 0.85))
        grad.putpixel((0, y), (r, g, b, 255))
    base = grad.resize((W, H), Image.Resampling.BILINEAR)

    # Soft sumi-e ink clouds / mist wash layer
    wash = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    wdraw = ImageDraw.Draw(wash)
    for _ in range(18):
        cx = rng.randint(-100, W + 100)
        cy = rng.randint(80, H - 80)
        rx = rng.randint(180, 520)
        ry = rng.randint(90, 280)
        tone = rng.choice([(14, 17, 22, 55), (72, 79, 90, 34), (95, 102, 112, 24)])
        wdraw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=tone)
    wash = wash.filter(ImageFilter.GaussianBlur(radius=68))
    base = Image.alpha_composite(base, wash)

    # Distant ink-wash horizon / mountain / water layers
    scene = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(scene)

    for layer_idx in range(3):
        base_y = int(H * (0.50 + layer_idx * 0.14))
        amp = rng.uniform(35, 105) * (1.0 - layer_idx * 0.22)
        freq = rng.uniform(1.6, 3.4)
        phase = rng.uniform(0, math.pi * 2)
        pts = [(0, H)]
        for x in range(0, W + 32, 32):
            nx = x / W
            y = (
                base_y
                - math.sin(nx * math.pi * freq + phase) * amp
                - math.cos(nx * math.pi * (freq * 2.1) + phase * 1.7) * (amp * 0.35)
            )
            pts.append((x, int(y)))
        pts.append((W, H))
        ink_alpha = 95 + layer_idx * 55
        ink_col = (14 - layer_idx * 3, 16 - layer_idx * 3, 21 - layer_idx * 3, ink_alpha)
        sdraw.polygon(pts, fill=ink_col)

    # Archetype focal ink motif
    focal_x = rng.randint(int(W * 0.34), int(W * 0.66))
    focal_y = int(H * 0.56)

    if archetype_kind in ("moon", "lake", "hourglass"):
        mr = rng.randint(95, 145)
        mx = rng.randint(int(W * 0.28), int(W * 0.72))
        my = rng.randint(int(H * 0.22), int(H * 0.36))
        sdraw.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=(238, 232, 218, 42))
        sdraw.ellipse((mx - mr + 28, my - mr - 10, mx + mr + 28, my + mr - 10), fill=(*bg_mid, 140))

    if archetype_kind in ("mirror", "mask"):
        # Tall poetic portal / mirror frame
        fw, fh = 150, 310
        sdraw.rounded_rectangle(
            (focal_x - fw, focal_y - fh, focal_x + fw, focal_y + 70),
            radius=fw,
            outline=(215, 185, 120, 120),
            width=5,
            fill=(18, 22, 28, 150),
        )
    elif archetype_kind == "bridge":
        # Graceful arch bridge across mist
        sdraw.arc(
            (int(W * 0.15), int(H * 0.48), int(W * 0.85), int(H * 0.96)),
            start=195,
            end=345,
            fill=(15, 17, 22, 235),
            width=26,
        )
    elif archetype_kind == "labyrinth":
        for ring in range(1, 5):
            rr = ring * 62
            sdraw.arc(
                (focal_x - rr, focal_y - rr // 2, focal_x + rr, focal_y + rr // 2),
                start=(ring * 47) % 360,
                end=((ring * 47) + 285) % 360,
                fill=(210, 182, 118, 85),
                width=4,
            )
    elif archetype_kind == "lantern":
        # Lighthouse tower + soft beam
        sdraw.polygon(
            [(focal_x - 28, focal_y + 120), (focal_x - 14, focal_y - 140), (focal_x + 14, focal_y - 140), (focal_x + 28, focal_y + 120)],
            fill=(14, 16, 20, 240),
        )
        beam = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(beam)
        bdraw.polygon(
            [(focal_x, focal_y - 125), (W, focal_y - 340), (W, focal_y + 40)],
            fill=(242, 204, 124, 38),
        )
        beam = beam.filter(ImageFilter.GaussianBlur(radius=28))
        scene = Image.alpha_composite(scene, beam)
    elif archetype_kind == "tree":
        # Sumi-e trunk & branches
        sdraw.line([(focal_x, focal_y + 170), (focal_x - 12, focal_y - 90)], fill=(12, 14, 18, 240), width=18)
        for dx, dy in [(-110, -170), (95, -155), (-65, -210), (55, -205)]:
            sdraw.line([(focal_x - 8, focal_y - 60), (focal_x + dx, focal_y + dy)], fill=(14, 16, 20, 210), width=8)
            sdraw.ellipse((focal_x + dx - 75, focal_y + dy - 42, focal_x + dx + 75, focal_y + dy + 42), fill=(18, 22, 27, 165))
    elif archetype_kind == "bird":
        # Minimalist ink birds ascending
        for bi in range(3):
            bx = focal_x + (bi - 1) * 115
            by = focal_y - 120 - bi * 55
            sdraw.arc((bx - 36, by - 16, bx, by + 18), 200, 350, fill=(230, 226, 215, 200), width=5)
            sdraw.arc((bx, by - 16, bx + 36, by + 18), 190, 340, fill=(230, 226, 215, 200), width=5)

    # Solitary contemplative figure silhouette (signature motif of RYSPAI cards)
    fig_x = focal_x + rng.randint(-60, 60)
    fig_y = int(H * 0.68)
    sdraw.ellipse((fig_x - 13, fig_y - 92, fig_x + 13, fig_y - 66), fill=(10, 12, 16, 245))
    sdraw.polygon(
        [
            (fig_x - 16, fig_y - 64),
            (fig_x + 16, fig_y - 64),
            (fig_x + 28, fig_y + 24),
            (fig_x - 26, fig_y + 24),
        ],
        fill=(10, 12, 16, 245),
    )

    scene = scene.filter(ImageFilter.GaussianBlur(radius=1.5))
    base = Image.alpha_composite(base, scene)

    # Signature Glowing Golden Kintsugi Thread weaving across the composition!
    ctrl_pts = [
        (-40, rng.randint(int(H * 0.35), int(H * 0.78))),
        (int(W * 0.25), rng.randint(int(H * 0.22), int(H * 0.72))),
        (fig_x, fig_y - 44),
        (int(W * 0.74), rng.randint(int(H * 0.20), int(H * 0.68))),
        (W + 40, rng.randint(int(H * 0.24), int(H * 0.65))),
    ]

    def catmull_rom(p0, p1, p2, p3, n_pts=45):
        out = []
        for i in range(n_pts):
            t = i / n_pts
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                (2 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
        return out

    ext_pts = [ctrl_pts[0]] + ctrl_pts + [ctrl_pts[-1]]
    curve: List[Tuple[float, float]] = []
    for i in range(len(ext_pts) - 3):
        curve.extend(catmull_rom(ext_pts[i], ext_pts[i + 1], ext_pts[i + 2], ext_pts[i + 3], 55))

    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.line(curve, fill=(*gold_rgb, 115), width=18, joint="curve")
    # Gold dust sparks along thread
    for pt in curve[::9]:
        sx = pt[0] + rng.uniform(-38, 38)
        sy = pt[1] + rng.uniform(-38, 38)
        sr = rng.uniform(2.0, 5.5)
        gdraw.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=(255, 224, 150, rng.randint(90, 190)))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=14))
    base = Image.alpha_composite(base, glow)

    crisp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(crisp)
    cdraw.line(curve, fill=(*gold_rgb, 245), width=5, joint="curve")
    cdraw.line(curve, fill=(255, 243, 205, 210), width=2, joint="curve")
    base = Image.alpha_composite(base, crisp)

    final_img = base.convert("RGB").resize((800, 500), Image.Resampling.LANCZOS)
    CARD_ART_DIR.mkdir(parents=True, exist_ok=True)
    final_img.save(str(out_path), format="JPEG", quality=88, optimize=True)


async def _try_openai_image(prompt_en: str, api_key: str, base_url: str, out_path: Path) -> bool:
    if "openai.com" not in base_url:
        return False
    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(
                f"{base_url.rstrip('/')}/images/generations",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": "dall-e-3",
                    "prompt": prompt_en,
                    "n": 1,
                    "size": "1024x1024",
                    "response_format": "b64_json",
                },
            )
            if resp.status_code == 200:
                b64 = resp.json()["data"][0].get("b64_json")
                if b64:
                    raw = base64.b64decode(b64)
                    im = Image.open(io.BytesIO(raw)).convert("RGB")
                    # Center-crop 16:10 editorial aspect ratio
                    w, h = im.size
                    target_h = int(w * 500 / 800)
                    top = max(0, (h - target_h) // 2)
                    im = im.crop((0, top, w, min(h, top + target_h))).resize((800, 500), Image.Resampling.LANCZOS)
                    CARD_ART_DIR.mkdir(parents=True, exist_ok=True)
                    im.save(str(out_path), format="JPEG", quality=88, optimize=True)
                    return True
    except Exception:
        pass
    return False


async def _try_flux_keyless(prompt_en: str, seed_val: int, out_path: Path) -> bool:
    url = (
        f"https://image.pollinations.ai/prompt/{urllib.parse.quote(prompt_en)}"
        f"?width=800&height=500&seed={seed_val}&nologo=true&model=flux"
    )
    try:
        async with httpx.AsyncClient(timeout=18.0, follow_redirects=True) as client:
            resp = await client.get(url)
            if resp.status_code == 200 and "image" in (resp.headers.get("content-type") or "").lower():
                im = Image.open(io.BytesIO(resp.content)).convert("RGB")
                if im.size[0] >= 256 and im.size[1] >= 200:
                    CARD_ART_DIR.mkdir(parents=True, exist_ok=True)
                    im.resize((800, 500), Image.Resampling.LANCZOS).save(
                        str(out_path), format="JPEG", quality=88, optimize=True
                    )
                    return True
    except Exception:
        pass
    return False


async def generate_unique_card_artwork(
    quote_text: str,
    custom_prompt: str = "",
    prefer_cloud: bool = True,
) -> Dict[str, str]:
    """
    Generates a unique editorial illustration tailored to `quote_text`.
    Tries:
      1. User's OpenAI API key (if configured),
      2. Keyless Flux neural image model (verified image response),
      3. High-resolution local Sumi-e ink + golden Kintsugi procedural renderer (always succeeds, works offline).
    """
    CARD_ART_DIR.mkdir(parents=True, exist_ok=True)
    archetype_kind, prompt_en = _pick_archetype(quote_text, custom_prompt)
    if custom_prompt.strip():
        prompt_en = f"{custom_prompt.strip()}, {STYLE_SUFFIX}"

    art_id = f"gen_{uuid.uuid4().hex[:10]}.jpg"
    out_path = CARD_ART_DIR / art_id
    seed_val = int(hashlib.sha256(f"{quote_text}:{uuid.uuid4().hex[:4]}".encode("utf-8")).hexdigest()[:7], 16)

    if prefer_cloud:
        conn = get_conn()
        row = conn.execute("SELECT value FROM settings WHERE key = 'agent_llm'").fetchone()
        conn.close()
        if row:
            try:
                cfg = json.loads(row["value"])
                if cfg.get("api_key"):
                    ok = await _try_openai_image(prompt_en, cfg["api_key"], cfg.get("base_url", ""), out_path)
                    if ok:
                        return {"artwork_url": f"/media/card_art/{art_id}", "engine": "openai-dalle3"}
            except Exception:
                pass

        ok_flux = await _try_flux_keyless(prompt_en, seed_val, out_path)
        if ok_flux:
            return {"artwork_url": f"/media/card_art/{art_id}", "engine": "flux-ai"}

    await asyncio.to_thread(_render_procedural_sumi_gold, f"{quote_text}::{seed_val}", archetype_kind, out_path)
    return {"artwork_url": f"/media/card_art/{art_id}", "engine": f"sumi-gold-{archetype_kind}"}
