// WCAG 2.x 대비 계산 — 결정적 판정의 정본 (design-system.md 수치는 근사치)

/** #RRGGBB → [r,g,b] 0~255 */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/** WCAG relative luminance */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 대비 비율 (1~21) */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export interface ContrastVerdict {
  ratio: number;          // 소수 둘째 자리 반올림
  aaNormal: boolean;      // ≥ 4.5
  aaLarge: boolean;       // ≥ 3.0
  aaaNormal: boolean;     // ≥ 7.0
}

export function judgeContrast(fgHex: string, bgHex: string): ContrastVerdict {
  const raw = contrastRatio(fgHex, bgHex);
  const ratio = Math.round(raw * 100) / 100;
  return {
    ratio,
    aaNormal: raw >= 4.5,
    aaLarge: raw >= 3.0,
    aaaNormal: raw >= 7.0,
  };
}

/** 행동 문장형 판정 (spec §2-4, §4-5) */
export function contrastSentence(v: ContrastVerdict): string {
  const r = v.ratio.toFixed(1);
  if (v.aaNormal) return `대비 ${r}:1 — AA 통과`;
  if (v.aaLarge) return `대비 ${r}:1 — AA 일반(4.5:1) 미달, 대형 텍스트만 가능. 교체 권장`;
  return `대비 ${r}:1 — AA 기준(4.5:1) 미달. 교체 권장`;
}
