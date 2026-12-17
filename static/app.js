const $ = (s) => document.querySelector(s);
const state = { videos: [], selected: new Set() };

const fmtNum = (n) => (n == null ? "-" : Number(n).toLocaleString("ko-KR"));
const fmtViews = (n) => {
  if (n == null) return "-";
  if (n >= 1e8) return (n / 1e8).toFixed(1).replace(/\.0$/, "") + "억회";
  if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, "") + "만회";
  return fmtNum(n) + "회";
};
const fmtDur = (s) => {
  if (!s) return "";
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (x) => String(x).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
};
const fmtDate = (d) => (d && d.length === 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}` : "-");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const list = (arr, tag = "ul") => (arr && arr.length ? `<${tag}>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</${tag}>` : "<p>-</p>");

function toast(msg, ms = 3000) {
  const el = $("#status");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  if (ms) toast.t = setTimeout(() => (el.hidden = true), ms);
}

async function api(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ? (typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail)) : `HTTP ${res.status}`);
  return data;
}

// ---------------------------------------------------------------- 검색
$("#search-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#search-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>검색 중…';
  try {
    const data = await api("/api/search", {
      keyword: $("#keyword").value.trim(),
      min_views: Number($("#min-views").value || 0),
      limit: Number($("#limit").value),
      sort: $("#sort").value,
    });
    state.videos = data.videos;
    state.selected.clear();
    renderResults();
  } catch (err) {
    toast("검색 실패: " + err.message, 6000);
  } finally {
    btn.disabled = false;
    btn.textContent = "검색";
  }
});

$("#hide-shorts").addEventListener("change", renderResults);

function visibleVideos() {
  return $("#hide-shorts").checked ? state.videos.filter((v) => !v.is_short) : state.videos;
}

function renderResults() {
  const vids = visibleVideos();
  $("#results-section").hidden = false;
  $("#result-count").textContent = `최소 조회수 이상 영상 ${vids.length}개`;
  $("#results").innerHTML = vids.length
    ? vids.map((v) => `
      <div class="card ${state.selected.has(v.id) ? "selected" : ""}" data-id="${esc(v.id)}">
        <input type="checkbox" class="check" ${state.selected.has(v.id) ? "checked" : ""} tabindex="-1">
        ${v.is_short ? '<span class="badge">Shorts</span>' : v.duration ? `<span class="badge">${fmtDur(v.duration)}</span>` : ""}
        <img src="${esc(v.thumbnail)}" alt="" loading="lazy">
        <div class="body">
          <div class="title" title="${esc(v.title)}">${esc(v.title)}</div>
          <div class="meta">${esc(v.channel || "")}</div>
          <div class="meta"><span class="views">조회수 ${fmtViews(v.view_count)}</span></div>
        </div>
      </div>`).join("")
    : '<p class="loading">조건에 맞는 영상이 없습니다. 최소 조회수를 낮추거나 검색 개수를 늘려 보세요.</p>';
  updateSelected();
}

$("#results").addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  const id = card.dataset.id;
  state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  card.classList.toggle("selected", state.selected.has(id));
  card.querySelector(".check").checked = state.selected.has(id);
  updateSelected();
});

function updateSelected() {
  $("#selected-count").textContent = `${state.selected.size}개 선택`;
  $("#analyze-btn").disabled = state.selected.size === 0;
}

// ---------------------------------------------------------------- 분석
$("#analyze-btn").addEventListener("click", async () => {
  const ids = [...state.selected];
  const btn = $("#analyze-btn");
  btn.disabled = true;
  $("#analysis-section").hidden = false;

  // 선택 영상마다 자리 표시 카드를 먼저 만든다
  const slots = ids.map((id) => {
    const v = state.videos.find((x) => x.id === id) || { id, title: id };
    const el = document.createElement("article");
    el.className = "analysis";
    el.innerHTML = `<div class="head"><img src="${esc(v.thumbnail)}" alt=""><div><h3>${esc(v.title)}</h3>
      <p class="loading"><span class="spinner"></span>대기 중…</p></div></div>`;
    $("#analyses").prepend(el);
    return { id, el };
  });
  slots[0]?.el.scrollIntoView({ behavior: "smooth", block: "start" });

  // 구독 사용량 한도를 고려해 한 개씩 순서대로 분석
  for (const { id, el } of slots) {
    el.querySelector(".loading").innerHTML = '<span class="spinner"></span>자막·썸네일 수집 및 AI 분석 중… (1~3분 소요)';
    try {
      const data = await api("/api/analyze", { video_id: id });
      renderAnalysis(el, data);
    } catch (err) {
      el.querySelector(".loading").outerHTML = `<p class="error">분석 실패: ${esc(err.message)}</p>`;
    }
  }
  btn.disabled = state.selected.size === 0;
});

function renderAnalysis(el, { meta, subtitle, analysis: a }) {
  const subText = subtitle.chars
    ? `자막: ${esc(subtitle.lang)} (${subtitle.kind === "manual" ? "수동" : "자동 생성"}, ${fmtNum(subtitle.chars)}자)`
    : "자막 없음 (메타데이터 기반 분석)";
  const ratio = meta.channel_follower_count ? (meta.view_count / meta.channel_follower_count).toFixed(1) + "배" : "-";
  const t = a.thumbnail_analysis, c = a.content_analysis, s = a.summary, w = a.why_popular;

  const tabs = {
    "조회수 요인": `
      <table class="reasons"><thead><tr><th>요인</th><th>근거</th><th>영향</th></tr></thead><tbody>
      ${w.reasons.map((r) => `<tr><td>${esc(r.factor)}</td><td>${esc(r.evidence)}</td><td class="impact-${esc(r.impact)}">${esc(r.impact)}</td></tr>`).join("")}
      </tbody></table>
      <h4>수치 해석</h4><p>${esc(w.metrics_insight)}</p>
      <h4>바로 적용할 전략</h4>${list(a.takeaways)}`,
    "썸네일 분석": `
      <p><span class="score">${esc(t.score)}</span> / 10</p>
      <p>${esc(t.description)}</p>
      <h4>썸네일 문구</h4><p>${esc(t.text_on_thumbnail)}</p>
      <h4>시각 요소</h4>${list(t.visual_elements)}
      <h4>클릭 유도 요소</h4>${list(t.click_triggers)}
      <h4>제목과의 조합</h4><p>${esc(t.title_synergy)}</p>
      <h4>개선 아이디어</h4>${list(t.improvements)}`,
    "내용 분석": `
      <h4>도입부 훅</h4><p>${esc(c.hook)}</p>
      <h4>구성</h4><p>${esc(c.structure)}</p>
      <h4>시청 지속 장치</h4>${list(c.retention_techniques)}
      <h4>톤·전달 방식</h4><p>${esc(c.tone_and_delivery)}</p>
      <h4>타깃 시청자</h4><p>${esc(c.target_audience)}</p>
      <h4>감정 트리거</h4>${list(c.emotional_triggers)}`,
    "내용 요약": `
      <p><strong>${esc(s.one_line)}</strong></p>
      <h4>핵심 내용</h4>${list(s.key_points)}
      <h4>전개 흐름</h4>${list(s.flow, "ol")}`,
  };
  const names = Object.keys(tabs);

  el.innerHTML = `
    <div class="head">
      <img src="${esc(meta.thumbnail || `https://i.ytimg.com/vi/${meta.id}/hqdefault.jpg`)}" alt="">
      <div>
        <h3><a href="${esc(meta.url)}" target="_blank" rel="noopener">${esc(meta.title)}</a></h3>
        <div class="stats">
          <span>${esc(meta.channel)}</span>
          <span>조회수 ${fmtNum(meta.view_count)}</span>
          <span>좋아요 ${fmtNum(meta.like_count)}</span>
          <span>댓글 ${fmtNum(meta.comment_count)}</span>
          <span>구독자 ${fmtNum(meta.channel_follower_count)}</span>
          <span>구독자 대비 조회수 ${ratio}</span>
          <span>업로드 ${fmtDate(meta.upload_date)}</span>
          <span>길이 ${fmtDur(meta.duration)}</span>
          <span>${subText}</span>
        </div>
      </div>
    </div>
    <div class="verdict"><strong>왜 조회수가 높을까?</strong><br>${esc(w.verdict)}</div>
    <div class="tabs">${names.map((n, i) => `<button class="${i ? "" : "active"}" data-tab="${i}">${n}</button>`).join("")}</div>
    <div class="tab-body">${tabs[names[0]]}</div>`;

  el.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    el.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
    el.querySelector(".tab-body").innerHTML = tabs[names[b.dataset.tab]];
  });
}
