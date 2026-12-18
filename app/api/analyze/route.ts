import { NextResponse } from "next/server";
import { AnalysisError, analyzeVideo } from "@/lib/analyzer";
import { fetchVideo } from "@/lib/youtube";
import type { AnalyzeResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600; // 분석은 몇 분 걸릴 수 있음

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const videoId = String(body.videoId ?? "");
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return NextResponse.json({ detail: "올바른 영상 ID가 아닙니다." }, { status: 400 });
  }

  let video;
  try {
    video = await fetchVideo(videoId);
  } catch (e) {
    return NextResponse.json({ detail: `영상 정보/자막 수집 실패: ${(e as Error).message}` }, { status: 502 });
  }

  try {
    const analysis = await analyzeVideo(video);
    const res: AnalyzeResponse = {
      meta: video.meta,
      subtitle: { lang: video.subtitleLang, kind: video.subtitleKind, chars: video.transcript.length },
      analysis,
    };
    return NextResponse.json(res);
  } catch (e) {
    const msg = e instanceof AnalysisError
      ? e.message
      : `Claude 호출 실패 (Claude 로그인 상태를 확인하세요): ${(e as Error).message}`;
    return NextResponse.json({ detail: msg }, { status: 500 });
  }
}
