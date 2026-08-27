// 컴포넌트 라이브러리 — 디자인 시스템에서 직접 (spec §2-2)
// Structure: 클릭/Enter로 삽입. Canvas: 드래그해서 캔버스에 드랍 or 클릭 삽입.
import { useEffect, useRef, useState } from "react";
import { designSystem } from "../ds/designSystem";
import { useAppStore } from "../store/useAppStore";
import { createComponentInstance, createGenericElement, insertNodes } from "../model/operations";
import { speech } from "../speech/strings";
import type { InsertChoice } from "./InsertMenu";

export const DRAG_MIME = "application/x-a11y-component";

const COMPONENTS: InsertChoice[] = designSystem.components.map((c) => ({
  type: "component",
  id: c.id,
  spokenName: c.spokenName,
}));
const GENERICS: InsertChoice[] = designSystem.genericElements
  .filter((g) => !["text", "url"].includes(g.kind))
  .map((g) => ({ type: "generic", id: g.kind, spokenName: g.spokenName }));

export function insertChoiceAtEnd(choice: InsertChoice) {
  const s = useAppStore.getState();
  const page = s.getPage();
  if (choice.type === "component") {
    const { nodes, rootId, slotCount } = createComponentInstance(choice.id);
    const next = insertNodes(page, nodes, rootId, { parentId: null });
    s.commit(next, "삽입");
    s.announce(speech.inserted(choice.spokenName, `슬롯 ${slotCount}개 필수`));
    s.select([rootId]);
    s.setFocused(rootId);
  } else {
    const el = createGenericElement(choice.id, { level: 2 });
    const next = insertNodes(page, [el], el.id, { parentId: null });
    s.commit(next, "삽입");
    s.select([el.id]);
    s.setFocused(el.id);
    // 텍스트성 요소 → 트리에서 즉시 인라인 편집
    if (["heading", "paragraph", "button", "link"].includes(el.role)) {
      s.requestEdit(el.id);
      s.announce(speech.inserted(choice.spokenName, "내용 입력. 저장 Enter"));
    } else {
      s.announce(speech.inserted(choice.spokenName));
    }
  }
}

const ALL_ITEMS = [...COMPONENTS, ...GENERICS];

function LibItem({
  choice,
  draggable,
  idx,
  active,
  onActivate,
}: {
  choice: InsertChoice;
  draggable: boolean;
  idx: number;
  active: boolean;
  onActivate: (i: number) => void;
}) {
  return (
    <li>
      <button
        className="lib-item"
        data-lib-idx={idx}
        tabIndex={active ? 0 : -1}
        draggable={draggable}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_MIME, JSON.stringify(choice));
          e.dataTransfer.effectAllowed = "copy";
        }}
        onClick={() => insertChoiceAtEnd(choice)}
        onFocus={() => onActivate(idx)}
        aria-label={`${choice.spokenName} 삽입`}
      >
        <span aria-hidden="true" className="lib-icon">{choice.type === "component" ? "▦" : "＋"}</span>
        {choice.spokenName}
      </button>
    </li>
  );
}

export function LibraryPanel({ draggable = false, defaultOpen = true }: { draggable?: boolean; defaultOpen?: boolean }) {
  // 라이브러리 전체 = Tab 정지점 1개, 내부는 ↑/↓ (영역 간 Tab 규칙 유지 — spec §3-1)
  const dsId = useAppStore((s) => s.project.designSystemId);
  const hasDS = dsId !== "none"; // 빈 프로젝트 = 디자인 시스템 미연결
  const items = hasDS ? ALL_ITEMS : GENERICS;
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(defaultOpen);
  const rootRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => setOpen(defaultOpen), [defaultOpen]); // 뷰 전환 시 기본값 동기화

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const t = e.target as HTMLElement;
    if (!t.classList.contains("lib-item")) return;
    e.preventDefault();
    const next = e.key === "ArrowDown" ? Math.min(active + 1, items.length - 1) : Math.max(active - 1, 0);
    setActive(next);
    rootRef.current?.querySelector<HTMLElement>(`[data-lib-idx="${next}"]`)?.focus();
  };

  return (
    <details
      className="library-panel"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <summary className="panel-heading" style={{ cursor: "pointer" }}>라이브러리</summary>
      <p className="panel-hint">
        {draggable ? "캔버스로 드래그하거나 클릭해서 삽입" : "화살표로 이동, Enter로 삽입. 트리에서는 Space 또는 Cmd+Enter."}
      </p>
      {hasDS && (
        <>
          <h2 className="group-label">디자인 시스템</h2>
          <ul className="lib-list">
            {COMPONENTS.map((c, i) => (
              <LibItem key={c.id} choice={c} draggable={draggable} idx={i} active={active === i} onActivate={setActive} />
            ))}
          </ul>
        </>
      )}
      <h2 className="group-label">{hasDS ? "다른 컴포넌트 추가하기" : "기본 요소 (디자인 시스템 미연결)"}</h2>
      <ul className="lib-list">
        {GENERICS.map((c, i) => {
          const idx = (hasDS ? COMPONENTS.length : 0) + i;
          return (
            <LibItem key={c.id} choice={c} draggable={draggable} idx={idx} active={active === idx} onActivate={setActive} />
          );
        })}
      </ul>
    </details>
  );
}
