# AI 인터페이스 명세 (OpenAI API, BYOK)

> 원칙: 판정은 결정적 알고리즘, AI는 생성·설명·추천만. 모든 호출은 Structured Outputs(`response_format: { type: "json_schema", strict: true }`)로 출력 스키마 강제. 채팅 UI 없음 — 호출은 전부 UI 이벤트에서 트리거.

## 공통

- 엔드포인트: `POST https://api.openai.com/v1/chat/completions` (브라우저 직접 fetch — CORS 허용됨, 서버 불필요)
- 키 관리: 설정 패널에서 입력, **메모리에만 보관** (localStorage/프로젝트 JSON 저장 금지). 새로고침 시 재입력.
- 목업 모드: 키 미입력 시 각 호출에 대응하는 fixture JSON 반환 (시연 안전장치). 결정적 기능은 키와 무관하게 전부 동작.
- 모델: 기본 `gpt-4o-mini`, vision 필요 시 `gpt-4o`. (구현 시점의 최신 모델명 확인 후 치환)
- 공통 system prompt 앞부분: 프로젝트 컨텍스트(purpose/target/tone/description) + 디자인 시스템 요약 주입.
- 실패 처리: 스키마 불일치·네트워크 오류 시 1회 재시도 → 실패 시 해당 기능만 조용히 비활성 + Problems 패널에 "AI 기능 일시 불가" hint. 절대 편집 흐름을 막지 않음.

---

## 호출 1 — Structure→Canvas 레이아웃 생성

- 트리거: "시각 디자인 생성" 버튼 (Structure View 툴바)
- 입력: 페이지 노드 트리(콘텐츠 포함) + 각 컴포넌트의 variants·allowedColorPairs
- 출력 스키마: `{ decisions: LayoutDecision[] }`
  - `variant`: 해당 컴포넌트 variants의 **enum으로 제한** (스키마 수준 강제 → DS 밖으로 못 나감)
  - `colorPair`: allowedColorPairs의 enum
- system prompt 요지: "당신은 레이아웃 선택기다. 페이지 목적과 콘텐츠 양에 맞게 각 컴포넌트의 variant와 색 조합을 고른다. 인접 섹션의 배경색이 교대로 리듬을 갖게 하라."
- 후처리: 결과를 모델에 적용 → 결정적 진단 재계산 → **역방향 발화 서술 생성은 호출 6 재사용**

## 호출 2 — Canvas→Structure 태그 추론

- 트리거: 캔버스에서 범용 요소 생성/변경 즉시 (디바운스 500ms)
- 입력: 대상 노드의 텍스트·크기·위치 + 형제/부모 요약
- 출력 스키마: `{ candidates: [{ role, headingLevel?, confidence }] }` (최대 3개, confidence 0~1)
- 적용: 1위 후보를 `roleCandidates`에 저장, `roleStatus: "ambiguous"` + 물음표 배지. 팝오버에서 1위 프리셀렉트, 사용자 Enter로 confirmed.
- confidence ≥ 0.9이고 후보 간 격차 클 때만 `inferred`로 자동 수용 (배지 생략, Problems엔 기록)

## 호출 3 — alt text 생성

- 트리거: 이미지 슬롯에 이미지 배치 시 / "alt 제안" 버튼
- 입력: 이미지(base64, gpt-4o vision) + 노드 위치 컨텍스트("메뉴 카드 '아메리카노'의 사진") + 프로젝트 컨텍스트
- 출력 스키마: `{ alt: string, isDecorative: boolean, rationale: string }`
- 적용: `altStatus: "ai-draft"` — 사용자 확인 전까지 confirmed 아님. 발화: "제안: {alt}. 확인하려면 Enter."

## 호출 4 — 이슈 설명·색 제안

- 트리거: CONTRAST_FAIL 진단의 "자세히/대안" 액션
- 입력: 실패 조합+수치, 해당 노드 맥락, brandTokens 전체와 각 조합의 사전 계산 대비
- 출력 스키마: `{ explanation: string, suggestions: [{ fg, bg, ratio }] }` — fg/bg는 토큰 enum, **ratio는 코드가 재계산해 덮어씀** (AI 수치 신뢰 금지)
- 참고: 대비 판정 자체는 항상 결정적 (relative luminance, WCAG 2.x 공식. 여유 되면 APCA 병기)

## 호출 5 — 다음 컴포넌트 추천

- 트리거: Space 삽입 메뉴 열릴 때
- 입력: 현재 위치(부모 role, 형제 목록) + 페이지 설명
- 출력 스키마: `{ recommended: string[] }` — componentId/genericKind enum, 최대 3개
- 적용: 메뉴 상단 "추천" 그룹으로 표시. 실패 시 추천 그룹 없이 기본 목록만 (기능 저하 없음).

## 호출 6 — 섹션/페이지 요약 발화

- 트리거: 요약 단축키 (AI 요약 모드) / 호출 1 완료 후 역방향 서술
- 입력: 대상 서브트리(레이아웃 결정 포함 여부로 두 용도 겸용)
- 출력 스키마: `{ summary: string }` — 발화 스타일 가이드 준수 지시 (2문장 이내, 결과 먼저)
- 역방향 서술 예시 출력: "생성 완료. 히어로가 상단 전폭 이미지 배경, 메뉴 카드 3열, 매장 안내는 지도 오른쪽 배치."

## 호출 7 — 남은 작업 "허전함" 판단

- 트리거: 남은 작업 질의 단축키 (결정적 목록 발화 후 이어서)
- 입력: 페이지 트리 요약 + 페이지 설명/목적
- 출력 스키마: `{ gaps: [{ afterNodeId, suggestion, reason }] }` (최대 3개)
- 적용: SECTION_SPARSE hint 진단으로 병합. 발화: "제안 {n}개. 첫째, {suggestion} — {reason}."

---

## 시연 목업 fixture 목록 (키 없는 심사자 대비)

| 호출 | fixture |
|---|---|
| 1 | 카페 페이지 표준 트리에 대한 고정 LayoutDecision 세트 |
| 2 | "큰 텍스트" → h2 후보 세트 |
| 3 | 시연용 메뉴 사진 3장에 대한 고정 alt |
| 4 | caramel-on-cream 실패에 대한 설명+espresso 대안 |
| 5 | 위치별 추천 테이블 (nav→링크목록 등, 규칙 기반) |
| 6 | 표준 트리 요약문 |
| 7 | "CTA 없음" gap 1개 |
