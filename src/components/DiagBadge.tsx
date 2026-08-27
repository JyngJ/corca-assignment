// 진단 배지 — 색+모양+텍스트 3중 부호화 (WCAG 1.4.1, design-system.json diagnostics)
// 아이콘은 전경 도형(stroke/fill)으로 — forced-colors에서 배경 제거돼도 생존
import type { DiagSeverity } from "../types/model";
import { designSystem } from "../ds/designSystem";

const SHAPES: Record<DiagSeverity, (color: string) => React.ReactNode> = {
  error: (c) => (
    // 팔각형 + X
    <svg width="14" height="14" viewBox="0 0 16 16" role="presentation">
      <polygon
        points="5,1 11,1 15,5 15,11 11,15 5,15 1,11 1,5"
        fill={c} stroke="currentColor" strokeWidth="0.5"
      />
      <path d="M5.5 5.5 L10.5 10.5 M10.5 5.5 L5.5 10.5" stroke="#fff" strokeWidth="1.8" />
    </svg>
  ),
  warning: (c) => (
    // 삼각형 + ! (텍스트는 어두운 색 위에 — 노랑 배경엔 어두운 느낌표)
    <svg width="14" height="14" viewBox="0 0 16 16" role="presentation">
      <polygon points="8,1.5 15,14.5 1,14.5" fill={c} stroke="currentColor" strokeWidth="0.5" />
      <path d="M8 6 L8 10" stroke="#1c1917" strokeWidth="1.8" />
      <circle cx="8" cy="12.4" r="1" fill="#1c1917" />
    </svg>
  ),
  hint: (c) => (
    // 원 + 전구(단순화: i 형태 대신 전구 스템)
    <svg width="14" height="14" viewBox="0 0 16 16" role="presentation">
      <circle cx="8" cy="8" r="6.5" fill={c} stroke="currentColor" strokeWidth="0.5" />
      <path d="M8 4.5 a2.4 2.4 0 0 1 1.2 4.5 v1 h-2.4 v-1 A2.4 2.4 0 0 1 8 4.5z" fill="#1c1917" />
      <path d="M7 11.2 h2" stroke="#1c1917" strokeWidth="1" />
    </svg>
  ),
};

export function DiagBadge({
  severity,
  count,
  detail,
  compact = false,
}: {
  severity: DiagSeverity;
  count?: number;
  detail?: string; // 호버/포커스 텍스트
  compact?: boolean; // 아이콘(+개수)만 — 텍스트는 title·describedby·Problems가 담당
}) {
  const def = designSystem.uiPalette.diagnostics[severity];
  const text = detail ?? def.label;
  return (
    <span className="badge" title={`${def.label}: ${text}${count != null && count > 1 ? ` ${count}개` : ""}`}>
      {SHAPES[severity](def.color)}
      <span>
        {compact ? "" : def.label}
        {count != null && (count > 1 || compact) ? `${compact ? "" : " "}${count}` : ""}
      </span>
    </span>
  );
}

/** 물음표 배지 (ROLE_AMBIGUOUS) — hint 계열 */
export function QuestionBadge() {
  const def = designSystem.uiPalette.diagnostics.hint;
  return (
    <span className="badge" title="제안: 역할 미확정">
      <svg width="14" height="14" viewBox="0 0 16 16" role="presentation">
        <circle cx="8" cy="8" r="6.5" fill={def.color} stroke="currentColor" strokeWidth="0.5" />
        <text x="8" y="11.5" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#1c1917">?</text>
      </svg>
      <span>역할?</span>
    </span>
  );
}
