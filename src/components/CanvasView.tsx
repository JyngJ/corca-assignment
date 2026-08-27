// Canvas View — 제약형. 컴포넌트 variant 렌더, 토큰 색만, 진단 배지, 읽기 순서 내 드래그 재배열
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { NodeId, Page, SemanticNode } from "../types/model";
import { tokenHex } from "../ds/designSystem";
import { spokenNameOf } from "../model/speech-name";
import { moveNode, patchNode, insertNodes, createGenericElement, createComponentInstance } from "../model/operations";
import { DRAG_MIME } from "./LibraryPanel";
import type { InsertChoice } from "./InsertMenu";
import { speech } from "../speech/strings";
import { DiagBadge, QuestionBadge } from "./DiagBadge";
import { LensDefs, lensFilter } from "./LensDefs";
import { inferRole, type RoleCandidate } from "../ai/calls";

function pairStyle(n: SemanticNode): React.CSSProperties {
  if (!n.colorPair) return {};
  return { color: tokenHex(n.colorPair.fg), background: tokenHex(n.colorPair.bg) };
}

export function CanvasView() {
  const page = useAppStore((s) => s.project.pages.find((p) => p.id === s.currentPageId)!);
  const lens = useAppStore((s) => s.lens);
  const selectedIds = useAppStore((s) => s.selectedIds);
  const select = useAppStore((s) => s.select);
  const setFocused = useAppStore((s) => s.setFocused);
  const announce = useAppStore((s) => s.announce);
  const commit = useAppStore((s) => s.commit);
  const apiKey = useAppStore((s) => s.apiKey);
  const ctx = useAppStore((s) => s.project.context);
  const view = useAppStore((s) => s.view);
  const canvasZoom = useAppStore((s) => s.canvasZoom);
  const setCanvasZoom = useAppStore((s) => s.setCanvasZoom);
  const [popover, setPopover] = useState<{ nodeId: NodeId; top: number; left: number } | null>(null);
  const [dragId, setDragId] = useState<NodeId | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null); // 라이브러리 드랍 위치 표시
  const wrapRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  /** 마우스 Y로 최상위 삽입 인덱스 계산 */
  const indexFromY = (clientY: number): number => {
    const sections = Array.from(
      pageRef.current?.querySelectorAll<HTMLElement>(":scope > div > .canvas-node") ?? []
    );
    for (let i = 0; i < sections.length; i++) {
      const r = sections[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return i;
    }
    return sections.length;
  };

  const onLibDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME) && !dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.dataTransfer.types.includes(DRAG_MIME) ? "copy" : "move";
    setDropIdx(indexFromY(e.clientY));
  };

  const onLibDrop = (e: React.DragEvent) => {
    const idx = indexFromY(e.clientY);
    setDropIdx(null);
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (raw) {
      e.preventDefault();
      e.stopPropagation();
      const choice = JSON.parse(raw) as InsertChoice;
      const target = { parentId: null as NodeId | null, afterId: idx > 0 ? page.rootIds[idx - 1] : undefined };
      if (choice.type === "component") {
        const { nodes, rootId, slotCount } = createComponentInstance(choice.id);
        const next = insertNodes(page, nodes, rootId, target);
        commit(next, "삽입", [rootId]);
        select([rootId]);
        setFocused(rootId);
        announce(speech.inserted(choice.spokenName, `슬롯 ${slotCount}개 필수. ${idx + 1}번째 위치`));
      } else {
        const el = createGenericElement(choice.id, { level: 2 });
        const next = insertNodes(page, [el], el.id, target);
        commit(next, "삽입", [el.id]);
        select([el.id]);
        setFocused(el.id);
        announce(speech.inserted(choice.spokenName, `${idx + 1}번째 위치`));
      }
      return;
    }
    // 섹션 재배열 드랍 (기존 dragId)
    if (dragId) {
      e.preventDefault();
      const from = page.rootIds.indexOf(dragId);
      if (from < 0) return;
      let to = idx > from ? idx - 1 : idx;
      to = Math.max(0, Math.min(to, page.rootIds.length - 1));
      if (to !== from) {
        let next = page;
        const step = from < to ? 1 : -1;
        for (let i = from; i !== to; i += step) next = moveNode(next, dragId, step as 1 | -1);
        commit(next, "이동", [dragId]);
        announce(speech.reordered(to + 1, page.rootIds.length));
      }
      setDragId(null);
    }
  };

  // 트리 선택 → 캔버스 자동 팬 (G2-5). Dual에선 중앙 정렬로 확실히 보이게
  useEffect(() => {
    if (selectedIds.length !== 1) return;
    const el = wrapRef.current?.querySelector<HTMLElement>(`[data-canvas-node="${selectedIds[0]}"]`);
    el?.scrollIntoView({ block: view === "dual" ? "center" : "nearest", behavior: "smooth" });
  }, [selectedIds, view]);

  const pick = (e: React.MouseEvent, id: NodeId) => {
    e.stopPropagation();
    select([id]);
    setFocused(id);
    const n = page.nodes[id];
    announce(`선택: ${spokenNameOf(n)}.`);
  };

  // ── 텍스트 박스 추가 (B6): 즉시 태그 추론, 비차단 ──
  const addTextBox = async () => {
    const el = createGenericElement("paragraph");
    el.content = "새 텍스트";
    el.roleStatus = "ambiguous";
    const next = insertNodes(page, [el], el.id, { parentId: null });
    commit(next, "삽입", [el.id]);
    select([el.id]);
    setFocused(el.id);
    announce("텍스트 박스 넣었습니다. 역할 추론 중 — 작업 계속 가능.");
    try {
      const candidates = await inferRole(apiKey, ctx, {
        text: el.content ?? "",
        sizeHint: "본문 크기",
        siblingsSummary: page.rootIds.map((id) => page.nodes[id]?.componentId ?? page.nodes[id]?.role).join(", "),
      });
      const cur = useAppStore.getState().getPage();
      if (!cur.nodes[el.id]) return;
      const top = candidates[0];
      const auto = top && top.confidence >= 0.9 && (candidates[1] ? top.confidence - candidates[1].confidence > 0.3 : true);
      const patched = patchNode(cur, el.id, {
        roleCandidates: candidates,
        roleStatus: auto ? "inferred" : "ambiguous",
        ...(auto ? { role: top.role, headingLevel: top.level as 2 | undefined } : {}),
      });
      commit(patched, "역할 추론", [el.id]);
    } catch {
      /* 추론 실패 — ambiguous 유지, 기능 저하 없음 */
    }
  };

  const openRolePopover = (e: React.MouseEvent, nodeId: NodeId) => {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const wrapR = wrapRef.current!.getBoundingClientRect();
    setPopover({ nodeId, top: r.bottom - wrapR.top + 4, left: r.left - wrapR.left });
  };

  return (
    <div
      className="canvas-wrap"
      ref={wrapRef}
      style={{ position: "relative" }}
      onClick={() => select([])}
      // Cmd/Ctrl+휠 = 줌 (피그마 관습)
      onWheel={(e) => {
        if (!e.metaKey && !e.ctrlKey) return;
        e.preventDefault();
        setCanvasZoom(canvasZoom + (e.deltaY < 0 ? 0.1 : -0.1));
      }}
    >
      <LensDefs />
      <div className="canvas-toolbar">
        <button className="btn" onClick={(e) => { e.stopPropagation(); addTextBox(); }}>
          + 텍스트 박스
        </button>
        {/* 캔버스 줌 — UI 배율과 독립 (spec §4-7). Cmd+휠도 동작 */}
        <span className="toolbar-group" role="group" aria-label="캔버스 줌" onClick={(e) => e.stopPropagation()}>
          <button className="btn" aria-label="줌 아웃" onClick={() => setCanvasZoom(canvasZoom - 0.25)}>−</button>
          <button
            className="btn"
            aria-label={`줌 ${Math.round(canvasZoom * 100)}퍼센트. 누르면 100퍼센트로`}
            onClick={() => setCanvasZoom(1)}
            style={{ minWidth: 56 }}
          >
            {Math.round(canvasZoom * 100)}%
          </button>
          <button className="btn" aria-label="줌 인" onClick={() => setCanvasZoom(canvasZoom + 0.25)}>＋</button>
        </span>
        <span style={{ fontSize: "0.8em", color: "var(--ui-text-muted)" }}>
          자유 배치 없음 — 읽기 순서 제약 내 재배열만
        </span>
      </div>
      <div
        className="canvas-page"
        ref={pageRef}
        style={{ filter: lensFilter(lens), zoom: canvasZoom }}
        aria-label="캔버스 (실제 디자인 색)"
        onDragOver={onLibDragOver}
        onDragLeave={() => setDropIdx(null)}
        onDrop={onLibDrop}
      >
        {page.rootIds.length === 0 && (
          <p style={{ padding: 40, textAlign: "center", color: "#777" }}>
            비어 있음. Structure 뷰에서 구조를 만든 뒤 "AI로 시각 디자인 생성"을 누르세요.
          </p>
        )}
        {/* AI 생성 전 상태 표시: 구조는 있는데 시각 결정(색)이 없는 컴포넌트 존재 */}
        {page.rootIds.some((id) => page.nodes[id]?.kind === "component" && !page.nodes[id]?.colorPair) && (
          <p role="note" className="pregen-banner">
            구조만 있는 상태 — 지금 보이는 배치·색은 기본값. 상단 "AI로 시각 디자인
            생성"(OpenAI API, 키 없으면 목업)이 variant와 색을 결정합니다.
          </p>
        )}
        {page.rootIds.map((id, i) => (
          <div key={id} style={{ position: "relative" }}>
            {dropIdx === i && <div className="drop-indicator" aria-hidden="true" />}
            <CanvasNode
              page={page}
              id={id}
              selectedIds={selectedIds}
              onPick={pick}
              onBadgeClick={openRolePopover}
              draggable
              onDragStart={() => setDragId(id)}
            />
          </div>
        ))}
        {dropIdx === page.rootIds.length && page.rootIds.length > 0 && (
          <div className="drop-indicator" aria-hidden="true" />
        )}
      </div>
      <EditIsland />
      {popover && (
        <RolePopover
          page={page}
          nodeId={popover.nodeId}
          top={popover.top}
          left={popover.left}
          onClose={() => setPopover(null)}
        />
      )}
      {view === "canvas" && null}
    </div>
  );
}

