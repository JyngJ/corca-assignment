// Space 삽입 메뉴 — 2단 구조 (DS 컴포넌트 / 범용 요소), 타이핑 필터, 트리거 옆 팝오버 (G2-4)
import { useEffect, useMemo, useRef, useState } from "react";
import { designSystem } from "../ds/designSystem";
import { useAppStore } from "../store/useAppStore";

export interface InsertChoice {
  type: "component" | "generic";
  id: string; // componentId 또는 generic kind
  spokenName: string;
  level?: number; // heading
}

const GENERIC_CHOICES: InsertChoice[] = designSystem.genericElements
  .filter((g) => g.kind !== "text" && g.kind !== "url")
  .flatMap((g): InsertChoice[] => {
    if (g.kind === "heading") {
      return (g.params?.level ?? [2]).map((lv) => ({
        type: "generic",
        id: "heading",
        spokenName: `제목 h${lv}`,
        level: lv,
      }));
    }
    return [{ type: "generic", id: g.kind, spokenName: g.spokenName }];
  });

const COMPONENT_CHOICES: InsertChoice[] = designSystem.components.map((c) => ({
  type: "component",
  id: c.id,
  spokenName: c.spokenName,
}));


/** 한글 IME 조합 중 keydown(Enter 등)은 무시 — 조합 확정과 명령 혼동 방지 */
function isComposingEvent(e: React.KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
}

export function InsertMenu({
  anchor,
  recommended,
  onPick,
  onClose,
}: {
  anchor: { top: number; left: number };
  recommended?: InsertChoice[]; // 호출 5 결과 (Phase 4)
  onPick: (c: InsertChoice) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const hasDS = useAppStore((s) => s.project.designSystemId) !== "none";
  const groups = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const match = (c: InsertChoice) => !f || c.spokenName.toLowerCase().includes(f);
    const rec = (recommended ?? []).filter((c) => match(c) && (hasDS || c.type !== "component"));
    const comps = hasDS ? COMPONENT_CHOICES.filter(match) : [];
    const gens = GENERIC_CHOICES.filter(match);
    return { rec, comps, gens, flat: [...rec, ...comps, ...gens] };
  }, [filter, recommended, hasDS]);

  // 발화는 combobox의 aria-activedescendant가 담당 — live 없음 (speech-spec 채널 ①)
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [filter]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isComposingEvent(e)) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, groups.flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = groups.flat[active];
      if (item) onPick(item);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const renderGroup = (label: string, items: InsertChoice[], offset: number) =>
    items.length > 0 && (
      <>
        <div className="group-label" role="presentation">{label}</div>
        {items.map((c, i) => (
          <li
            key={`${c.type}-${c.id}-${c.level ?? ""}`}
            role="option"
            id={`insert-opt-${offset + i}`}
            data-idx={offset + i}
            aria-selected={active === offset + i}
            onMouseEnter={() => setActive(offset + i)}
            // mousedown에서 blur 방지 — blur가 메뉴를 먼저 닫아 클릭이 증발하는 버그 수정
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(c)}
          >
            {c.spokenName}
          </li>
        ))}
      </>
    );

  return (
    <div
      className="insert-menu"
      role="dialog"
      aria-modal="true"
      aria-label="컴포넌트 삽입 — 현재 위치 아래에 추가"
      style={{ top: anchor.top, left: anchor.left }}
      onKeyDown={onKeyDown}
    >
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="insert-listbox"
        aria-activedescendant={groups.flat[active] ? `insert-opt-${active}` : undefined}
        aria-label="삽입할 컴포넌트 검색"
        placeholder="타이핑으로 필터…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        onBlur={(e) => {
          // 메뉴 안 클릭은 유지
          if (!e.relatedTarget || !(e.currentTarget.parentElement?.contains(e.relatedTarget as Node))) {
            onClose();
          }
        }}
      />
      <ul id="insert-listbox" role="listbox" ref={listRef} aria-label="삽입 메뉴">
        {renderGroup("추천", groups.rec, 0)}
        {renderGroup("디자인 시스템 컴포넌트", groups.comps, groups.rec.length)}
        {renderGroup("다른 컴포넌트 추가하기", groups.gens, groups.rec.length + groups.comps.length)}
        {groups.flat.length === 0 && (
          <li role="option" aria-selected="false" aria-disabled="true">일치 항목 없음</li>
        )}
      </ul>
    </div>
  );
}
