"use client";

import { useRef, useState } from "react";
import type { AnalyzeResponse, SortKey, VideoSummary } from "@/lib/types";

// ---------------------------------------------------------------- 표시 도우미
const fmtNum = (n: number | null | undefined) => (n == null ? "-" : Number(n).toLocaleString("ko-KR"));
const fmtViews = (n: number) => {
  if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, "") + "억회";
  if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, "") + "만회";
  return fmtNum(n) + "회";
};
const fmtDur = (s: number | null | undefined) => {
  if (!s) return "";
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (x: number) => String(x).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
};
const fmtDate = (d: string | null) => (d && d.length === 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}` : "-");

function List({ items, ordered }: { items?: string[]; ordered?: boolean }) {
  if (!items?.length) return <p>-</p>;
  const lis = items.map((x, i) => <li key={i}>{x}</li>);
  return ordered ? <ol>{lis}</ol> : <ul>{lis}</ul>;
}

async function api<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `HTTP ${res.status}`);
  return data as T;
}

// ---------------------------------------------------------------- 분석 상태
type Job =
  | { key: string; video: VideoSummary; status: "waiting" | "running" }
  | { key: string; video: VideoSummary; status: "done"; data: AnalyzeResponse }
  | { key: string; video: VideoSummary; status: "error"; error: string };

export default function Home() {
  const [keyword, setKeyword] = useState("");
  const [minViews, setMinViews] = useState(100000);
  const [limit, setLimit] = useState(50);
  const [sort, setSort] = useState<SortKey>("views");

  const [videos, setVideos] = useState<VideoSummary[] | null>(null);
  const [hideShorts, setHideShorts] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const analysisRef = useRef<HTMLElement>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  };

  const visible = (videos ?? []).filter((v) => !(hideShorts && v.isShort));

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    try {
      const data = await api<{ videos: VideoSummary[] }>("/api/search", { keyword: keyword.trim(), minViews, limit, sort });
      setVideos(data.videos);
      setSelected(new Set());
    } catch (err) {
      showToast("검색 실패: " + (err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function onAnalyze() {
    const targets = (videos ?? []).filter((v) => selected.has(v.id));
    const stamp = Date.now();
    const newJobs: Job[] = targets.map((video) => ({ key: `${video.id}-${stamp}`, video, status: "waiting" }));
    setJobs((prev) => [...newJobs, ...prev]);
    setAnalyzing(true);
    setTimeout(() => analysisRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

    const update = (key: string, patch: Partial<Job>) =>
      setJobs((prev) => prev.map((j) => (j.key === key ? ({ ...j, ...patch } as Job) : j)));

    // 구독 사용량 한도를 고려해 한 개씩 순서대로 분석
    for (const job of newJobs) {
      update(job.key, { status: "running" });
      try {
        const data = await api<AnalyzeResponse>("/api/analyze", { videoId: job.video.id });
        update(job.key, { status: "done", data } as Partial<Job>);
      } catch (err) {
        update(job.key, { status: "error", error: (err as Error).message } as Partial<Job>);
      }
    }
    setAnalyzing(false);
  }

  return (
    <>
      <header>
        <h1>YouTube 분석기</h1>
        <p className="sub">키워드와 최소 조회수로 영상을 찾고, 조회수가 많이 나온 이유를 AI로 분석합니다.</p>
      </header>

      <main>
        <form className="panel search-form" onSubmit={onSearch}>
          <label>
            키워드
            <input className="keyword" required placeholder="예: 자취 요리" value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          </label>
          <label>
            최소 조회수
            <input type="number" min={0} step={1000} value={minViews} onChange={(e) => setMinViews(Number(e.target.value || 0))} />
          </label>
          <label>
            검색 개수
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {[30, 50, 100, 200].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>
            정렬 기준(검색)
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="views">조회수순</option>
              <option value="relevance">관련도순</option>
              <option value="date">최신순</option>
            </select>
          </label>
          <button type="submit" disabled={searching}>
            {searching ? <><span className="spinner" />검색 중…</> : "검색"}
          </button>
        </form>

        {videos && (
          <section>
            <div className="toolbar">
              <span>최소 조회수 이상 영상 {visible.length}개</span>
              <label className="inline">
                <input type="checkbox" checked={hideShorts} onChange={(e) => setHideShorts(e.target.checked)} /> 쇼츠 제외
              </label>
              <span className="spacer" />
              <span>{selected.size}개 선택</span>
              <button onClick={onAnalyze} disabled={selected.size === 0 || analyzing}>
                {analyzing ? <><span className="spinner" />분석 중…</> : "선택한 영상 분석"}
              </button>
            </div>
            {visible.length ? (
              <div className="grid">
                {visible.map((v) => (
                  <div
                    key={v.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selected.has(v.id)}
                    className={`card ${selected.has(v.id) ? "selected" : ""}`}
                    onClick={() => toggle(v.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(v.id); } }}
                  >
                    <input type="checkbox" className="check" checked={selected.has(v.id)} readOnly tabIndex={-1} />
                    {v.isShort ? <span className="badge">Shorts</span> : v.duration ? <span className="badge">{fmtDur(v.duration)}</span> : null}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={v.thumbnail} alt="" loading="lazy" />
                    <div className="body">
                      <div className="title" title={v.title}>{v.title}</div>
                      <div className="meta">{v.channel}</div>
                      <div className="meta"><span className="views">조회수 {fmtViews(v.viewCount)}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="loading">조건에 맞는 영상이 없습니다. 최소 조회수를 낮추거나 검색 개수를 늘려 보세요.</p>
            )}
          </section>
        )}

        {jobs.length > 0 && (
          <section ref={analysisRef}>
            <h2>분석 결과</h2>
            {jobs.map((job) =>
              job.status === "done" ? <AnalysisCard key={job.key} data={job.data} /> : (
                <article className="analysis" key={job.key}>
                  <div className="head">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={job.video.thumbnail} alt="" />
                    <div>
                      <h3>{job.video.title}</h3>
                      {job.status === "waiting" && <p className="loading"><span className="spinner" />대기 중…</p>}
                      {job.status === "running" && <p className="loading"><span className="spinner" />자막·썸네일 수집 및 AI 분석 중… (1~3분 소요)</p>}
                      {job.status === "error" && <p className="error">분석 실패: {job.error}</p>}
                    </div>
                  </div>
                </article>
              ),
            )}
          </section>
        )}
      </main>

      {toast && <p className="toast">{toast}</p>}
    </>
  );
}

// ---------------------------------------------------------------- 분석 결과 카드
const TABS = ["조회수 요인", "썸네일 분석", "내용 분석", "내용 요약"] as const;

function AnalysisCard({ data }: { data: AnalyzeResponse }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS[0]);
  const { meta, subtitle, analysis: a } = data;
  const t = a.thumbnail_analysis, c = a.content_analysis, s = a.summary, w = a.why_popular;

  const subText = subtitle.chars
    ? `자막: ${subtitle.lang} (${subtitle.kind === "manual" ? "수동" : "자동 생성"}, ${fmtNum(subtitle.chars)}자)`
    : "자막 없음 (메타데이터 기반 분석)";
  const ratio = meta.channelFollowerCount && meta.viewCount ? (meta.viewCount / meta.channelFollowerCount).toFixed(1) + "배" : "-";

  return (
    <article className="analysis">
      <div className="head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={meta.thumbnail || `https://i.ytimg.com/vi/${meta.id}/hqdefault.jpg`} alt="" />
        <div>
          <h3><a href={meta.url} target="_blank" rel="noopener noreferrer">{meta.title}</a></h3>
          <div className="stats">
            <span>{meta.channel}</span>
            <span>조회수 {fmtNum(meta.viewCount)}</span>
            <span>좋아요 {fmtNum(meta.likeCount)}</span>
            <span>댓글 {fmtNum(meta.commentCount)}</span>
            <span>구독자 {fmtNum(meta.channelFollowerCount)}</span>
            <span>구독자 대비 조회수 {ratio}</span>
            <span>업로드 {fmtDate(meta.uploadDate)}</span>
            <span>길이 {fmtDur(meta.duration)}</span>
            <span>{subText}</span>
          </div>
        </div>
      </div>

      <div className="verdict"><strong>왜 조회수가 높을까?</strong><br />{w.verdict}</div>

      <div className="tabs">
        {TABS.map((name) => (
          <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>

      <div className="tab-body">
        {tab === "조회수 요인" && (
          <>
            <table className="reasons">
              <thead><tr><th>요인</th><th>근거</th><th>영향</th></tr></thead>
              <tbody>
                {w.reasons.map((r, i) => (
                  <tr key={i}><td>{r.factor}</td><td>{r.evidence}</td><td className={`impact-${r.impact}`}>{r.impact}</td></tr>
                ))}
              </tbody>
            </table>
            <h4>수치 해석</h4><p>{w.metrics_insight}</p>
            <h4>바로 적용할 전략</h4><List items={a.takeaways} />
          </>
        )}
        {tab === "썸네일 분석" && (
          <>
            <p><span className="score">{t.score}</span> / 10</p>
            <p>{t.description}</p>
            <h4>썸네일 문구</h4><p>{t.text_on_thumbnail}</p>
            <h4>시각 요소</h4><List items={t.visual_elements} />
            <h4>클릭 유도 요소</h4><List items={t.click_triggers} />
            <h4>제목과의 조합</h4><p>{t.title_synergy}</p>
            <h4>개선 아이디어</h4><List items={t.improvements} />
          </>
        )}
        {tab === "내용 분석" && (
          <>
            <h4>도입부 훅</h4><p>{c.hook}</p>
            <h4>구성</h4><p>{c.structure}</p>
            <h4>시청 지속 장치</h4><List items={c.retention_techniques} />
            <h4>톤·전달 방식</h4><p>{c.tone_and_delivery}</p>
            <h4>타깃 시청자</h4><p>{c.target_audience}</p>
            <h4>감정 트리거</h4><List items={c.emotional_triggers} />
          </>
        )}
        {tab === "내용 요약" && (
          <>
            <p><strong>{s.one_line}</strong></p>
            <h4>핵심 내용</h4><List items={s.key_points} />
            <h4>전개 흐름</h4><List items={s.flow} ordered />
          </>
        )}
      </div>
    </article>
  );
}
