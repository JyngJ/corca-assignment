// 페이지 목록 — 피그마 페이지 패널. 전환 + 새 페이지 추가
import { useState } from "react";
import { useAppStore } from "../store/useAppStore";

export function PageList() {
  const pages = useAppStore((s) => s.project.pages);
  const currentPageId = useAppStore((s) => s.currentPageId);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const addPage = useAppStore((s) => s.addPage);
  const announce = useAppStore((s) => s.announce);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const submit = () => {
    const n = name.trim();
    if (!n) {
      setAdding(false);
      return;
    }
    addPage(n);
    setAdding(false);
    setName("");
    announce(`추가했습니다. 페이지 '${n}'. 비어 있음 — 기존 페이지 스타일에 맞춰 생성됩니다`);
  };

  return (
    <section className="page-list" aria-label="페이지">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h2 className="panel-heading" style={{ margin: 0 }}>페이지</h2>
        <button className="btn" onClick={() => setAdding(true)} aria-label="새 페이지 추가">＋</button>
      </div>
      <ul>
        {pages.map((p) => (
          <li key={p.id}>
            <button
              className="page-item"
              aria-current={p.id === currentPageId ? "page" : undefined}
              data-current={p.id === currentPageId}
              onClick={() => {
                setCurrentPage(p.id);
                announce(`페이지 전환. ${p.name}${p.rootIds.length === 0 ? ", 비어 있음" : `, 섹션 ${p.rootIds.length}개`}`);
              }}
            >
              {p.name}
              {p.rootIds.length === 0 && <span className="page-empty-dot" title="비어 있음"> ·빈 페이지</span>}
            </button>
          </li>
        ))}
        {adding && (
          <li>
            <input
              className="inline-edit"
              autoFocus
              aria-label="새 페이지 이름. 저장은 Enter, 취소는 Esc"
              placeholder="페이지 이름"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") submit();
                else if (e.key === "Escape") setAdding(false);
              }}
              onBlur={submit}
            />
          </li>
        )}
      </ul>
    </section>
  );
}
