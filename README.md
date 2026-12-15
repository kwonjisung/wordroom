# 말씀 서재 (wordroom)

개역한글 성경읽기 웹앱 — 읽기 · 검색 · 통독 계획 · 기록

- **성경 본문**: `data/bible.json` (66권 1,189장 31,101절)을 앱에 포함 → 인터넷 없이 즉시 읽기·검색
- **통독 계획**: 완독 기간(3개월/6개월/1년/2년/직접)·읽는 요일·순서(성경 순서/구약+신약/역사 순서)를 고르면 절 수 기준으로 매일 분량 자동 배분, 밀린 분량 재조정
- **기록**: 형광펜(4색)·메모·북마크·읽은 장
- **온라인 저장**: 동기화 코드 기반 — Netlify Function(`/api/sync`) + Netlify Blobs
- **오프라인**: 서비스워커로 앱·성경 데이터 캐시

## 구조
```
index.html            화면
css/style.css         스타일 (테마: 종이 / 남색 / 초록)
js/app.js             앱 로직
data/bible.json       개역한글 본문 데이터
netlify/functions/sync.mjs  온라인 저장 API
netlify.toml          Netlify 설정
sw.js                 오프라인 캐시
```

## 배포
Netlify에서 이 저장소를 연결하면 그대로 배포됩니다 (빌드 명령 없음, publish = `.`).
