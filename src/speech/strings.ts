// 발화 문자열 정본 — docs/speech-spec.md 기준 (design-tool-spec §3-4보다 우선)
// 채널 ①(스크린리더 자체 읽기)은 ARIA 속성이 담당 — 여기엔 없음.
// 여기는 채널 ②(aria-live) 템플릿만: 포커스로 전달 안 되는 변화의 결과.
// 어순: 결과 동사 먼저. 숫자·위치 뒤에. ≤15어절.

export const speech = {
  // ── 편집 결과 ──
  inserted: (name: string, followup?: string) =>
    `넣었습니다. ${name}.${followup ? ` ${followup}` : ""}`,
  deleted: (name: string) => `삭제했습니다. ${name}`,
  deleteConfirm: (name: string, childCount: number) =>
    `${name}에 하위 ${childCount}개. 삭제하려면 다시 누르세요`,
  grouped: (n: number, as: string, label?: string) =>
    `묶었습니다. ${n}개를 ${as}${label ? ` '${label}'` : ""}로`,
  labelRequired: (as: string) => `할 수 없습니다. ${as}는 label이 필요합니다`,
  headingLevelChanged: (from: number, to: number) => `변경했습니다. h${from}에서 h${to}로`,
  blocked: (reason: string) => `할 수 없습니다. ${reason}`, // 유일한 assertive
  undone: (what: string) => `취소했습니다. ${what}`,
  redone: (what: string) => `다시 실행했습니다. ${what}`,
  saved: (name: string) => `저장했습니다. ${name}`,
  reordered: (index: number, total: number) => `이동했습니다. ${index}번째, ${total}개 중`,
  applied: (what: string) => `적용했습니다. ${what}`,

  // ── AI ──
  aiDraft: (content: string) => `제안: ${content}. 확인은 Enter, 건너뛰기는 Esc`,
  aiUnavailable: () => `AI 기능 일시 불가`,
  aiGenerating: () => `생성 중입니다`,
  aiGenerated: (summary: string) => `생성 완료. ${summary}`,
  roleConfirmed: (role: string) => `확정했습니다. ${role}`,

  // ── 요약/남은 작업/Problems 낭독 — 항목당 별도 발화 단위 ──
  headingOutline: (items: string[]) =>
    items.length === 0 ? "제목 없음" : `제목 ${items.length}개. ${items.join(". ")}`,
  remainingIntro: (n: number) => (n === 0 ? "남은 필수 작업 없음" : `남은 작업 ${n}개`),
  listItem: (i: number, desc: string) => `${ordinal(i)}, ${desc}`,
  suggestions: (n: number, first: string, reason: string) =>
    `제안 ${n}개. 첫째, ${first} — ${reason}`,
  jumped: (name: string) => `이동했습니다. ${name}`,
} as const;

function ordinal(i: number): string {
  const words = ["첫째", "둘째", "셋째", "넷째", "다섯째"];
  return words[i - 1] ?? `${i}번째`;
}

/** ? 키 도움말 — 현재 컨텍스트에서 가능한 단축키 낭독 */
export const shortcutHelp = {
  tree: "트리 단축키. 화살표 탐색. Space 또는 Cmd+Enter 삽입. Enter 편집. Alt+Enter 역할 확정. Delete 삭제. Alt+위아래 순서 이동. Cmd+위아래 제목 레벨. Shift+위아래 다중 선택. Cmd+G 묶기. Cmd+Z 취소. Alt+S 요약. Alt+R 남은 작업. Alt+J 문제로 이동",
  insertMenu: "삽입 메뉴. 타이핑 필터. 위아래 화살표 이동. Enter 확정. Esc 닫기",
  edit: "편집 중. Enter 저장. Esc 취소. 제목이면 Cmd+위아래 레벨 변경. 문단 줄바꿈 Shift+Enter",
  canvas: "캔버스. 클릭 선택. 라이브러리에서 드래그해 삽입. 섹션 드래그로 순서 변경. Tab으로 요소 이동, Enter 선택. Cmd+Z 취소",
  global: "전역. Tab으로 영역 이동, 라이브러리·트리·속성·문제 패널 순. Cmd+Z 취소, Cmd+Shift+Z 다시 실행. 어디서든 물음표로 이 도움말",
} as const;

/** 진단 메시지 (Problems 패널 표시·낭독용): "{심각도}: {문제}. {위치}. {권장 조치}." */
export const diagMessages = {
  ALT_MISSING: (loc: string) =>
    `오류: 대체 텍스트 없음. ${loc}. alt를 입력하거나 AI 제안을 확인하세요.`,
  LABEL_MISSING: (loc: string, as: string) =>
    `오류: ${as} label 없음. ${loc}. 접근 가능한 이름을 입력하세요.`,
  SLOT_REQUIRED_EMPTY: (slotName: string, loc: string) =>
    `오류: 필수 슬롯 '${slotName}' 비어 있음. ${loc}. 채우세요.`,
  HEADING_SKIP: (from: number, to: number, loc: string) =>
    `오류: 제목 계층 건너뜀, h${from} 다음 h${to}. ${loc}. h${from + 1} 이하로 조정하세요.`,
  CONTRAST_FAIL: (ratio: number, loc: string) =>
    `경고: 대비 ${ratio.toFixed(1)}:1, AA 기준(4.5:1) 미달. ${loc}. 통과 조합으로 교체 권장.`,
  CONTENT_TOO_LONG: (chars: number, loc: string) =>
    `경고: 콘텐츠 과도하게 김, ${chars}자. ${loc}. 나누거나 줄이세요.`,
  ROLE_AMBIGUOUS: (loc: string) =>
    `제안: 역할 미확정. ${loc}. Alt+Enter 또는 속성 패널에서 추천 역할을 확정하세요.`,
  SECTION_SPARSE: (suggestion: string, loc: string) => `제안: ${suggestion}. ${loc}.`,
} as const;

/** describedby 조각 (채널 ① 보조 — ≤12어절, 개수만) */
export const describe = {
  emptySlots: (n: number) => `슬롯 ${n}개 비어 있음`,
  altMissing: () => `대체 텍스트 없음`,
  labelMissing: () => `레이블 없음`,
  required: () => `필수`,
  diagCounts: (error: number, warning: number, hint: number) => {
    const parts: string[] = [];
    if (error) parts.push(`오류 ${error}개`);
    if (warning) parts.push(`경고 ${warning}개`);
    if (hint) parts.push(`제안 ${hint}개`);
    return parts.join(", ");
  },
  comments: (n: number) => `코멘트 ${n}개`,
  aiDraftPending: () => `AI 제안 확인 대기`,
} as const;
