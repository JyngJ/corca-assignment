// 모델 순수 변환 함수 — 모든 편집은 여기 통과 (undo는 스냅샷 단위)
import type { Page, SemanticNode, NodeId, ElementRole, GroupAs } from "../types/model";
import { getComponent, type SlotDef } from "../ds/designSystem";

let idSeq = 0;
export function newId(prefix = "n"): NodeId {
  return `${prefix}-${Date.now().toString(36)}-${(++idSeq).toString(36)}`;
}

export function clonePage(page: Page): Page {
  return structuredClone(page);
}

function kindToRole(kind: string): ElementRole {
  const map: Record<string, ElementRole> = {
    heading: "heading", paragraph: "paragraph", image: "image",
    button: "button", link: "link", list: "list", group: "group",
    text: "text", url: "url",
  };
  return map[kind] ?? "paragraph";
}

function makeSlotNode(slot: SlotDef, parentId: NodeId): SemanticNode {
  return {
    id: newId("s"),
    parentId,
    childIds: [],
    kind: "element",
    slotId: slot.id,
    role: kindToRole(slot.kind),
    roleStatus: "confirmed",
    headingLevel: slot.kind === "heading" ? (slot.level as 1 | 2 | 3) : undefined,
    altStatus: slot.kind === "image" ? "missing" : undefined,
    comments: [],
  };
}

/** DS 컴포넌트 인스턴스 생성 — 슬롯 골격 포함. 반환: [노드들, 루트 id, 채울 슬롯 수] */
export function createComponentInstance(componentId: string): {
  nodes: SemanticNode[];
  rootId: NodeId;
  slotCount: number;
} {
  const def = getComponent(componentId);
  if (!def) throw new Error(`unknown component: ${componentId}`);
  const rootId = newId("c");
  const root: SemanticNode = {
    id: rootId,
    parentId: null,
    childIds: [],
    kind: "component",
    componentId,
    variant: def.variants[0],
    role: "group",
    roleStatus: "confirmed",
    comments: [],
  };
  const nodes: SemanticNode[] = [root];
  let slotCount = 0;
  for (const slot of def.slots) {
    if (slot.kind === "repeat") {
      const min = slot.min ?? 0;
      for (let i = 0; i < Math.max(min, 0); i++) {
        const item: SemanticNode = {
          id: newId("ri"),
          parentId: rootId,
          childIds: [],
          kind: "element",
          slotId: slot.id,
          role: "listitem",
          roleStatus: "confirmed",
          comments: [],
        };
        nodes.push(item);
        root.childIds.push(item.id);
        for (const is of slot.itemSlots ?? []) {
          const sub = makeSlotNode(is, item.id);
          nodes.push(sub);
          item.childIds.push(sub.id);
          if (is.required) slotCount++;
        }
      }
    } else {
      const child = makeSlotNode(slot, rootId);
      nodes.push(child);
      root.childIds.push(child.id);
      if (slot.required) slotCount++;
    }
  }
  return { nodes, rootId, slotCount };
}

/** 범용 요소 생성 */
export function createGenericElement(kind: string, opts?: { level?: number; as?: GroupAs }): SemanticNode {
  return {
    id: newId("e"),
    parentId: null,
    childIds: [],
    kind: "element",
    role: kindToRole(kind),
    roleStatus: "confirmed",
    headingLevel: kind === "heading" ? ((opts?.level ?? 2) as 2) : undefined,
    groupAs: kind === "group" ? (opts?.as ?? "div") : undefined,
    altStatus: kind === "image" ? "missing" : undefined,
    comments: [],
  };
}

/** 삽입: afterId 뒤(형제) 또는 parentId 끝. 새 page 반환 */
export function insertNodes(
  page: Page,
  nodes: SemanticNode[],
  rootId: NodeId,
  target: { parentId: NodeId | null; afterId?: NodeId }
): Page {
  const p = clonePage(page);
  for (const n of nodes) p.nodes[n.id] = structuredClone(n);
  const root = p.nodes[rootId];
  root.parentId = target.parentId;
  const list = target.parentId ? p.nodes[target.parentId].childIds : p.rootIds;
  if (target.afterId) {
    const i = list.indexOf(target.afterId);
    list.splice(i + 1, 0, rootId);
  } else {
    list.push(rootId);
  }
  return p;
}

/** 삭제 (서브트리) */
export function deleteNode(page: Page, id: NodeId): Page {
  const p = clonePage(page);
  const node = p.nodes[id];
  if (!node) return p;
  const removeRec = (nid: NodeId) => {
    const n = p.nodes[nid];
    if (!n) return;
    n.childIds.forEach(removeRec);
    delete p.nodes[nid];
  };
  const list = node.parentId ? p.nodes[node.parentId].childIds : p.rootIds;
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  removeRec(id);
  return p;
}

/** 형제 내 이동 (읽기 순서 변경 — 명시 조작만 허용) */
export function moveNode(page: Page, id: NodeId, delta: -1 | 1): Page {
  const p = clonePage(page);
  const node = p.nodes[id];
  const list = node.parentId ? p.nodes[node.parentId].childIds : p.rootIds;
  const i = list.indexOf(id);
  const j = i + delta;
  if (j < 0 || j >= list.length) return page; // 변화 없음 → 원본 반환
  [list[i], list[j]] = [list[j], list[i]];
  return p;
}

