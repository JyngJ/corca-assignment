// AI 호출 7종 — ai-interface.md. BYOK, Structured Outputs, 목업 모드.
// 원칙: 판정은 결정적, AI는 생성·설명·추천만. 실패 시 조용히 비활성 (편집 흐름 절대 안 막음).
import type { Page, NodeId, ProjectContext, LayoutDecision, BrandToken, ElementRole } from "../types/model";
import { designSystem, getComponent, tokenHex } from "../ds/designSystem";
import { judgeContrast } from "../diagnostics/contrast";
import { walkReadingOrder } from "../diagnostics/engine";
import type { InsertChoice } from "../components/InsertMenu";
import {
  fixtureInsertRecommendations,
  fixtureLayoutVariants,
  fixtureAlts,
  fixtureContrastExplanation,
  fixtureRoleCandidates,
  fixtureSummary,
  fixtureGaps,
} from "./fixtures";

const ENDPOINT = "https://api.openai.com/v1/chat/completions";

/** 실패 원인별 발화 문장 — "일시 불가"만으로는 원인 파악 불가 */
export function aiErrorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : "";
  if (msg.includes("openai-401")) return "AI 실패. API 키가 유효하지 않습니다. 설정에서 확인하세요";
  if (msg.includes("openai-429")) return "AI 실패. 요청 한도 초과 또는 크레딧 부족";
  if (msg.includes("openai-4")) return "AI 실패. 요청 오류 — 콘솔을 확인하세요";
  if (msg.includes("openai-5")) return "AI 실패. OpenAI 서버 오류 — 잠시 후 다시";
  return "AI 실패. 네트워크 또는 응답 오류. 키 없이 쓰려면 설정에서 키를 지우세요";
}
const MODEL = "gpt-4o-mini";
const MODEL_VISION = "gpt-4o";

function systemPreamble(ctx: ProjectContext): string {
  return `프로젝트 컨텍스트: 용도=${ctx.purpose}, 타깃=${ctx.target}, 톤=${ctx.tone}${ctx.description ? `, 설명=${ctx.description}` : ""}.
디자인 시스템 "${designSystem.name}": 브랜드 토큰 ${Object.entries(designSystem.brandTokens).map(([k, v]) => `${k}=${v}`).join(", ")}.`;
}

/** 공통: Structured Outputs 호출, 1회 재시도 */
async function chatJSON<T>(
  apiKey: string,
  opts: {
    system: string;
    user: unknown;
    schemaName: string;
    schema: Record<string, unknown>;
    model?: string;
    imageBase64?: string;
  }
): Promise<T> {
  const userContent = opts.imageBase64
    ? [
        { type: "text", text: JSON.stringify(opts.user) },
        { type: "image_url", image_url: { url: opts.imageBase64 } },
      ]
    : JSON.stringify(opts.user);
  const body = {
    model: opts.model ?? MODEL,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: userContent },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: opts.schemaName, strict: true, schema: opts.schema },
    },
  };
  const attempt = async (): Promise<T> => {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`openai-${res.status}`);
    const data = await res.json();
    return JSON.parse(data.choices[0].message.content) as T;
  };
  try {
    return await attempt();
  } catch {
    return await attempt(); // 1회 재시도
  }
}

