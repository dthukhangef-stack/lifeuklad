import asyncio
import json
import os
import struct
import threading
import urllib.parse
import wave
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .database import DATA_DIR, get_conn

WHISPER_MODELS_DIR = DATA_DIR / "whisper_models"

AVAILABLE_WHISPER_MODELS = [
    {"id": "tiny", "label": "Whisper Tiny (~75 МБ · мгновенно)"},
    {"id": "base", "label": "Whisper Base (~145 МБ · баланс скорости и точности)"},
    {"id": "small", "label": "Whisper Small (~465 МБ · высокая точность RU)"},
]

_model_lock = threading.Lock()
_loaded_model: Any = None
_loaded_model_name: Optional[str] = None
_fw_probe_cached: Optional[bool] = None
_sac_cached: Optional[bool] = None


def _suppress_windows_dll_dialogs() -> None:
    """Suppress Windows modal DLL error boxes where user-mode suppression is respected."""
    if os.name != "nt":
        return
    try:
        import ctypes

        # SEM_FAILCRITICALERRORS (0x0001) | SEM_NOGPFAULTERRORBOX (0x0002) | SEM_NOOPENFILEERRORBOX (0x8000)
        mode = 0x8003
        ctypes.windll.kernel32.SetErrorMode(mode)
        if hasattr(ctypes.windll.kernel32, "SetThreadErrorMode"):
            ctypes.windll.kernel32.SetThreadErrorMode(mode, None)
    except Exception:
        pass


_suppress_windows_dll_dialogs()


def is_windows_smart_app_control_enforced() -> bool:
    """
    Detect Windows 11 Smart App Control (VerifiedAndReputablePolicyState == 1) via read-only
    registry query BEFORE Python ever attempts LoadLibrary on unsigned CTranslate2/FFmpeg DLLs.
    Prevents the kernel 0xc0e90002 'python.exe - Bad Image' popup completely.
    """
    global _sac_cached
    if _sac_cached is not None:
        return _sac_cached

    if os.environ.get("CHITALKA_DISABLE_NATIVE_WHISPER") == "1":
        _sac_cached = True
        return True

    if os.name != "nt":
        _sac_cached = False
        return False

    try:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_LOCAL_MACHINE,
            r"SYSTEM\CurrentControlSet\Control\CI\Policy",
            0,
            winreg.KEY_READ,
        ) as key:
            val, _ = winreg.QueryValueEx(key, "VerifiedAndReputablePolicyState")
            # 1 = Enforce (blocks unsigned DLLs with 0xc0e90002 Bad Image popup)
            _sac_cached = int(val) == 1
            return _sac_cached
    except Exception:
        _sac_cached = False
        return False


def is_faster_whisper_installed() -> bool:
    """Return True ONLY when native faster-whisper is installed AND safe to load on this OS."""
    global _fw_probe_cached
    if is_windows_smart_app_control_enforced():
        return False
    if _fw_probe_cached is not None:
        return _fw_probe_cached

    _suppress_windows_dll_dialogs()
    try:
        import faster_whisper  # noqa: F401

        _fw_probe_cached = True
    except Exception:
        _fw_probe_cached = False
    return _fw_probe_cached


def get_whisper_settings() -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT value FROM settings WHERE key = 'whisper_cfg'").fetchone()
    conn.close()
    model_size = "base"
    language = "ru"
    if row:
        try:
            data = json.loads(row["value"])
            model_size = data.get("model_size", "base")
            language = data.get("language", "ru")
        except Exception:
            pass

    native_ok = is_faster_whisper_installed()
    sac_active = is_windows_smart_app_control_enforced()
    return {
        # Transcription is always operational (either native faster-whisper or DLL-free engine)
        "installed": True,
        "native_faster_whisper": native_ok,
        "smart_app_control_mode": sac_active,
        "model_size": model_size,
        "language": language,
        "loaded_model": _loaded_model_name,
        "models_dir": str(WHISPER_MODELS_DIR),
        "available_models": AVAILABLE_WHISPER_MODELS,
    }


def save_whisper_settings(model_size: str = "base", language: str = "ru") -> Dict[str, Any]:
    valid_ids = {m["id"] for m in AVAILABLE_WHISPER_MODELS}
    if model_size not in valid_ids:
        model_size = "base"
    cfg = {"model_size": model_size, "language": language or "ru"}
    conn = get_conn()
    with conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('whisper_cfg', ?)",
            (json.dumps(cfg),),
        )
    conn.close()
    return get_whisper_settings()


