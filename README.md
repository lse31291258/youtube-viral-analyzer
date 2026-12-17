# youtube-viral-analyzer (YouTube 분석기)

키워드와 최소 조회수로 YouTube 영상을 찾고, 고른 영상의 **썸네일 분석 · 내용 분석 · 내용 요약**을 Claude가 해 줍니다.
분석의 기준은 **"이 영상은 왜 조회수가 많이 나왔는가"**입니다.

- 영상 검색, 자막 추출, 썸네일 수집: `yt-dlp`
- AI 분석: Claude Agent SDK (Claude **구독 요금제** 로그인으로 인증하며, API 키는 필요 없습니다)

## 쉽게 시작하기 (초보자용)

**처음 한 번만**
1. 파이썬을 설치합니다: https://www.python.org/downloads/ 에서 **Download Python**을 누르세요.
   Windows라면 설치 첫 화면에서 **"Add python.exe to PATH"를 꼭 체크**하세요.
2. 이 페이지 위쪽의 초록색 **`<> Code`** 버튼을 누르고 **Download ZIP**을 받아 **압축을 풉니다**.

**쓸 때마다**
- Windows: 압축을 푼 폴더에서 **`start.bat`**을 더블클릭합니다.
- Mac: **`start.command`**를 더블클릭합니다. ("확인되지 않은 개발자" 경고가 나오면 파일을 마우스 오른쪽 버튼으로 누르고 **열기**를 누르세요.)

그러면 자동으로 다음이 진행됩니다.
- 처음에는 필요한 프로그램을 설치합니다. (1~3분)
- 처음에는 **Claude 로그인 창**이 열립니다. Claude 유료 구독(Pro/Max) 계정으로 로그인하세요.
- 앱이 켜지고 인터넷 창에 앱 화면이 열립니다.

⚠️ 검은 창을 닫으면 앱도 꺼집니다. 다 쓰면 그 창을 닫으세요.

**앱 사용법**
1. 키워드, 최소 조회수, 검색 개수, 정렬 기준을 넣고 **검색**을 누릅니다.
2. 최소 조회수 이상인 영상이 조회수 순으로 나옵니다. 카드를 클릭해 여러 개를 고를 수 있습니다.
3. **선택한 영상 분석**을 누르면 영상을 하나씩 분석합니다. 영상 하나에 1~3분 정도 걸립니다.
4. 결과는 탭으로 나뉩니다: 조회수 요인 / 썸네일 분석 / 내용 분석 / 내용 요약

## 직접 실행하기 (개발자용)

```bash
pip install -r requirements.txt
```

```bash
claude auth login
```

```bash
python server.py
```

브라우저에서 http://localhost:8000 을 엽니다.

> 환경변수 `ANTHROPIC_API_KEY`가 설정돼 있으면 서버가 이를 무시하고 구독 로그인을 씁니다.
> API 키로 과금하고 싶을 때만 `USE_API_KEY=1`로 실행하세요.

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

- `start.bat` / `start.command` / `start.py`: 더블클릭 실행기 (설치, 로그인, 서버 실행, 브라우저 열기)
- `server.py`: 웹 서버 (FastAPI)
- `youtube.py`: 검색, 메타데이터, 자막, 썸네일 수집 (yt-dlp)
- `analyzer.py`: Claude Agent SDK 호출, 프롬프트, 결과 형식(JSON 스키마)
- `static/`: 화면 (HTML/CSS/JS)
