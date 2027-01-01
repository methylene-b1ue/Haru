# 작업 진행 기록 (중단 시 여기서부터 재개)

- 시작: 2027-01-01 05:00 UTC · 제한 24시간 · 브랜치 `claude/festive-archimedes-v4i25m` (다른 브랜치는 보지 않는다)
- 구조: `shared/` 순수 엔진(서버·클라이언트 공용) · `server/` Hono + node:sqlite · `src/` React PWA
- 시간은 전부 사용자 현지 벽시계 문자열 `YYYY-MM-DDTHH:mm` (shared/time.ts)

## 체크리스트
- [x] 조사 (근거 논문, 2027 행정 일정)
- [x] shared 엔진 + 테스트
- [x] 서버 (동기화·푸시·지켜보기·AI, `tests/server.test.ts`)
- [ ] 클라이언트
- [ ] 검증 (E2E·시각·리뷰)
- [ ] 데모 아티팩트, README, 배포 설정, 예약 작업 삭제