// ── 호출 1: Structure→Canvas 레이아웃 생성 ──
export async function generateLayout(
  apiKey: string | null,
  page: Page,
  ctx: ProjectContext,
  styleRef?: string // 같은 프로젝트 다른 페이지들의 variant/색 요약 — 스타일 일관성 유지
): Promise<LayoutDecision[]> {
  const componentNodes = page.rootIds
    .map((id) => page.nodes[id])
    .filter((n) => n.kind === "component" && n.componentId);

  // 결정할 컴포넌트가 없으면 API 호출 자체를 안 함 (빈 anyOf 스키마 = 400)
  if (componentNodes.length === 0) return [];

  if (!apiKey) {
    return componentNodes.map((n) => {
      const fx = fixtureLayoutVariants[n.componentId!];
      const def = getComponent(n.componentId!)!;
      return {
        nodeId: n.id,
        variant: fx?.variant ?? def.variants[0],
        colorPair: (fx?.colorPair as LayoutDecision["colorPair"]) ?? {
          fg: def.allowedColorPairs[0][0] as BrandToken,
          bg: def.allowedColorPairs[0][1] as BrandToken,
        },
      };
    });
  }

  // 노드별 variant/colorPair enum을 스키마 수준에서 강제
  const decisions: LayoutDecision[] = [];
  const items = componentNodes.map((n) => {
    const def = getComponent(n.componentId!)!;
    return {
      nodeId: n.id,
      componentId: n.componentId!,
      variants: def.variants,
      colorPairs: def.allowedColorPairs.map(([fg, bg]) => `${fg}/${bg}`),
      contentSummary: n.childIds
        .map((cid) => page.nodes[cid])
        .filter(Boolean)
        .map((c) => `${c.slotId}:${(c.content ?? c.alt ?? "").slice(0, 40)}`)
        .join("; "),
    };
  });
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["decisions"],
    properties: {
      decisions: {
        type: "array",
        items: {
          anyOf: items.map((it) => ({
            type: "object",
            additionalProperties: false,
            required: ["nodeId", "variant", "colorPair"],
            properties: {
              nodeId: { type: "string", enum: [it.nodeId] },
              variant: { type: "string", enum: it.variants },
              colorPair: { type: "string", enum: it.colorPairs },
            },
          })),
        },
      },
    },
  };
  const out = await chatJSON<{ decisions: { nodeId: string; variant: string; colorPair: string }[] }>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 레이아웃 선택기다. 페이지 목적과 콘텐츠 양에 맞게 각 컴포넌트의 variant와 색 조합을 고른다. 인접 섹션의 배경색이 교대로 리듬을 갖게 하라.${styleRef ? `
기존 페이지 스타일 (일관성 유지 — 같은 컴포넌트는 같은 variant·색 우선): ${styleRef}` : ""}`,
    user: { components: items },
    schemaName: "layout_decisions",
    schema,
  });
  for (const d of out.decisions) {
    const [fg, bg] = d.colorPair.split("/") as [BrandToken, BrandToken];
    decisions.push({ nodeId: d.nodeId, variant: d.variant, colorPair: { fg, bg } });
  }
  return decisions;
}

// ── 호출 2: Canvas→Structure 태그 추론 ──
export interface RoleCandidate {
  role: ElementRole;
  level?: number;
  confidence: number;
}
export async function inferRole(
  apiKey: string | null,
  ctx: ProjectContext,
  info: { text: string; sizeHint: string; siblingsSummary: string }
): Promise<RoleCandidate[]> {
  if (!apiKey) return fixtureRoleCandidates as RoleCandidate[];
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["candidates"],
    properties: {
      candidates: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["role", "headingLevel", "confidence"],
          properties: {
            role: { type: "string", enum: ["heading", "paragraph", "image", "button", "link", "list"] },
            headingLevel: { type: ["integer", "null"] },
            confidence: { type: "number" },
          },
        },
      },
    },
  };
  const out = await chatJSON<{ candidates: { role: ElementRole; headingLevel: number | null; confidence: number }[] }>(
    apiKey,
    {
      system: `${systemPreamble(ctx)}
