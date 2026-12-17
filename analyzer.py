"""Claude Agent SDK로 썸네일/내용 분석 + 요약.

인증: Agent SDK는 Claude Code(CLI)의 로그인 정보를 그대로 사용한다.
`claude` 실행 후 /login 으로 Pro/Max 구독 계정에 로그인해 두거나,
`claude setup-token` 으로 받은 토큰을 CLAUDE_CODE_OAUTH_TOKEN 에 넣으면
API 키 없이 구독 요금제로 동작한다.
"""
from __future__ import annotations

import base64
import json
import os
from typing import Any

from claude_agent_sdk import ClaudeAgentOptions, ResultMessage, query

MODEL = os.environ.get("CLAUDE_MODEL", "claude-opus-5-5")
EFFORT = os.environ.get("CLAUDE_EFFORT", "high")
MAX_TRANSCRIPT_CHARS = int(os.environ.get("MAX_TRANSCRIPT_CHARS", "200000"))

SYSTEM_PROMPT = """당신은 YouTube 콘텐츠 전략 분석가입니다.
주어진 영상의 썸네일 이미지, 메타데이터(제목·설명·태그·조회수·좋아요·댓글·구독자 수·업로드일), 자막을 근거로
'이 영상이 왜 조회수가 많이 나왔는가'를 찾아내는 것이 목표입니다.

원칙:
- 모든 주장은 썸네일에서 보이는 요소, 제목 문구, 자막 속 실제 발언 등 구체적 근거와 함께 제시하세요.
- 자막에서 근거를 들 때는 짧게 인용하세요.
- 구독자 수 대비 조회수, 좋아요/댓글 비율 등 수치가 있으면 해석에 활용하세요.
- 자막이 없으면 그 사실을 밝히고 메타데이터 중심으로 분석하세요.
- 일반론("퀄리티가 좋다")이 아닌, 다른 크리에이터가 따라 할 수 있는 구체적 패턴으로 쓰세요.
- 모든 출력은 한국어로 작성하세요."""

LIST = {"type": "array", "items": {"type": "string"}}

OUTPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["summary", "thumbnail_analysis", "content_analysis", "why_popular", "takeaways"],
    "properties": {
        "summary": {
            "type": "object",
            "additionalProperties": False,
            "required": ["one_line", "key_points", "flow"],
            "properties": {
                "one_line": {"type": "string", "description": "한 줄 요약"},
                "key_points": {**LIST, "description": "핵심 내용 3~7개"},
                "flow": {**LIST, "description": "영상 전개 순서(도입→전개→마무리)"},
            },
        },
        "thumbnail_analysis": {
            "type": "object",
            "additionalProperties": False,
            "required": ["description", "text_on_thumbnail", "visual_elements", "click_triggers",
                         "title_synergy", "score", "improvements"],
            "properties": {
                "description": {"type": "string", "description": "썸네일에 보이는 것"},
                "text_on_thumbnail": {"type": "string", "description": "썸네일 속 문구(없으면 '없음')"},
                "visual_elements": {**LIST, "description": "색감, 인물 표정, 구도, 대비 등"},
                "click_triggers": {**LIST, "description": "클릭을 유도하는 심리 요소(호기심, 갈등, 결과 암시 등)"},
                "title_synergy": {"type": "string", "description": "제목과 썸네일의 조합 효과"},
                "score": {"type": "integer", "minimum": 1, "maximum": 10},
                "improvements": LIST,
            },
        },
        "content_analysis": {
            "type": "object",
            "additionalProperties": False,
            "required": ["hook", "structure", "retention_techniques", "tone_and_delivery",
                         "target_audience", "emotional_triggers"],
            "properties": {
                "hook": {"type": "string", "description": "첫 30초 훅 분석(자막 인용 포함)"},
                "structure": {"type": "string", "description": "구성/편집 흐름"},
                "retention_techniques": {**LIST, "description": "시청 지속을 위한 장치"},
                "tone_and_delivery": {"type": "string"},
                "target_audience": {"type": "string"},
                "emotional_triggers": LIST,
            },
        },
        "why_popular": {
            "type": "object",
            "additionalProperties": False,
            "required": ["verdict", "reasons", "metrics_insight"],
            "properties": {
                "verdict": {"type": "string", "description": "조회수가 높은 핵심 이유 2~3문장"},
                "reasons": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "additionalProperties": False,
                        "required": ["factor", "evidence", "impact"],
                        "properties": {
                            "factor": {"type": "string"},
                            "evidence": {"type": "string"},
                            "impact": {"type": "string", "enum": ["높음", "중간", "낮음"]},
                        },
                    },
                },
                "metrics_insight": {"type": "string", "description": "조회수/구독자/좋아요/댓글 수치 해석"},
            },
        },
        "takeaways": {**LIST, "description": "이 영상에서 배울 수 있는, 바로 적용 가능한 전략"},
    },
}


