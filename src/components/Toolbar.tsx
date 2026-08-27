// 상단 툴바 — 뷰 전환, 렌즈, "시각 디자인 생성", 설정
import { useState } from "react";
import { useAppStore, type Lens, type ViewMode } from "../store/useAppStore";
import { generateLayout, summarize, aiErrorMessage, generateBrandTokens } from "../ai/calls";
import { speech } from "../speech/strings";
import { patchNode } from "../model/operations";
import { SettingsDialog } from "./SettingsDialog";
import { applyBrandTokens } from "../ds/designSystem";
import { openPreview } from "../model/exportHtml";
import type { Project } from "../types/model";

/** 프로젝트 JSON 다운로드 (API 키 절대 미포함 — data-model.md 저장 규칙) */
function saveProject() {
  const s = useAppStore.getState();
  const blob = new Blob([JSON.stringify(s.project, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${s.project.pages[0]?.name ?? "project"}.json`;
  a.click();
  URL.revokeObjectURL(url);
  s.announce("저장했습니다. 프로젝트 파일 다운로드");
}

function loadProject() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    const s = useAppStore.getState();
    try {
      const proj = JSON.parse(await file.text()) as Project;
      if (!proj.pages?.length) throw new Error("invalid");
      s.replaceProject(proj);
      s.announce("열었습니다. 프로젝트");
    } catch {
      s.announce("할 수 없습니다. 프로젝트 파일이 아닙니다", "assertive");
    }
  };
  input.click();
}

const VIEWS: { id: ViewMode; label: string }[] = [
  { id: "structure", label: "Structure" },
  { id: "dual", label: "Dual" },
  { id: "canvas", label: "Canvas" },
];

const LENSES: { id: Lens; label: string }[] = [
  { id: "none", label: "일반" },
  { id: "protanopia", label: "적색맹" },
  { id: "deuteranopia", label: "녹색맹" },
  { id: "tritanopia", label: "청색맹" },
  { id: "blur", label: "저시력 blur" },
  { id: "lowcontrast", label: "저대비" },
  { id: "invert", label: "반전" },
];

export function Toolbar() {
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const lens = useAppStore((s) => s.lens);
  const setLens = useAppStore((s) => s.setLens);
  const announce = useAppStore((s) => s.announce);
  const apiKey = useAppStore((s) => s.apiKey);
  const ctx = useAppStore((s) => s.project.context);
  const commit = useAppStore((s) => s.commit);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dsPromptOpen, setDsPromptOpen] = useState(false);

  const doGenerate = async () => {
    const s = useAppStore.getState();
    const page = s.getPage();
    if (page.rootIds.length === 0) {
      announce("페이지 비어 있음. 먼저 구조를 만드세요.", "assertive");
      return;
    }
    // DS 없음: 컨텍스트 기반 생성 제안 모달
    if (s.project.designSystemId === "none") {
      setDsPromptOpen(true);
      announce("선택된 디자인 시스템이 없습니다. 생성 여부를 물어봅니다");
      return;
    }
    setBusy(true);
    announce(speech.aiGenerating());
    try {
      // 같은 프로젝트 다른 페이지들의 스타일 요약 → 새 페이지도 기존 톤에 맞춰 생성
      const styleRef = s.project.pages
        .filter((p) => p.id !== page.id && p.rootIds.length > 0)
        .map((p) =>
          `${p.name}: ` +
          p.rootIds
            .map((id) => p.nodes[id])
            .filter((n) => n.componentId)
            .map((n) => `${n.componentId}(${n.variant}, ${n.colorPair ? `${n.colorPair.fg}/${n.colorPair.bg}` : "색 미지정"})`)
            .join(", ")
        )
        .join(" | ");
      const decisions = await generateLayout(apiKey, page, ctx, styleRef || undefined);
      const hasComponents = page.rootIds.some((id) => page.nodes[id]?.kind === "component");
      if (!hasComponents) {
        // 범용 요소만 있는 페이지: variant·색 결정 대상이 없음 — 요약만 발화
        const subtreeOnly = page.rootIds.map((id) => {
          const n = page.nodes[id];
          return { role: n.role, content: (n.content ?? "").slice(0, 40) };
        });
        try {
          const sum = await summarize(apiKey, ctx, subtreeOnly, false);
          announce(`시각 결정 대상 없음 — 디자인 시스템 컴포넌트가 없는 페이지. 구조 요약: ${sum}`);
        } catch {
          announce("시각 결정 대상 없음. 디자인 시스템 컴포넌트를 넣으면 variant·색을 생성합니다");
        }
        setBusy(false);
        return;
      }
      let next = page;
      for (const d of decisions) {
        if (!next.nodes[d.nodeId]) continue;
        next = patchNode(next, d.nodeId, { variant: d.variant, colorPair: d.colorPair });
      }
      commit(next, "시각 디자인 생성");
      // 역방향 발화 서술 (호출 6 재사용)
      const subtree = next.rootIds.map((id) => {
        const n = next.nodes[id];
        return { componentId: n.componentId, variant: n.variant, colorPair: n.colorPair };
      });
      let summary: string;
      try {
        summary = await summarize(apiKey, ctx, subtree, true);
      } catch {
        summary = "레이아웃을 적용했습니다.";
      }
      announce(speech.aiGenerated(summary));
      if (view === "structure") setView("dual");
    } catch (e) {
      announce(aiErrorMessage(e), "assertive");
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="toolbar">
      <h1 className="visually-hidden">접근성 하이브리드 디자인 툴</h1>
      <button
        className="btn"
        aria-label="홈으로 — 파일 선택 화면"
        title="홈으로 (작업 내용은 메모리에 유지 — 영구 보관은 '저장')"
        onClick={() => {
          useAppStore.getState().setStarted(false);
          announce("홈 화면. 파일을 선택하세요");
        }}
      >
        ⌂ 홈
      </button>
      <div className="toolbar-group segmented" role="group" aria-label="뷰 전환">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            className="btn"
            aria-pressed={view === v.id}
            onClick={() => {
              setView(v.id);
              announce(`${v.label} 뷰.`);
            }}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="toolbar-group">
        <label htmlFor="lens-select" style={{ fontSize: "0.85em", color: "var(--ui-text-muted)" }}>
          렌즈
        </label>
        <select
          id="lens-select"
          value={lens}
          onChange={(e) => {
            setLens(e.target.value as Lens);
            const l = LENSES.find((x) => x.id === e.target.value);
            announce(`렌즈: ${l?.label}.`);
          }}
        >
          {LENSES.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </div>

      <span className="spacer" />

      <button
        className="btn btn-primary"
        onClick={doGenerate}
        disabled={busy}
        title="OpenAI API로 각 컴포넌트의 variant·색 조합을 결정합니다. 키 없으면 목업 응답."
      >
        {busy ? "AI 생성 중…" : "AI로 시각 디자인 생성"}
      </button>
      {!apiKey && <span style={{ fontSize: "0.8em", color: "var(--ui-text-muted)" }}>목업 모드</span>}
      <button className="btn" onClick={() => openPreview(useAppStore.getState().getPage())}>
        프리뷰
      </button>
      <button className="btn" onClick={saveProject}>저장</button>
      <button className="btn" onClick={loadProject}>열기</button>
      <button className="btn" onClick={() => setSettingsOpen(true)}>설정</button>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {dsPromptOpen && (
        <DsConnectDialog
          hasKey={!!apiKey}
          onConfirm={async () => {
            const s = useAppStore.getState();
            try {
              const gen = await generateBrandTokens(apiKey, ctx); // 키 없으면 데모 DS
              applyBrandTokens(gen.tokens, gen.name);
              s.setDesignSystemId(apiKey ? "generated" : "warm-grounds");
              setDsPromptOpen(false);
              const tokenDesc = apiKey
                ? ` 색 토큰: 배경 ${gen.tokens.cream}, 텍스트 ${gen.tokens.espresso}, 강조 ${gen.tokens.caramel}, 보조 ${gen.tokens.leaf}.`
                : "";
              announce(
                `생성했습니다. ${gen.name} 디자인 시스템.${tokenDesc} 라이브러리에 컴포넌트 5종 — 넣은 뒤 다시 생성하세요`
              );
            } catch (e) {
              setDsPromptOpen(false);
              announce(aiErrorMessage(e), "assertive");
            }
          }}
          onCancel={() => {
            setDsPromptOpen(false);
            announce("취소했습니다. 디자인 시스템 없이 계속");
          }}
        />
      )}
    </header>
  );
}

/** DS 없음 → 컨텍스트 기반 생성 제안. 키 있으면 실제 AI 팔레트 생성, 없으면 데모 DS */
function DsConnectDialog({
  hasKey,
  onConfirm,
  onCancel,
}: {
  hasKey: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}) {
  const ctx = useAppStore((s) => s.project.context);
  const [busy, setBusy] = useState(false);
  const ref = (el: HTMLDialogElement | null) => {
    if (el && !el.open) el.showModal();
  };
  return (
    <dialog
      className="app-dialog"
      ref={ref}
      aria-label="디자인 시스템 생성 제안"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 style={{ marginTop: 0 }}>디자인 시스템이 없습니다</h2>
      <p>
        시각 디자인 생성은 디자인 시스템의 컴포넌트(variant·색 토큰) 위에서 동작합니다.
        현재 프로젝트에는 선택된 디자인 시스템이 없습니다.
      </p>
      <p>
        컨텍스트("{ctx.purpose}", "{ctx.tone}")에 맞는 디자인 시스템을 생성할까요?{" "}
        {hasKey ? (
          <>
            AI가 브랜드 색 팔레트를 생성하고, 대비는 코드가 재검증합니다. 컴포넌트 구조
            5종(히어로·카드 목록·안내·CTA·푸터)이 그 팔레트로 동작합니다.
          </>
        ) : (
          <>
            목업 모드(키 없음)라 데모 팔레트 <strong>Warm Grounds</strong>가 사용됩니다.
            설정에서 API 키를 넣으면 컨텍스트 기반 팔레트를 실제로 생성합니다.
          </>
        )}
      </p>
      <div className="dialog-actions">
        <button className="btn" onClick={onCancel} disabled={busy}>취소 (Esc)</button>
        <button
          className="btn btn-primary"
          autoFocus
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
          }}
        >
          {busy ? "생성 중…" : "생성하고 계속 (Enter)"}
        </button>
      </div>
    </dialog>
  );
}
