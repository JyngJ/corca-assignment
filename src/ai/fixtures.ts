// 목업 fixture — 키 없는 심사자 대비 (ai-interface.md)
import type { InsertChoice } from "../components/InsertMenu";
import type { Page, NodeId } from "../types/model";

/** 호출 5 fixture: 위치별 추천 (규칙 기반) */
export function fixtureInsertRecommendations(page: Page, parentId: NodeId | null): InsertChoice[] {
  const parent = parentId ? page.nodes[parentId] : null;
  if (parent?.role === "group" && parent.groupAs === "nav") {
    return [
      { type: "generic", id: "list", spokenName: "목록" },
      { type: "generic", id: "link", spokenName: "링크" },
    ];
  }
  const hasHero = Object.values(page.nodes).some((n) => n.componentId === "hero-banner");
  const hasMenu = Object.values(page.nodes).some((n) => n.componentId === "menu-card-list");
  const hasCta = Object.values(page.nodes).some((n) => n.componentId === "cta-banner");
  const hasFooter = Object.values(page.nodes).some((n) => n.componentId === "footer");
  if (!hasHero) return [{ type: "component", id: "hero-banner", spokenName: "히어로 배너" }];
  if (!hasMenu) return [{ type: "component", id: "menu-card-list", spokenName: "메뉴 카드 목록" }];
  if (!hasCta)
    return [
      { type: "component", id: "cta-banner", spokenName: "방문 유도 배너" },
      { type: "component", id: "info-section", spokenName: "매장 안내" },
    ];
  if (!hasFooter) return [{ type: "component", id: "footer", spokenName: "푸터" }];
  return [];
}

/** 호출 1 fixture: 표준 카페 트리용 고정 LayoutDecision */
export const fixtureLayoutVariants: Record<string, { variant: string; colorPair: { fg: string; bg: string } }> = {
  "hero-banner": { variant: "image-bg", colorPair: { fg: "white", bg: "espresso" } },
  "menu-card-list": { variant: "grid-3", colorPair: { fg: "espresso", bg: "cream" } },
  "info-section": { variant: "map-right", colorPair: { fg: "espresso", bg: "cream" } },
  "cta-banner": { variant: "full-width", colorPair: { fg: "white", bg: "leaf" } },
  "footer": { variant: "single-row", colorPair: { fg: "white", bg: "espresso" } },
};

/** 호출 3 fixture: 시연용 alt */
export const fixtureAlts: Record<string, string> = {
  default: "김이 올라오는 라떼 한 잔, 나무 테이블 위",
  americano: "유리잔에 담긴 아이스 아메리카노",
  croissant: "결이 살아 있는 버터 크루아상",
};

/** 호출 4 fixture */
export const fixtureContrastExplanation = {
  explanation:
    "caramel(#C68B4E)은 cream(#FAF3E7) 배경과 명도 차이가 작아 저시력·야외 환경에서 읽기 어렵습니다. 같은 배경에서는 espresso가 브랜드 온기를 유지하면서 대비를 통과합니다.",
  suggestions: [
    { fg: "espresso", bg: "cream" },
    { fg: "espresso", bg: "white" },
  ],
};

/** 호출 2 fixture: 큰 텍스트 → h2 후보 */
export const fixtureRoleCandidates = [
  { role: "heading", level: 2, confidence: 0.72 },
  { role: "paragraph", confidence: 0.2 },
  { role: "button", confidence: 0.08 },
];

/** 호출 6 fixture */
export const fixtureSummary =
  "생성 완료. 히어로가 상단 전폭 이미지 배경, 메뉴 카드 3열, 매장 안내는 지도 오른쪽 배치.";

/** 호출 7 fixture */
export const fixtureGaps = [
  {
    afterNodeId: "",
    suggestion: "메뉴 다음에 방문 유도 배너 추가",
    reason: "홍보 페이지인데 행동 유도가 없습니다",
  },
];
