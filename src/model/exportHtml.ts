// F13: 생성 HTML 프리뷰 — semantic 모델을 실제 HTML로. heading이 목차로 작동해야 함 (A10)
import type { Page, SemanticNode } from "../types/model";
import { tokenHex } from "../ds/designSystem";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function styleOf(n: SemanticNode): string {
  if (!n.colorPair) return "";
  return ` style="color:${tokenHex(n.colorPair.fg)};background:${tokenHex(n.colorPair.bg)}"`;
}

function slotChildren(page: Page, n: SemanticNode, slotId: string): SemanticNode[] {
  return n.childIds.map((id) => page.nodes[id]).filter((c) => c && c.slotId === slotId);
}

function renderElement(page: Page, n: SemanticNode): string {
  switch (n.role) {
    case "heading":
      return `<h${n.headingLevel ?? 2}${styleOf(n)}>${esc(n.content ?? "")}</h${n.headingLevel ?? 2}>`;
    case "paragraph":
      return `<p${styleOf(n)}>${esc(n.content ?? "")}</p>`;
    case "image":
      return `<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='240'%3E%3Crect width='100%25' height='100%25' fill='%23e7dfd2'/%3E%3C/svg%3E" alt="${esc(n.alt ?? "")}" style="max-width:100%">`;
    case "button":
      return `<button class="btn"${styleOf(n)}>${esc(n.content ?? "")}</button>`;
    case "link":
      return `<a href="${esc(n.href ?? "#")}"${styleOf(n)}>${esc(n.content ?? "")}</a>`;
    case "list":
      return `<ul>${n.childIds.map((c) => `<li>${renderNode(page, page.nodes[c])}</li>`).join("")}</ul>`;
    case "group": {
      const tag = n.groupAs ?? "div";
      const label = n.label ? ` aria-label="${esc(n.label)}"` : "";
      return `<${tag}${label}${styleOf(n)}>${n.childIds.map((c) => renderNode(page, page.nodes[c])).join("")}</${tag}>`;
    }
    default:
      return `<div>${esc(n.content ?? "")}</div>`;
  }
}

function renderComponent(page: Page, n: SemanticNode): string {
  const v = n.variant ?? "";
  switch (n.componentId) {
    case "hero-banner": {
      const [title, intro, cta] = ["title", "intro", "cta"].map((s) => slotChildren(page, n, s)[0]);
      const bg = slotChildren(page, n, "bgImage")[0];
      return `<header class="hero ${v}"${styleOf(n)}>
  ${title ? `<h1>${esc(title.content ?? "")}</h1>` : ""}
  ${intro ? `<p>${esc(intro.content ?? "")}</p>` : ""}
  ${cta?.content ? `<a class="btn" href="#menu"${styleOf(cta)}>${esc(cta.content)}</a>` : ""}
  ${bg && v !== "image-bg" ? renderElement(page, bg) : ""}
</header>`;
    }
    case "menu-card-list": {
      const heading = slotChildren(page, n, "heading")[0];
      const cards = slotChildren(page, n, "cards");
      return `<section id="menu" aria-label="${esc(n.label ?? "")}" class="menu ${v}"${styleOf(n)}>
  ${heading ? `<h2>${esc(heading.content ?? "")}</h2>` : ""}
  <ul class="cards">${cards
    .map((card) => {
      const photo = card.childIds.map((i) => page.nodes[i]).find((c) => c.slotId === "photo");
      const name = card.childIds.map((i) => page.nodes[i]).find((c) => c.slotId === "name");
      const price = card.childIds.map((i) => page.nodes[i]).find((c) => c.slotId === "price");
      return `<li>${photo ? renderElement(page, photo) : ""}${name ? `<h3>${esc(name.content ?? "")}</h3>` : ""}${price ? `<p>${esc(price.content ?? "")}</p>` : ""}</li>`;
    })
    .join("")}</ul>
</section>`;
    }
    case "info-section": {
      const [heading, address, hours] = ["heading", "address", "hours"].map((s) => slotChildren(page, n, s)[0]);
      const map = slotChildren(page, n, "map")[0];
      return `<section aria-label="${esc(n.label ?? "")}" class="info ${v}"${styleOf(n)}>
  ${heading ? `<h2>${esc(heading.content ?? "")}</h2>` : ""}
  <dl><dt>주소</dt><dd>${esc(address?.content ?? "")}</dd><dt>영업시간</dt><dd>${esc(hours?.content ?? "")}</dd></dl>
  ${map ? renderElement(page, map) : ""}
</section>`;
    }
    case "cta-banner": {
      const message = slotChildren(page, n, "message")[0];
      const button = slotChildren(page, n, "button")[0];
      return `<aside class="cta ${v}"${styleOf(n)}>
  ${message ? `<p>${esc(message.content ?? "")}</p>` : ""}
  ${button ? `<a class="btn" href="${esc(button.href ?? "#")}"${styleOf(button)}>${esc(button.content ?? "")}</a>` : ""}
</aside>`;
    }
    case "footer": {
      const contact = slotChildren(page, n, "contact")[0];
      const sns = slotChildren(page, n, "snsLinks");
      return `<footer class="site-footer ${v}"${styleOf(n)}>
  <address>${esc(contact?.content ?? "")}</address>
  ${sns.length ? `<nav aria-label="SNS"><ul>${sns.map((s) => `<li><a href="${esc(s.href ?? "#")}">${esc(s.content ?? s.label ?? "")}</a></li>`).join("")}</ul></nav>` : ""}
</footer>`;
    }
    default:
      return renderElement(page, n);
  }
}

function renderNode(page: Page, n: SemanticNode | undefined): string {
  if (!n) return "";
  return n.kind === "component" ? renderComponent(page, n) : renderElement(page, n);
}

export function exportPageHtml(page: Page): string {
  const body = page.rootIds.map((id) => renderNode(page, page.nodes[id])).join("\n");
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.name)}</title>
<style>
  body { margin: 0; font-family: -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; color: #1c1917; }
  main { max-width: 960px; margin: 0 auto; }
  .hero { padding: 64px 32px; text-align: center; }
  .hero.image-bg { background-color: #3E2723; }
  .btn { display: inline-block; padding: 12px 28px; border-radius: 8px; font-weight: 600; text-decoration: none; border: none; background: #3E2723; color: #fff; }
  .menu, .info { padding: 40px 32px; }
  .cards { list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; padding: 0; }
  .menu.list-vertical .cards { grid-template-columns: 1fr; }
  .cta { padding: 32px; text-align: center; }
  .site-footer { padding: 24px 32px; }
  .site-footer ul { list-style: none; display: flex; gap: 12px; padding: 0; }
  img { display: block; }
  dl dt { font-weight: 700; margin-top: 8px; }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

export function openPreview(page: Page) {
  const html = exportPageHtml(page);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
}
