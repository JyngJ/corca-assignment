// 데이터 모델 정의 — docs/data-model.md 정본
export type NodeId = string;

export type ElementRole =
  | "heading" | "paragraph" | "image" | "button" | "link"
  | "list" | "listitem" | "group" | "text" | "url";

export type BrandToken = "cream" | "espresso" | "caramel" | "leaf" | "white";

export type GroupAs = "section" | "nav" | "aside" | "div";

export interface Comment {
  id: string;
  nodeId: NodeId;
  author: string;
  text: string;
  createdAt: string;
}

export interface SemanticNode {
  id: NodeId;
  parentId: NodeId | null;
  childIds: NodeId[];

  kind: "component" | "element";
  componentId?: string;
  variant?: string;
  slotId?: string;

  role: ElementRole;
  roleStatus: "confirmed" | "inferred" | "ambiguous";
  roleCandidates?: { role: ElementRole; level?: number; confidence: number }[];
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  groupAs?: GroupAs;
  label?: string;
  content?: string;
  alt?: string;
  altStatus?: "missing" | "ai-draft" | "confirmed";
  href?: string;

  layout?: { direction: "row" | "column" };
  colorPair?: { fg: BrandToken; bg: BrandToken };

  comments: Comment[];
}

export interface ProjectContext {
  purpose: string;
  target: string;
  tone: string;
  description?: string;
}

export interface Page {
  id: string;
  name: string;
  description?: string;
  linkedPageIds: string[];
  rootIds: NodeId[];
  nodes: Record<NodeId, SemanticNode>;
}

export interface Project {
  id: string;
  context: ProjectContext;
  pages: Page[];
  designSystemId: string;
}

// ── 진단 (파생 데이터) ──
export type DiagSeverity = "error" | "warning" | "hint";

export type DiagCode =
  | "ALT_MISSING"
  | "LABEL_MISSING"
  | "SLOT_REQUIRED_EMPTY"
  | "HEADING_SKIP"
  | "CONTRAST_FAIL"
  | "CONTENT_TOO_LONG"
  | "ROLE_AMBIGUOUS"
  | "SECTION_SPARSE";

export interface QuickFix {
  label: string;
  patch: Partial<SemanticNode>;
}

export interface Diagnostic {
  id: string;
  nodeId: NodeId;
  severity: DiagSeverity;
  code: DiagCode;
  message: string;
  quickFix?: QuickFix;
}

export interface LayoutDecision {
  nodeId: NodeId;
  variant: string;
  colorPair: { fg: BrandToken; bg: BrandToken };
}