당신은 semantic 태그 추론기다. 요소의 텍스트·크기·위치로 role 후보를 최대 3개, confidence 0~1로 낸다.`,
      user: info,
      schemaName: "role_candidates",
      schema,
    }
  );
  return out.candidates
    .slice(0, 3)
    .map((c) => ({ role: c.role, level: c.headingLevel ?? undefined, confidence: c.confidence }));
}

// ── 호출 3: alt text 생성 ──
export interface AltDraft {
  alt: string;
  isDecorative: boolean;
  rationale: string;
}
export async function generateAlt(
  apiKey: string | null,
  ctx: ProjectContext,
  info: { placement: string; imageBase64?: string; hintKey?: string }
): Promise<AltDraft> {
  if (!apiKey || !info.imageBase64) {
    const alt = fixtureAlts[info.hintKey ?? "default"] ?? fixtureAlts.default;
    return { alt, isDecorative: false, rationale: "목업 응답" };
  }
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["alt", "isDecorative", "rationale"],
    properties: {
      alt: { type: "string" },
      isDecorative: { type: "boolean" },
      rationale: { type: "string" },
    },
  };
  return chatJSON<AltDraft>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 alt text 작성자다. 이미지의 배치 맥락(${info.placement})에 맞는 간결한 한국어 대체 텍스트를 쓴다. 장식용이면 isDecorative=true.`,
    user: { placement: info.placement },
    schemaName: "alt_draft",
    schema,
    model: MODEL_VISION,
    imageBase64: info.imageBase64,
  });
}

// ── 호출 4: 이슈 설명·색 제안 (ratio는 호출측이 재계산해 덮어씀) ──
export interface ContrastAdvice {
  explanation: string;
  suggestions: { fg: BrandToken; bg: BrandToken; ratio: number }[];
}
export async function explainContrast(
  apiKey: string | null,
  ctx: ProjectContext,
  info: { fg: BrandToken; bg: BrandToken; ratio: number; location: string }
): Promise<ContrastAdvice> {
  const recompute = (s: { fg: BrandToken; bg: BrandToken }) => ({
    ...s,
    ratio: judgeContrast(tokenHex(s.fg), tokenHex(s.bg)).ratio, // AI 수치 신뢰 금지
  });
  if (!apiKey) {
    return {
      explanation: fixtureContrastExplanation.explanation,
      suggestions: fixtureContrastExplanation.suggestions.map((s) =>
        recompute(s as { fg: BrandToken; bg: BrandToken })
      ),
    };
  }
  const tokens = Object.keys(designSystem.brandTokens);
  const pairInfo = designSystem.allowedColorPairs.map((p) => ({
    ...p,
    ratio: judgeContrast(tokenHex(p.fg), tokenHex(p.bg)).ratio,
  }));
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["explanation", "suggestions"],
    properties: {
      explanation: { type: "string" },
      suggestions: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["fg", "bg"],
          properties: {
            fg: { type: "string", enum: tokens },
            bg: { type: "string", enum: tokens },
          },
        },
      },
    },
  };
  const out = await chatJSON<{ explanation: string; suggestions: { fg: BrandToken; bg: BrandToken }[] }>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 접근성 조언자다. 대비 실패를 자연어로 설명하고 통과 조합을 제안한다. 사전 계산 대비: ${JSON.stringify(pairInfo)}`,
    user: info,
    schemaName: "contrast_advice",
    schema,
  });
  return { explanation: out.explanation, suggestions: out.suggestions.slice(0, 3).map(recompute) };
}

// ── 호출 5: 삽입 메뉴 추천 ──
export async function fetchInsertRecommendations(
  apiKey: string | null,
  page: Page,
  parentId: NodeId | null,
  ctx: ProjectContext
): Promise<InsertChoice[]> {
  if (!apiKey) return fixtureInsertRecommendations(page, parentId);
  const ids = [
    ...designSystem.components.map((c) => c.id),
    ...designSystem.genericElements.map((g) => g.kind),
  ];
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["recommended"],
    properties: {
      recommended: { type: "array", items: { type: "string", enum: ids } },
    },
  };
  const siblings = (parentId ? page.nodes[parentId].childIds : page.rootIds)
    .map((id) => page.nodes[id])
    .map((n) => n.componentId ?? n.role);
  const out = await chatJSON<{ recommended: string[] }>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 다음 컴포넌트 추천기다. 현재 위치에 어울리는 것을 최대 3개 고른다.`,
    user: { parentRole: parentId ? page.nodes[parentId].role : "page-root", siblings, pageDescription: page.description },
    schemaName: "insert_recommendations",
    schema,
  });
  return out.recommended.slice(0, 3).map((id) => {
    const comp = getComponent(id);
    if (comp) return { type: "component" as const, id, spokenName: comp.spokenName };
    const gen = designSystem.genericElements.find((g) => g.kind === id);
    return { type: "generic" as const, id, spokenName: gen?.spokenName ?? id };
  });
}

