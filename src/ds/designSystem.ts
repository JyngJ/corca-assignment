// design-system.json 로더 + 타입
import raw from "../../docs/design-system.json";
import type { BrandToken } from "../types/model";

export interface SlotDef {
  id: string;
  spokenName: string;
  kind: string;
  level?: number;
  required?: boolean;
  altRequired?: boolean;
  min?: number;
  max?: number;
  itemSlots?: SlotDef[];
}

export interface ComponentDef {
  id: string;
  spokenName: string;
  htmlRole: string;
  labelRequired?: boolean;
  slots: SlotDef[];
  variants: string[];
  allowedColorPairs: [string, string][];
  speechPattern: string;
}

export interface GenericElementDef {
  kind: string;
  spokenName: string;
  altRequired?: boolean;
  params?: { level?: number[]; as?: string[]; labelRequiredFor?: string[] };
}

export interface DiagStyleDef {
  color: string;
  shape: string;
  icon: string;
  label: string;
}

export interface DesignSystem {
  name: string;
  uiPalette: {
    light: Record<string, string>;
    dark: Record<string, string>;
    diagnostics: Record<"error" | "warning" | "hint", DiagStyleDef>;
  };
  brandTokens: Record<BrandToken, string>;
  allowedColorPairs: { fg: BrandToken; bg: BrandToken }[];
  components: ComponentDef[];
  genericElements: GenericElementDef[];
}

export const designSystem = raw as unknown as DesignSystem;

/** AI 생성 팔레트 적용 — 토큰 "역할"(이름)은 고정, hex만 교체.
 *  컴포넌트 구조·슬롯·variant·허용 조합(역할 기준)은 공통이라 그대로 동작.
 *  대비 판정은 항상 tokenHex 실시간 계산이라 자동으로 새 값 기준. */
export function applyBrandTokens(tokens: Record<BrandToken, string>, name: string) {
  designSystem.brandTokens = { ...tokens };
  designSystem.name = name;
}

export function getComponent(id: string): ComponentDef | undefined {
  return designSystem.components.find((c) => c.id === id);
}

export function getSlotDef(componentId: string, slotId: string): SlotDef | undefined {
  const comp = getComponent(componentId);
  if (!comp) return undefined;
  for (const s of comp.slots) {
    if (s.id === slotId) return s;
    if (s.itemSlots) {
      const item = s.itemSlots.find((i) => i.id === slotId);
      if (item) return item;
    }
  }
  return undefined;
}

export function tokenHex(token: BrandToken): string {
  return designSystem.brandTokens[token];
}

export function isAllowedPair(fg: BrandToken, bg: BrandToken): boolean {
  return designSystem.allowedColorPairs.some((p) => p.fg === fg && p.bg === bg);
}

/** 컴포넌트별 허용 조합 (없으면 전역) */
export function allowedPairsFor(componentId?: string): { fg: BrandToken; bg: BrandToken }[] {
  if (componentId) {
    const comp = getComponent(componentId);
    if (comp?.allowedColorPairs) {
      return comp.allowedColorPairs.map(([fg, bg]) => ({ fg: fg as BrandToken, bg: bg as BrandToken }));
    }
  }
  return designSystem.allowedColorPairs;
}
