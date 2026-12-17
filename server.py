"""YouTube 분석기 웹 서버.  실행: python server.py  →  http://localhost:8000"""
from __future__ import annotations

import asyncio
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import youtube
from analyzer import AnalysisError, analyze_video

# API 키가 환경에 있으면 SDK가 구독 대신 API 과금으로 동작하므로 제거한다.
# (API 키를 쓰고 싶다면 USE_API_KEY=1 로 실행)
if os.environ.get("ANTHROPIC_API_KEY") and os.environ.get("USE_API_KEY") != "1":
    print("[알림] ANTHROPIC_API_KEY 를 무시하고 Claude 구독 로그인으로 인증합니다.")
    os.environ.pop("ANTHROPIC_API_KEY")

STATIC = Path(__file__).parent / "static"
app = FastAPI(title="YouTube 분석기")
app.mount("/static", StaticFiles(directory=STATIC), name="static")


class SearchReq(BaseModel):
    keyword: str = Field(min_length=1)
    min_views: int = Field(ge=0, default=100_000)
    limit: int = Field(ge=1, le=200, default=50)
    sort: str = "views"


class AnalyzeReq(BaseModel):
    video_id: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


@app.post("/api/search")
async def search(req: SearchReq):
    try:
        videos = await asyncio.to_thread(
            youtube.search_videos, req.keyword, req.min_views, req.limit, req.sort)
    except Exception as e:
        raise HTTPException(502, f"YouTube 검색 실패: {e}")
    return {"videos": videos}


@app.post("/api/analyze")
async def analyze(req: AnalyzeReq):
    try:
        video = await asyncio.to_thread(youtube.fetch_video, req.video_id)
    except Exception as e:
        raise HTTPException(502, f"영상 정보/자막 수집 실패: {e}")
    try:
        analysis = await analyze_video(video)
    except AnalysisError as e:
        raise HTTPException(500, str(e))
    except Exception as e:
        raise HTTPException(500, f"Claude 호출 실패 (claude 로그인 상태를 확인하세요): {e}")
    return {
        "meta": video["meta"],
        "subtitle": {"lang": video["subtitle_lang"], "kind": video["subtitle_kind"],
                     "chars": len(video["transcript"] or "")},
        "analysis": analysis,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8000")))