// ── 호출 6: 요약 발화 (요약 모드 + 역방향 서술 겸용) ──
export async function summarize(
  apiKey: string | null,
  ctx: ProjectContext,
  subtree: unknown,
  withLayout: boolean
): Promise<string> {
  if (!apiKey) return fixtureSummary;
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["summary"],
    properties: { summary: { type: "string" } },
  };
  const out = await chatJSON<{ summary: string }>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 발화 요약기다. ${withLayout ? "레이아웃 결정을 포함해 시각 배치를 서술한다. '생성 완료.'로 시작." : "구조 의미를 요약한다."} 2문장 이내, 결과 먼저, 15어절 이내 문장.`,
    user: subtree,
    schemaName: "summary",
    schema,
  });
  return out.summary;
}

// ── 디자인 시스템(브랜드 팔레트) 생성 — 토큰 역할 고정, hex만 AI가 결정 ──
export interface GeneratedTokens {
  name: string;
  tokens: Record<BrandToken, string>;
}
const HEX = /^#[0-9a-fA-F]{6}$/;

export async function generateBrandTokens(
  apiKey: string | null,
  ctx: ProjectContext
): Promise<GeneratedTokens> {
  if (!apiKey) {
    // 목업: 데모 DS 그대로
    return { name: "Warm Grounds (demo cafe DS)", tokens: { ...designSystem.brandTokens } };
  }
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["name", "cream", "espresso", "caramel", "leaf"],
    properties: {
      name: { type: "string" },
      cream: { type: "string" },    // 밝은 배경
      espresso: { type: "string" }, // 어두운 텍스트/배경
      caramel: { type: "string" },  // 강조
      leaf: { type: "string" },     // 보조
    },
  };
  const out = await chatJSON<{ name: string; cream: string; espresso: string; caramel: string; leaf: string }>(
    apiKey,
    {
      system: `${systemPreamble(ctx)}
당신은 브랜드 팔레트 생성기다. 프로젝트 컨텍스트에 어울리는 hex 색 4개와 팔레트 이름을 만든다.
역할: cream=아주 밝은 배경색, espresso=아주 어두운 텍스트 겸 배경색, caramel=강조색(중간 명도), leaf=보조색(어두운 편, 흰 텍스트가 올라감).
필수 제약: espresso 위 cream 조합과 cream 위 espresso 조합의 WCAG 대비가 7:1 이상이 되도록 명도 차이를 크게. leaf는 흰색과 4.5:1 이상. 형식은 #RRGGBB.`,
      user: { purpose: ctx.purpose, tone: ctx.tone },
      schemaName: "brand_tokens",
      schema,
    }
  );
  const tokens: Record<BrandToken, string> = {
    cream: out.cream,
    espresso: out.espresso,
    caramel: out.caramel,
    leaf: out.leaf,
    white: "#FFFFFF",
  };
  // 결정적 검증 — AI 수치 신뢰 금지: 형식 + 핵심 대비 재계산
  for (const v of Object.values(tokens)) if (!HEX.test(v)) throw new Error("openai-format");
  if (judgeContrast(tokens.espresso, tokens.cream).ratio < 4.5) throw new Error("openai-contrast");
  return { name: out.name || "생성된 팔레트", tokens };
}

// ── 자동 채우기: 빈 필수 슬롯·alt·label을 컨텍스트+다른 페이지 참고로 채움 ──
export interface FillTarget {
  nodeId: NodeId;
  field: "content" | "alt" | "label";
  hint: string; // "히어로 배너의 제목(h1)" 등
}
export interface Fill {
  nodeId: NodeId;
  field: "content" | "alt" | "label";
  value: string;
}

