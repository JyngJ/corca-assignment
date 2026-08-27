// 우측 속성 패널 — 콘텐츠, role, 색 조합(토큰만, 즉시 대비 판정), variant (F5)
import { useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { getComponent, allowedPairsFor, tokenHex } from "../ds/designSystem";
import { judgeContrast, contrastSentence } from "../diagnostics/contrast";
import { patchNode } from "../model/operations";
import { spokenNameOf } from "../model/speech-name";
import { speech } from "../speech/strings";
import type { BrandToken, SemanticNode } from "../types/model";
import { generateAlt, explainContrast, aiErrorMessage, type ContrastAdvice } from "../ai/calls";
import { DiagBadge } from "./DiagBadge";
import { PalettePicker } from "./PalettePicker";

export function PropertiesPanel() {
  const page = useAppStore((s) => s.project.pages.find((p) => p.id === s.currentPageId)!);
  const selectedIds = useAppStore((s) => s.selectedIds);
  const commit = useAppStore((s) => s.commit);
  const announce = useAppStore((s) => s.announce);
  const apiKey = useAppStore((s) => s.apiKey);
  const ctx = useAppStore((s) => s.project.context);
  const view = useAppStore((s) => s.view);
  const [advice, setAdvice] = useState<ContrastAdvice | null>(null);
  const [altBusy, setAltBusy] = useState(false);

  const node = selectedIds.length === 1 ? page.nodes[selectedIds[0]] : null;
  if (!node) {
    return (
      <div className="props-panel">
        <h2>속성</h2>
        <p style={{ color: "var(--ui-text-muted)" }}>
          {selectedIds.length > 1 ? `${selectedIds.length}개 선택됨` : "선택된 요소 없음"}
        </p>
      </div>
    );
  }

  const compDef = node.kind === "component" ? getComponent(node.componentId!) : undefined;
  const pairs = allowedPairsFor(node.componentId ?? (node.parentId ? page.nodes[node.parentId]?.componentId : undefined));

  const update = (patch: Partial<SemanticNode>, label: string, say?: string) => {
    const next = patchNode(page, node.id, patch);
    commit(next, label, [node.id]);
    if (say) announce(say);
    setAdvice(null);
  };

  const currentVerdict = node.colorPair
    ? judgeContrast(tokenHex(node.colorPair.fg), tokenHex(node.colorPair.bg))
    : null;

  const onPickPair = (val: string) => {
    if (!val) {
      update({ colorPair: undefined }, "색 변경", "색 지정 해제했습니다.");
      return;
    }
    const [fg, bg] = val.split("/") as [BrandToken, BrandToken];
    const v = judgeContrast(tokenHex(fg), tokenHex(bg));
    update(
      { colorPair: { fg, bg } },
      "색 변경",
      `${speech.applied(`${fg} 위 ${bg}`)}. ${contrastSentence(v)}`
    );
  };

  const askAdvice = async () => {
    if (!node.colorPair || !currentVerdict) return;
    try {
      const a = await explainContrast(apiKey, ctx, {
        fg: node.colorPair.fg,
        bg: node.colorPair.bg,
        ratio: currentVerdict.ratio,
        location: spokenNameOf(node),
      });
      setAdvice(a);
      announce(`대안 ${a.suggestions.length}개. ${a.explanation}`);
    } catch (e) {
      announce(aiErrorMessage(e));
    }
  };

  const askAlt = async () => {
    setAltBusy(true);
    try {
      const parent = node.parentId ? page.nodes[node.parentId] : null;
      const grand = parent?.parentId ? page.nodes[parent.parentId] : null;
      const placement = `${grand ? spokenNameOf(grand) + " 안 " : ""}${parent ? spokenNameOf(parent) + "의 " : ""}${spokenNameOf(node)}`;
      const nameSib = parent?.childIds
        .map((id) => page.nodes[id])
        .find((s) => s.slotId === "name")?.content?.toLowerCase();
      const hintKey = nameSib?.includes("아메리카노") ? "americano" : nameSib?.includes("크루아상") ? "croissant" : "default";
      const draft = await generateAlt(apiKey, ctx, { placement, hintKey });
      update({ alt: draft.alt, altStatus: "ai-draft" }, "alt 제안", speech.aiDraft(draft.alt));
    } catch (e) {
      announce(aiErrorMessage(e));
    } finally {
      setAltBusy(false);
    }
  };

  return (
    <div className="props-panel">
      <h2>{spokenNameOf(node)}</h2>
      <p style={{ margin: 0, color: "var(--ui-text-muted)", fontSize: "0.85em" }}>
        role: {node.role}
        {node.headingLevel ? ` (h${node.headingLevel})` : ""}
        {node.groupAs ? ` (${node.groupAs})` : ""}
        {node.roleStatus !== "confirmed" ? ` — ${node.roleStatus === "ambiguous" ? "미확정" : "AI 추론"}` : ""}
      </p>

      {/* 역할 미확정: AI 후보 목록 → 사용자 확정 (캔버스 물음표 배지와 동일 기능) */}
      {node.roleStatus === "ambiguous" && (
        <div className="props-field" role="group" aria-label="역할 확정">
          <span className="props-label">역할 확정 — AI 추천 중 선택</span>
          {(node.roleCandidates ?? [{ role: "heading" as const, level: 2, confidence: 0.7 }, { role: "paragraph" as const, confidence: 0.3 }]).map(
            (c, i) => (
              <button
                key={`${c.role}-${c.level ?? ""}`}
                className="btn"
                style={{ textAlign: "left" }}
                onClick={() =>
                  update(
                    {
                      role: c.role,
                      headingLevel: (c.level as 1 | 2 | 3 | 4 | 5 | 6 | undefined) ?? undefined,
                      roleStatus: "confirmed",
                    },
                    "역할 확정",
                    speech.roleConfirmed(`${c.role}${c.level ? ` h${c.level}` : ""}`)
                  )
                }
              >
                {c.role}
                {c.level ? ` h${c.level}` : ""} {i === 0 ? "(추천됨)" : ""} — {(c.confidence * 100).toFixed(0)}%
              </button>
            )
          )}
        </div>
      )}

      {/* 콘텐츠 */}
      {["heading", "paragraph", "button", "link", "text"].includes(node.role) && (
        <div className="props-field">
          <label htmlFor="prop-content">내용</label>
          <textarea
            id="prop-content"
            rows={2}
            value={node.content ?? ""}
            onChange={(e) => update({ content: e.target.value }, "편집")}
          />
        </div>
      )}

      {/* label */}
      {(node.role === "group" || compDef?.labelRequired || node.kind === "component") && (
        <div className="props-field">
          <label htmlFor="prop-label">
            label{compDef?.labelRequired || (node.groupAs && node.groupAs !== "div") ? " (필수)" : ""}
          </label>
          <input
            id="prop-label"
            value={node.label ?? ""}
            onChange={(e) => update({ label: e.target.value }, "label 변경")}
          />
        </div>
      )}

      {/* alt */}
      {node.role === "image" && (
        <div className="props-field">
          <label htmlFor="prop-alt">
            대체 텍스트 (필수)
            {node.altStatus === "ai-draft" && " — AI 제안, 확인 필요"}
          </label>
          <textarea
            id="prop-alt"
            rows={2}
            value={node.alt ?? ""}
            onChange={(e) =>
              update({ alt: e.target.value, altStatus: e.target.value.trim() ? "confirmed" : "missing" }, "alt 편집")
            }
          />
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn" onClick={askAlt} disabled={altBusy}>
              {altBusy ? "생성 중…" : "alt 제안 (AI)"}
            </button>
            {node.altStatus === "ai-draft" && (
              <button
                className="btn btn-primary"
                onClick={() => update({ altStatus: "confirmed" }, "alt 확정", speech.roleConfirmed("대체 텍스트"))}
              >
                제안 확정
              </button>
            )}
          </div>
        </div>
      )}

      {/* href */}
      {node.role === "link" && (
        <div className="props-field">
          <label htmlFor="prop-href">주소</label>
          <input id="prop-href" value={node.href ?? ""} onChange={(e) => update({ href: e.target.value }, "주소 변경")} />
        </div>
      )}

      {/* variant */}
      {compDef && (
        <div className="props-field">
          <label htmlFor="prop-variant">variant</label>
          <select
            id="prop-variant"
            value={node.variant ?? compDef.variants[0]}
            onChange={(e) =>
              update({ variant: e.target.value }, "variant 변경", speech.applied(`variant ${e.target.value}`))
            }
          >
            {compDef.variants.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>
      )}

      {/* 반복 슬롯 (카드, SNS 링크) 추가/삭제 */}
      {compDef?.slots
        .filter((s) => s.kind === "repeat")
        .map((slot) => {
          const items = node.childIds.map((id) => page.nodes[id]).filter((c) => c?.slotId === slot.id);
          return (
            <div className="props-field" key={slot.id}>
              <span className="props-label">
                {slot.spokenName} ({items.length}/{slot.max ?? "∞"})
              </span>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                {items.map((item, i) => (
                  <li key={item.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.85em" }}>
                    <span style={{ flex: 1 }}>{i + 1}. {spokenNameOf(item, page)}</span>
                    <button
                      className="btn"
                      disabled={slot.min != null && items.length <= slot.min}
                      aria-label={`${slot.spokenName} ${i + 1}번째 삭제`}
                      onClick={() => {
                        const p = structuredClone(page);
                        const rm = (id: string) => {
                          p.nodes[id]?.childIds.forEach(rm);
                          delete p.nodes[id];
                        };
                        const idx = p.nodes[node.id].childIds.indexOf(item.id);
                        if (idx >= 0) p.nodes[node.id].childIds.splice(idx, 1);
                        rm(item.id);
                        commit(p, `${slot.spokenName} 삭제`, [node.id]);
                        announce(speech.deleted(`${slot.spokenName} ${i + 1}번째`));
                      }}
                    >
                      삭제
                    </button>
                  </li>
                ))}
              </ul>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  className="btn"
                  disabled={slot.max != null && items.length >= slot.max}
                  onClick={() => {
                    const p = structuredClone(page);
                    const item: SemanticNode = {
                      id: `ri-${Date.now().toString(36)}`,
                      parentId: node.id,
                      childIds: [],
                      kind: "element",
                      slotId: slot.id,
                      role: "listitem",
                      roleStatus: "confirmed",
                      comments: [],
                    };
                    p.nodes[item.id] = item;
                    for (const is of slot.itemSlots ?? []) {
                      const sub: SemanticNode = {
                        id: `s-${Date.now().toString(36)}-${is.id}`,
                        parentId: item.id,
                        childIds: [],
                        kind: "element",
                        slotId: is.id,
                        role: (is.kind === "image" ? "image" : is.kind === "heading" ? "heading" : is.kind === "url" ? "url" : is.kind === "text" ? "text" : "paragraph") as SemanticNode["role"],
                        roleStatus: "confirmed",
                        headingLevel: is.kind === "heading" ? (is.level as 3) : undefined,
                        altStatus: is.kind === "image" ? "missing" : undefined,
                        comments: [],
                      };
                      p.nodes[sub.id] = sub;
                      item.childIds.push(sub.id);
                    }
                    // 마지막 같은 슬롯 항목 뒤에 삽입
                    const lastIdx = p.nodes[node.id].childIds.reduce(
                      (acc, cid, i) => (p.nodes[cid]?.slotId === slot.id ? i : acc),
                      -1
                    );
                    p.nodes[node.id].childIds.splice(lastIdx + 1, 0, item.id);
                    commit(p, `${slot.spokenName} 추가`);
                    announce(speech.inserted(slot.spokenName, `${items.length + 1}번째`));
                  }}
                >
                  {slot.spokenName} 추가
                </button>
              </div>
            </div>
          );
        })}

      {/* 색 조합 — 시각 속성이므로 Canvas/Dual에서만. 토큰명+hex+대비 항상 병기 (G4-3) */}
      {view !== "structure" &&
        (node.kind === "component" || ["button", "group", "paragraph", "heading", "link"].includes(node.role)) && (
        <div className="props-field">
          <span className="props-label" id="prop-color-label">색 조합 (전경/배경)</span>
          <PalettePicker
            pairs={[...pairs, { fg: "caramel" as BrandToken, bg: "cream" as BrandToken, unofficial: true }].filter(
              (p, i, arr) => arr.findIndex((q) => q.fg === p.fg && q.bg === p.bg) === i
            )}
            value={node.colorPair ?? null}
            onPick={(p) => onPickPair(p ? `${p.fg}/${p.bg}` : "")}
          />
          {node.colorPair && currentVerdict && (
            <div className="contrast-note">
              <span className="swatch" style={{ background: tokenHex(node.colorPair.fg) }} aria-hidden="true" />
              <span className="swatch" style={{ background: tokenHex(node.colorPair.bg) }} aria-hidden="true" />{" "}
              {node.colorPair.fg} {tokenHex(node.colorPair.fg)} / {node.colorPair.bg} {tokenHex(node.colorPair.bg)}
              <br />
              {!currentVerdict.aaNormal && <DiagBadge severity="warning" />} {contrastSentence(currentVerdict)}
              {!currentVerdict.aaNormal && (
                <div style={{ marginTop: 4 }}>
                  <button className="btn" onClick={askAdvice}>자세히 / 대안 (AI)</button>
                </div>
              )}
            </div>
          )}
          {advice && (
            <div className="contrast-note" role="region" aria-label="색 대안">
              <p style={{ margin: "4px 0" }}>{advice.explanation}</p>
              {advice.suggestions.map((sug) => (
                <button
                  key={`${sug.fg}/${sug.bg}`}
                  className="btn"
                  style={{ marginRight: 4, marginBottom: 4 }}
                  onClick={() => onPickPair(`${sug.fg}/${sug.bg}`)}
                >
                  {sug.fg}/{sug.bg} ({sug.ratio.toFixed(1)}:1)
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 배치 방향 */}
      {(node.role === "group" || node.role === "list") && (
        <div className="props-field">
          <label htmlFor="prop-dir">배치 방향</label>
          <select
            id="prop-dir"
            value={node.layout?.direction ?? "column"}
            onChange={(e) =>
              update({ layout: { direction: e.target.value as "row" | "column" } }, "배치 변경")
            }
          >
            <option value="column">세로</option>
            <option value="row">가로</option>
          </select>
        </div>
      )}

      {/* 코멘트 */}
      <CommentSection nodeId={node.id} />
    </div>
  );
}

function CommentSection({ nodeId }: { nodeId: string }) {
  const page = useAppStore((s) => s.project.pages.find((p) => p.id === s.currentPageId)!);
  const commit = useAppStore((s) => s.commit);
  const announce = useAppStore((s) => s.announce);
  const [text, setText] = useState("");
  const node = page.nodes[nodeId];
  if (!node) return null;
  const add = () => {
    if (!text.trim()) return;
    const next = structuredClone(page);
    next.nodes[nodeId].comments.push({
      id: `cm-${Date.now()}`,
      nodeId,
      author: "me",
      text: text.trim(),
      createdAt: new Date().toISOString(),
    });
    commit(next, "코멘트");
    announce(`코멘트 남겼습니다. 총 ${next.nodes[nodeId].comments.length}개.`);
    setText("");
  };
  return (
    <div className="props-field">
      <label htmlFor="prop-comment">코멘트 ({node.comments.length})</label>
      {node.comments.map((c) => (
        <p key={c.id} style={{ margin: "2px 0", fontSize: "0.85em" }}>· {c.text}</p>
      ))}
      <div style={{ display: "flex", gap: 4 }}>
        <input
          id="prop-comment"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => !e.nativeEvent.isComposing && e.key === "Enter" && add()}
        />
        <button className="btn" onClick={add}>추가</button>
      </div>
    </div>
  );
}
