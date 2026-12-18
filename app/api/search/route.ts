import { NextResponse } from "next/server";
import { searchVideos } from "@/lib/youtube";
import type { SortKey } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SORTS: SortKey[] = ["views", "relevance", "date"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const keyword = String(body.keyword ?? "").trim();
  const minViews = Number(body.minViews ?? 100_000);
  const limit = Number(body.limit ?? 50);
  const sort: SortKey = SORTS.includes(body.sort) ? body.sort : "views";

  if (!keyword) return NextResponse.json({ detail: "키워드를 입력해 주세요." }, { status: 400 });
  if (!Number.isFinite(minViews) || minViews < 0)
    return NextResponse.json({ detail: "최소 조회수는 0 이상의 숫자여야 합니다." }, { status: 400 });
  if (!Number.isInteger(limit) || limit < 1 || limit > 200)
    return NextResponse.json({ detail: "검색 개수는 1~200 사이여야 합니다." }, { status: 400 });

  try {
    const videos = await searchVideos(keyword, minViews, limit, sort);
    return NextResponse.json({ videos });
  } catch (e) {
    return NextResponse.json({ detail: `YouTube 검색 실패: ${(e as Error).message}` }, { status: 502 });
  }
}