function CanvasNode({
  page,
  id,
  selectedIds,
  onPick,
  onBadgeClick,
  draggable,
  onDragStart,
  onDropOn,
}: {
  page: Page;
  id: NodeId;
  selectedIds: NodeId[];
  onPick: (e: React.MouseEvent, id: NodeId) => void;
  onBadgeClick: (e: React.MouseEvent, id: NodeId) => void;
  draggable?: boolean;
  onDragStart?: () => void;
  onDropOn?: (id: NodeId) => void;
}) {
  const diagnostics = useAppStore((s) => s.diagnostics);
  const n = page.nodes[id];
  if (!n) return null;
  const diags = diagnostics.filter((d) => d.nodeId === id);
  const err = diags.filter((d) => d.severity === "error").length;
  const warn = diags.filter((d) => d.severity === "warning").length;
  const selected = selectedIds.includes(id);

  return (
    <div
      className="canvas-node"
      data-canvas-node={id}
      data-selected={selected}
      onClick={(e) => onPick(e, id)}
      draggable={draggable}
      onDragStart={draggable ? onDragStart : undefined}
      onDragOver={draggable ? (e) => e.preventDefault() : undefined}
      onDrop={draggable ? () => onDropOn?.(id) : undefined}
      // 포커스 없음 — 내부에 실제 버튼이 있어 중첩 인터랙티브 금지 (axe nested-interactive).
      // 키보드 선택·탐색은 레이어 트리가 정본 경로.
      role="group"
      aria-label={`${spokenNameOf(n, page)}${err ? `, 오류 ${err}개` : ""}${warn ? `, 경고 ${warn}개` : ""}`}
    >
      {(err > 0 || warn > 0 || n.roleStatus === "ambiguous") && (
        <span
          className="node-badges"
          onClick={(e) => (n.roleStatus === "ambiguous" ? onBadgeClick(e, id) : onPick(e, id))}
          role="button"
          tabIndex={0}
          aria-label={n.roleStatus === "ambiguous" ? "역할 미확정 — 지정하려면 Enter" : "진단 보기"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && n.roleStatus === "ambiguous")
              onBadgeClick(e as unknown as React.MouseEvent, id);
          }}
        >
          {err > 0 && <DiagBadge severity="error" count={err} />}
          {warn > 0 && <DiagBadge severity="warning" count={warn} />}
          {n.roleStatus === "ambiguous" && <QuestionBadge />}
        </span>
      )}
      <ComponentRenderer page={page} n={n} onPick={onPick} selectedIds={selectedIds} />
    </div>
  );
}

