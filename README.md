# youtube-viral-analyzer (YouTube 분석기)

키워드와 최소 조회수로 YouTube 영상을 찾고, 고른 영상의 **썸네일 분석 · 내용 분석 · 내용 요약**을 Claude가 해 줍니다.
분석의 기준은 **"이 영상은 왜 조회수가 많이 나왔는가"**입니다.

- 영상 검색, 자막 추출, 썸네일 수집: `yt-dlp`
- AI 분석: Claude Agent SDK (Claude **구독 요금제** 로그인으로 인증하며, API 키는 필요 없습니다)

## 1. 준비 (처음 한 번)

필요한 것: Python 3.10 이상, Claude Pro 또는 Max 구독

```bash
pip install -r requirements.txt
```

**Claude 로그인:** Agent SDK는 Claude Code의 로그인 정보를 그대로 씁니다.
Claude Code가 없다면 https://claude.com/claude-code 에서 설치한 뒤 다음을 실행하세요.

```bash
claude
```

실행 화면에서 `/login`을 입력하고 **Claude 구독 계정(Pro/Max)**으로 로그인한 다음, `/exit`로 나오면 됩니다.

> 환경변수 `ANTHROPIC_API_KEY`가 설정돼 있으면 서버가 이를 무시하고 구독 로그인을 씁니다.
> API 키로 과금하고 싶을 때만 `USE_API_KEY=1`로 실행하세요.

## 2. 실행

```bash
python server.py
```

브라우저에서 http://localhost:8000 을 엽니다.

1. 키워드, 최소 조회수, 검색 개수, 정렬 기준을 넣고 **검색**을 누릅니다.
2. 최소 조회수 이상인 영상이 조회수 순으로 나옵니다. 카드를 클릭해 여러 개를 고를 수 있습니다.
3. **선택한 영상 분석**을 누르면 영상을 하나씩 분석합니다. 영상 하나에 1~3분 정도 걸립니다.
4. 결과는 탭으로 나뉩니다: 조회수 요인 / 썸네일 분석 / 내용 분석 / 내용 요약

## 설정 (환경변수, 선택)

| 변수 | 기본값 | 설명 |
|---|---|---|
| `CLAUDE_MODEL` | `claude-opus-5-5` | 분석에 쓸 모델 (예: `claude-sonnet-5-5`로 바꾸면 더 빠르고 사용량이 적음) |
| `CLAUDE_EFFORT` | `high` | 분석 깊이: `low` / `medium` / `high` / `max` |
| `MAX_TRANSCRIPT_CHARS` | `200000` | 자막이 이보다 길면 앞부분만 사용 (잘랐다는 사실을 AI에 알려 줌) |
| `PORT` | `8000` | 서버 포트 |

## 참고

- 자막은 수동 자막을 먼저 쓰고, 없으면 자동 생성 자막을 씁니다. 언어는 한국어를 먼저 찾고, 없으면 영어를 씁니다.
  자막이 아예 없는 영상은 제목, 설명, 태그, 수치만으로 분석합니다.
- 검색 결과의 조회수는 YouTube 검색 화면 기준입니다. 많은 영상을 걸러내려면 검색 개수를 늘리세요.
- "Sign in to confirm you're not a bot" 오류가 나면 먼저 yt-dlp를 최신 버전으로 올려 보세요(`pip install -U yt-dlp`).
- 구독 요금제의 사용량 한도가 적용됩니다. 여러 영상을 한꺼번에 분석하면 한도에 빨리 닿을 수 있습니다.

## 파일 구성

- `server.py`: 웹 서버 (FastAPI)
- `youtube.py`: 검색, 메타데이터, 자막, 썸네일 수집 (yt-dlp)
- `analyzer.py`: Claude Agent SDK 호출, 프롬프트, 결과 형식(JSON 스키마)
- `static/`: 화면 (HTML/CSS/JS)
