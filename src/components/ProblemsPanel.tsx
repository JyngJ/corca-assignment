// Problems 패널 — VSCode 모델. 접기 가능, 키보드·발화 접근 (F4)
import { useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { DiagBadge } from "./DiagBadge";
import { spokenNameOf } from "../model/speech-name";
import { speech } from "../speech/strings";
import { getComponent, getSlotDef } from "../ds/designSystem";
import { walkReadingOrder } from "../diagnostics/engine";
import { autofillContent, aiErrorMessage, type FillTarget } from "../ai/calls";
import type { Diagnostic, Page } from "../types/model";

/** 채울 수 있는 빈칸 수집: 필수 텍스트 슬롯, alt 없는 이미지, label 없는 landmark */
function collectFillTargets(page: Page): FillTarget[] {
  const targets: FillTarget[] = [];
  for (const n of walkReadingOrder(page)) {
    const parent = n.parentId ? page.nodes[n.parentId] : null;
    const grand = parent?.parentId ? page.nodes[parent.parentId] : null;
    const compId =
      parent?.kind === "component" ? parent.componentId : grand?.kind === "component" ? grand.componentId : undefined;
    const compName = compId ? getComponent(compId)?.spokenName : undefined;
    const slotName = n.slotId && compId ? getSlotDef(compId, n.slotId)?.spokenName : undefined;

    if (n.role === "image" && !n.alt?.trim()) {
      targets.push({
        nodeId: n.id,
        field: "alt",
        hint: `${compName ? compName + "의 " : ""}${slotName ?? "이미지"} 대체 텍스트`,
      });
      continue;
    }
    if (
      ["heading", "paragraph", "button", "link", "text"].includes(n.role) &&
      !n.content?.trim() &&
      n.slotId && compId && getSlotDef(compId, n.slotId)?.required
    ) {
      targets.push({
        nodeId: n.id,
        field: "content",
        hint: `${compName}의 ${slotName}${n.role === "heading" ? ` (h${n.headingLevel})` : ""}`,
      });
      continue;
    }
    if (
      !n.label?.trim() &&
      ((n.kind === "component" && getComponent(n.componentId!)?.labelRequired) ||
        (n.role === "group" && n.groupAs && n.groupAs !== "div"))
    ) {
      targets.push({ nodeId: n.id, field: "label", hint: `${spokenNameOf(n, page)} label (영역 이름)` });
    }
  }
  return targets;
}

export function ProblemsPanel() {
  const diagnostics = useAppStore((s) => s.diagnostics);
  const aiDiagnostics = useAppStore((s) => s.aiDiagnostics);
  const page = useAppStore((s) => s.project.pages.find((p) => p.id === s.currentPageId)!);
  const setFocused = useAppStore((s) => s.setFocused);
  const select = useAppStore((s) => s.select);
  const announce = useAppStore((s) => s.announce);
  const commit = useAppStore((s) => s.commit);
  const apiKey = useAppStore((s) => s.apiKey);
  const project = useAppStore((s) => s.project);
  const [open, setOpen] = useState(true);
  const [filling, setFilling] = useState(false);

  const fillTargets = collectFillTargets(page);

  // AI로 빈칸 자동 채우기 — 컨텍스트 + 다른 페이지 콘텐츠 참고
  const doAutofill = async () => {
    setFilling(true);
    announce(`AI 채우기 시작. 빈칸 ${fillTargets.length}곳`);
    try {
      // 다른 페이지의 실제 텍스트를 참고 자료로 (명명·어조 일관성)
      const referenceText = project.pages
        .filter((p) => p.id !== page.id)
        .map((p) =>
          `[${p.name}] ` +
          walkReadingOrder(p)
            .map((n) => n.content ?? n.alt ?? n.label)
            .filter(Boolean)
            .slice(0, 20)
            .join(" / ")
        )
        .join("\n");
      const fills = await autofillContent(apiKey, project.context, fillTargets, referenceText);
      if (fills.length === 0) {
        announce("채울 항목 없음");
        return;
      }
      const next = structuredClone(page);
      for (const f of fills) {
        const node = next.nodes[f.nodeId];
        if (!node) continue;
        if (f.field === "alt") {
          node.alt = f.value;
          node.altStatus = "ai-draft"; // 확정 전 draft (G5-3)
        } else if (f.field === "label") node.label = f.value;
        else node.content = f.value;
      }
      commit(next, "AI 채우기", fills.map((f) => f.nodeId));
      announce(
        `채웠습니다. ${fills.length}곳. AI 제안이니 각 항목을 확인하세요. 이미지 alt는 확정 전 draft`
      );
    } catch (e) {
      announce(aiErrorMessage(e), "assertive");
    } finally {
      setFilling(false);
    }
  };

  const all = [...diagnostics, ...aiDiagnostics];
  const counts = {
    error: all.filter((d) => d.severity === "error").length,
    warning: all.filter((d) => d.severity === "warning").length,
    hint: all.filter((d) => d.severity === "hint").length,
  };

  const jumpTo = (d: Diagnostic) => {
    const node = page.nodes[d.nodeId];
    if (!node) return;
    setFocused(d.nodeId);
    select([d.nodeId]);
    announce(`${speech.jumped(spokenNameOf(node, page))} ${d.message}`);
    document
      .querySelector<HTMLElement>(`[data-node-id="${d.nodeId}"]`)
      ?.focus();
  };

  const applyQuickFix = (d: Diagnostic, e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    if (!d.quickFix) return;
    const next = structuredClone(page);
    Object.assign(next.nodes[d.nodeId], d.quickFix.patch);
    commit(next, "빠른 수정", [d.nodeId]);
    announce(speech.applied(d.quickFix.label));
  };

  return (
    <section className="problems-panel" aria-label="문제 패널">
      <div className="problems-header">
        <button
          className="btn"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          문제 {all.length}개 {open ? "▾" : "▸"}
        </button>
        {counts.error > 0 && <DiagBadge severity="error" count={counts.error} />}
        {counts.warning > 0 && <DiagBadge severity="warning" count={counts.warning} />}
        {counts.hint > 0 && <DiagBadge severity="hint" count={counts.hint} />}
        {all.length === 0 && <span style={{ color: "var(--ui-text-muted)" }}>문제 없음</span>}
        <span style={{ flex: 1 }} />
        {fillTargets.length > 0 && (
          <button
            className="btn"
            onClick={doAutofill}
            disabled={filling}
            title="컨텍스트와 다른 페이지 내용을 참고해 빈 슬롯·alt·label을 AI가 채웁니다 (키 없으면 목업)"
          >
            {filling ? "AI 채우는 중…" : `AI로 빈칸 채우기 (${fillTargets.length})`}
          </button>
        )}
      </div>
      {open && all.length > 0 && (
        <ul className="problems-list">
          {all.map((d) => (
            <li key={d.id} className="problem-row-wrap">
              {/* 버튼 중첩 금지 — 이동 버튼과 QuickFix 버튼을 형제로 (axe nested-interactive) */}
              <button className="problem-row" onClick={() => jumpTo(d)}>
                <DiagBadge severity={d.severity} />
                <span style={{ flex: 1, textAlign: "left" }}>{d.message}</span>
              </button>
              {d.quickFix && (
                <button className="btn" onClick={(e) => applyQuickFix(d, e)}>
                  {d.quickFix.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
