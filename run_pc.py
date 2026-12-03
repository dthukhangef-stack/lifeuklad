#!/usr/bin/env python3
"""
Cross-platform one-click launcher for Chitalka (Windows / macOS / Linux).
Compatible with Python 3.10 - 3.15+ AND Windows 11 Smart App Control (0xc0e90002-safe, zero C++ Build Tools).
"""
import os
import subprocess
import sys
import threading
import time
import venv
import webbrowser
from pathlib import Path


def _suppress_windows_dll_dialogs() -> None:
    if os.name != "nt":
        return
    try:
        import ctypes

        mode = 0x8003
        ctypes.windll.kernel32.SetErrorMode(mode)
        if hasattr(ctypes.windll.kernel32, "SetThreadErrorMode"):
            ctypes.windll.kernel32.SetThreadErrorMode(mode, None)
    except Exception:
        pass


def _is_windows_smart_app_control_enforced() -> bool:
    """
    Detect Windows 11 Smart App Control (VerifiedAndReputablePolicyState == 1) BEFORE
    loading or importing unsigned C++ DLLs (such as ctranslate2.dll) so Windows never
    shows the 0xc0e90002 'python.exe - Bad Image' popup.
    """
    if os.name != "nt":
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
            return int(val) == 1
    except Exception:
        return False


def _configure_console() -> None:
    try:
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        if hasattr(sys.stderr, "reconfigure"):
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


def _venv_python_path(venv_dir: Path) -> Path:
    if os.name == "nt":
        return venv_dir / "Scripts" / "python.exe"
    return venv_dir / "bin" / "python"


