"""yt-dlp 기반 YouTube 검색 / 메타데이터 / 자막 / 썸네일 수집."""
from __future__ import annotations

import html
import json
import re
import urllib.parse
from typing import Any

import yt_dlp

BASE_OPTS: dict[str, Any] = {"quiet": True, "no_warnings": True, "skip_download": True}

# YouTube 검색 정렬 파라미터 (sp)
SORT_PARAMS = {
    "relevance": None,       # 관련도순
    "views": "CAMSAhAB",     # 조회수순 (동영상만)
    "date": "CAISAhAB",      # 업로드 날짜순 (동영상만)
}


def search_videos(keyword: str, min_views: int, limit: int = 50, sort: str = "views") -> list[dict]:
    """키워드로 검색해 min_views 이상인 영상만 조회수 내림차순으로 반환."""
    query = urllib.parse.quote_plus(keyword)
    url = f"https://www.youtube.com/results?search_query={query}"
    sp = SORT_PARAMS.get(sort)
    if sp:
        url += f"&sp={urllib.parse.quote(sp)}"

    opts = {**BASE_OPTS, "extract_flat": "in_playlist", "playlistend": limit}
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)

    videos = []
    for e in info.get("entries") or []:
        if not e or e.get("ie_key") not in (None, "Youtube"):
            continue
        vid = e.get("id")
        views = e.get("view_count")
        if not vid or views is None or views < min_views:
            continue
        # 쇼츠/일반 구분
        is_short = "/shorts/" in (e.get("url") or "")
        videos.append({
            "id": vid,
            "title": e.get("title"),
            "url": f"https://www.youtube.com/watch?v={vid}",
            "channel": e.get("channel") or e.get("uploader"),
            "view_count": views,
            "duration": e.get("duration"),
            "is_short": is_short,
            "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        })
    videos.sort(key=lambda v: v["view_count"], reverse=True)
    return videos


# ---------------------------------------------------------------- 상세 정보

def fetch_video(video_id: str, langs: tuple[str, ...] = ("ko", "en")) -> dict:
    """영상 메타데이터 + 자막 텍스트 + 썸네일 바이트를 가져온다."""
    url = f"https://www.youtube.com/watch?v={video_id}"
    with yt_dlp.YoutubeDL(BASE_OPTS) as ydl:
        info = ydl.extract_info(url, download=False)
        transcript, sub_lang, sub_kind = _get_transcript(ydl, info, langs)
        thumb_bytes, thumb_type = _get_thumbnail(ydl, info)

    meta = {
        "id": info.get("id"),
        "title": info.get("title"),
        "url": info.get("webpage_url") or url,
        "channel": info.get("channel") or info.get("uploader"),
        "channel_follower_count": info.get("channel_follower_count"),
        "view_count": info.get("view_count"),
        "like_count": info.get("like_count"),
        "comment_count": info.get("comment_count"),
        "upload_date": info.get("upload_date"),
        "duration": info.get("duration"),
        "tags": (info.get("tags") or [])[:30],
        "categories": info.get("categories"),
        "description": (info.get("description") or "")[:3000],
        "thumbnail": info.get("thumbnail"),
    }
    return {
        "meta": meta,
        "transcript": transcript,
        "subtitle_lang": sub_lang,
        "subtitle_kind": sub_kind,
        "thumbnail_bytes": thumb_bytes,
        "thumbnail_media_type": thumb_type,
    }


def _pick_track(tracks: dict, langs: tuple[str, ...]) -> tuple[str, list] | None:
    if not tracks:
        return None
    # 언어 우선순위대로: 정확히 일치(ko) → 지역 변형(ko-KR 등)
    for lang in langs:
        if lang in tracks:
            return lang, tracks[lang]
        for key, val in tracks.items():
            if key.split("-")[0] == lang:
                return key, val
    return None


def _get_transcript(ydl, info, langs) -> tuple[str, str | None, str | None]:
    """수동 자막 우선, 없으면 자동 생성 자막. (텍스트, 언어, 종류)"""
    candidates = [("manual", info.get("subtitles") or {}),
                  ("auto", info.get("automatic_captions") or {})]
    for kind, tracks in candidates:
        picked = _pick_track(tracks, langs)
        if not picked and kind == "manual" and tracks:
            # 수동 자막이 다른 언어로만 있는 경우 그 자막이라도 사용
            key = next((k for k in tracks if k != "live_chat"), None)
            picked = (key, tracks[key]) if key else None
        if not picked:
            continue
        lang, formats = picked
        fmt = next((f for f in formats if f.get("ext") == "json3"), None) \
            or next((f for f in formats if f.get("ext") == "vtt"), None)
        if not fmt:
            continue
        try:
            raw = ydl.urlopen(fmt["url"]).read().decode("utf-8", "replace")
        except Exception:
            continue
        text = parse_json3(raw) if fmt["ext"] == "json3" else parse_vtt(raw)
        if text.strip():
            return text, lang, kind
    return "", None, None


def parse_json3(raw: str) -> str:
    data = json.loads(raw)
    lines: list[str] = []
    for ev in data.get("events", []):
        segs = ev.get("segs")
        if not segs:
            continue
        line = "".join(s.get("utf8", "") for s in segs).replace("\n", " ").strip()
        if line and (not lines or lines[-1] != line):
            lines.append(line)
    return _join(lines)


def parse_vtt(raw: str) -> str:
    lines: list[str] = []
    for line in raw.splitlines():
        line = line.strip()
        if (not line or line == "WEBVTT" or "-->" in line or line.isdigit()
                or line.startswith(("Kind:", "Language:", "NOTE", "STYLE"))):
            continue
        line = html.unescape(re.sub(r"<[^>]+>", "", line)).strip()
        # 자동 자막은 같은 줄이 반복되므로 직전과 같으면 건너뜀
        if line and (not lines or lines[-1] != line):
            lines.append(line)
    return _join(lines)


def _join(lines: list[str]) -> str:
    text = " ".join(lines)
    return re.sub(r"\s+", " ", text).strip()


def _get_thumbnail(ydl, info) -> tuple[bytes | None, str | None]:
    vid = info.get("id")
    urls = [f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg",
            f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"]
    if info.get("thumbnail"):
        urls.append(info["thumbnail"])
    for u in urls:
        try:
            resp = ydl.urlopen(u)
            data = resp.read()
            ctype = (resp.headers.get("Content-Type") or "image/jpeg").split(";")[0]
            if data and ctype in ("image/jpeg", "image/png", "image/webp", "image/gif"):
                return data, ctype
        except Exception:
            continue
    return None, None
