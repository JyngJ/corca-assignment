import { useEffect } from "react";
import { speech, shortcutHelp } from "./speech/strings";
import { Toolbar } from "./components/Toolbar";
import { StructureTree } from "./components/StructureTree";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { ProblemsPanel } from "./components/ProblemsPanel";
import { LiveRegion } from "./components/LiveRegion";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { CanvasView } from "./components/CanvasView";
import { LibraryPanel } from "./components/LibraryPanel";
import { PageList } from "./components/PageList";
import { useAppStore } from "./store/useAppStore";

export default function App() {
  const started = useAppStore((s) => s.started);
  const setStarted = useAppStore((s) => s.setStarted);
  const view = useAppStore((s) => s.view);

  // 전역 Cmd+Z / Cmd+Shift+Z (G5-5) + ? 도움말 — 트리가 이미 처리한 이벤트는 건너뜀
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement;
      const inTextField = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable;

      // ?: 현재 컨텍스트의 단축키 낭독 (텍스트 입력 중 제외)
      if (e.key === "?" && !inTextField && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        const s = useAppStore.getState();
        let help: string;
        if (document.querySelector(".insert-menu")) help = shortcutHelp.insertMenu;
        else if (t.closest?.('[role="tree"]')) help = shortcutHelp.tree;
        else if (t.closest?.(".canvas-wrap")) help = shortcutHelp.canvas;
        else help = shortcutHelp.global;
        s.announce(help);
        return;
      }

      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (inTextField) return;
      e.preventDefault();
      const s = useAppStore.getState();
      const label = e.shiftKey ? s.redo() : s.undo();
      if (label) s.announce(e.shiftKey ? speech.redone(label) : speech.undone(label));
      else s.announce(e.shiftKey ? "다시 실행할 것 없음" : "취소할 것 없음");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 영역 이동 발화: 포커스가 다른 패널로 넘어가면 "{영역} 영역" (같은 영역 내 이동은 침묵)
  useEffect(() => {
    let lastRegion = "";
    const regionOf = (el: HTMLElement): string => {
      if (el.closest(".insert-menu, dialog")) return ""; // 모달은 자체 발화
      if (el.closest(".library-panel")) return "라이브러리";
      if (el.closest('[role="tree"]')) return "구조 트리";
      if (el.closest(".canvas-wrap")) return "캔버스";
      if (el.closest(".panel-right")) return "속성";
      if (el.closest(".problems-panel")) return "문제 패널";
      if (el.closest(".toolbar")) return "툴바";
      return "";
    };
    const onFocusIn = (e: FocusEvent) => {
      const region = regionOf(e.target as HTMLElement);
      if (region && region !== lastRegion) {
        lastRegion = region;
        useAppStore.getState().announce(`${region} 영역`);
      } else if (region) {
        lastRegion = region;
      }
    };
    window.addEventListener("focusin", onFocusIn);
    return () => window.removeEventListener("focusin", onFocusIn);
  }, []);

  if (!started) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <div style={{ flex: 1, minHeight: 0 }}>
          <WelcomeScreen onDone={() => setStarted(true)} />
        </div>
        <LiveRegion />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Toolbar />
      <div className="app-main">
        {/* 좌측: 라이브러리 + 레이어 (레이어 트리 = semantic 트리) */}
        <nav className="panel panel-left" aria-label="페이지, 라이브러리와 레이어">
          <PageList />
          {/* 라이브러리 기본 열림 — 캔버스에서도 즉시 드래그/클릭 삽입 */}
          <LibraryPanel draggable={view !== "structure"} defaultOpen />
          {/* Canvas/Dual: 좌측 레이어 탭 = Structure 트리 (같은 편집기) */}
          {view !== "structure" && (
            <>
              <h2 className="panel-heading" style={{ padding: "8px 8px 0" }}>레이어</h2>
              <StructureTree variant="layers" />
            </>
          )}
        </nav>

        {/* 중앙 */}
        <main className="center-view">
          {view === "structure" && (
            <section aria-label="Structure 편집기" style={{ maxWidth: 720, margin: "0 auto", padding: 12 }}>
              <StructureTree />
              {/* 반투명 단축키 힌트 — 장식용. 발화는 ? 키가 담당 (이중 발화 방지) */}
              <div className="shortcut-hints" aria-hidden="true">
                <span><kbd>↑↓←→</kbd>탐색</span>
                <span><kbd>Space</kbd>아래에 삽입</span>
                <span><kbd>Enter</kbd>내용 편집</span>
                <span><kbd>Delete</kbd>삭제</span>
                <span><kbd>Alt+↑↓</kbd>순서 이동</span>
                <span><kbd>Cmd+↑↓</kbd>제목 레벨</span>
                <span><kbd>Shift+↑↓</kbd>다중 선택</span>
                <span><kbd>Cmd+G</kbd>묶기</span>
                <span><kbd>Cmd+Z</kbd>실행 취소</span>
                <span><kbd>Alt+S</kbd>요약 발화</span>
                <span><kbd>Alt+R</kbd>남은 작업</span>
                <span><kbd>?</kbd>단축키 도움말</span>
              </div>
            </section>
          )}
          {view === "canvas" && <CanvasView />}
          {view === "dual" && (
            // Dual: 좌 Structure 편집기 / 우 캔버스 분할 (spec §4B). 좌측 패널 레이어와 같은 모델
            <div style={{ display: "flex", height: "100%", minWidth: 0 }}>
              <section
                aria-label="Structure 편집기"
                style={{
                  width: "38%",
                  minWidth: 260,
                  overflow: "auto",
                  borderRight: "1px solid var(--ui-border)",
                  padding: 8,
                }}
              >
                <StructureTree />
              </section>
              <div style={{ flex: 1, minWidth: 0, overflow: "auto" }}>
                <CanvasView />
              </div>
            </div>
          )}
        </main>

        {/* 우측: 속성 */}
        <aside className="panel panel-right" aria-label="속성">
          <PropertiesPanel />
        </aside>
      </div>
      <ProblemsPanel />
      <LiveRegion />
    </div>
  );
}
