// Structure View 트리 편집기 — role="tree" + roving tabindex (ARIA APG), spec §3 + speech-spec
// 채널 ①: 이름·레벨·순서·펼침·선택은 ARIA로 — VO가 스스로 읽음. 이동·선택 live 발화 없음.
// 채널 ②: 포커스로 전달 안 되는 결과(삽입·삭제·undo 등)만 live.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { NodeId, Page, SemanticNode, GroupAs } from "../types/model";
import {
  createComponentInstance,
  createGenericElement,
  insertNodes,
  deleteNode,
  moveNode,
  groupNodes,
  patchNode,
  tryChangeHeadingLevel,
  validateHeadingInsert,
} from "../model/operations";
import { spokenNameOf, slotAwareName, rowParts, htmlTagOf, placeholderFor } from "../model/speech-name";
import { speech, describe } from "../speech/strings";
import { getComponent, getSlotDef } from "../ds/designSystem";
import { InsertMenu, type InsertChoice } from "./InsertMenu";
import { DiagBadge, QuestionBadge } from "./DiagBadge";
import { walkReadingOrder } from "../diagnostics/engine";
import { fetchInsertRecommendations, summarize, findGaps } from "../ai/calls";


/** 한글 IME 조합 중 keydown(Enter 등)은 무시 — 조합 확정과 명령 혼동 방지 */
function isComposingEvent(e: React.KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
}

interface VisibleItem {
  node: SemanticNode;
  depth: number;
  indexInParent: number;
  siblingCount: number;
}

function flattenVisible(page: Page, expanded: Set<NodeId>): VisibleItem[] {
  const out: VisibleItem[] = [];
  const visit = (ids: NodeId[], depth: number) => {
    ids.forEach((id, i) => {
      const node = page.nodes[id];
      if (!node) return;
      out.push({ node, depth, indexInParent: i + 1, siblingCount: ids.length });
      if (node.childIds.length > 0 && expanded.has(id)) visit(node.childIds, depth + 1);
    });
  };
  visit(page.rootIds, 0);
  return out;
}

/** describedby 텍스트 (채널 ① 보조): 빈 콘텐츠·빈 슬롯 수·진단 수·코멘트 — 개수만.
 *  collapsed일 때만 하위 집계 진단 포함 (트리 행 리팩터링 ②) */
function descriptionOf(
  page: Page,
  node: SemanticNode,
  diag: { error: number; warning: number; hint: number },
  aggDiag: { error: number; warning: number; hint: number } | null
): string {
  const parts: string[] = [];
  // 빈 콘텐츠 상태 — 이름이 아니라 여기 (④)
  if (["heading", "paragraph", "button", "link"].includes(node.role) && !node.content?.trim())
    parts.push("비어 있음");
  if (node.kind === "component" && node.componentId) {
    const def = getComponent(node.componentId);
    if (def) {
      let empty = 0;
      for (const cid of node.childIds) {
        const c = page.nodes[cid];
        if (!c?.slotId) continue;
        const slot = getSlotDef(node.componentId, c.slotId);
        if (!slot?.required) continue;
        const isEmpty = c.role === "image" ? false : !c.content?.trim();
        if (isEmpty && c.childIds.length === 0) empty++;
      }
      if (empty > 0) parts.push(describe.emptySlots(empty));
    }
  }
  if (node.role === "image" && !node.alt?.trim()) parts.push(describe.altMissing());
  if (node.altStatus === "ai-draft") parts.push(describe.aiDraftPending());
  if (
    (node.role === "group" && node.groupAs && node.groupAs !== "div" && !node.label?.trim()) ||
    (node.kind === "component" && getComponent(node.componentId!)?.labelRequired && !node.label?.trim())
  )
    parts.push(describe.labelMissing());
  const d = describe.diagCounts(diag.error, diag.warning, diag.hint);
  if (d) parts.push(d);
  if (aggDiag) {
    const a = describe.diagCounts(aggDiag.error, aggDiag.warning, aggDiag.hint);
    if (a) parts.push(`하위에 ${a}`);
  }
  if (node.comments.length > 0) parts.push(describe.comments(node.comments.length));
  return parts.join(". ");
}

/** variant: "editor"=작업대(진단 콜아웃·풀 표시) / "layers"=컴팩트 탐색용 레이어 패널.
 *  데이터는 동일 모델 — 표현만 다름 (spec: 레이어 패널 = Structure 트리). */
