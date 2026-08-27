import { describe, it, expect } from "vitest";
import { judgeContrast, contrastRatio } from "./contrast";
import { runDiagnostics } from "./engine";
import { tokenHex } from "../ds/designSystem";
import {
  createComponentInstance,
  createGenericElement,
  insertNodes,
  tryChangeHeadingLevel,
  validateHeadingInsert,
  patchNode,
} from "../model/operations";
import type { Page } from "../types/model";

function emptyPage(): Page {
  return { id: "p", name: "t", linkedPageIds: [], rootIds: [], nodes: {} };
}

describe("contrast (WCAG relative luminance)", () => {
  it("black on white = 21:1", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
  });
  it("caramel on cream FAILS AA (심어둔 실패 조합)", () => {
    const v = judgeContrast(tokenHex("caramel"), tokenHex("cream"));
    expect(v.aaNormal).toBe(false);
    expect(v.aaLarge).toBe(false);
    expect(v.ratio).toBeGreaterThan(2);
    expect(v.ratio).toBeLessThan(3.5);
  });
  it("espresso on cream passes AA + AAA", () => {
    const v = judgeContrast(tokenHex("espresso"), tokenHex("cream"));
    expect(v.aaNormal).toBe(true);
    expect(v.aaaNormal).toBe(true);
  });
  it("white on leaf passes AA", () => {
    expect(judgeContrast(tokenHex("white"), tokenHex("leaf")).aaNormal).toBe(true);
  });
  it("white on caramel fails", () => {
    expect(judgeContrast(tokenHex("white"), tokenHex("caramel")).aaNormal).toBe(false);
  });
});

describe("diagnostics engine", () => {
  it("CONTRAST_FAIL for caramel-on-cream node, with quickFix", () => {
    let page = emptyPage();
    const el = createGenericElement("paragraph");
    el.content = "hello";
    el.colorPair = { fg: "caramel", bg: "cream" };
    page = insertNodes(page, [el], el.id, { parentId: null });
    const diags = runDiagnostics(page);
    const cf = diags.find((d) => d.code === "CONTRAST_FAIL");
    expect(cf).toBeTruthy();
    expect(cf!.severity).toBe("warning");
    expect(cf!.message).toContain("AA 기준");
    expect(cf!.quickFix?.patch.colorPair?.fg).toBe("espresso");
  });

  it("ALT_MISSING for image without alt", () => {
    let page = emptyPage();
    const img = createGenericElement("image");
    page = insertNodes(page, [img], img.id, { parentId: null });
    const diags = runDiagnostics(page);
    expect(diags.some((d) => d.code === "ALT_MISSING" && d.severity === "error")).toBe(true);
  });

  it("no ALT_MISSING when alt confirmed", () => {
    let page = emptyPage();
    const img = createGenericElement("image");
    img.alt = "아메리카노 사진";
    img.altStatus = "confirmed";
    page = insertNodes(page, [img], img.id, { parentId: null });
    expect(runDiagnostics(page).some((d) => d.code === "ALT_MISSING")).toBe(false);
  });

  it("LABEL_MISSING for section group without label + labelRequired component", () => {
    let page = emptyPage();
    const g = createGenericElement("group", { as: "nav" });
    page = insertNodes(page, [g], g.id, { parentId: null });
    expect(runDiagnostics(page).some((d) => d.code === "LABEL_MISSING")).toBe(true);

    const { nodes, rootId } = createComponentInstance("menu-card-list");
    page = insertNodes(page, nodes, rootId, { parentId: null });
    const labelDiags = runDiagnostics(page).filter((d) => d.code === "LABEL_MISSING");
    expect(labelDiags.length).toBe(2); // nav + menu-card-list
  });

  it("SLOT_REQUIRED_EMPTY for hero without title content; clears when filled", () => {
    let page = emptyPage();
    const { nodes, rootId } = createComponentInstance("hero-banner");
    page = insertNodes(page, nodes, rootId, { parentId: null });
    let diags = runDiagnostics(page);
    const empties = diags.filter((d) => d.code === "SLOT_REQUIRED_EMPTY");
    expect(empties.length).toBe(2); // title, intro

    const titleNode = Object.values(page.nodes).find((n) => n.slotId === "title")!;
    page = patchNode(page, titleNode.id, { content: "따뜻한 한 잔" });
    diags = runDiagnostics(page);
    expect(diags.filter((d) => d.code === "SLOT_REQUIRED_EMPTY").length).toBe(1);
  });

  it("HEADING_SKIP detected in reading order (AI 결과 검증용)", () => {
    let page = emptyPage();
    const h1 = createGenericElement("heading", { level: 1 });
    h1.content = "카페";
    const h3 = createGenericElement("heading", { level: 3 });
    h3.content = "메뉴";
    page = insertNodes(page, [h1], h1.id, { parentId: null });
    page = insertNodes(page, [h3], h3.id, { parentId: null, afterId: h1.id });
    const diags = runDiagnostics(page);
    expect(diags.some((d) => d.code === "HEADING_SKIP" && d.severity === "error")).toBe(true);
  });

  it("CONTENT_TOO_LONG for 100-char heading", () => {
    let page = emptyPage();
    const h = createGenericElement("heading", { level: 1 });
    h.content = "가".repeat(100);
    page = insertNodes(page, [h], h.id, { parentId: null });
    expect(runDiagnostics(page).some((d) => d.code === "CONTENT_TOO_LONG")).toBe(true);
  });
});

describe("heading 계층 하드 블록", () => {
  it("h2→h3 강등 차단 when previous is h1 (h1 다음 h3 = skip)", () => {
    let page = emptyPage();
    const h1 = createGenericElement("heading", { level: 1 });
    const h2 = createGenericElement("heading", { level: 2 });
    page = insertNodes(page, [h1], h1.id, { parentId: null });
    page = insertNodes(page, [h2], h2.id, { parentId: null, afterId: h1.id });
    const res = tryChangeHeadingLevel(page, h2.id, 1); // h2→h3
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain("계층");
  });

  it("h2→h1 승격 허용", () => {
    let page = emptyPage();
    const h1 = createGenericElement("heading", { level: 1 });
    const h2 = createGenericElement("heading", { level: 2 });
    page = insertNodes(page, [h1], h1.id, { parentId: null });
    page = insertNodes(page, [h2], h2.id, { parentId: null, afterId: h1.id });
    const res = tryChangeHeadingLevel(page, h2.id, -1);
    expect(res.ok).toBe(true);
  });

  it("승격이 뒤 heading skip 유발하면 차단 (h2→h1인데 뒤에 h3)", () => {
    let page = emptyPage();
    const h2 = createGenericElement("heading", { level: 2 });
    const h3 = createGenericElement("heading", { level: 3 });
    page = insertNodes(page, [h2], h2.id, { parentId: null });
    page = insertNodes(page, [h3], h3.id, { parentId: null, afterId: h2.id });
    const res = tryChangeHeadingLevel(page, h2.id, -1); // h2→h1, 뒤 h3이 skip됨
    expect(res.ok).toBe(false);
  });

  it("validateHeadingInsert: h1 뒤 h4 삽입 거부", () => {
    let page = emptyPage();
    const h1 = createGenericElement("heading", { level: 1 });
    page = insertNodes(page, [h1], h1.id, { parentId: null });
    expect(validateHeadingInsert(page, 4, { parentId: null, afterId: h1.id })).toBeTruthy();
    expect(validateHeadingInsert(page, 2, { parentId: null, afterId: h1.id })).toBeNull();
  });
});