def _fmt_meta(meta: dict) -> str:
    return json.dumps(meta, ensure_ascii=False, indent=2)


def build_prompt_text(video: dict) -> str:
    transcript = video.get("transcript") or ""
    note = ""
    if len(transcript) > MAX_TRANSCRIPT_CHARS:
        note = (f"\n(자막이 {len(transcript):,}자로 길어 앞부분 {MAX_TRANSCRIPT_CHARS:,}자만 포함했습니다. "
                "분석 시 이 점을 감안하세요.)")
        transcript = transcript[:MAX_TRANSCRIPT_CHARS]
    sub_info = (f"{video.get('subtitle_lang')} / {'수동 자막' if video.get('subtitle_kind') == 'manual' else '자동 생성 자막'}"
                if transcript else "자막 없음")
    thumb = "첨부된 이미지가 이 영상의 썸네일입니다." if video.get("thumbnail_bytes") else "썸네일 이미지를 가져오지 못했습니다."
    return f"""다음 YouTube 영상을 분석해 주세요. {thumb}

## 메타데이터
{_fmt_meta(video['meta'])}

## 자막 ({sub_info}){note}
<transcript>
{transcript or '(자막 없음)'}
</transcript>

썸네일 분석, 내용 분석, 내용 요약을 하고, 무엇보다 이 영상의 조회수가 높은 이유를 근거와 함께 밝혀 주세요."""


async def _message_stream(video: dict):
    content: list[dict] = []
    if video.get("thumbnail_bytes"):
        content.append({
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": video.get("thumbnail_media_type") or "image/jpeg",
                "data": base64.b64encode(video["thumbnail_bytes"]).decode(),
            },
        })
    content.append({"type": "text", "text": build_prompt_text(video)})
    yield {"type": "user", "message": {"role": "user", "content": content}}


class AnalysisError(RuntimeError):
    pass


async def analyze_video(video: dict) -> dict:
    options = ClaudeAgentOptions(
        model=MODEL,
        effort=EFFORT,
        system_prompt=SYSTEM_PROMPT,
        tools=[],                 # 파일/쉘 등 내장 도구는 쓰지 않음
        setting_sources=[],       # 로컬 CLAUDE.md, 설정 파일 무시
        output_format={"type": "json_schema", "schema": OUTPUT_SCHEMA},
        max_turns=3,
    )
    result: ResultMessage | None = None
    async for msg in query(prompt=_message_stream(video), options=options):
        if isinstance(msg, ResultMessage):
            result = msg

    if result is None:
        raise AnalysisError("Claude로부터 결과를 받지 못했습니다.")
    if result.is_error:
        detail = "; ".join(result.errors or []) or result.result or result.subtype
        raise AnalysisError(f"Claude 분석 실패: {detail}")

    data = result.structured_output
    if data is None and result.result:
        try:
            data = json.loads(result.result)
        except json.JSONDecodeError:
            raise AnalysisError("분석 결과를 JSON으로 해석하지 못했습니다.")
    return data