export function StructureTree({ variant = "editor" }: { variant?: "editor" | "layers" } = {}) {
  const page = useAppStore((s) => s.project.pages.find((p) => p.id === s.currentPageId)!);
  const diagnostics = useAppStore((s) => s.diagnostics);
  const aiDiagnostics = useAppStore((s) => s.aiDiagnostics);
  const commit = useAppStore((s) => s.commit);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const announce = useAppStore((s) => s.announce);
  const focusedId = useAppStore((s) => s.focusedId);
  const setFocused = useAppStore((s) => s.setFocused);
  const selectedIds = useAppStore((s) => s.selectedIds);
  const select = useAppStore((s) => s.select);
  const apiKey = useAppStore((s) => s.apiKey);
  const projectContext = useAppStore((s) => s.project.context);
  const setAiDiagnostics = useAppStore((s) => s.setAiDiagnostics);

  const [expanded, setExpanded] = useState<Set<NodeId>>(new Set());
  const [editingId, setEditingId] = useState<NodeId | null>(null);
  const [editField, setEditField] = useState<"content" | "alt" | "label">("content");
  const [pendingDeleteId, setPendingDeleteId] = useState<NodeId | null>(null);
  const [insertAnchor, setInsertAnchor] = useState<{ top: number; left: number } | null>(null);
  const [recommended, setRecommended] = useState<InsertChoice[] | undefined>(undefined);
  const [groupPrompt, setGroupPrompt] = useState<{ ids: NodeId[] } | null>(null);
  const treeRef = useRef<HTMLUListElement>(null);
  // 같은 트리가 두 곳(레이어 패널 + Dual 분할)에 렌더될 수 있어 desc id를 인스턴스 스코프로
  const instId = useRef(`t${Math.random().toString(36).slice(2, 7)}`).current;

  const visible = useMemo(() => flattenVisible(page, expanded), [page, expanded]);
  const focusedIdx = visible.findIndex((v) => v.node.id === focusedId);

  const allDiags = useMemo(() => [...diagnostics, ...aiDiagnostics], [diagnostics, aiDiagnostics]);
  const diagFor = useCallback(
    (id: NodeId) => {
      const d = allDiags.filter((x) => x.nodeId === id);
      return {
        error: d.filter((x) => x.severity === "error").length,
        warning: d.filter((x) => x.severity === "warning").length,
        hint: d.filter((x) => x.severity === "hint").length,
      };
    },
    [allDiags]
  );

  /** 하위 트리 전체 진단 집계 (자기 자신 제외) — 접힘 상태 배지용 */
  const subtreeDiagFor = useCallback(
    (id: NodeId) => {
      const ids = new Set<NodeId>();
      const collect = (nid: NodeId) => {
        for (const cid of page.nodes[nid]?.childIds ?? []) {
          ids.add(cid);
          collect(cid);
        }
      };
      collect(id);
      const d = allDiags.filter((x) => ids.has(x.nodeId));
      return {
        error: d.filter((x) => x.severity === "error").length,
        warning: d.filter((x) => x.severity === "warning").length,
        hint: d.filter((x) => x.severity === "hint").length,
      };
    },
    [allDiags, page]
  );

  const expandAll = useCallback((ids: NodeId[]) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  }, []);

  // 라이브러리 등 외부 경로 삽입 → 인라인 편집 요청 처리
  const editRequestId = useAppStore((s) => s.editRequestId);
  const requestEdit = useAppStore((s) => s.requestEdit);
  useEffect(() => {
    if (!editRequestId || !page.nodes[editRequestId]) return;
    setEditField("content");
    setEditingId(editRequestId);
    requestEdit(null);
  }, [editRequestId, page, requestEdit]);

  // Dual: 캔버스발 변경을 트리에서 플래시 (구조 영향 시각화 — F11)
  const lastChanged = useAppStore((s) => s.lastChanged);
  const view = useAppStore((s) => s.view);
  useEffect(() => {
    if (view !== "dual" || !lastChanged) return;
    const els = lastChanged.ids
      .map((id) => treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${id}"] > .tree-item-row`))
      .filter(Boolean) as HTMLElement[];
    els.forEach((el) => {
      el.classList.remove("flash");
      void el.offsetWidth; // 재트리거
      el.classList.add("flash");
    });
    const t = setTimeout(() => els.forEach((el) => el.classList.remove("flash")), 1000);
    return () => clearTimeout(t);
  }, [lastChanged, view]);

  // 포커스 DOM 동기화 + 뷰포트 스크롤 (G2-3). 발화는 VO 몫 — live 없음.
  useEffect(() => {
    if (!focusedId || editingId) return;
    const el = treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${focusedId}"]`);
    if (el && document.activeElement !== el && treeRef.current?.contains(document.activeElement)) {
      el.focus();
    }
    el?.scrollIntoView({ block: "nearest" });
  }, [focusedId, visible.length, editingId]);

  const moveFocus = (idx: number) => {
    const item = visible[idx];
    if (!item) return;
    setFocused(item.node.id);
    select([item.node.id]);
    setPendingDeleteId(null);
    treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${item.node.id}"]`)?.focus();
  };

  const refocusTree = () => {
    requestAnimationFrame(() => {
      const id = useAppStore.getState().focusedId;
      const el = treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
      (el ?? treeRef.current)?.focus();
    });
  };

  // ── 삽입 ──
  const openInsertMenu = () => {
    const el = focusedId
      ? treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${focusedId}"]`)
      : treeRef.current;
    const r = el?.getBoundingClientRect();
    setInsertAnchor(r ? { top: r.bottom + 4, left: r.left + 16 } : { top: 100, left: 100 });
    const parent = focusedId ? page.nodes[focusedId]?.parentId : null;
    fetchInsertRecommendations(apiKey, page, parent, projectContext)
      .then((rec) => setRecommended(rec))
      .catch(() => setRecommended(undefined));
  };

  const doInsert = (choice: InsertChoice) => {
    setInsertAnchor(null);
    setRecommended(undefined);
    const focusedNode = focusedId ? page.nodes[focusedId] : null;
    // 컨테이너(목록/그룹)에 포커스면 그 안으로, 아니면 형제 뒤에
    const isContainer =
      focusedNode?.kind === "element" && (focusedNode.role === "list" || focusedNode.role === "group");
    const target = isContainer
      ? { parentId: focusedNode!.id }
      : focusedNode
        ? { parentId: focusedNode.parentId, afterId: focusedNode.id }
        : { parentId: null as NodeId | null };
    const intoName = isContainer ? `${spokenNameOf(focusedNode!, page)} 안` : undefined;

    if (choice.type === "generic" && choice.id === "heading") {
      const reason = validateHeadingInsert(page, choice.level ?? 2, target);
      if (reason) {
        announce(speech.blocked(reason), "assertive");
        refocusTree();
        return;
      }
    }

    if (choice.type === "component") {
      const { nodes, rootId, slotCount } = createComponentInstance(choice.id);
      const next = insertNodes(page, nodes, rootId, target);
      commit(next, "삽입");
      expandAll([rootId, ...nodes.filter((n) => n.childIds.length > 0).map((n) => n.id)]);
      const inserted = next.nodes[rootId];
      const firstSlot = inserted.childIds.map((id) => next.nodes[id]).find((c) => c?.slotId);
      const firstSlotName = firstSlot?.slotId
        ? getSlotDef(choice.id, firstSlot.slotId)?.spokenName
        : undefined;
      announce(
        speech.inserted(
          choice.spokenName,
          `슬롯 ${slotCount}개 필수.${firstSlotName ? ` ${firstSlotName}으로 이동` : ""}`
        )
      );
      setFocused(firstSlot?.id ?? rootId);
      select([firstSlot?.id ?? rootId]);
    } else {
      const el = createGenericElement(choice.id, {
        level: choice.level,
        as: choice.id === "group" ? "div" : undefined,
      });
      // 목록 안에 넣는 요소는 listitem 성격 유지 (링크·문단 그대로 허용)
      const next = insertNodes(page, [el], el.id, target);
      commit(next, "삽입");
      if (isContainer) expandAll([focusedNode!.id]);
      setFocused(el.id);
      select([el.id]);
      // 텍스트성 요소는 즉시 인라인 편집 진입 — "넣고 바로 타이핑"
      if (["heading", "paragraph", "button", "link"].includes(el.role)) {
        setEditField("content");
        setEditingId(el.id);
        announce(
          speech.inserted(choice.spokenName, `${intoName ? `${intoName}. ` : ""}내용 입력. 저장 Enter, 취소 Esc${el.role === "heading" ? ", 레벨 Cmd+위아래" : ""}`)
        );
        return;
      }
      announce(speech.inserted(choice.spokenName, intoName));
    }
    refocusTree();
  };

  /** 편집 중 Cmd+↑/↓ — heading 레벨 변경 (하드 블록 동일 적용) */
  const changeLevelWhileEditing = (id: NodeId, delta: -1 | 1) => {
    const n = page.nodes[id];
    if (!n || n.role !== "heading" || !n.headingLevel) return;
    const from = n.headingLevel;
    const res = tryChangeHeadingLevel(page, id, delta);
    if (res.ok) {
      commit(res.page, "제목 레벨 변경");
      announce(speech.headingLevelChanged(from, res.newLevel));
    } else {
      announce(speech.blocked(res.reason), "assertive");
    }
  };

  // ── 편집 ──
  const startEdit = (node: SemanticNode) => {
    let field: "content" | "alt" | "label" = "content";
    if (node.role === "image") field = "alt";
    else if (node.role === "group" || node.kind === "component") field = "label";
    setEditField(field);
    setEditingId(node.id);
    // 발화 없음 — 포커스가 입력으로 이동, aria-label을 VO가 읽음
  };

  const saveEdit = (node: SemanticNode, value: string) => {
    const patch: Partial<SemanticNode> =
      editField === "alt"
        ? { alt: value, altStatus: value.trim() ? "confirmed" : "missing" }
        : editField === "label"
          ? { label: value }
          : { content: value };
    const next = patchNode(page, node.id, patch);
    commit(next, "편집");
    setEditingId(null);
    announce(speech.saved(spokenNameOf(next.nodes[node.id], next)));
    refocusTree();
  };

  // ── 삭제 ──
  const doDelete = (node: SemanticNode) => {
    const name = spokenNameOf(node, page);
    if (node.childIds.length > 0 && pendingDeleteId !== node.id) {
      setPendingDeleteId(node.id);
      announce(speech.deleteConfirm(name, node.childIds.length));
      return;
    }
    const idx = visible.findIndex((v) => v.node.id === node.id);
    const next = deleteNode(page, node.id);
    commit(next, "삭제");
    setPendingDeleteId(null);
    announce(speech.deleted(name));
    const nextVisible = flattenVisible(next, expanded);
    const fallback = nextVisible[Math.min(idx, nextVisible.length - 1)];
    setFocused(fallback?.node.id ?? null);
    select(fallback ? [fallback.node.id] : []);
    refocusTree();
  };

  // ── 묶기 ──
  const doGroup = (as: GroupAs, label: string | undefined) => {
    if (!groupPrompt) return;
    const { page: next, groupId } = groupNodes(page, groupPrompt.ids, as, label);
    commit(next, "묶기");
    expandAll([groupId]);
    setGroupPrompt(null);
    announce(speech.grouped(groupPrompt.ids.length, as, label));
    setFocused(groupId);
    select([groupId]);
    refocusTree();
  };

  // ── 요약/남은 작업 (결정적 + AI, spec §3-5) ──
  const speakHeadingOutline = async () => {
    const items = walkReadingOrder(page)
      .filter((n) => n.role === "heading" && n.headingLevel)
      .map((n) => `h${n.headingLevel} '${n.content?.trim() || "비어 있음"}'`);
    announce(speech.headingOutline(items));
    // 이어서 AI 요약 (A7)
    try {
      const subtree = walkReadingOrder(page).map((n) => ({
        role: n.role,
        componentId: n.componentId,
        content: (n.content ?? "").slice(0, 40),
      }));
      const summary = await summarize(apiKey, projectContext, subtree, false);
      announce(summary);
    } catch {
      /* AI 실패 — 결정적 목차만으로 충분 */
    }
  };

  const speakRemaining = async () => {
    const errors = diagnostics.filter((d) => d.severity === "error");
    if (errors.length === 0) announce(speech.remainingIntro(0));
    else {
      const parts = errors.slice(0, 5).map((d, i) => speech.listItem(i + 1, d.message));
      announce(`${speech.remainingIntro(errors.length)}. ${parts.join(" ")} 첫 항목 이동은 Alt+J`);
    }
    // 이어서 AI 허전함 판단 (A8, 호출 7)
    try {
      const gaps = await findGaps(apiKey, projectContext, page);
      if (gaps.length > 0) {
        announce(speech.suggestions(gaps.length, gaps[0].suggestion, gaps[0].reason));
        setAiDiagnostics(
          gaps.map((g, i) => ({
            id: `ai-gap-${i}`,
            nodeId: g.afterNodeId || page.rootIds[page.rootIds.length - 1] || "",
            severity: "hint" as const,
            code: "SECTION_SPARSE" as const,
            message: `제안: ${g.suggestion}. ${g.reason}.`,
          }))
        );
      }
    } catch {
      /* AI 실패 무시 */
    }
  };

  const jumpToFirstIssue = () => {
    const first = diagnostics.find((d) => d.severity === "error") ?? diagnostics[0];
    if (!first) {
      announce(speech.remainingIntro(0));
      return;
    }
    const node = page.nodes[first.nodeId];
    if (!node) return;
    const toExpand: NodeId[] = [];
    let cur: NodeId | null = node.parentId;
    while (cur) {
      toExpand.push(cur);
      cur = page.nodes[cur]?.parentId ?? null;
    }
    expandAll(toExpand);
    setFocused(node.id);
    select([node.id]);
    announce(speech.jumped(slotAwareName(node, page)));
    refocusTree();
  };

  // ── 키보드 (spec §3-1·2) ──
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isComposingEvent(e)) return;
    if (editingId || insertAnchor || groupPrompt) return;
    const item = visible[focusedIdx];
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      const label = e.shiftKey ? redo() : undo();
      if (label) announce(e.shiftKey ? speech.redone(label) : speech.undone(label));
      else announce(e.shiftKey ? "다시 실행할 것 없음" : "취소할 것 없음");
      return;
    }
    if (mod && e.key.toLowerCase() === "g" && !e.shiftKey) {
      e.preventDefault();
      if (selectedIds.length === 0) return;
      setGroupPrompt({ ids: [...selectedIds] });
      return;
    }
    if (mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      if (!item) return;
      const n = item.node;
      if (n.role === "heading" && n.headingLevel) {
        const from = n.headingLevel;
        const res = tryChangeHeadingLevel(page, n.id, (e.key === "ArrowUp" ? -1 : 1) as -1 | 1);
        if (res.ok) {
          commit(res.page, "제목 레벨 변경");
          announce(speech.headingLevelChanged(from, res.newLevel));
        } else {
          announce(speech.blocked(res.reason), "assertive"); // 유일한 하드 블록
        }
      } else {
        const next = moveNode(page, n.id, e.key === "ArrowUp" ? -1 : 1);
        if (next !== page) {
          commit(next, "이동");
          const parent = n.parentId ? next.nodes[n.parentId] : null;
          const list = parent ? parent.childIds : next.rootIds;
          announce(speech.reordered(list.indexOf(n.id) + 1, list.length));
        }
      }
      return;
    }

    // Alt+↑/↓: 형제 순서 이동 (heading 포함 — Cmd+↑/↓는 heading 레벨 전용이라 분리)
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && item) {
      e.preventDefault();
      const n = item.node;
      const next = moveNode(page, n.id, e.key === "ArrowUp" ? -1 : 1);
      if (next !== page) {
        commit(next, "이동");
        const parent = n.parentId ? next.nodes[n.parentId] : null;
        const list = parent ? parent.childIds : next.rootIds;
        announce(speech.reordered(list.indexOf(n.id) + 1, list.length));
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown": {
        e.preventDefault();
        if (focusedIdx < 0) moveFocus(0);
        else if (e.shiftKey && item) {
          const next = visible[focusedIdx + 1];
          if (next && next.node.parentId === item.node.parentId) {
            const ids = [...new Set([...selectedIds, next.node.id])];
            select(ids); // 선택 상태는 aria-selected로 VO가 읽음
            setFocused(next.node.id);
            treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${next.node.id}"]`)?.focus();
          }
        } else moveFocus(Math.min(focusedIdx + 1, visible.length - 1));
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        if (focusedIdx < 0) moveFocus(0);
        else if (e.shiftKey && item) {
          const prev = visible[focusedIdx - 1];
          if (prev && prev.node.parentId === item.node.parentId) {
            const ids = [...new Set([...selectedIds, prev.node.id])];
            select(ids);
            setFocused(prev.node.id);
            treeRef.current?.querySelector<HTMLElement>(`[data-node-id="${prev.node.id}"]`)?.focus();
          }
        } else moveFocus(Math.max(focusedIdx - 1, 0));
        break;
      }
      case "ArrowRight": {
        e.preventDefault();
        if (!item) break;
        const n = item.node;
        if (n.childIds.length > 0 && !expanded.has(n.id)) expandAll([n.id]); // aria-expanded 변화 — VO가 읽음
        else if (n.childIds.length > 0) {
          const childIdx = visible.findIndex((v) => v.node.parentId === n.id);
          if (childIdx >= 0) moveFocus(childIdx);
        }
        break;
      }
      case "ArrowLeft": {
        e.preventDefault();
        if (!item) break;
        const n = item.node;
        if (n.childIds.length > 0 && expanded.has(n.id)) {
          setExpanded((prev) => {
            const next = new Set(prev);
            next.delete(n.id);
            return next;
          });
        } else if (n.parentId) {
          const pIdx = visible.findIndex((v) => v.node.id === n.parentId);
          if (pIdx >= 0) moveFocus(pIdx);
        }
        break;
      }
      case "Home": e.preventDefault(); moveFocus(0); break;
      case "End": e.preventDefault(); moveFocus(visible.length - 1); break;
      case " ": e.preventDefault(); openInsertMenu(); break;
      case "Enter":
        e.preventDefault();
        // Cmd+Enter=삽입, Alt+Enter=추천 역할 확정, Enter=내용 편집 — 역할 분리
        if (mod) openInsertMenu();
        else if (e.altKey && item) {
          const n = item.node;
          if (n.roleStatus === "ambiguous") {
            const top = n.roleCandidates?.[0];
            if (top) {
              const next = patchNode(page, n.id, {
                role: top.role,
                headingLevel: (top.level as 1 | 2 | 3 | 4 | 5 | 6 | undefined) ?? undefined,
                roleStatus: "confirmed",
              });
              commit(next, "역할 확정", [n.id]);
              announce(speech.roleConfirmed(`${top.role}${top.level ? ` h${top.level}` : ""}`));
            }
          } else {
            announce("역할 미확정 항목이 아닙니다");
          }
        }
        else if (item) startEdit(item.node);
        break;
      case "Backspace":
      case "Delete": e.preventDefault(); if (item) doDelete(item.node); break;
      case "Escape": setPendingDeleteId(null); break;
      default: {
        if (e.altKey && e.code === "KeyS") { e.preventDefault(); speakHeadingOutline(); }
        else if (e.altKey && e.code === "KeyR") { e.preventDefault(); speakRemaining(); }
        else if (e.altKey && e.code === "KeyJ") { e.preventDefault(); jumpToFirstIssue(); }
      }
    }
  };

  // ── 렌더 ──
  const renderNode = (id: NodeId, depth: number, idx: number, count: number): React.ReactNode => {
    const n = page.nodes[id];
    if (!n) return null;
    const isExpanded = expanded.has(id);
    const hasChildren = n.childIds.length > 0;
    const isFocused = focusedId === id;
    const isSelected = selectedIds.includes(id);
    const d = diagFor(id);
    const collapsed = hasChildren && !isExpanded;
    const agg = collapsed ? subtreeDiagFor(id) : null; // 집계는 접힘 상태에서만 (②)
    const isEditing = editingId === id;
    const name = slotAwareName(n, page);
    const parts = rowParts(n, page);
    const desc = descriptionOf(page, n, d, agg);

    return (
      <li
        key={id}
        role="treeitem"
        aria-level={depth + 1}
        aria-setsize={count}
        aria-posinset={idx}
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-selected={isSelected}
        aria-label={name}
        aria-describedby={desc ? `desc-${instId}-${id}` : undefined}
        data-node-id={id}
        tabIndex={isFocused ? 0 : -1}
        onFocus={(e) => {
          e.stopPropagation();
          setFocused(id);
          // 이미 다중 선택에 포함된 항목이면 선택 유지 (Shift 확장 보존)
          // 렌더 클로저의 selectedIds는 stale일 수 있어 스토어에서 직접 읽음
          if (!useAppStore.getState().selectedIds.includes(id)) select([id]);
        }}
        onClick={(e) => {
          e.stopPropagation();
          setFocused(id);
          select([id]);
        }}
      >
        <div className="tree-item-row" data-selected={isSelected}>
          <span className="twisty" aria-hidden="true">
            {hasChildren ? (isExpanded ? "▾" : "▸") : "·"}
          </span>
          {isEditing ? (
            <EditInput
              node={n}
              page={page}
              field={editField}
              onSave={(v) => saveEdit(n, v)}
              onCancel={() => {
                setEditingId(null);
                refocusTree();
              }}
              onLevelChange={(delta) => changeLevelWhileEditing(n.id, delta)}
            />
          ) : (
            <>
              {/* 접두(role)·콘텐츠 타이포그래피 구분 (③). 발화는 aria-label이 담당 */}
              <span className="tree-item-label" aria-hidden="true">
                <code className="row-tag">&lt;{htmlTagOf(n)}&gt;</code>
                <span className="row-prefix"> {parts.prefix}{parts.text ? ":" : ""}</span>
                {parts.text ? (
                  <span className="row-content"> {parts.text}</span>
                ) : (
                  // 빈칸 표시: 무엇을 채워야 하는지 (요청 반영)
                  ["heading", "paragraph", "button", "link"].includes(n.role) && (
                    <span className="row-placeholder"> — {placeholderFor(n)} 채우기 (Enter)</span>
                  )
                )}
              </span>
              {/* 배지: 우측 정렬 아이콘 (①). 접힘 시 하위 집계 (②) */}
              <span className="row-badges" aria-hidden="true">
                {(d.error > 0 || (agg?.error ?? 0) > 0) && (
                  <DiagBadge severity="error" count={d.error + (agg?.error ?? 0)} compact />
                )}
                {(d.warning > 0 || (agg?.warning ?? 0) > 0) && (
                  <DiagBadge severity="warning" count={d.warning + (agg?.warning ?? 0)} compact />
                )}
                {n.roleStatus === "ambiguous" ? (
                  <QuestionBadge />
                ) : (
                  (d.hint > 0 || (agg?.hint ?? 0) > 0) && (
                    <DiagBadge severity="hint" count={d.hint + (agg?.hint ?? 0)} compact />
                  )
                )}
              </span>
            </>
          )}
        </div>
        {desc && (
          <span id={`desc-${instId}-${id}`} className="visually-hidden">{desc}</span>
        )}
        {/* 선택 항목의 진단 콜아웃 — 작업 지점 바로 아래 인라인 (G2-2. 발화는 describedby·Problems가 담당) */}
        {variant === "editor" && isSelected && selectedIds.length === 1 && !isEditing && (() => {
          let own = allDiags.filter((x) => x.nodeId === id);
          // 접힌 부모: 하위 진단도 보여줌 (펼치기 전엔 자식이 안 보이므로)
          if (collapsed) {
            const descIds = new Set<NodeId>();
            const collect = (nid: NodeId) => {
              for (const cid of page.nodes[nid]?.childIds ?? []) {
                descIds.add(cid);
                collect(cid);
              }
            };
            collect(id);
            own = [...own, ...allDiags.filter((x) => descIds.has(x.nodeId))];
          }
          if (own.length === 0) return null;
          const top = own.some((d) => d.severity === "error")
            ? "error"
            : own.some((d) => d.severity === "warning")
              ? "warning"
              : "hint";
          return (
            <div className={`diag-callout diag-callout-${top}`}>
              {own.slice(0, 3).map((d) => (
                <div key={d.id} className="diag-callout-row">
                  <DiagBadge severity={d.severity} />
                  <span style={{ flex: 1 }}>{d.message}</span>
                  {d.quickFix && (
                    <button
                      className="btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = structuredClone(page);
                        Object.assign(next.nodes[d.nodeId], d.quickFix!.patch);
                        commit(next, "빠른 수정", [d.nodeId]);
                        announce(speech.applied(d.quickFix!.label));
                      }}
                    >
                      {d.quickFix.label}
                    </button>
                  )}
                </div>
              ))}
              {own.length > 3 && (
                <div className="diag-callout-row" style={{ color: "var(--ui-text-muted)" }}>
                  외 {own.length - 3}건 — 문제 패널 참고
                </div>
              )}
            </div>
          );
        })()}
        {hasChildren && isExpanded && (
          <ul role="group">
            {n.childIds.map((cid, i) => renderNode(cid, depth + 1, i + 1, n.childIds.length))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div style={{ position: "relative" }}>
      <ul
        role="tree"
        aria-label="페이지 구조"
        className="tree"
        ref={treeRef}
        // roving tabindex: 포커스 노드 없으면 트리 자체가 탭 정지점 → 진입 시 첫 항목으로
        tabIndex={focusedIdx >= 0 ? -1 : 0}
        onKeyDown={onKeyDown}
        onFocus={() => {
          if (!focusedId && visible.length > 0) moveFocus(0);
        }}
      >
        {page.rootIds.map((id, i) => renderNode(id, 0, i + 1, page.rootIds.length))}
        {page.rootIds.length === 0 && (
          <li className="tree-empty-hint" role="none">
            페이지 비어 있음. Space로 첫 컴포넌트를 넣으세요.
          </li>
        )}
      </ul>

      {insertAnchor && (
        <InsertMenu
          anchor={insertAnchor}
          recommended={recommended}
          onPick={doInsert}
          onClose={() => {
            setInsertAnchor(null);
            setRecommended(undefined);
            refocusTree();
          }}
        />
      )}

      {groupPrompt && (
        <GroupPrompt
          count={groupPrompt.ids.length}
          onConfirm={doGroup}
          onCancel={() => {
            setGroupPrompt(null);
            refocusTree();
          }}
        />
      )}
    </div>
  );
}

function EditInput({
  node,
  page,
  field,
  onSave,
  onCancel,
  onLevelChange,
}: {
  node: SemanticNode;
  page: Page;
  field: "content" | "alt" | "label";
  onSave: (v: string) => void;
  onCancel: () => void;
  onLevelChange?: (delta: -1 | 1) => void;
}) {
  const initial = field === "alt" ? node.alt : field === "label" ? node.label : node.content;
  const [value, setValue] = useState(initial ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const fieldName = field === "alt" ? "대체 텍스트" : field === "label" ? "레이블" : "내용";
  const levelHint = node.role === "heading" ? ", 레벨은 Cmd+위아래 화살표" : "";
  const newlineHint = node.role === "paragraph" ? ", 줄바꿈은 Shift+Enter" : "";
  return (
    <span style={{ display: "inline-flex", alignItems: "flex-start", gap: 6, flex: 1 }}>
      {node.role === "heading" && node.headingLevel && (
        <span className="row-prefix" aria-hidden="true">h{node.headingLevel}</span>
      )}
      <textarea
        ref={ref}
        rows={1}
        className="inline-edit"
        aria-label={`${spokenNameOf(node, page)} ${fieldName} 편집. 저장은 Enter, 취소는 Esc${levelHint}${newlineHint}`}
        placeholder={placeholderFor(node, field)}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          // 내용 길이에 맞춰 자동 확장 (줄바꿈 표시)
          e.target.style.height = "auto";
          e.target.style.height = `${e.target.scrollHeight}px`;
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (isComposingEvent(e)) return;
          if ((e.metaKey || e.ctrlKey) && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            e.preventDefault();
            onLevelChange?.(e.key === "ArrowUp" ? -1 : 1);
            return;
          }
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSave(value);
          } else if (e.key === "Escape") onCancel();
        }}
        onBlur={() => onSave(value)}
      />
    </span>
  );
}

