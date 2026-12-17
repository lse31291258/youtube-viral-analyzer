"""더블클릭 실행용 런처.

1) 처음 실행이면 .venv(가상환경)를 만들고 필요한 패키지를 설치
2) Claude 구독 로그인이 안 돼 있으면 로그인 창을 띄움
3) 서버를 켜고 인터넷 창(브라우저)을 자동으로 열어 줌
"""
from __future__ import annotations

import hashlib
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
REQ = ROOT / "requirements.txt"
IS_WIN = os.name == "nt"
VPY = VENV / ("Scripts/python.exe" if IS_WIN else "bin/python")
STAMP = VENV / ".installed"
YTDLP_UPDATE_DAYS = 3


def say(msg: str = "") -> None:
    print(msg, flush=True)


def fail(msg: str) -> None:
    say()
    say("=" * 60)
    say("[문제 발생] " + msg)
    say("=" * 60)
    say("이 창의 내용을 캡처해서 Claude에게 보여 주세요.")
    if IS_WIN:
        input("엔터를 누르면 창이 닫힙니다...")
    sys.exit(1)


def run(cmd: list, **kw) -> subprocess.CompletedProcess:
    return subprocess.run([str(c) for c in cmd], **kw)


# ------------------------------------------------------------ 1. 패키지 설치
def setup_packages() -> None:
    if sys.version_info < (3, 10):
        fail(f"파이썬 3.10 이상이 필요합니다. 지금 버전: {sys.version.split()[0]}\n"
             "https://www.python.org/downloads/ 에서 새 버전을 설치해 주세요.")

    if not VPY.exists():
        say("▶ 처음 실행이라 준비 중입니다. (1~3분 정도 걸려요)")
        if run([sys.executable, "-m", "venv", VENV]).returncode != 0:
            fail("가상환경(.venv)을 만들지 못했습니다.")

    req_hash = hashlib.sha256(REQ.read_bytes()).hexdigest()
    stamp = json.loads(STAMP.read_text()) if STAMP.exists() else {}
    pip = [VPY, "-m", "pip", "install", "--disable-pip-version-check", "-q"]

    if stamp.get("hash") != req_hash:
        say("▶ 필요한 프로그램을 설치하는 중입니다...")
        if run(pip + ["-r", REQ]).returncode != 0:
            fail("패키지 설치에 실패했습니다. 인터넷 연결을 확인해 주세요.")
        stamp = {"hash": req_hash, "ytdlp": time.time()}
        STAMP.write_text(json.dumps(stamp))
    elif time.time() - stamp.get("ytdlp", 0) > YTDLP_UPDATE_DAYS * 86400:
        # YouTube가 자주 바뀌므로 yt-dlp는 며칠마다 최신으로 유지
        say("▶ yt-dlp를 최신 버전으로 확인하는 중...")
        run(pip + ["-U", "yt-dlp"])
        stamp["ytdlp"] = time.time()
        STAMP.write_text(json.dumps(stamp))


# ------------------------------------------------------------ 2. Claude 로그인
def claude_cli() -> list:
    """claude-agent-sdk 안에 들어 있는 Claude CLI 경로 (없으면 PC에 설치된 claude)."""
    out = run([VPY, "-c", "import claude_agent_sdk, os; print(os.path.dirname(claude_agent_sdk.__file__))"],
              capture_output=True, text=True).stdout.strip()
    bundled = Path(out) / "_bundled"
    for name in ("claude.exe", "claude"):
        if (bundled / name).exists():
            return [bundled / name]
    return ["claude"]


def logged_in(cli: list) -> bool:
    try:
        r = run(cli + ["auth", "status", "--json"], capture_output=True, text=True, timeout=60)
        return bool(json.loads(r.stdout).get("loggedIn"))
    except Exception:
        return False


def ensure_login() -> None:
    cli = claude_cli()
    if logged_in(cli):
        say("▶ Claude 로그인 확인 완료")
        return
    say()
    say("▶ Claude 로그인이 필요합니다. (처음 한 번만)")
    say("  곧 인터넷 창이 열리면 Claude 유료 구독(Pro/Max) 계정으로 로그인해 주세요.")
    say("  로그인을 마치면 이 창으로 돌아오세요.")
    say()
    try:
        run(cli + ["auth", "login", "--claudeai"])
    except FileNotFoundError:
        fail("Claude 로그인 도구를 찾지 못했습니다.")
    if not logged_in(cli):
        fail("Claude 로그인이 확인되지 않았습니다. 다시 실행해서 로그인해 주세요.")
    say("▶ Claude 로그인 완료")


# ------------------------------------------------------------ 3. 서버 실행
def free_port(start: int = 8000) -> int:
    for port in range(start, start + 20):
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    fail("사용할 수 있는 포트를 찾지 못했습니다.")


def start_server() -> None:
    port = free_port()
    url = f"http://localhost:{port}"
    env = {**os.environ, "PORT": str(port), "PYTHONIOENCODING": "utf-8"}
    proc = subprocess.Popen([str(VPY), str(ROOT / "server.py")], cwd=ROOT, env=env)

    for _ in range(60):
        if proc.poll() is not None:
            fail("서버가 켜지지 않았습니다. 위에 나온 오류 메시지를 확인해 주세요.")
        try:
            urllib.request.urlopen(url, timeout=1)
            break
        except Exception:
            time.sleep(0.5)

    say()
    say("=" * 60)
    say(f"  ✅ 앱이 켜졌습니다!  {url}")
    say("  인터넷 창이 자동으로 열립니다. (안 열리면 위 주소를 직접 입력)")
    say("  ⚠️  이 창을 닫으면 앱도 꺼집니다. 다 쓰면 이 창을 닫으세요.")
    say("=" * 60)
    webbrowser.open(url)
    try:
        proc.wait()
    except KeyboardInterrupt:
        proc.terminate()


if __name__ == "__main__":
    os.chdir(ROOT)
    say("YouTube 분석기를 시작합니다.")
    setup_packages()
    ensure_login()
    start_server()