const FIXTURE_FILLS: { match: RegExp; value: string }[] = [
  { match: /제목|title/i, value: "웜 그라운즈" },
  { match: /소개 문단|intro/i, value: "오늘 볶은 원두로 내리는 동네 스페셜티 커피" },
  { match: /CTA|버튼/i, value: "메뉴 보기" },
  { match: /문구|message/i, value: "갓 볶은 원두, 지금 매장에서" },
  { match: /메뉴 이름|name/i, value: "아메리카노" },
  { match: /가격|price/i, value: "4,500원" },
  { match: /주소|address/i, value: "서울 성수동 12-3" },
  { match: /영업시간|hours/i, value: "매일 08:00–20:00" },
  { match: /연락처|contact/i, value: "서울 성수동 12-3 · 02-000-0000" },
  { match: /섹션 제목|heading/i, value: "오늘의 메뉴" },
  { match: /사진|이미지|photo|image/i, value: "김이 오르는 커피 한 잔" },
  { match: /label|레이블/i, value: "매장 안내" },
];

export async function autofillContent(
  apiKey: string | null,
  ctx: ProjectContext,
  targets: FillTarget[],
  referenceText: string // 다른 페이지의 실제 콘텐츠 요약
): Promise<Fill[]> {
  if (targets.length === 0) return [];
  if (!apiKey) {
    return targets.map((t) => ({
      nodeId: t.nodeId,
      field: t.field,
      value: FIXTURE_FILLS.find((f) => f.match.test(t.hint))?.value ?? "내용을 확인하세요",
    }));
  }
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["fills"],
    properties: {
      fills: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["nodeId", "field", "value"],
          properties: {
            nodeId: { type: "string", enum: targets.map((t) => t.nodeId) },
            field: { type: "string", enum: ["content", "alt", "label"] },
            value: { type: "string" },
          },
        },
      },
    },
  };
  const out = await chatJSON<{ fills: Fill[] }>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 콘텐츠 작성자다. 비어 있는 슬롯을 짧은 한국어로 채운다. 같은 프로젝트 다른 페이지의 어조·명명과 일관되게.
다른 페이지 내용 (참고): ${referenceText || "없음"}`,
    user: { targets },
    schemaName: "fills",
    schema,
  });
  const valid = new Set(targets.map((t) => `${t.nodeId}/${t.field}`));
  return out.fills.filter((f) => valid.has(`${f.nodeId}/${f.field}`));
}

// ── 호출 7: 허전함 판단 ──
export interface Gap {
  afterNodeId: string;
  suggestion: string;
  reason: string;
}
export async function findGaps(apiKey: string | null, ctx: ProjectContext, page: Page): Promise<Gap[]> {
  if (!apiKey) {
    const hasCta = Object.values(page.nodes).some((n) => n.componentId === "cta-banner");
    if (hasCta) return [];
    const last = page.rootIds[page.rootIds.length - 1] ?? "";
    return fixtureGaps.map((g) => ({ ...g, afterNodeId: last }));
  }
  const nodeIds = walkReadingOrder(page).map((n) => n.id);
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["gaps"],
    properties: {
      gaps: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["afterNodeId", "suggestion", "reason"],
          properties: {
            afterNodeId: { type: "string", enum: nodeIds.length ? nodeIds : [""] },
            suggestion: { type: "string" },
            reason: { type: "string" },
          },
        },
      },
    },
  };
  const summary = walkReadingOrder(page).map((n) => ({
    id: n.id,
    role: n.role,
    componentId: n.componentId,
    content: (n.content ?? "").slice(0, 40),
  }));
  const out = await chatJSON<{ gaps: Gap[] }>(apiKey, {
    system: `${systemPreamble(ctx)}
당신은 페이지 완성도 평가자다. 페이지 목적 대비 허전한 부분을 최대 3개 찾는다.`,
    user: { tree: summary, description: page.description },
    schemaName: "gaps",
    schema,
  });
  return out.gaps.slice(0, 3);
}
