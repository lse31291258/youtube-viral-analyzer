/** yt-dlp 기반 YouTube 검색 / 메타데이터 / 자막 / 썸네일 수집. */
import { ytDlpJson } from "./ytdlp";
import type { SortKey, VideoMeta, VideoSummary } from "./types";

// YouTube 검색 정렬 파라미터 (sp)
const SORT_PARAMS: Record<SortKey, string | null> = {
  relevance: null, // 관련도순
  views: "CAMSAhAB", // 조회수순 (동영상만)
  date: "CAISAhAB", // 업로드 날짜순 (동영상만)
};

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

type Json = Record<string, any>; // yt-dlp의 JSON 출력은 형식이 넓어서 느슨하게 다룬다

/** 키워드로 검색해 minViews 이상인 영상만 조회수 내림차순으로 반환. */
export async function searchVideos(keyword: string, minViews: number, limit = 50, sort: SortKey = "views"): Promise<VideoSummary[]> {
  let url = `https://www.youtube.com/results?search_query=${encodeURIComponent(keyword)}`;
  const sp = SORT_PARAMS[sort];
  if (sp) url += `&sp=${encodeURIComponent(sp)}`;

  const info = await ytDlpJson<Json>(["-J", "--flat-playlist", "--playlist-end", String(limit), url]);

  const videos: VideoSummary[] = [];
  for (const e of (info.entries ?? []) as Json[]) {
    if (!e || (e.ie_key && e.ie_key !== "Youtube")) continue;
    const id: string | undefined = e.id;
    const views: number | undefined = e.view_count;
    if (!id || views == null || views < minViews) continue;
    videos.push({
      id,
      title: e.title ?? "",
      url: `https://www.youtube.com/watch?v=${id}`,
      channel: e.channel ?? e.uploader ?? null,
      viewCount: views,
      duration: e.duration ?? null,
      isShort: String(e.url ?? "").includes("/shorts/"),
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    });
  }
  return videos.sort((a, b) => b.viewCount - a.viewCount);
}

export interface FetchedVideo {
  meta: VideoMeta;
  transcript: string;
  subtitleLang: string | null;
  subtitleKind: "manual" | "auto" | null;
  thumbnail: { data: Buffer; mediaType: string } | null;
}

/** 영상 메타데이터 + 자막 텍스트 + 썸네일 이미지를 가져온다. */
export async function fetchVideo(videoId: string, langs = ["ko", "en"]): Promise<FetchedVideo> {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const info = await ytDlpJson<Json>(["-J", "--skip-download", url]);

  const [sub, thumbnail] = await Promise.all([getTranscript(info, langs), getThumbnail(info)]);

  const meta: VideoMeta = {
    id: info.id,
    title: info.title ?? "",
    url: info.webpage_url ?? url,
    channel: info.channel ?? info.uploader ?? null,
    channelFollowerCount: info.channel_follower_count ?? null,
    viewCount: info.view_count ?? null,
    likeCount: info.like_count ?? null,
    commentCount: info.comment_count ?? null,
    uploadDate: info.upload_date ?? null,
    duration: info.duration ?? null,
    tags: (info.tags ?? []).slice(0, 30),
    categories: info.categories ?? [],
    description: String(info.description ?? "").slice(0, 3000),
    thumbnail: info.thumbnail ?? null,
  };
  return { meta, transcript: sub.text, subtitleLang: sub.lang, subtitleKind: sub.kind, thumbnail };
}

// ---------------------------------------------------------------- 자막

type Tracks = Record<string, Json[]>;

/** 언어 우선순위대로: 정확히 일치(ko) → 지역 변형(ko-KR 등). */
export function pickTrack(tracks: Tracks | undefined, langs: string[]): [string, Json[]] | null {
  if (!tracks) return null;
  for (const lang of langs) {
    if (tracks[lang]) return [lang, tracks[lang]];
    for (const [key, val] of Object.entries(tracks)) {
      if (key.split("-")[0] === lang) return [key, val];
    }
  }
  return null;
}

async function getTranscript(info: Json, langs: string[]) {
  const candidates: ["manual" | "auto", Tracks][] = [
    ["manual", info.subtitles ?? {}],
    ["auto", info.automatic_captions ?? {}],
  ];
  for (const [kind, tracks] of candidates) {
    let picked = pickTrack(tracks, langs);
    if (!picked && kind === "manual") {
      // 수동 자막이 다른 언어로만 있으면 그 자막이라도 사용
      const key = Object.keys(tracks).find((k) => k !== "live_chat");
      if (key) picked = [key, tracks[key]];
    }
    if (!picked) continue;
    const [lang, formats] = picked;
    const fmt = formats.find((f) => f.ext === "json3") ?? formats.find((f) => f.ext === "vtt");
    if (!fmt) continue;
    try {
      const res = await fetch(fmt.url, { headers: { "User-Agent": BROWSER_UA } });
      if (!res.ok) continue;
      const raw = await res.text();
      const text = fmt.ext === "json3" ? parseJson3(raw) : parseVtt(raw);
      if (text.trim()) return { text, lang, kind };
    } catch {
      continue;
    }
  }
  return { text: "", lang: null, kind: null } as const;
}

export function parseJson3(raw: string): string {
  const data = JSON.parse(raw);
  const lines: string[] = [];
  for (const ev of data.events ?? []) {
    if (!ev.segs) continue;
    const line = ev.segs.map((s: Json) => s.utf8 ?? "").join("").replace(/\n/g, " ").trim();
    if (line && lines[lines.length - 1] !== line) lines.push(line);
  }
  return join(lines);
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

export function parseVtt(raw: string): string {
  const lines: string[] = [];
  for (let line of raw.split(/\r?\n/)) {
    line = line.trim();
    if (
      !line || line === "WEBVTT" || line.includes("-->") || /^\d+$/.test(line) ||
      /^(Kind:|Language:|NOTE|STYLE)/.test(line)
    ) continue;
    line = line.replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m] ?? m).trim();
    // 자동 자막은 같은 줄이 반복되므로 직전과 같으면 건너뜀
    if (line && lines[lines.length - 1] !== line) lines.push(line);
  }
  return join(lines);
}

function join(lines: string[]): string {
  return lines.join(" ").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------- 썸네일

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

async function getThumbnail(info: Json) {
  const id = info.id;
  const urls = [`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`];
  if (info.thumbnail) urls.push(info.thumbnail);
  for (const u of urls) {
    try {
      const res = await fetch(u, { headers: { "User-Agent": BROWSER_UA } });
      if (!res.ok) continue;
      const mediaType = (res.headers.get("content-type") ?? "image/jpeg").split(";")[0];
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length && IMAGE_TYPES.includes(mediaType)) return { data, mediaType };
    } catch {
      continue;
    }
  }
  return null;
}
