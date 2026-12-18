/**
 * Claude Agent SDK로 썸네일/내용 분석 + 요약.
 *
 * 인증: Agent SDK는 Claude Code의 로그인 정보를 그대로 쓴다.
 * start.bat / start.command 가 처음 실행 때 Claude 구독(Pro/Max) 로그인 창을 띄워 주며,
 * 그 뒤로는 API 키 없이 구독 요금제로 동작한다.
 */
import { query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { Analysis } from "./types";
import type { FetchedVideo } from "./youtube";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const EFFORT = (process.env.CLAUDE_EFFORT || "high") as "low" | "medium" | "high" | "xhigh" | "max";
const MAX_TRANSCRIPT_CHARS = Number(process.env.MAX_TRANSCRIPT_CHARS || 200_000);

const SYSTEM_PROMPT = `당신은 YouTube 콘텐츠 전략 분석가입니다.
주어진 영상의 썸네일 이미지, 메타데이터(제목·설명·태그·조회수·좋아요·댓글·구독자 수·업로드일), 자막을 근거로
'이 영상이 왜 조회수가 많이 나왔는가'를 찾아내는 것이 목표입니다.

원칙:
- 모든 주장은 썸네일에서 보이는 요소, 제목 문구, 자막 속 실제 발언 등 구체적 근거와 함께 제시하세요.
- 자막에서 근거를 들 때는 짧게 인용하세요.
- 구독자 수 대비 조회수, 좋아요/댓글 비율 등 수치가 있으면 해석에 활용하세요.
- 자막이 없으면 그 사실을 밝히고 메타데이터 중심으로 분석하세요.
- 일반론("퀄리티가 좋다")이 아닌, 다른 크리에이터가 따라 할 수 있는 구체적 패턴으로 쓰세요.
- 모든 출력은 한국어로 작성하세요.`;

const LIST = { type: "array", items: { type: "string" } } as const;
const obj = (required: string[], properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required,
  properties,
});

export const OUTPUT_SCHEMA = obj(["summary", "thumbnail_analysis", "content_analysis", "why_popular", "takeaways"], {
  summary: obj(["one_line", "key_points", "flow"], {
    one_line: { type: "string", description: "한 줄 요약" },
    key_points: { ...LIST, description: "핵심 내용 3~7개" },
    flow: { ...LIST, description: "영상 전개 순서(도입→전개→마무리)" },
  }),
  thumbnail_analysis: obj(
    ["description", "text_on_thumbnail", "visual_elements", "click_triggers", "title_synergy", "score", "improvements"],
    {
      description: { type: "string", description: "썸네일에 보이는 것" },
      text_on_thumbnail: { type: "string", description: "썸네일 속 문구(없으면 '없음')" },
      visual_elements: { ...LIST, description: "색감, 인물 표정, 구도, 대비 등" },
      click_triggers: { ...LIST, description: "클릭을 유도하는 심리 요소(호기심, 갈등, 결과 암시 등)" },
      title_synergy: { type: "string", description: "제목과 썸네일의 조합 효과" },
      score: { type: "integer", minimum: 1, maximum: 10 },
      improvements: LIST,
    },
  ),
  content_analysis: obj(
    ["hook", "structure", "retention_techniques", "tone_and_delivery", "target_audience", "emotional_triggers"],
    {
      hook: { type: "string", description: "첫 30초 훅 분석(자막 인용 포함)" },
      structure: { type: "string", description: "구성/편집 흐름" },
      retention_techniques: { ...LIST, description: "시청 지속을 위한 장치" },
      tone_and_delivery: { type: "string" },
      target_audience: { type: "string" },
      emotional_triggers: LIST,
    },
  ),
  why_popular: obj(["verdict", "reasons", "metrics_insight"], {
    verdict: { type: "string", description: "조회수가 높은 핵심 이유 2~3문장" },
    reasons: {
      type: "array",
      items: obj(["factor", "evidence", "impact"], {
        factor: { type: "string" },
        evidence: { type: "string" },
        impact: { type: "string", enum: ["높음", "중간", "낮음"] },
      }),
    },
    metrics_insight: { type: "string", description: "조회수/구독자/좋아요/댓글 수치 해석" },
  }),
  takeaways: { ...LIST, description: "이 영상에서 배울 수 있는, 바로 적용 가능한 전략" },
});

export function buildPromptText(video: FetchedVideo): string {
  let transcript = video.transcript || "";
  let note = "";
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    note =
      `\n(자막이 ${transcript.length.toLocaleString()}자로 길어 앞부분 ${MAX_TRANSCRIPT_CHARS.toLocaleString()}자만 포함했습니다. ` +
      "분석 시 이 점을 감안하세요.)";
    transcript = transcript.slice(0, MAX_TRANSCRIPT_CHARS);
  }
  const subInfo = transcript
    ? `${video.subtitleLang} / ${video.subtitleKind === "manual" ? "수동 자막" : "자동 생성 자막"}`
    : "자막 없음";
  const thumb = video.thumbnail ? "첨부된 이미지가 이 영상의 썸네일입니다." : "썸네일 이미지를 가져오지 못했습니다.";
  return `다음 YouTube 영상을 분석해 주세요. ${thumb}

## 메타데이터
${JSON.stringify(video.meta, null, 2)}

## 자막 (${subInfo})${note}
<transcript>
${transcript || "(자막 없음)"}
</transcript>

썸네일 분석, 내용 분석, 내용 요약을 하고, 무엇보다 이 영상의 조회수가 높은 이유를 근거와 함께 밝혀 주세요.`;
}

async function* messageStream(video: FetchedVideo): AsyncGenerator<SDKUserMessage> {
  const content: any[] = [];
  if (video.thumbnail) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: video.thumbnail.mediaType, data: video.thumbnail.data.toString("base64") },
    });
  }
  content.push({ type: "text", text: buildPromptText(video) });
  yield { type: "user", message: { role: "user", content }, parent_tool_use_id: null };
}

/** 구독 로그인을 쓰도록 API 키 환경변수를 뺀 환경을 만든다 (USE_API_KEY=1 이면 유지). */
function claudeEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  if (env.USE_API_KEY !== "1") delete env.ANTHROPIC_API_KEY;
  return env;
}

export class AnalysisError extends Error {}

export async function analyzeVideo(video: FetchedVideo): Promise<Analysis> {
  const q = query({
    prompt: messageStream(video),
    options: {
      model: MODEL,
      effort: EFFORT,
      systemPrompt: SYSTEM_PROMPT,
      tools: [], // 파일/쉘 등 내장 도구는 쓰지 않음
      settingSources: [], // 로컬 CLAUDE.md, 설정 파일 무시
      outputFormat: { type: "json_schema", schema: OUTPUT_SCHEMA },
      maxTurns: 3,
      env: claudeEnv(),
    },
  });

  for await (const msg of q) {
    if (msg.type !== "result") continue;
    if (msg.subtype !== "success") {
      throw new AnalysisError(`Claude 분석 실패: ${msg.errors?.join("; ") || msg.subtype}`);
    }
    if (msg.is_error) throw new AnalysisError(`Claude 분석 실패: ${msg.result}`);
    let data = msg.structured_output as Analysis | undefined;
    if (!data && msg.result) {
      try {
        data = JSON.parse(msg.result) as Analysis;
      } catch {
        throw new AnalysisError("분석 결과를 JSON으로 해석하지 못했습니다.");
      }
    }
    if (!data) throw new AnalysisError("Claude가 빈 결과를 돌려주었습니다.");
    return data;
  }
  throw new AnalysisError("Claude로부터 결과를 받지 못했습니다.");
}
