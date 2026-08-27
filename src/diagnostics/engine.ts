// 결정적 진단 엔진 — 파생 데이터, 모델 변경마다 순수 함수로 재계산 (data-model.md 불변 규칙 4)
import type { Diagnostic, Page, SemanticNode, NodeId, BrandToken } from "../types/model";
import { getComponent, tokenHex, designSystem } from "../ds/designSystem";
import { judgeContrast } from "./contrast";
import { diagMessages } from "../speech/strings";
import { spokenNameOf } from "../model/speech-name";

const HEADING_MAX = 80;
const PARAGRAPH_MAX = 300;

/** 읽기 순서로 노드 순회 */
export function walkReadingOrder(page: Page): SemanticNode[] {
  const out: SemanticNode[] = [];
  const visit = (id: NodeId) => {
    const n = page.nodes[id];
    if (!n) return;
    out.push(n);
    n.childIds.forEach(visit);
  };
  page.rootIds.forEach(visit);
  return out;
}

/** 노드 위치 서술: "메뉴 카드 목록 '오늘의 메뉴' 안, 3번째" */
export function locationOf(page: Page, node: SemanticNode): string {
  const parent = node.parentId ? page.nodes[node.parentId] : null;
  if (!parent) {
    const idx = page.rootIds.indexOf(node.id) + 1;
    return `페이지 ${idx}번째, ${spokenNameOf(node, page)}`;
  }
  const idx = parent.childIds.indexOf(node.id) + 1;
  return `${spokenNameOf(parent)} 안 ${idx}번째, ${spokenNameOf(node, page)}`;
}

let diagSeq = 0;
function makeDiag(d: Omit<Diagnostic, "id">): Diagnostic {
  return { ...d, id: `diag-${++diagSeq}` };
}

