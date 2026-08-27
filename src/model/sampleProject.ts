// 샘플 프로젝트 — 시나리오 B 시작점. 심어진 문제 3개:
// ① 히어로 CTA caramel-on-cream ② 카드1 사진 alt 없음 ③ "오늘의 원두" role 미확정
import type { Page, Project, SemanticNode, NodeId } from "../types/model";
import { createComponentInstance, createGenericElement, insertNodes, patchNode } from "./operations";

function findSlot(page: Page, rootId: NodeId, slotId: string, nth = 0): SemanticNode {
  const root = page.nodes[rootId];
  const direct = root.childIds.map((id) => page.nodes[id]).filter((n) => n.slotId === slotId);
  if (direct.length > nth) return direct[nth];
  // repeat item 내부 검색
  const subs: SemanticNode[] = [];
  for (const cid of root.childIds) {
    for (const gid of page.nodes[cid].childIds) {
      const g = page.nodes[gid];
      if (g.slotId === slotId) subs.push(g);
    }
  }
  return subs[nth];
}

export function buildSampleProject(): Project {
  let page: Page = {
    id: "page-1",
    name: "홈",
    description: "동네 스페셜티 카페 홍보 랜딩",
    linkedPageIds: [],
    rootIds: [],
    nodes: {},
  };

  // ── 히어로 ──
  const hero = createComponentInstance("hero-banner");
  page = insertNodes(page, hero.nodes, hero.rootId, { parentId: null });
  page = patchNode(page, findSlot(page, hero.rootId, "title").id, { content: "웜 그라운즈" });
  page = patchNode(page, findSlot(page, hero.rootId, "intro").id, {
    content: "점심 산책길에 들르는 동네 스페셜티 커피. 오늘 볶은 원두로 내립니다.",
  });
  const cta = findSlot(page, hero.rootId, "cta");
  page = patchNode(page, cta.id, {
    content: "메뉴 보기",
    colorPair: { fg: "caramel", bg: "cream" }, // 문제 ①
  });
  page = patchNode(page, hero.rootId, { variant: "image-bg", colorPair: { fg: "white", bg: "espresso" } });
  const bg = findSlot(page, hero.rootId, "bgImage");
  page = patchNode(page, bg.id, { alt: "해질녘 카페 창가", altStatus: "confirmed" });

  // ── 메뉴 카드 목록 ──
  const menu = createComponentInstance("menu-card-list");
  page = insertNodes(page, menu.nodes, menu.rootId, { parentId: null, afterId: hero.rootId });
  page = patchNode(page, menu.rootId, {
    label: "오늘의 메뉴",
    variant: "grid-3",
    colorPair: { fg: "espresso", bg: "cream" },
  });
  page = patchNode(page, findSlot(page, menu.rootId, "heading").id, { content: "오늘의 메뉴" });
  // 카드 1: alt 없음 (문제 ②)
  const card1 = page.nodes[menu.rootId].childIds
    .map((id) => page.nodes[id])
    .find((n) => n.slotId === "cards")!;
  const photo1 = card1.childIds.map((id) => page.nodes[id]).find((n) => n.slotId === "photo")!;
  page = patchNode(page, photo1.id, { altStatus: "missing" });
  page = patchNode(page, card1.childIds.map((id) => page.nodes[id]).find((n) => n.slotId === "name")!.id, {
    content: "아메리카노",
  });
  page = patchNode(page, card1.childIds.map((id) => page.nodes[id]).find((n) => n.slotId === "price")!.id, {
    content: "4,500원",
  });

  // ── "오늘의 원두" — role 미확정 (문제 ③) ──
  const beans = createGenericElement("paragraph");
  beans.content = "오늘의 원두";
  beans.roleStatus = "ambiguous";
  beans.roleCandidates = [
    { role: "heading", level: 2, confidence: 0.72 },
    { role: "paragraph", confidence: 0.2 },
    { role: "button", confidence: 0.08 },
  ];
  page = insertNodes(page, [beans], beans.id, { parentId: null, afterId: menu.rootId });

  // ── 푸터 ──
  const footer = createComponentInstance("footer");
  page = insertNodes(page, footer.nodes, footer.rootId, { parentId: null });
  page = patchNode(page, footer.rootId, { variant: "single-row", colorPair: { fg: "white", bg: "espresso" } });
  page = patchNode(page, findSlot(page, footer.rootId, "contact").id, {
    content: "서울 성수동 12-3 · 02-000-0000",
  });

  // ── 페이지 2: "메뉴 소개" — 완성된 기존 페이지 (스타일 참조원) ──
  let menuPage: Page = {
    id: "page-menu",
    name: "메뉴 소개",
    description: "전체 메뉴와 가격 안내",
    linkedPageIds: ["page-1"],
    rootIds: [],
    nodes: {},
  };
  const m = createComponentInstance("menu-card-list");
  menuPage = insertNodes(menuPage, m.nodes, m.rootId, { parentId: null });
  menuPage = patchNode(menuPage, m.rootId, {
    label: "전체 메뉴",
    variant: "grid-3",
    colorPair: { fg: "espresso", bg: "cream" },
  });
  menuPage = patchNode(menuPage, findSlot(menuPage, m.rootId, "heading").id, { content: "전체 메뉴" });
  const mCard = menuPage.nodes[m.rootId].childIds.map((id) => menuPage.nodes[id]).find((n) => n.slotId === "cards")!;
  const mPhoto = mCard.childIds.map((id) => menuPage.nodes[id]).find((n) => n.slotId === "photo")!;
  menuPage = patchNode(menuPage, mPhoto.id, { alt: "라떼 아트가 올려진 흰 잔", altStatus: "confirmed" });
  menuPage = patchNode(menuPage, mCard.childIds.map((id) => menuPage.nodes[id]).find((n) => n.slotId === "name")!.id, { content: "카페 라떼" });
  menuPage = patchNode(menuPage, mCard.childIds.map((id) => menuPage.nodes[id]).find((n) => n.slotId === "price")!.id, { content: "5,000원" });
  const mCta = createComponentInstance("cta-banner");
  menuPage = insertNodes(menuPage, mCta.nodes, mCta.rootId, { parentId: null });
  menuPage = patchNode(menuPage, mCta.rootId, { variant: "full-width", colorPair: { fg: "white", bg: "leaf" } });
  menuPage = patchNode(menuPage, findSlot(menuPage, mCta.rootId, "message").id, { content: "이번 주 원두: 에티오피아 예가체프" });
  menuPage = patchNode(menuPage, findSlot(menuPage, mCta.rootId, "button").id, { content: "매장에서 맛보기" });

  // ── 페이지 3: "신메뉴 상세" — 새로 만들 빈 페이지 (기존 스타일 자동 매칭 대상) ──
  const detailPage: Page = {
    id: "page-detail",
    name: "신메뉴 상세",
    description: "신메뉴 하나를 소개하는 상세 페이지",
    linkedPageIds: ["page-1", "page-menu"],
    rootIds: [],
    nodes: {},
  };

  return {
    id: "proj-sample",
    context: {
      purpose: "카페 홍보",
      target: "근처 직장인",
      tone: "따뜻하고 간결",
      description: "동네 스페셜티 카페 웹사이트. 홈·메뉴 페이지 운영 중",
    },
    pages: [page, menuPage, detailPage],
    designSystemId: "warm-grounds",
  };
}