/** 묶기: 연속 형제들을 group으로 */
export function groupNodes(page: Page, ids: NodeId[], as: GroupAs, label?: string): { page: Page; groupId: NodeId } {
  const p = clonePage(page);
  const first = p.nodes[ids[0]];
  const parentId = first.parentId;
  const list = parentId ? p.nodes[parentId].childIds : p.rootIds;
  const groupId = newId("g");
  const group: SemanticNode = {
    id: groupId,
    parentId,
    childIds: [...ids],
    kind: "element",
    role: "group",
    groupAs: as,
    label,
    roleStatus: "confirmed",
    comments: [],
  };
  p.nodes[groupId] = group;
  const firstIdx = list.indexOf(ids[0]);
  // 기존 위치에서 제거
  for (const id of ids) {
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1);
    p.nodes[id].parentId = groupId;
  }
  list.splice(Math.min(firstIdx, list.length), 0, groupId);
  return { page: p, groupId };
}

/** 노드 속성 패치 */
export function patchNode(page: Page, id: NodeId, patch: Partial<SemanticNode>): Page {
  const p = clonePage(page);
  Object.assign(p.nodes[id], patch);
  return p;
}

// ── heading 계층 검증 (유일한 하드 블록) ──

/** 읽기 순서상 해당 노드 직전 heading 레벨 */
function prevHeadingLevel(page: Page, targetId: NodeId): number {
  let prev = 0;
  let found = false;
  const visit = (id: NodeId) => {
    if (found) return;
    if (id === targetId) { found = true; return; }
    const n = page.nodes[id];
    if (!n) return;
    if (n.role === "heading" && n.headingLevel) prev = n.headingLevel;
    n.childIds.forEach(visit);
  };
  page.rootIds.forEach(visit);
  return prev;
}

/** heading 레벨 변경 시도. 위반 시 reason 반환(커밋 안 함) */
export function tryChangeHeadingLevel(
  page: Page,
  id: NodeId,
  delta: -1 | 1
): { ok: true; page: Page; newLevel: number } | { ok: false; reason: string } {
  const node = page.nodes[id];
  if (node.role !== "heading" || !node.headingLevel)
    return { ok: false, reason: "제목이 아닙니다." };
  const newLevel = node.headingLevel + delta;
  if (newLevel < 1 || newLevel > 6)
    return { ok: false, reason: `h${node.headingLevel}이 한계입니다.` };
  const prev = prevHeadingLevel(page, id);
  if (prev > 0 && newLevel > prev + 1)
    return { ok: false, reason: `직전 제목이 h${prev}라서 h${newLevel}은 계층 건너뜀입니다.` };
  // 다음 heading과의 관계: 강등으로 뒤 heading이 skip되는 경우도 차단
  const nextSkip = wouldCauseNextSkip(page, id, newLevel);
  if (nextSkip) return { ok: false, reason: nextSkip };
  const p = patchNode(page, id, { headingLevel: newLevel as 1 | 2 | 3 | 4 | 5 | 6 });
  return { ok: true, page: p, newLevel };
}

function wouldCauseNextSkip(page: Page, targetId: NodeId, newLevel: number): string | null {
  // 읽기 순서에서 target 다음 첫 heading 검사
  const order: NodeId[] = [];
  const visit = (id: NodeId) => {
    const n = page.nodes[id];
    if (!n) return;
    order.push(id);
    n.childIds.forEach(visit);
  };
  page.rootIds.forEach(visit);
  const idx = order.indexOf(targetId);
  for (let i = idx + 1; i < order.length; i++) {
    const n = page.nodes[order[i]];
    if (n.role === "heading" && n.headingLevel) {
      if (n.headingLevel > newLevel + 1)
        return `다음 제목이 h${n.headingLevel}라서 h${newLevel}로 바꾸면 계층 건너뜀이 됩니다.`;
      return null;
    }
  }
  return null;
}

/** 삽입 위치 기준 heading 삽입 가능 레벨 검증 */
export function validateHeadingInsert(page: Page, level: number, target: { parentId: NodeId | null; afterId?: NodeId }): string | null {
  // afterId 기준 직전 heading 레벨 계산: 임시로 순서 목록 구성
  const order: NodeId[] = [];
  const visit = (id: NodeId) => {
    const n = page.nodes[id];
    if (!n) return;
    order.push(id);
    n.childIds.forEach(visit);
  };
  page.rootIds.forEach(visit);
  let anchorIdx = -1;
  if (target.afterId) anchorIdx = order.indexOf(target.afterId);
  else if (target.parentId) anchorIdx = order.indexOf(target.parentId);
  else anchorIdx = order.length - 1;
  let prev = 0;
  for (let i = 0; i <= anchorIdx; i++) {
    const n = page.nodes[order[i]];
    if (n?.role === "heading" && n.headingLevel) prev = n.headingLevel;
  }
  if (prev > 0 && level > prev + 1)
    return `직전 제목이 h${prev}라서 h${level}은 계층 건너뜀입니다. h${prev + 1} 이하를 쓰세요.`;
  return null;
}
