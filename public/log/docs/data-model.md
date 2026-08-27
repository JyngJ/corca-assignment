# 데이터 모델 정의서

> 세 뷰(Structure/Canvas/Dual)가 공유하는 단일 semantic 모델. TypeScript 기준.
> 원칙: 뷰는 이 모델의 렌더링일 뿐이다. 뷰 전용 상태(선택, 스크롤)는 모델에 넣지 않는다.

```ts
// ── 프로젝트 ─────────────────────────────
interface Project {
  id: string;
  context: ProjectContext;          // 모든 AI 호출의 참조
  pages: Page[];
  designSystemId: string;           // design-system.json 참조
}

interface ProjectContext {
  purpose: string;                  // 폼 선택: "카페 홍보" 등
  target: string;                   // "근처 직장인"
  tone: string;                     // "따뜻하고 간결"
  description?: string;             // 짧은 자유 서술 (채팅 아님 — 1회 입력 필드)
}

interface Page {
  id: string;
  name: string;
  description?: string;             // 이 페이지가 무엇인지
  linkedPageIds: string[];          // 어떤 페이지와 연결되는지 (IA 확장 대비)
  rootIds: NodeId[];                // 문서 순서 = 읽기 순서 (source of truth)
  nodes: Record<NodeId, SemanticNode>;
}

// ── Semantic 노드 ─────────────────────────
type NodeId = string;

interface SemanticNode {
  id: NodeId;
  parentId: NodeId | null;
  childIds: NodeId[];               // 순서 = 읽기 순서

  // 정체성: DS 컴포넌트 인스턴스이거나, 범용 요소이거나
  kind: "component" | "element";
  componentId?: string;             // kind=component: DS 컴포넌트 id ("hero-banner")
  variant?: string;                 // AI 또는 사용자가 고른 variant
  slotId?: string;                  // 부모가 component일 때, 어느 슬롯을 채우는지

  // semantic 속성 (kind=element이거나 슬롯 내부 요소)
  role: ElementRole;                // "heading" | "paragraph" | "image" | ...
  roleStatus: "confirmed" | "inferred" | "ambiguous";
  //   confirmed: 사용자 확정 / inferred: AI 추론 수용 / ambiguous: 물음표 배지 대상
  roleCandidates?: { role: ElementRole; level?: number; confidence: number }[];
  headingLevel?: 1|2|3|4|5|6;
  label?: string;                   // landmark aria-label / 접근 가능한 이름
  content?: string;                 // 텍스트 콘텐츠
  alt?: string;                     // 이미지 대체 텍스트
  altStatus?: "missing" | "ai-draft" | "confirmed";
  href?: string;

  // 제약형 시각 속성 — 토큰 참조만, 자유값 금지
  layout?: { direction: "row" | "column"; };
  colorPair?: { fg: BrandToken; bg: BrandToken };  // allowedColorPairs 검증 대상

  comments: Comment[];
}

type ElementRole =
  | "heading" | "paragraph" | "image" | "button" | "link"
  | "list" | "listitem" | "group";  // group.as = section|nav|aside|div → label 규칙 적용
type BrandToken = "cream" | "espresso" | "caramel" | "leaf" | "white";

interface Comment {
  id: string; nodeId: NodeId; author: string; text: string; createdAt: string;
}

// ── 진단 (파생 데이터 — 저장하지 않고 매 변경 시 재계산) ──
interface Diagnostic {
  id: string;
  nodeId: NodeId;
  severity: "error" | "warning" | "hint";
  code: DiagCode;
  message: string;                  // 발화·표시 겸용. 발화 스타일 가이드 준수
  quickFix?: QuickFix;
}

type DiagCode =
  | "ALT_MISSING"          // error
  | "LABEL_MISSING"        // error: landmark label 없음
  | "SLOT_REQUIRED_EMPTY"  // error
  | "HEADING_SKIP"         // error: 계층 건너뜀 (조작 자체는 차단되지만 AI 생성 결과 검증용)
  | "CONTRAST_FAIL"        // warning: 대비 미달 (수치 포함)
  | "CONTENT_TOO_LONG"     // warning
  | "ROLE_AMBIGUOUS"       // hint: 물음표 배지
  | "SECTION_SPARSE";      // hint: AI "허전함" 판단

interface QuickFix {
  label: string;                    // "espresso로 교체"
  patch: Partial<SemanticNode>;     // 적용할 변경
}

// ── AI가 생성하는 레이아웃 결정 (Structure→Canvas 출력) ──
interface LayoutDecision {
  nodeId: NodeId;
  variant: string;                  // 해당 컴포넌트의 variants 중 하나 (enum 강제)
  colorPair: { fg: BrandToken; bg: BrandToken }; // allowedColorPairs 중 하나
}
```

## 불변 규칙 (모델 수준에서 강제)

1. **읽기 순서 = childIds 순서.** 캔버스의 시각 배치는 이 순서를 재배열할 수 없다 (variant가 시각 배치만 바꿈).
2. **heading 계층**: 형제·조상 관계에서 레벨 건너뜀 금지. 위반 조작은 커밋 전 거부(유일한 하드 블록). AI 생성 결과는 커밋 후 진단으로 검증.
3. **colorPair는 allowedColorPairs 검증** — 단, 통과 실패 조합도 저장은 허용(비차단 원칙), CONTRAST_FAIL 진단 발생.
4. **진단은 파생 데이터** — 모델 변경마다 순수 함수로 재계산. AI성 진단(ROLE_AMBIGUOUS 후보, SECTION_SPARSE)만 비동기 병합.
5. **undo/redo는 모델 스냅샷 단위** — 모든 편집은 모델에 대한 순수 변환. 발화는 변환 결과에서 생성.

## 저장
- 클라이언트 사이드: 프로젝트 전체를 단일 JSON으로 직렬화 (파일 다운로드/업로드 또는 브라우저 저장).
- API 키는 프로젝트 JSON에 절대 포함하지 않음.
