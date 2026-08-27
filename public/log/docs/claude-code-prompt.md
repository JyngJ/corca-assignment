# 클로드 코드 시작 프롬프트

아래 전체를 첫 메시지로 붙여넣기. (문서 7개를 프로젝트 루트 `docs/`에 넣은 상태 가정)

---

접근성 하이브리드 웹 디자인 툴을 구현한다. `docs/`의 문서가 정본이며, 읽는 순서는:

1. `docs/prd.md` — 무엇을 왜 만드는지, 우선순위(P0/P1/P2)
2. `docs/data-model.md` — 단일 semantic 모델 (모든 코드의 기반)
3. `docs/design-system.json` + `docs/design-system.md` — 컴포넌트·토큰·발화 정본
4. `docs/ai-interface.md` — OpenAI 호출 7종 (BYOK, Structured Outputs, 목업 fixture)
5. `docs/design-tool-spec.md` — 인터랙션 상세 (키보드, 발화, 진단, 저시력)
6. `docs/golden-rules.md` — 각 페이즈 완료 시 검증할 사용자 관점 체크리스트

## 기술 스택
- React + TypeScript + Vite, 정적 배포 가능해야 함 (서버 없음, OpenAI는 브라우저 직접 fetch)
- 상태 관리는 단순하게 (Zustand 권장). 진단은 모델에서 파생 계산 (data-model.md 불변 규칙 4)
- 스타일: CSS 변수로 토큰 구현 (forced-colors, prefers-* 미디어 쿼리 대응 필요)

## 레이아웃 (Figma 관습 준수)
- **상단 툴바**: 뷰 전환(Structure/Canvas/Dual), 시뮬레이션 렌즈, "시각 디자인 생성" 버튼, 설정
- **좌측 패널**: 레이어 트리 (= semantic 트리. Canvas에서도 이 트리가 레이어 패널)
- **중앙**: 현재 뷰 (Structure 편집기 또는 캔버스)
- **우측 패널**: 선택 요소의 속성 (콘텐츠, role, 색 조합 — 토큰 선택만, 대비 즉시 판정 표시)
- **하단**: Problems 패널 (접을 수 있음, 진단 목록, 키보드·발화 접근 가능)
- 패널 크기 조절 가능, 400% 줌에서 패널이 접히며 reflow (spec §4-7)

## 페이즈별 구현 — 각 페이즈 끝에 golden-rules.md 해당 항목을 실제 수행해 검증하고 결과를 보고할 것

### Phase 0 — 기반
- 프로젝트 스캐폴드, design-system.json 로더, 데이터 모델(TypeScript 타입 + 모델 변환 함수 + undo/redo 스냅샷)
- 결정적 진단 엔진: ALT_MISSING, LABEL_MISSING, SLOT_REQUIRED_EMPTY, HEADING_SKIP, CONTRAST_FAIL(WCAG relative luminance 공식 직접 구현), CONTENT_TOO_LONG
- 검증: 진단 엔진 단위 테스트 (특히 caramel-on-cream이 CONTRAST_FAIL을 내는지)

### Phase 1 — Structure View (P0, 가장 중요)
- role="tree" + roving tabindex 트리 편집기. spec §3 키보드 전체 (화살표 탐색, Space 삽입 메뉴 2단, Enter/Esc, Delete 확인, Shift 선택, Cmd+G 묶기+label 요구, Cmd+↑/↓ heading 레벨+계층 차단, Cmd+Z)
- aria-live 발화 시스템: 발화 문자열은 상수 모듈로 중앙화 (design-system.md 발화 스타일 가이드 준수)
- 요약 발화(heading 목차), 남은 작업 질의(결정적 부분: 빈 슬롯·누락 목록+점프)
- 프로젝트 컨텍스트 폼 (구조화 선택+짧은 서술, 채팅 아님)
- **검증: golden-rules G1 전체.** 실제 스크린리더 없이 개발할 경우 aria 속성·포커스 흐름을 코드 리뷰로 검증하고, 사람이 보이스오버로 확인할 체크포인트 목록을 출력할 것

### Phase 2 — Canvas View (제약형)
- 좌측 트리=레이어 패널 공유, 중앙 캔버스 렌더러 (컴포넌트 variant → 시각 렌더), 우측 속성 패널
- 색 선택 = 토큰 조합만, 선택 즉시 대비 수치+판정 문장 표시
- 진단 배지 (색+모양+텍스트 3중 부호화, design-system.json diagnostics 정의 사용), Problems 패널
- 드래그 재배열은 읽기 순서 유지 제약 내에서만
- 검증: G4 전체, G5-1·2·5

### Phase 3 — AI 통합 (BYOK)
- 설정 패널 API 키 입력(메모리만), 목업 모드 (키 없으면 fixture)
- 호출 1(Structure→Canvas 생성) + 호출 6(요약/역방향 발화 서술) + 호출 3(alt text draft)
- ai-interface.md의 Structured Outputs 스키마 그대로. AI가 준 대비 수치는 코드로 재계산해 덮어쓰기
- 검증: G5-3·4, G1-5

### Phase 4 — 역방향 추론 + 나머지 AI
- 캔버스 범용 요소 생성 → 호출 2 태그 추론, 물음표 배지+팝오버(1위 프리셀렉트), roleStatus 3상태
- 호출 4(색 대안), 호출 5(삽입 메뉴 추천), 호출 7(허전함 판단)
- 검증: G5-3 재확인

### Phase 5 — Dual View + 저시력 + 렌즈
- Dual: 분할, 교차 하이라이트, 트리 선택→캔버스 자동 팬줌, 구조 변화 플래시
- 시뮬레이션 렌즈: 색각 3종(Machado 매트릭스 SVG 필터)+blur+저대비+반전. 캔버스는 렌즈 외 true-color
- 저시력: UI 배율 설정, 다크/고대비 토글, forced-colors·prefers-* 대응, 2색 포커스 링, 400% reflow
- 검증: G2·G3 전체

### Phase 6 — 마감
- axe-core로 툴 자체 스캔(error 0), golden-rules 전 항목 재순회, 시연 시나리오 A/B 리허설, 정적 배포 설정
- 검증: G5-6 + 전체

## 추가 규칙
- ui.accent 색은 아이콘 배지 형태로 사용 금지 (Hint 스카이블루와의 혼동 방지 — 액센트는 테두리/배경 하이라이트로만)
- 매 페이즈 완료 시: 무엇을 구현했는지, golden-rules 검증 결과, 사람이 직접 확인해야 할 항목(특히 실기기 스크린리더)을 구분해 보고
- 문서와 충돌하는 판단이 필요하면 임의 결정하지 말고 질문할 것