function slotChildren(page: Page, n: SemanticNode, slotId: string): SemanticNode[] {
  return n.childIds.map((id) => page.nodes[id]).filter((c) => c && c.slotId === slotId);
}

function ComponentRenderer({
  page,
  n,
  onPick,
  selectedIds,
}: {
  page: Page;
  n: SemanticNode;
  onPick: (e: React.MouseEvent, id: NodeId) => void;
  selectedIds: NodeId[];
}) {
  const style = pairStyle(n);
  const variant = n.variant ?? "";

  const Img = ({ node, label }: { node?: SemanticNode; label: string }) =>
    node ? (
      <div
        className="cv-img-placeholder canvas-node"
        data-canvas-node={node.id}
        data-selected={selectedIds.includes(node.id)}
        onClick={(e) => onPick(e, node.id)}
      >
        {node.alt ? `🖼 ${node.alt}` : `🖼 ${label} (alt 없음)`}
      </div>
    ) : null;

  const Text = ({
    node,
    as: Tag,
    className,
  }: {
    node?: SemanticNode;
    as: "h1" | "h2" | "h3" | "p" | "span";
    className?: string;
  }) =>
    node ? (
      <Tag
        className={`canvas-node ${className ?? ""}`}
        data-canvas-node={node.id}
        data-selected={selectedIds.includes(node.id)}
        style={node.colorPair ? pairStyle(node) : undefined}
        onClick={(e) => onPick(e, node.id)}
      >
        {node.content?.trim() || `(${spokenNameOf(node)} 비어 있음)`}
      </Tag>
    ) : null;

  switch (n.componentId) {
    case "hero-banner": {
      const title = slotChildren(page, n, "title")[0];
      const intro = slotChildren(page, n, "intro")[0];
      const cta = slotChildren(page, n, "cta")[0];
      const bg = slotChildren(page, n, "bgImage")[0];
      return (
        <header className={`cv-hero ${variant}`} style={style}>
          {variant === "image-bg" && bg && (
            <div style={{ position: "absolute", inset: 0, opacity: 0.25, pointerEvents: "none" }} className="cv-img-placeholder" />
          )}
          <div style={{ position: "relative" }}>
            <Text node={title} as="h1" />
            <Text node={intro} as="p" />
            {cta && (
              <button
                className="cv-btn canvas-node"
                data-canvas-node={cta.id}
                data-selected={selectedIds.includes(cta.id)}
                style={cta.colorPair ? pairStyle(cta) : { background: "#3E2723", color: "#fff" }}
                onClick={(e) => onPick(e, cta.id)}
              >
                {cta.content?.trim() || "(버튼)"}
              </button>
            )}
          </div>
          {variant === "image-right" && <Img node={bg} label="배경 이미지" />}
        </header>
      );
    }
    case "menu-card-list": {
      const heading = slotChildren(page, n, "heading")[0];
      const cards = slotChildren(page, n, "cards");
      return (
        <section className="cv-menu" style={style} aria-label={n.label}>
          <Text node={heading} as="h2" />
          <ul className={`cv-cards ${variant}`}>
            {cards.map((card) => {
              const photo = card.childIds.map((i) => page.nodes[i]).find((c) => c.slotId === "photo");
              const name = card.childIds.map((i) => page.nodes[i]).find((c) => c.slotId === "name");
              const price = card.childIds.map((i) => page.nodes[i]).find((c) => c.slotId === "price");
              return (
                <li
                  key={card.id}
                  className="cv-card canvas-node"
                  data-canvas-node={card.id}
                  data-selected={selectedIds.includes(card.id)}
                  onClick={(e) => onPick(e, card.id)}
                >
                  <Img node={photo} label="메뉴 사진" />
                  <Text node={name} as="h3" />
                  <Text node={price} as="p" />
                </li>
              );
            })}
          </ul>
        </section>
      );
    }
    case "info-section": {
      const heading = slotChildren(page, n, "heading")[0];
      const address = slotChildren(page, n, "address")[0];
      const hours = slotChildren(page, n, "hours")[0];
      const map = slotChildren(page, n, "map")[0];
      return (
        <section className={`cv-info ${variant}`} style={style} aria-label={n.label}>
          <div>
            <Text node={heading} as="h2" />
            <Text node={address} as="p" />
            <Text node={hours} as="p" />
          </div>
          {map && <Img node={map} label="지도" />}
        </section>
      );
    }
    case "cta-banner": {
      const message = slotChildren(page, n, "message")[0];
      const button = slotChildren(page, n, "button")[0];
      return (
        <aside className={`cv-cta ${variant}`} style={style}>
          <Text node={message} as="p" />
          {button && (
            <button
              className="cv-btn canvas-node"
              data-canvas-node={button.id}
              data-selected={selectedIds.includes(button.id)}
              style={button.colorPair ? pairStyle(button) : { background: "#fff", color: "#3E2723" }}
              onClick={(e) => onPick(e, button.id)}
            >
              {button.content?.trim() || "(버튼)"}
            </button>
          )}
        </aside>
      );
    }
    case "footer": {
      const contact = slotChildren(page, n, "contact")[0];
      const sns = slotChildren(page, n, "snsLinks");
      return (
        <footer className={`cv-footer ${variant}`} style={style}>
          <Text node={contact} as="p" />
          {sns.length > 0 && (
            <nav aria-label="SNS">
              {sns.map((s) => (
                <span key={s.id} style={{ marginRight: 8 }}>{s.content ?? s.label}</span>
              ))}
            </nav>
          )}
        </footer>
      );
    }
    default: {
      // 범용 요소
      const Tag = n.role === "heading" ? (`h${n.headingLevel ?? 2}` as "h2") : "p";
      return (
        <div className="cv-generic" style={style}>
          {n.role === "image" ? (
            <div className="cv-img-placeholder">{n.alt ? `🖼 ${n.alt}` : "🖼 이미지 (alt 없음)"}</div>
          ) : n.role === "group" || n.role === "list" ? (
            <div style={{ display: "flex", flexDirection: n.layout?.direction === "row" ? "row" : "column", gap: 8 }}>
              {n.childIds.map((cid) => (
                <ComponentRenderer key={cid} page={page} n={page.nodes[cid]} onPick={onPick} selectedIds={selectedIds} />
              ))}
            </div>
          ) : (
            <Tag style={{ margin: 0 }}>{n.content?.trim() || `(${spokenNameOf(n)})`}</Tag>
          )}
        </div>
      );
    }
  }
}

