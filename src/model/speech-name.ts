// 노드 accessible name — speech-spec §3 템플릿. 정체성만, ≤6어절.
// 상태(진단 수, 빈 슬롯)는 describedby 담당 — 여기 넣지 않음.
import type { SemanticNode, Page } from "../types/model";
import { getComponent, getSlotDef, designSystem } from "../ds/designSystem";

const GROUP_AS_KO: Record<string, string> = {
  section: "섹션",
  nav: "내비게이션",
  aside: "보조 영역",
  div: "그룹",
};

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

/** 컴포넌트 대표 콘텐츠: label > 첫 heading 슬롯 내용 */
function representativeContent(node: SemanticNode, page?: Page): string | undefined {
  if (node.label?.trim()) return node.label.trim();
  if (!page) return undefined;
  for (const cid of node.childIds) {
    const c = page.nodes[cid];
    if (c?.role === "heading" && c.content?.trim()) return c.content.trim();
  }
  return undefined;
}

/** speech-spec §3 이름 템플릿 */
export function spokenNameOf(node: SemanticNode, page?: Page): string {
  if (node.kind === "component" && node.componentId) {
    const def = getComponent(node.componentId);
    const base = def?.spokenName ?? node.componentId;
    const rep = representativeContent(node, page);
    return rep ? `${base}: ${truncate(rep, 30)}` : base;
  }
  // 빈 콘텐츠는 이름에 넣지 않음 — describedby 담당 (speech-spec 리팩터링 ④)
  switch (node.role) {
    case "heading":
      return node.content?.trim() ? `h${node.headingLevel ?? "?"}: ${node.content.trim()}` : `h${node.headingLevel ?? "?"}`;
    case "paragraph":
      return node.content?.trim() ? `문단: ${truncate(node.content.trim(), 60)}` : "문단";
    case "image":
      return node.alt?.trim() ? `이미지: ${truncate(node.alt.trim(), 40)}` : "이미지";
    case "button":
      return node.content?.trim() ? `버튼: ${node.content.trim()}` : "버튼";
    case "link":
      return node.content?.trim() ? `링크: ${node.content.trim()}` : "링크";
    case "list":
      return "목록";
    case "listitem": {
      // 카드 등 repeat 항목: 첫 텍스트 자식으로 이름
      if (page) {
        for (const cid of node.childIds) {
          const c = page.nodes[cid];
          if (c?.content?.trim()) return `항목: ${truncate(c.content.trim(), 12)}`;
        }
      }
      return "항목";
    }
    case "group": {
      const asName = GROUP_AS_KO[node.groupAs ?? "div"] ?? "그룹";
      return node.label?.trim() ? `${asName} '${node.label.trim()}'` : asName;
    }
    default: {
      const gen = designSystem.genericElements.find((g) => g.kind === node.role);
      return gen?.spokenName ?? node.role;
    }
  }
}

/** 빈 슬롯이면 "빈 슬롯: {슬롯 발화명}" — 트리 표시·이름 공용 */
export function slotAwareName(node: SemanticNode, page: Page): string {
  if (node.slotId && node.parentId) {
    const parent = page.nodes[node.parentId];
    const grand = parent?.parentId ? page.nodes[parent.parentId] : null;
    const compId =
      parent?.kind === "component" ? parent.componentId : grand?.kind === "component" ? grand.componentId : undefined;
    if (compId) {
      const slot = getSlotDef(compId, node.slotId);
      if (slot) {
        const isEmpty =
          node.role === "image" ? !node.alt?.trim() && node.altStatus !== "ai-draft" : !node.content?.trim();
        if (isEmpty && node.childIds.length === 0) return `빈 슬롯: ${slot.spokenName}`;
      }
    }
  }
  return spokenNameOf(node, page);
}

/** 빈 콘텐츠 안내 문구 — 무엇을 적어야 하는지 (편집 placeholder + 트리 빈칸 표시 공용) */
export function placeholderFor(node: SemanticNode, field: "content" | "alt" | "label" = "content"): string {
  if (field === "alt") return "이미지를 설명하는 대체 텍스트 (예: 유리잔에 담긴 아이스 아메리카노)";
  if (field === "label") return "이 영역의 이름 (예: 오늘의 메뉴)";
  switch (node.role) {
    case "heading": return "제목 텍스트";
    case "paragraph": return "문단 내용";
    case "button": return "버튼에 표시될 행동 문구 (예: 메뉴 보기)";
    case "link": return "링크 텍스트 (예: 인스타그램)";
    case "list": return "목록 — 안에 항목을 넣으세요";
    case "group": return "그룹 — 안에 요소를 넣으세요";
    default: return "내용";
  }
}

/** 노드의 실제 HTML 태그 — 트리에 구조=HTML임을 시각화 (발화엔 미포함) */
export function htmlTagOf(node: SemanticNode): string {
  if (node.kind === "component" && node.componentId) {
    return getComponent(node.componentId)?.htmlRole ?? "div";
  }
  switch (node.role) {
    case "heading": return `h${node.headingLevel ?? 2}`;
    case "paragraph": return "p";
    case "image": return "img";
    case "button": return "button";
    case "link": return "a";
    case "list": return "ul";
    case "listitem": return "li";
    case "group": return node.groupAs ?? "div";
    default: return "span";
  }
}

/** 트리 행 표시용 분해: 접두(role) + 콘텐츠 미리보기 — 타이포그래피 구분용 */
export function rowParts(node: SemanticNode, page: Page): { prefix: string; text: string } {
  const full = slotAwareName(node, page);
  const i = full.indexOf(": ");
  if (i >= 0) return { prefix: full.slice(0, i), text: full.slice(i + 2) };
  return { prefix: full, text: "" };
}
