// 시뮬레이션 렌즈 SVG 필터 — Machado et al. (2009) 색각 시뮬레이션 매트릭스 (severity 1.0)
export function LensDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <filter id="lens-protanopia">
          <feColorMatrix
            type="matrix"
            values="0.152286 1.052583 -0.204868 0 0
                    0.114503 0.786281 0.099216 0 0
                    -0.003882 -0.048116 1.051998 0 0
                    0 0 0 1 0"
          />
        </filter>
        <filter id="lens-deuteranopia">
          <feColorMatrix
            type="matrix"
            values="0.367322 0.860646 -0.227968 0 0
                    0.280085 0.672501 0.047413 0 0
                    -0.011820 0.042940 0.968881 0 0
                    0 0 0 1 0"
          />
        </filter>
        <filter id="lens-tritanopia">
          <feColorMatrix
            type="matrix"
            values="1.255528 -0.076749 -0.178779 0 0
                    -0.078411 0.930809 0.147602 0 0
                    0.004733 0.691367 0.303900 0 0
                    0 0 0 1 0"
          />
        </filter>
      </defs>
    </svg>
  );
}

/** 렌즈 → CSS filter 값 */
export function lensFilter(lens: string): string | undefined {
  switch (lens) {
    case "protanopia": return "url(#lens-protanopia)";
    case "deuteranopia": return "url(#lens-deuteranopia)";
    case "tritanopia": return "url(#lens-tritanopia)";
    case "blur": return "blur(3px)";
    case "lowcontrast": return "contrast(0.5) brightness(1.1)";
    case "invert": return "invert(1)";
    default: return undefined;
  }
}