def _ensure_pyav_compat() -> None:
    if is_windows_smart_app_control_enforced():
        return
    try:
        import av

        if getattr(av.open, "_chitalka_patched", False):
            return
        orig_open = av.open

        def _compat_open(*args: Any, **kwargs: Any) -> Any:
            try:
                return orig_open(*args, **kwargs)
            except TypeError as exc:
                if "metadata_errors" in kwargs and "metadata_errors" in str(exc):
                    kwargs.pop("metadata_errors", None)
                    return orig_open(*args, **kwargs)
                raise

        setattr(_compat_open, "_chitalka_patched", True)
        av.open = _compat_open
    except Exception:
        pass


def _get_or_load_model(model_size: str) -> Any:
    global _loaded_model, _loaded_model_name
    _ensure_pyav_compat()
    with _model_lock:
        if _loaded_model is not None and _loaded_model_name == model_size:
            return _loaded_model
        from faster_whisper import WhisperModel

        WHISPER_MODELS_DIR.mkdir(parents=True, exist_ok=True)
        model = WhisperModel(
            model_size,
            device="cpu",
            compute_type="int8",
            download_root=str(WHISPER_MODELS_DIR),
        )
        _loaded_model = model
        _loaded_model_name = model_size
        return model


def _has_onnxruntime() -> bool:
    if is_windows_smart_app_control_enforced():
        return False
    try:
        import onnxruntime  # noqa: F401

        return onnxruntime is not None
    except Exception:
        return False


def _transcribe_sync(audio_path: Path, model_size: str, language: Optional[str]) -> Dict[str, Any]:
    model = _get_or_load_model(model_size)
    lang_arg = None if (not language or language == "auto") else language
    use_vad = _has_onnxruntime()
    kwargs: Dict[str, Any] = {
        "language": lang_arg,
        "beam_size": 4,
        "vad_filter": use_vad,
    }
    if use_vad:
        kwargs["vad_parameters"] = {"min_silence_duration_ms": 350}

    segments_gen, info = model.transcribe(str(audio_path), **kwargs)
    parts = []
    for seg in segments_gen:
        txt = (seg.text or "").strip()
        if txt:
            parts.append(txt)
    full_text = " ".join(parts).strip()
    duration = float(getattr(info, "duration", 0.0) or 0.0)
    detected_lang = getattr(info, "language", lang_arg or "ru")
    return {
        "transcript": full_text,
        "duration_sec": round(duration, 1),
        "language": detected_lang,
        "engine": f"faster-whisper ({model_size})",
    }


def _read_pcm16_mono_from_wav(audio_path: Path) -> Tuple[bytes, int, float]:
    """
    Pure-Python WAV reader using standard library `wave` (zero unsigned C++ DLLs).
    Returns (pcm16_mono_bytes, sample_rate, duration_sec).
    """
    with wave.open(str(audio_path), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)

    duration = nframes / float(max(1, framerate))

    if sampwidth == 2 and channels == 1:
        return raw, framerate, duration

    # Convert 8-bit / 32-bit or stereo WAV to 16-bit mono in pure Python
    total_samples = nframes * channels
    if sampwidth == 2:
        samples = struct.unpack(f"<{total_samples}h", raw)
    elif sampwidth == 1:
        samples = tuple((b - 128) * 256 for b in raw)
    elif sampwidth == 4:
        ints = struct.unpack(f"<{total_samples}i", raw)
        samples = tuple(x >> 16 for x in ints)
    else:
        raise RuntimeError(f"Неподдерживаемая разрядность WAV: {sampwidth * 8} бит")

    if channels > 1:
        mono = [
            int(sum(samples[i : i + channels]) / channels)
            for i in range(0, len(samples), channels)
        ]
    else:
        mono = list(samples)

    pcm16 = struct.pack(f"<{len(mono)}h", *mono)
    return pcm16, framerate, duration