/** 결정적 진단 전체 실행 */
export function runDiagnostics(page: Page): Diagnostic[] {
  const diags: Diagnostic[] = [];
  const nodes = walkReadingOrder(page);

  // ── HEADING_SKIP: 읽기 순서상 제목 레벨 건너뜀 ──
  let prevLevel = 0;
  for (const n of nodes) {
    if (n.role === "heading" && n.headingLevel) {
      if (prevLevel > 0 && n.headingLevel > prevLevel + 1) {
        diags.push(
          makeDiag({
            nodeId: n.id,
            severity: "error",
            code: "HEADING_SKIP",
            message: diagMessages.HEADING_SKIP(prevLevel, n.headingLevel, locationOf(page, n)),
          })
        );
      }
      prevLevel = n.headingLevel;
    }
  }

  for (const n of nodes) {
    const loc = locationOf(page, n);

    // ── ALT_MISSING ──
    if (n.role === "image" && (!n.alt || n.altStatus === "missing")) {
      diags.push(
        makeDiag({
          nodeId: n.id,
          severity: "error",
          code: "ALT_MISSING",
          message: diagMessages.ALT_MISSING(loc),
        })
      );
    }

    // ── LABEL_MISSING: landmark group ──
    if (
      n.role === "group" &&
      n.groupAs &&
      ["section", "nav", "aside"].includes(n.groupAs) &&
      !n.label?.trim()
    ) {
      diags.push(
        makeDiag({
          nodeId: n.id,
          severity: "error",
          code: "LABEL_MISSING",
          message: diagMessages.LABEL_MISSING(loc, n.groupAs),
        })
      );
    }

    // ── 컴포넌트 인스턴스 검사 ──
    if (n.kind === "component" && n.componentId) {
      const def = getComponent(n.componentId);
      if (def) {
        // labelRequired 컴포넌트
        if (def.labelRequired && !n.label?.trim()) {
          diags.push(
            makeDiag({
              nodeId: n.id,
              severity: "error",
              code: "LABEL_MISSING",
              message: diagMessages.LABEL_MISSING(loc, def.spokenName),
            })
          );
        }
        // SLOT_REQUIRED_EMPTY
        for (const slot of def.slots) {
          const filled = n.childIds
            .map((cid) => page.nodes[cid])
            .filter((c) => c && c.slotId === slot.id);
          if (slot.kind === "repeat") {
            if ((slot.min ?? 0) > 0 && filled.length < (slot.min ?? 0)) {
              diags.push(
                makeDiag({
                  nodeId: n.id,
                  severity: "error",
                  code: "SLOT_REQUIRED_EMPTY",
                  message: diagMessages.SLOT_REQUIRED_EMPTY(slot.spokenName, loc),
                })
              );
            }
          } else if (slot.required) {
            const isEmpty =
              filled.length === 0 ||
              filled.every((c) => {
                if (c.role === "image") return false; // 이미지는 존재 자체로 채움 (alt는 별도 진단)
                return !c.content?.trim() && !c.label?.trim();
              });
            if (isEmpty) {
              diags.push(
                makeDiag({
                  nodeId: n.id,
                  severity: "error",
                  code: "SLOT_REQUIRED_EMPTY",
                  message: diagMessages.SLOT_REQUIRED_EMPTY(slot.spokenName, loc),
                })
              );
            }
          }
        }
        // repeat item 내부 필수 슬롯
        for (const slot of def.slots) {
          if (slot.kind !== "repeat" || !slot.itemSlots) continue;
          const items = n.childIds.map((cid) => page.nodes[cid]).filter((c) => c && c.slotId === slot.id);
          for (const item of items) {
            for (const is of slot.itemSlots) {
              if (!is.required) continue;
              const sub = item.childIds
                .map((cid) => page.nodes[cid])
                .filter((c) => c && c.slotId === is.id);
              const empty =
                sub.length === 0 ||
                sub.every((c) => (c.role === "image" ? false : !c.content?.trim()));
              if (empty) {
                diags.push(
                  makeDiag({
                    nodeId: item.id,
                    severity: "error",
                    code: "SLOT_REQUIRED_EMPTY",
                    message: diagMessages.SLOT_REQUIRED_EMPTY(is.spokenName, locationOf(page, item)),
                  })
                );
              }
            }
          }
        }
      }
    }

    // ── CONTRAST_FAIL ──
    if (n.colorPair) {
      const v = judgeContrast(tokenHex(n.colorPair.fg), tokenHex(n.colorPair.bg));
      if (!v.aaNormal) {
        diags.push(
          makeDiag({
            nodeId: n.id,
            severity: "warning",
            code: "CONTRAST_FAIL",
            message: diagMessages.CONTRAST_FAIL(v.ratio, loc),
            quickFix: bestPassingFix(n.colorPair.bg),
          })
        );
      }
    }

    // ── CONTENT_TOO_LONG ──
    if (n.content) {
      const max = n.role === "heading" ? HEADING_MAX : PARAGRAPH_MAX;
      if (n.content.length > max) {
        diags.push(
          makeDiag({
            nodeId: n.id,
            severity: "warning",
            code: "CONTENT_TOO_LONG",
            message: diagMessages.CONTENT_TOO_LONG(n.content.length, loc),
          })
        );
      }
    }

    // ── ROLE_AMBIGUOUS ──
    if (n.roleStatus === "ambiguous") {
      diags.push(
        makeDiag({
          nodeId: n.id,
          severity: "hint",
          code: "ROLE_AMBIGUOUS",
          message: diagMessages.ROLE_AMBIGUOUS(loc),
        })
      );
    }
  }

  return diags;
}

/** 같은 배경 유지, 통과하는 fg 토큰 중 대비 최고 조합 quickFix */
function bestPassingFix(bg: BrandToken) {
  let best: { fg: BrandToken; ratio: number } | null = null;
  for (const pair of designSystem.allowedColorPairs) {
    if (pair.bg !== bg) continue;
    const v = judgeContrast(tokenHex(pair.fg), tokenHex(pair.bg));
    if (v.aaNormal && (!best || v.ratio > best.ratio)) best = { fg: pair.fg, ratio: v.ratio };
  }
  if (!best) return undefined;
  return {
    label: `${best.fg}로 교체 (${best.ratio.toFixed(1)}:1)`,
    patch: { colorPair: { fg: best.fg, bg } },
  };
}
