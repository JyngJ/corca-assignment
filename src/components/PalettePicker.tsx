// 색 조합 팔레트 — 토큰 페어 스와치 그리드. 토큰명+hex+대비 항상 병기 (G4-3)
import { tokenHex } from "../ds/designSystem";
import { judgeContrast } from "../diagnostics/contrast";
import { DiagBadge } from "./DiagBadge";
import type { BrandToken } from "../types/model";

export interface PairOption {
  fg: BrandToken;
  bg: BrandToken;
  unofficial?: boolean; // allowedColorPairs 밖 (비차단 원칙으로 선택은 허용)
}

export function PalettePicker({
  pairs,
  value,
  onPick,
}: {
  pairs: PairOption[];
  value: { fg: BrandToken; bg: BrandToken } | null;
  onPick: (p: PairOption | null) => void;
}) {
  return (
    <div className="palette-grid" role="radiogroup" aria-label="색 조합 (전경/배경)">
      <button
        className="palette-cell"
        role="radio"
        aria-checked={value === null}
        data-checked={value === null}
        onClick={() => onPick(null)}
      >
        <span className="palette-preview palette-none" aria-hidden="true">—</span>
        <span className="palette-meta">지정 안 함</span>
      </button>
      {pairs.map((p) => {
        const v = judgeContrast(tokenHex(p.fg), tokenHex(p.bg));
        const checked = value?.fg === p.fg && value?.bg === p.bg;
        return (
          <button
            key={`${p.fg}/${p.bg}`}
            className="palette-cell"
            role="radio"
            aria-checked={checked}
            data-checked={checked}
            onClick={() => onPick(p)}
            aria-label={`${p.fg} 위 ${p.bg}. ${tokenHex(p.fg)} 위 ${tokenHex(p.bg)}. 대비 ${v.ratio.toFixed(1)} 대 1, ${v.aaNormal ? "AA 통과" : "AA 미달"}`}
          >
            <span
              className="palette-preview"
              aria-hidden="true"
              style={{ background: tokenHex(p.bg), color: tokenHex(p.fg) }}
            >
              가
            </span>
            <span className="palette-meta">
              {p.fg}/{p.bg}
              <br />
              <span className="palette-hex">{tokenHex(p.fg)} · {tokenHex(p.bg)}</span>
              <br />
              {v.ratio.toFixed(1)}:1{" "}
              {v.aaNormal ? "AA 통과" : <DiagBadge severity="warning" detail="AA 미달" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