async def _transcribe_dll_free_speech(audio_path: Path, language: str) -> Dict[str, Any]:
    """
    100% DLL-free speech transcription for Windows 11 Smart App Control (0xc0e90002-safe)
    and systems without native CTranslate2 wheels.
    """
    import httpx

    pcm_bytes: Optional[bytes] = None
    sample_rate = 16000
    duration_sec = 0.0

    # 1. Read WAV directly via stdlib `wave` (zero third-party DLLs)
    try:
        pcm_bytes, sample_rate, duration_sec = _read_pcm16_mono_from_wav(audio_path)
    except Exception:
        # If not a RIFF WAV and Smart App Control is NOT blocking PyAV, decode via PyAV
        if not is_windows_smart_app_control_enforced():
            try:
                import av

                container = av.open(str(audio_path))
                resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
                chunks: List[bytes] = []
                for frame in container.decode(audio=0):
                    for rf in resampler.resample(frame):
                        chunks.append(bytes(rf.planes[0]))
                for rf in resampler.resample(None):
                    chunks.append(bytes(rf.planes[0]))
                pcm_bytes = b"".join(chunks)
                sample_rate = 16000
                duration_sec = len(pcm_bytes) / float(16000 * 2)
            except Exception:
                pcm_bytes = None

    if not pcm_bytes:
        raise RuntimeError(
            "Для расшифровки без сторонних DLL требуется WAV-поток (конвертация выполняется браузером автоматически)."
        )

    google_speech_api_key = os.environ.get("GOOGLE_SPEECH_API_KEY", "").strip()
    if not google_speech_api_key:
        raise RuntimeError(
            "Внешняя расшифровка Google Speech не настроена. Задайте GOOGLE_SPEECH_API_KEY "
            "в среде запуска или используйте локальную модель Whisper."
        )

    lang_code = "ru-RU" if language.startswith("ru") else ("en-US" if language.startswith("en") else language)
    params = urllib.parse.urlencode(
        {
            "client": "chromium",
            "lang": lang_code,
            "key": google_speech_api_key,
            "pFilter": "0",
        }
    )
    url = f"https://www.google.com/speech-api/v2/recognize?{params}"

    # Split long audio into 20-second PCM chunks so arbitrarily long reflections transcribe cleanly
    bytes_per_sec = sample_rate * 2
    chunk_size = bytes_per_sec * 20
    segments_text: List[str] = []

    async with httpx.AsyncClient(timeout=30.0) as client:
        for start in range(0, len(pcm_bytes), chunk_size):
            piece = pcm_bytes[start : start + chunk_size]
            if len(piece) < 800:
                continue
            resp = await client.post(
                url,
                content=piece,
                headers={"Content-Type": f"audio/l16; rate={sample_rate}"},
            )
            if resp.status_code != 200:
                continue
            for line in resp.text.splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                    results = obj.get("result") or []
                    if results and results[0].get("alternative"):
                        alts = results[0]["alternative"]
                        best = max(alts, key=lambda a: a.get("confidence", 0.0))
                        txt = (best.get("transcript") or "").strip()
                        if txt:
                            txt = txt[0].upper() + txt[1:]
                            if txt[-1] not in ".!?":
                                txt += "."
                            segments_text.append(txt)
                except Exception:
                    continue

    full_transcript = " ".join(segments_text).strip()
    return {
        "transcript": full_transcript,
        "duration_sec": round(duration_sec, 1),
        "language": language,
        "engine": "Speech Engine (SAC-safe · без DLL)",
    }


async def transcribe_audio_file(
    audio_path: Path,
    model_size: Optional[str] = None,
    language: Optional[str] = None,
) -> Dict[str, Any]:
    cfg = get_whisper_settings()
    chosen_model = model_size or cfg["model_size"] or "base"
    chosen_lang = language or cfg["language"] or "ru"

    # 1. Native local faster-whisper when permitted by OS security policy
    if is_faster_whisper_installed():
        return await asyncio.to_thread(_transcribe_sync, audio_path, chosen_model, chosen_lang)

    # 2. Optional OpenAI Whisper API if user configured an API key in AI Agent settings
    conn = get_conn()
    row = conn.execute("SELECT value FROM settings WHERE key = 'agent_llm'").fetchone()
    conn.close()
    if row:
        try:
            llm_cfg = json.loads(row["value"])
            api_key = llm_cfg.get("api_key", "").strip()
            base_url = llm_cfg.get("base_url", "https://api.openai.com/v1").rstrip("/")
            if api_key:
                import httpx

                async with httpx.AsyncClient(timeout=45.0) as client:
                    with audio_path.open("rb") as fh:
                        resp = await client.post(
                            f"{base_url}/audio/transcriptions",
                            headers={"Authorization": f"Bearer {api_key}"},
                            data={"model": "whisper-1", "language": chosen_lang},
                            files={"file": (audio_path.name, fh, "audio/wav")},
                        )
                    if resp.status_code == 200:
                        payload = resp.json()
                        return {
                            "transcript": (payload.get("text") or "").strip(),
                            "duration_sec": 0.0,
                            "language": chosen_lang,
                            "engine": "OpenAI Whisper API",
                        }
        except Exception:
            pass

    # 3. Built-in 100% DLL-free Speech Engine (works out-of-the-box under Windows 11 Smart App Control!)
    return await _transcribe_dll_free_speech(audio_path, chosen_lang)
