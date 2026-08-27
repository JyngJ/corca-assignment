// 앱 상태 — 모델(정본) + 뷰 상태(선택 등) 분리 보관
import { create } from "zustand";
import type { Page, Project, Diagnostic, NodeId, SemanticNode } from "../types/model";
import { runDiagnostics } from "../diagnostics/engine";
import { clonePage } from "../model/operations";

export type ViewMode = "structure" | "canvas" | "dual";
export type Lens = "none" | "protanopia" | "deuteranopia" | "tritanopia" | "blur" | "lowcontrast" | "invert";

interface HistoryEntry {
  page: Page;
  label: string; // undo 발화용: "삽입", "삭제" 등
}

export interface LiveMessage {
  id: number;
  text: string;
  politeness: "polite" | "assertive";
}

interface AppState {
  project: Project;
  currentPageId: string;
  diagnostics: Diagnostic[];
  aiDiagnostics: Diagnostic[]; // 비동기 병합 (ROLE 후보, SECTION_SPARSE)

  // 뷰 상태
  view: ViewMode;
  lens: Lens;
  selectedIds: NodeId[];
  focusedId: NodeId | null;
  live: LiveMessage | null;

  // undo/redo
  past: HistoryEntry[];
  future: HistoryEntry[];

  // AI
  apiKey: string | null; // 메모리만

  // 삽입 직후 인라인 편집 요청 (라이브러리 등 트리 밖 삽입 경로용)
  editRequestId: NodeId | null;

  // 진입 화면 ↔ 에디터
  started: boolean;
  setStarted: (v: boolean) => void;

  // 캔버스 줌 (UI 배율과 독립 — spec §4-7)
  canvasZoom: number;
  setCanvasZoom: (z: number) => void;

  // actions
  getPage: () => Page;
  /** 모델 변경 커밋: 스냅샷 push + 진단 재계산. changedIds → Dual 트리 플래시 대상 */
  commit: (nextPage: Page, label: string, changedIds?: NodeId[]) => void;
  lastChanged: { ids: NodeId[]; seq: number } | null;
  undo: () => string | null;
  redo: () => string | null;
  announce: (text: string, politeness?: "polite" | "assertive") => void;
  select: (ids: NodeId[]) => void;
  setFocused: (id: NodeId | null) => void;
  setView: (v: ViewMode) => void;
  setLens: (l: Lens) => void;
  setApiKey: (k: string | null) => void;
  requestEdit: (id: NodeId | null) => void;
  setAiDiagnostics: (d: Diagnostic[]) => void;
  setContext: (ctx: Project["context"]) => void;
  replaceProject: (p: Project) => void;
  setCurrentPage: (id: string) => void;
  setDesignSystemId: (id: string) => void;
  addPage: (name: string, description?: string) => string;
}

function initialProject(): Project {
  const page: Page = {
    id: "page-1",
    name: "카페 랜딩 페이지",
    description: "동네 스페셜티 카페 홍보 랜딩",
    linkedPageIds: [],
    rootIds: [],
    nodes: {},
  };
  return {
    id: "proj-1",
    context: { purpose: "카페 홍보", target: "근처 직장인", tone: "따뜻하고 간결" },
    pages: [page],
    designSystemId: "warm-grounds",
  };
}

let liveSeq = 0;

export const useAppStore = create<AppState>((set, get) => ({
  project: initialProject(),
  currentPageId: "page-1",
  diagnostics: [],
  aiDiagnostics: [],
  view: "structure",
  lens: "none",
  selectedIds: [],
  focusedId: null,
  live: null,
  past: [],
  future: [],
  apiKey: null,
  editRequestId: null,
  lastChanged: null,
  started: false,
  setStarted: (v) => set({ started: v }),
  canvasZoom: 1,
  setCanvasZoom: (z) => set({ canvasZoom: Math.min(4, Math.max(0.25, Math.round(z * 100) / 100)) }),

  getPage: () => {
    const s = get();
    return s.project.pages.find((p) => p.id === s.currentPageId)!;
  },

  commit: (nextPage, label, changedIds) => {
    const s = get();
    const cur = s.getPage();
    set({
      past: [...s.past.slice(-49), { page: clonePage(cur), label }],
      future: [],
      project: {
        ...s.project,
        pages: s.project.pages.map((p) => (p.id === nextPage.id ? nextPage : p)),
      },
      diagnostics: runDiagnostics(nextPage),
      lastChanged: changedIds?.length ? { ids: changedIds, seq: (s.lastChanged?.seq ?? 0) + 1 } : s.lastChanged,
    });
  },

  undo: () => {
    const s = get();
    const last = s.past[s.past.length - 1];
    if (!last) return null;
    const cur = s.getPage();
    set({
      past: s.past.slice(0, -1),
      future: [{ page: clonePage(cur), label: last.label }, ...s.future],
      project: {
        ...s.project,
        pages: s.project.pages.map((p) => (p.id === last.page.id ? last.page : p)),
      },
      diagnostics: runDiagnostics(last.page),
    });
    return last.label;
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return null;
    const cur = s.getPage();
    set({
      future: s.future.slice(1),
      past: [...s.past, { page: clonePage(cur), label: next.label }],
      project: {
        ...s.project,
        pages: s.project.pages.map((p) => (p.id === next.page.id ? next.page : p)),
      },
      diagnostics: runDiagnostics(next.page),
    });
    return next.label;
  },

  announce: (text, politeness = "polite") =>
    set({ live: { id: ++liveSeq, text, politeness } }),

  select: (ids) => set({ selectedIds: ids }),
  setFocused: (id) => set({ focusedId: id }),
  setView: (v) => set({ view: v }),
  setLens: (l) => set({ lens: l }),
  setApiKey: (k) => set({ apiKey: k }),
  requestEdit: (id) => set({ editRequestId: id }),
  setAiDiagnostics: (d) => set({ aiDiagnostics: d }),
  setContext: (ctx) => set((s) => ({ project: { ...s.project, context: ctx } })),
  setDesignSystemId: (id) => set((s) => ({ project: { ...s.project, designSystemId: id } })),
  setCurrentPage: (id) =>
    set((s) => {
      const page = s.project.pages.find((p) => p.id === id);
      if (!page) return {};
      return {
        currentPageId: id,
        selectedIds: [],
        focusedId: null,
        diagnostics: runDiagnostics(page),
        aiDiagnostics: [],
      };
    }),
  addPage: (name, description) => {
    const id = `page-${Date.now().toString(36)}`;
    set((s) => ({
      project: {
        ...s.project,
        pages: [
          ...s.project.pages,
          { id, name, description, linkedPageIds: [], rootIds: [], nodes: {} },
        ],
      },
    }));
    get().setCurrentPage(id);
    return id;
  },
  replaceProject: (p) =>
    set({
      project: p,
      currentPageId: p.pages[0]?.id ?? "page-1",
      past: [],
      future: [],
      selectedIds: [],
      focusedId: null,
      diagnostics: p.pages[0] ? runDiagnostics(p.pages[0]) : [],
    }),
}));

/** 선택 노드 헬퍼 */
export function nodeById(page: Page, id: NodeId | null): SemanticNode | null {
  return id ? page.nodes[id] ?? null : null;
}