/** Cmd+G 묶기 — landmark면 label 즉시 요구 (spec §3-2) */
function GroupPrompt({
  count,
  onConfirm,
  onCancel,
}: {
  count: number;
  onConfirm: (as: GroupAs, label: string | undefined) => void;
  onCancel: () => void;
}) {
  const announce = useAppStore((s) => s.announce);
  const [as, setAs] = useState<GroupAs>("section");
  const [label, setLabel] = useState("");
  const needsLabel = as !== "div";
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const submit = () => {
    if (needsLabel && !label.trim()) {
      announce(speech.labelRequired(as), "assertive");
      return;
    }
    onConfirm(as, label.trim() || undefined);
  };
  return (
    <dialog
      className="app-dialog"
      ref={ref}
      aria-label={`묶기, ${count}개 선택됨`}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="form-grid">
        <div className="props-field">
          <label htmlFor="group-as">종류</label>
          <select id="group-as" value={as} onChange={(e) => setAs(e.target.value as GroupAs)} autoFocus>
            <option value="section">section (label 필수)</option>
            <option value="nav">nav (label 필수)</option>
            <option value="aside">aside (label 필수)</option>
            <option value="div">div</option>
          </select>
        </div>
        <div className="props-field">
          <label htmlFor="group-label">label{needsLabel ? " (필수)" : " (선택)"}</label>
          <input
            id="group-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (isComposingEvent(e)) return;
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <div className="dialog-actions">
          <button className="btn" onClick={onCancel}>취소 (Esc)</button>
          <button className="btn btn-primary" onClick={submit}>묶기 (Enter)</button>
        </div>
      </div>
    </dialog>
  );
}
