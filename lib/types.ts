/** 서버와 화면이 함께 쓰는 데이터 형식. */

export type SortKey = "views" | "relevance" | "date";

export interface SearchRequest {
  keyword: string;
  minViews: number;
  limit: number;
  sort: SortKey;
}

export interface VideoSummary {
  id: string;
  title: string;
  url: string;
  channel: string | null;
  viewCount: number;
  duration: number | null;
  isShort: boolean;
  thumbnail: string;
}

export interface VideoMeta {
  id: string;
  title: string;
  url: string;
  channel: string | null;
  channelFollowerCount: number | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  uploadDate: string | null;
  duration: number | null;
  tags: string[];
  categories: string[];
  description: string;
  thumbnail: string | null;
}

export interface SubtitleInfo {
  lang: string | null;
  kind: "manual" | "auto" | null;
  chars: number;
}

export interface Analysis {
  summary: { one_line: string; key_points: string[]; flow: string[] };
  thumbnail_analysis: {
    description: string;
    text_on_thumbnail: string;
    visual_elements: string[];
    click_triggers: string[];
    title_synergy: string;
    score: number;
    improvements: string[];
  };
  content_analysis: {
    hook: string;
    structure: string;
    retention_techniques: string[];
    tone_and_delivery: string;
    target_audience: string;
    emotional_triggers: string[];
  };
  why_popular: {
    verdict: string;
    reasons: { factor: string; evidence: string; impact: "높음" | "중간" | "낮음" }[];
    metrics_insight: string;
  };
  takeaways: string[];
}

export interface AnalyzeResponse {
  meta: VideoMeta;
  subtitle: SubtitleInfo;
  analysis: Analysis;
}
