import asyncio
import hashlib
import json
import re
import socket
from pathlib import Path
from typing import Any, Dict, List
import edge_tts

# Force IPv4 DNS resolution so aiohttp inside edge-tts never stalls on unreachable IPv6 AAAA records
_orig_getaddrinfo = socket.getaddrinfo


def _ipv4_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _orig_getaddrinfo(host, port, socket.AF_INET, type, proto, flags)
    except Exception:
        return _orig_getaddrinfo(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_getaddrinfo

TTS_CACHE_DIR = Path(__file__).resolve().parent.parent / "data" / "tts_cache"

VOICES = [
    {"id": "ru-RU-SvetlanaNeural", "label": "Светлана · ru-RU", "lang": "ru-RU", "gender": "female"},
    {"id": "en-US-BrianMultilingualNeural", "label": "Брайан (муж.) · Multi-RU", "lang": "ru-RU", "gender": "male"},
    {"id": "fr-FR-RemyMultilingualNeural", "label": "Реми (муж.) · Multi-RU", "lang": "ru-RU", "gender": "male"},
    {"id": "en-US-AvaMultilingualNeural", "label": "Ава · Multi-RU/EN", "lang": "ru-RU", "gender": "female"},
    {"id": "en-US-EmmaMultilingualNeural", "label": "Эмма · Multi-RU/EN", "lang": "ru-RU", "gender": "female"},
    {"id": "de-DE-SeraphinaMultilingualNeural", "label": "Серафина · Multi-RU/DE", "lang": "ru-RU", "gender": "female"},
]

# Prevent duplicate concurrent synthesis of the same key
_inflight_locks: Dict[str, asyncio.Lock] = {}


def get_cache_key(text: str, voice: str) -> str:
    raw = f"{voice}::{text.strip()}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:24]


def _align_words_to_text(original_text: str, boundary_events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Map each spoken WordBoundary token back to exact [char_start, char_end] in original_text."""
    aligned: List[Dict[str, Any]] = []
    cursor = 0
    lower_orig = original_text.lower()

    for ev in boundary_events:
        word = ev["text"].strip()
        if not word:
            continue
        w_lower = word.lower()
        idx = lower_orig.find(w_lower, cursor)
        if idx == -1:
            clean_w = re.sub(r"[^\wа-яёА-ЯЁ]+", "", w_lower)
            if clean_w:
                idx = lower_orig.find(clean_w, cursor)
                if idx != -1:
                    char_start = idx
                    char_end = idx + len(clean_w)
                    cursor = char_end
                else:
                    char_start = cursor
                    char_end = min(len(original_text), cursor + len(word))
            else:
                char_start = cursor
                char_end = cursor
        else:
            char_start = idx
            char_end = idx + len(word)
            cursor = char_end

        aligned.append({
            "word": word,
            "start": round(ev["start"], 4),
            "end": round(ev["end"], 4),
            "char_start": char_start,
            "char_end": char_end,
        })

    return aligned


async def synthesize_paragraph(text: str, voice: str = "ru-RU-SvetlanaNeural") -> Dict[str, Any]:
    TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    clean_text = text.strip()
    if not clean_text:
        return {"audio_url": "", "duration": 0.0, "words": [], "cached": True}

    key = get_cache_key(clean_text, voice)
    mp3_path = TTS_CACHE_DIR / f"{key}.mp3"
    meta_path = TTS_CACHE_DIR / f"{key}.json"

    if mp3_path.exists() and meta_path.exists() and mp3_path.stat().st_size > 200:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        meta["cached"] = True
        return meta

    lock = _inflight_locks.setdefault(key, asyncio.Lock())
    async with lock:
        if mp3_path.exists() and meta_path.exists() and mp3_path.stat().st_size > 200:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            meta["cached"] = True
            return meta

        speak_text = re.sub(r"\[\d+\]", lambda m: " " * len(m.group(0)), clean_text)

        last_err: Exception | None = None
        for attempt in range(3):
            try:
                use_voice = "ru-RU-SvetlanaNeural" if (attempt == 2 and voice != "ru-RU-SvetlanaNeural") else voice
                comm = edge_tts.Communicate(speak_text, use_voice, boundary="WordBoundary")
                audio_chunks: List[bytes] = []
                raw_words: List[Dict[str, Any]] = []

                async for chunk in comm.stream():
                    ctype = chunk.get("type")
                    if ctype == "audio":
                        audio_chunks.append(chunk["data"])
                    elif ctype == "WordBoundary":
                        start_s = chunk["offset"] / 10_000_000.0
                        dur_s = chunk["duration"] / 10_000_000.0
                        raw_words.append({
                            "text": chunk["text"],
                            "start": start_s,
                            "end": start_s + dur_s,
                        })

                audio_bytes = b"".join(audio_chunks)
                if len(audio_bytes) < 200:
                    raise RuntimeError("Синтезатор вернул пустой аудиопоток")

                mp3_path.write_bytes(audio_bytes)
                aligned_words = _align_words_to_text(clean_text, raw_words)
                duration = aligned_words[-1]["end"] + 0.15 if aligned_words else 1.0

                meta = {
                    "audio_url": f"/media/tts_cache/{key}.mp3",
                    "duration": round(duration, 3),
                    "words": aligned_words,
                    "voice": voice,
                    "cached": False,
                }
                meta_path.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
                return meta
            except Exception as exc:
                last_err = exc
                await asyncio.sleep(0.4 * (attempt + 1))

        raise RuntimeError(f"Не удалось озвучить фрагмент: {last_err}")


def is_paragraph_cached(text: str, voice: str = "ru-RU-SvetlanaNeural") -> bool:
    clean_text = text.strip()
    if not clean_text:
        return True
    key = get_cache_key(clean_text, voice)
    mp3_path = TTS_CACHE_DIR / f"{key}.mp3"
    meta_path = TTS_CACHE_DIR / f"{key}.json"
    return mp3_path.exists() and meta_path.exists() and mp3_path.stat().st_size > 200