def _check_specs(py_exe: Path, modules: list[str]) -> bool:
    """Check package presence via importlib.util.find_spec WITHOUT loading native .dlls."""
    code = (
        "import importlib.util, sys; "
        f"mods = {modules!r}; "
        "sys.exit(0 if all(importlib.util.find_spec(m) is not None for m in mods) else 1)"
    )
    res = subprocess.run(
        [str(py_exe), "-c", code],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return res.returncode == 0


def main() -> int:
    _suppress_windows_dll_dialogs()
    _configure_console()
    root_dir = Path(__file__).resolve().parent
    os.chdir(root_dir)
    # Do not mistake an already-running older copy for this server. If the usual
    # port is occupied, select the next free one so this version opens separately.
    import socket
    port = None
    for candidate in range(8000, 8100):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as port_probe:
                port_probe.bind(("127.0.0.1", candidate))
            port = candidate
            break
        except OSError:
            continue
    if port is None:
        print("[ОШИБКА] Не нашёл свободный порт в диапазоне 8000–8099.")
        print("Закройте старые экземпляры Уклада или освободите один из портов и запустите снова.")
        return 1
    if port != 8000:
        print(f"[ИНФО] Порт 8000 занят прежним приложением; новая версия будет открыта на порту {port}.")

    if not (root_dir / "backend" / "main.py").exists():
        print("=" * 60)
        print("[ОШИБКА] Не найдена папка backend/ рядом со скриптом запуска!")
        print("Пожалуйста, сначала РАСПАКУЙТЕ весь архив целиком в обычную папку")
        print("(например C:\\life-os), а не запускайте изнутри окна просмотра ZIP.")
        print("=" * 60)
        return 1

    pip_env = os.environ.copy()
    pip_env["PYYAML_FORCE_LIBYAML"] = "0"

    venv_dir = root_dir / ".venv"
    py_exe = _venv_python_path(venv_dir)

    if not py_exe.exists():
        print(f"Создаём виртуальное окружение .venv (Python {sys.version.split()[0]})...")
        builder = venv.EnvBuilder(with_pip=True, clear=True)
        builder.create(str(venv_dir))

    if not _check_specs(py_exe, ["pip"]):
        subprocess.run([str(py_exe), "-m", "ensurepip", "--upgrade"], env=pip_env, check=False)

    # Step 1: Core reader dependencies (100% signed/standard wheels on Python 3.10 - 3.15)
    core_modules = [
        "fastapi",
        "uvicorn",
        "bs4",
        "lxml",
        "ebooklib",
        "pypdf",
        "edge_tts",
        "httpx",
        "PIL",
    ]
    if not _check_specs(py_exe, core_modules):
        print("Устанавливаем основные библиотеки читалки...")
        rc = subprocess.run(
            [str(py_exe), "-m", "pip", "install", "-r", str(root_dir / "requirements.txt")],
            env=pip_env,
        ).returncode
        if rc != 0:
            print("[ОШИБКА] Не удалось установить основные зависимости из requirements.txt.")
            return rc

    # Step 2: Check Windows 11 Smart App Control BEFORE touching unsigned C++ Whisper DLLs
    sac_enforced = _is_windows_smart_app_control_enforced()
    if sac_enforced:
        pip_env["CHITALKA_DISABLE_NATIVE_WHISPER"] = "1"
        print(
            "Обнаружен Windows Smart App Control: включён безопасный движок расшифровки речи без сторонних DLL."
        )
    elif not _check_specs(py_exe, ["faster_whisper", "ctranslate2", "av"]):
        print("Доустанавливаем локальный офлайн-транскрибатор faster-whisper...")
        rc_fw = subprocess.run(
            [str(py_exe), "-m", "pip", "install", "faster-whisper>=1.1.0"],
            env=pip_env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        ).returncode
        if rc_fw != 0:
            subprocess.run(
                [
                    str(py_exe),
                    "-m",
                    "pip",
                    "install",
                    "pyyaml>=5.3",
                    "ctranslate2>=4.5.0",
                    "av>=12.0.0",
                    "huggingface-hub>=0.23.0",
                    "tokenizers>=0.20.0",
                    "numpy>=1.26.0",
                ],
                env=pip_env,
                check=False,
            )
            subprocess.run(
                [str(py_exe), "-m", "pip", "install", "--no-deps", "faster-whisper>=1.1.0"],
                env=pip_env,
                check=False,
            )

    url = f"http://127.0.0.1:{port}/?lifeos_launch={time.time_ns()}"

    def _lan_ip() -> str:
        import socket

        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.settimeout(0.5)
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            s.close()
            return ip
        except Exception:
            return ""

    lan_ip = _lan_ip()
    print("")
    print("=" * 58)
    print(f"  life/os запущен: {url}")
    print("  Все данные сохраняются на диске в папке data/")
    if lan_ip:
        print(f"  С телефона в этой же Wi-Fi сети открой: http://{lan_ip}:{port}")
    print("  Для доступа с телефона из ЛЮБОЙ сети (не только дома) и")
    print("  защиты от посторонних — см. раздел README про Tailscale и")
    print("  значок замка 'Доступ' на экране Уклад.")
    print("  Для остановки закройте это окно или нажмите Ctrl+C")
    print("=" * 58)
    print("")

    def _wait_for_port(host: str, port: int, timeout_sec: float) -> bool:
        import socket

        deadline = time.monotonic() + timeout_sec
        while time.monotonic() < deadline:
            try:
                with socket.create_connection((host, port), timeout=0.5):
                    return True
            except OSError:
                time.sleep(0.3)
        return False

    def _open_browser() -> None:
        # Poll until the server actually accepts connections instead of guessing a
        # fixed delay — on Windows, first-run antivirus/Smart App Control scanning
        # of freshly unpacked files can make startup take much longer than a second.
        ready = _wait_for_port("127.0.0.1", port, timeout_sec=45.0)
        if not ready:
            print(
                f"[ВНИМАНИЕ] Сервер не ответил на {url} за 45 секунд. "
                "Посмотрите, нет ли ошибки выше в этом окне, и откройте страницу вручную, "
                "когда сервер будет готов."
            )
            return
        try:
            webbrowser.open(url)
        except Exception:
            pass

    threading.Thread(target=_open_browser, daemon=True).start()

    return subprocess.run(
        [
            str(py_exe),
            "-m",
            "uvicorn",
            "backend.main:app",
            "--host",
            "0.0.0.0",
            "--port",
            str(port),
        ],
        cwd=str(root_dir),
        env=pip_env,
    ).returncode


if __name__ == "__main__":
    code = 0
    try:
        code = main()
    except KeyboardInterrupt:
        print("\nlife/os остановлен.")
    sys.exit(code)