/** 피그마식 편집 도구 섬 — 시연용 목업 (mixed-fidelity 저비용 층).
 *  실제 편집은 라이브러리 삽입·트리·속성 패널이 담당. */
const ISLAND_TOOLS = [
  { icon: "➤", label: "선택 도구", active: true },
  { icon: "#", label: "프레임" },
  { icon: "▢", label: "도형" },
  { icon: "✎", label: "펜" },
  { icon: "T", label: "텍스트" },
  { icon: "💬", label: "코멘트" },
  { icon: "⋯", label: "더 보기" },
];

function EditIsland() {
  const announce = useAppStore((s) => s.announce);
  const [toast, setToast] = useState(false);
  const timer = useRef<number | null>(null);
  const mock = () => {
    setToast(true);
    announce("데모를 위한 목업 컨트롤입니다. 편집은 라이브러리와 속성 패널을 쓰세요");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(false), 2200);
  };
  return (
    <div className="edit-island-wrap" onClick={(e) => e.stopPropagation()}>
      {/* 안내는 섬 바로 위 (구석 토스트 금지 — G2-2) */}
      {toast && (
        <div className="island-toast" role="status">
          데모를 위한 목업입니다
        </div>
      )}
      <div className="edit-island" role="toolbar" aria-label="캔버스 도구 (데모 목업)">
        {ISLAND_TOOLS.map((t) => (
          <button
            key={t.label}
            className="island-btn"
            data-active={t.active || undefined}
            aria-label={`${t.label} — 데모 목업`}
            onClick={mock}
          >
            <span aria-hidden="true">{t.icon}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 물음표 배지 팝오버 — 1위 프리셀렉트, Enter 확정 (B5) */
function RolePopover({
  page,
  nodeId,
  top,
  left,
  onClose,
}: {
  page: Page;
  nodeId: NodeId;
  top: number;
  left: number;
  onClose: () => void;
}) {
  const commit = useAppStore((s) => s.commit);
  const announce = useAppStore((s) => s.announce);
  const n = page.nodes[nodeId];
  const candidates: RoleCandidate[] =
    (n.roleCandidates as RoleCandidate[]) ?? [
      { role: "heading", level: 2, confidence: 0.7 },
      { role: "paragraph", confidence: 0.3 },
    ];
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 배지 클릭 직후 포커스 경쟁 회피 — 다음 프레임에 강제 포커스 (Enter 확정 보장)
    const raf = requestAnimationFrame(() => ref.current?.focus());
    announce(
      `역할 지정. 추천 1위 ${candidates[0].role}${candidates[0].level ? ` h${candidates[0].level}` : ""}. Enter로 확정.`
    );
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = (c: RoleCandidate) => {
    const next = patchNode(page, nodeId, {
      role: c.role,
      headingLevel: (c.level as 1 | 2 | 3 | 4 | 5 | 6 | undefined) ?? undefined,
      roleStatus: "confirmed",
    });
    commit(next, "역할 확정", [nodeId]);
    announce(speech.roleConfirmed(`${c.role}${c.level ? ` h${c.level}` : ""}`));
    onClose();
  };

  return (
    <div
      className="role-popover"
      style={{ top, left }}
      role="listbox"
      aria-label="역할 후보"
      tabIndex={0}
      ref={ref}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
        if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, candidates.length - 1));
        else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
        else if (e.key === "Enter") confirm(candidates[active]);
        else if (e.key === "Escape") onClose();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) onClose();
      }}
    >
      {candidates.map((c, i) => (
        <div
          key={`${c.role}-${c.level ?? ""}`}
          role="option"
          aria-selected={i === active}
          onMouseEnter={() => setActive(i)}
          onClick={() => confirm(c)}
        >
          {c.role}
          {c.level ? ` h${c.level}` : ""} {i === 0 ? "(추천됨)" : ""} — {(c.confidence * 100).toFixed(0)}%
        </div>
      ))}
    </div>
  );
}
