// 진입 화면 — 피그마 홈 레이아웃: 좌 사이드바 / 상단 바 / 파일 그리드. 새 파일 = 모달.
// 사이드바 탐색 항목은 데모 목업 (클릭 시 안내). 키보드·스크린리더 완전 접근.
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { buildSampleProject } from "../model/sampleProject";
import { SettingsDialog } from "./SettingsDialog";
import type { ProjectContext } from "../types/model";

const SIDEBAR_ITEMS = ["최근 항목", "초안", "모든 폴더", "리소스", "휴지통"];

export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const replaceProject = useAppStore((s) => s.replaceProject);
  const announce = useAppStore((s) => s.announce);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const hasWork = useAppStore((s) => s.project.pages.some((p) => p.rootIds.length > 0));

  const mock = () => announce("데모를 위한 목업 메뉴입니다");

  const openExisting = () => {
    replaceProject(buildSampleProject());
    announce("열었습니다. 웜 그라운즈 카페 사이트. 페이지 3개 — 홈, 메뉴 소개, 신메뉴 상세. 홈에 문제 3개");
    useAppStore.getState().setView("canvas");
    onDone();
  };

  return (
    <div className="home-shell">
      {/* 좌 사이드바 (피그마 홈) */}
      <nav className="home-sidebar" aria-label="홈 탐색">
        <div className="home-user">
          <span className="home-avatar" aria-hidden="true">A</span>
          <strong>접근성 디자인 툴</strong>
        </div>
        <input
          type="search"
          aria-label="검색 (데모 목업)"
          placeholder="검색"
          onFocus={mock}
          readOnly
        />
        <ul>
          {SIDEBAR_ITEMS.map((label) => (
            <li key={label}>
              <button className="home-nav-item" onClick={mock}>
                {label}
              </button>
            </li>
          ))}
        </ul>
        <div className="home-sidebar-bottom">
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            설정 — API 키·테마·배율
          </button>
        </div>
      </nav>

      {/* 메인 */}
      <main className="home-main">
        <header className="home-topbar">
          <h1 style={{ fontSize: "1.1rem", margin: 0 }}>팀 폴더</h1>
          <span style={{ flex: 1 }} />
          <button className="btn btn-primary" onClick={() => setNewFileOpen(true)}>
            ＋ 만들기
          </button>
        </header>
        <p className="panel-hint" style={{ margin: "0 0 12px" }}>
          구조(Structure)와 시각(Canvas)을 동등한 1급 소스로 두는 웹 디자인 툴. 키 없이도
          체험 가능(목업 모드), API 키 입력 시 실제 AI 동작.
        </p>

        <div className="home-grid">
          {hasWork && (
            <button
              className="home-card"
              autoFocus
              onClick={() => {
                announce("돌아왔습니다. 작업 중이던 파일");
                onDone();
              }}
              aria-label="작업 중이던 파일로 돌아가기 — 편집 내용 유지"
            >
              <span className="home-card-thumb home-card-thumb-empty" aria-hidden="true">↩</span>
              <span className="home-card-title">작업 중이던 파일</span>
              <span className="home-card-meta">편집 내용 그대로 돌아가기</span>
            </button>
          )}

          <button
            className="home-card"
            autoFocus={!hasWork}
            onClick={openExisting}
            aria-label="기존 파일 열기. 웜 그라운즈 카페 사이트, 페이지 3개. 기존 페이지 스타일에 맞춰 이어서 편집"
          >
            <span className="home-card-thumb" aria-hidden="true">
              <span style={{ background: "#3E2723", color: "#FAF3E7" }}>웜 그라운즈</span>
              <span style={{ background: "#FAF3E7", color: "#3E2723" }}>오늘의 메뉴</span>
              <span style={{ background: "#4E6E58", color: "#fff" }}>방문 유도</span>
            </span>
            <span className="home-card-title">웜 그라운즈 카페 사이트</span>
            <span className="home-card-meta">
              페이지 3개 · 홈, 메뉴 소개, 신메뉴 상세
              <br />
              기존 스타일에 맞춰 이어서 편집
            </span>
          </button>

          <button
            className="home-card"
            onClick={() => setNewFileOpen(true)}
            aria-label="새 파일. 프로젝트 컨텍스트를 정의하고 빈 페이지에서 시작"
          >
            <span className="home-card-thumb home-card-thumb-empty" aria-hidden="true">＋</span>
            <span className="home-card-title">새 파일</span>
            <span className="home-card-meta">
              용도·타깃·톤을 먼저 정의
              <br />그 내용 기반으로 AI가 동작
            </span>
          </button>
        </div>
      </main>

      {newFileOpen && <NewFileModal onClose={() => setNewFileOpen(false)} onDone={onDone} />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

/** 새 파일 모달 — 프로젝트 컨텍스트 (자유 텍스트, 채팅 아님 — F3).
 *  새 파일 = 빈 프로젝트: 디자인 시스템 없음(범용 요소만) */
function NewFileModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const replaceProject = useAppStore((s) => s.replaceProject);
  const announce = useAppStore((s) => s.announce);
  const setApiKey = useAppStore((s) => s.setApiKey);
  const apiKey = useAppStore((s) => s.apiKey);
  const [pageName, setPageName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [target, setTarget] = useState("");
  const [tone, setTone] = useState("");
  const [description, setDescription] = useState("");
  const [key, setKey] = useState(apiKey ?? "");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const ctx: ProjectContext = {
      purpose: purpose.trim() || "웹 페이지 제작",
      target: target.trim() || "일반 방문자",
      tone: tone.trim() || "명료하고 간결",
      description: description.trim() || undefined,
    };
    setApiKey(key.trim() || null);
    const name = pageName.trim() || "페이지 1";
    replaceProject({
      id: `proj-${Date.now().toString(36)}`,
      context: ctx,
      designSystemId: "none",
      pages: [
        { id: "page-1", name, description: ctx.description, linkedPageIds: [], rootIds: [], nodes: {} },
      ],
    });
    announce(
      `프로젝트 시작. 페이지 '${name}'. 용도 ${ctx.purpose}. 디자인 시스템 없음 — 범용 요소로 조립. Space로 시작`
    );
    useAppStore.getState().setView("structure");
    onDone();
  };

  return (
    <dialog
      className="app-dialog"
      ref={ref}
      aria-label="새 파일 — 프로젝트 컨텍스트"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={submit}>
        <h2 style={{ marginTop: 0 }}>새 파일 — 프로젝트 컨텍스트</h2>
        <p style={{ color: "var(--ui-text-muted)", marginTop: 0 }}>
          이후 모든 AI 생성(레이아웃, alt, 추천)이 이 내용을 참조합니다. 짧게 적어도 됩니다.
        </p>
        <div className="form-grid">
          <div className="props-field">
            <label htmlFor="ctx-page">첫 페이지 이름</label>
            <input id="ctx-page" autoFocus value={pageName} onChange={(e) => setPageName(e.target.value)} placeholder="예: 홈" />
          </div>
          <div className="props-field">
            <label htmlFor="ctx-purpose">용도 — 무엇을 만드나요?</label>
            <input id="ctx-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="예: 카페 홍보 랜딩 페이지" />
          </div>
          <div className="props-field">
            <label htmlFor="ctx-target">타깃 — 누가 보나요?</label>
            <input id="ctx-target" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="예: 근처 직장인" />
          </div>
          <div className="props-field">
            <label htmlFor="ctx-tone">톤 — 어떤 느낌인가요?</label>
            <input id="ctx-tone" value={tone} onChange={(e) => setTone(e.target.value)} placeholder="예: 따뜻하고 간결" />
          </div>
          <div className="props-field">
            <label htmlFor="ctx-key">OpenAI API 키 (선택 — 없으면 목업 모드. 메모리에만 보관)</label>
            <input id="ctx-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-… (나중에 설정에서도 가능)" />
          </div>
          <div className="props-field">
            <label htmlFor="ctx-desc">짧은 서술 (선택)</label>
            <input id="ctx-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="예: 오늘 볶은 원두를 강조하고 싶어요" />
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={onClose}>취소 (Esc)</button>
            <button type="submit" className="btn btn-primary">시작 (Enter)</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
