# 디자인 시스템 명세 — 툴 UI 팔레트 + 시연용 카페 DS

> 구현 입력물. 기계가 읽는 정본은 `design-system.json`. 이 문서는 그 근거와 규칙.

---

## Part A. 툴 UI 색 스킴

### 원칙
1. 의미를 빨강↔초록 축에 싣지 않는다. 의미 구분은 파랑↔주황 축 (색각이상 대부분에서 생존).
2. 색은 3중 부호화(색+모양+텍스트)의 한 겹. 색 제거 시에도 완전 동작.
3. UI 바탕은 무채색(웜 그레이), 유채색 = "의미 있음" 신호로만.
4. Error/Warning/Hint는 hue뿐 아니라 **명도도 서로 다르게** — 전색맹(그레이스케일 시각)에서도 3단계 구분 가능해야 함.
5. 모든 텍스트 대비 ≥ 4.5:1, 본문은 ≥ 7:1 목표.

### 팔레트 (Okabe-Ito 기반)

| 토큰 | 라이트 | 다크 | 용도 |
|---|---|---|---|
| `ui.bg` | #FFFFFF | #1C1917 | 앱 배경 |
| `ui.panel` | #F5F5F4 | #292524 | 패널 배경 |
| `ui.border` | #E7E5E4 | #44403C | 보더/구분선 |
| `ui.text` | #1C1917 | #FAFAF9 | 본문 (대비 ≥7:1) |
| `ui.textMuted` | #57534E | #A8A29E | 보조 텍스트 (≥4.5:1 유지 확인) |
| `ui.accent` | #0072B2 | #56B4E9 | 선택·활성·링크 |
| `diag.error` | #D55E00 | #D55E00 | + 팔각형/X 아이콘 + "오류" 레이블 |
| `diag.warning` | #F0E442 | #F0E442 | + 삼각형/! 아이콘 + "경고" 레이블. **텍스트는 항상 어두운 색 위에** |
| `diag.hint` | #56B4E9 | #56B4E9 | + 원/전구 아이콘 + "제안" 레이블 |
| `ui.focusRing` | 2색: inner #FFFFFF outer #1C1917 | inner #1C1917 outer #FAFAF9 | 어떤 배경에서도 가시 (Windows 고대비 방식) |

### forced-colors 대응
- `forced-colors: active`에서 배지·포커스·선택 표시는 시스템 색(`CanvasText`, `Highlight`, `LinkText`)으로 매핑. 모양·텍스트 레이블이 의미를 전달하므로 색 치환에도 기능 유지.
- 배지 배경이 강제 제거될 수 있으므로 아이콘은 배경색이 아닌 전경 도형(stroke/fill)으로 그림.

---

## Part B. 시연용 카페 디자인 시스템 "Warm Grounds"

### 브랜드 색 토큰

| 토큰 | 값 | 용도 |
|---|---|---|
| `brand.cream` | #FAF3E7 | 밝은 배경 |
| `brand.espresso` | #3E2723 | 어두운 텍스트/배경 |
| `brand.caramel` | #C68B4E | 강조 (⚠ 아래 대비표 참고) |
| `brand.leaf` | #4E6E58 | 보조 |
| `brand.white` | #FFFFFF | — |

### 대비 사전 계산표 (판정은 결정적 — WCAG 2.x 공식)

| 조합 (fg on bg) | 비율 | AA 일반(4.5) | AA 대형(3.0) |
|---|---|---|---|
| espresso on cream | 12.4:1 | ✅ | ✅ |
| white on espresso | 14.3:1 | ✅ | ✅ |
| white on leaf | 5.5:1 | ✅ | ✅ |
| espresso on caramel | 6.1:1 | ✅ | ✅ |
| **caramel on cream** | **2.6:1** | ❌ | ❌ |
| white on caramel | 2.4:1 | ❌ | ❌ |

> ⚠ `caramel on cream`은 **의도적으로 심어둔 실패 조합** — 시나리오 B에서 대비 경고 시연용.
> 구현 시 위 수치는 코드에서 재계산할 것 (여기 값은 근사치, 정본은 계산 함수).

### 컴포넌트 5종

각 컴포넌트: `발화명`(Structure View 표시/발화), `role 구조`, `슬롯`(필수/선택), `variants`(AI가 고를 수 있는 레이아웃 선택지), `허용 색 조합`(통과 조합만).

#### 1. HeroBanner — 발화명 "히어로 배너"
- 구조: `<header>` > h1 + p + [button] + [img]
- 슬롯: `title`(h1, 필수) / `intro`(문단, 필수) / `cta`(버튼, 선택) / `bgImage`(이미지, 선택, alt 필수)
- variants: `text-only` / `image-right` / `image-bg`(이미지 위 텍스트 — 오버레이 자동 적용)
- 허용 색: espresso-on-cream, white-on-espresso
- 발화 패턴: "히어로 배너. 제목 {title}. {슬롯 n개 중 m개 채워짐}"

#### 2. MenuCardList — 발화명 "메뉴 카드 목록"
- 구조: `<section aria-label>` > h2 + ul > li*n (li = img + h3 + p(가격))
- 슬롯: `heading`(h2, 필수) / `cards`(1~6개, 각: `photo`(alt 필수)+`name`+`price`)
- variants: `grid-3` / `grid-2` / `list-vertical`
- 허용 색: espresso-on-cream, espresso-on-white
- 발화 패턴: "메뉴 카드 목록 '{heading}'. 카드 {n}개."

#### 3. InfoSection — 발화명 "매장 안내"
- 구조: `<section aria-label>` > h2 + dl(주소/영업시간) + [img(지도, alt 필수)]
- 슬롯: `heading`(필수) / `address`(필수) / `hours`(필수) / `map`(선택)
- variants: `map-right` / `stacked`
- 허용 색: espresso-on-cream

#### 4. CtaBanner — 발화명 "방문 유도 배너"
- 구조: `<aside>` > p + a(button 스타일)
- 슬롯: `message`(필수) / `button`(필수: 텍스트+링크)
- variants: `full-width` / `boxed`
- 허용 색: white-on-espresso, white-on-leaf

#### 5. Footer — 발화명 "푸터"
- 구조: `<footer>` > address + nav(aria-label="SNS") > ul > li > a
- 슬롯: `contact`(필수) / `snsLinks`(0~4개, 각: 이름+URL)
- variants: `single-row` / `stacked`
- 허용 색: white-on-espresso

### 범용 요소 ("다른 컴포넌트 추가하기")
heading(h1–h6) / paragraph / image(alt 필수) / button / link / list / section·nav·aside·div(그룹)
— DS 컴포넌트 밖 자유 삽입용. 색은 반드시 토큰 통과 조합에서만 선택.

### 발화 스타일 가이드
- 구조: "무엇이 + 어디에 + 어떻게 됐다". 15어절 이내.
- 상태 변화는 결과 먼저: "삭제했습니다, h3 '아메리카노'" (X "h3 '아메리카노'를 삭제했습니다" — 핵심 정보 선행 원칙은 결과 동사)
- 숫자 정보는 뒤에: "3번째, 5개 중".
- 진단 발화: "{심각도}: {문제}. {위치}. {권장 조치}."
