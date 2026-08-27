# 접근성 하이브리드 웹 디자인 툴

전맹·저시력·색각이상 사용자가 **직접 쓰는** 웹 디자인 툴.
구조(Structure)와 시각(Canvas)을 동등한 1급 소스로 두고, AI가 둘 사이를 양방향 번역합니다.
채팅 UI 없음 — AI는 인라인 배지·제안 카드·발화로만 개입합니다.

## 실행

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm test           # 진단 엔진 단위 테스트 (대비 계산, heading 하드 블록 등)
npm run build      # dist/ — 정적 배포용 (서버 불필요)
```

## 체험 방법

1. **키 없이(목업 모드)**: 모든 결정적 기능 + AI 기능은 고정 fixture 응답으로 전체 흐름 동작.
2. **OpenAI API 키 입력** (홈/설정/새 파일 모달 어디서든): 실제 AI 동작. 키는 **메모리에만** 보관 — 저장·전송·localStorage 없음, 새로고침 시 소멸.

### 추천 동선
- **시나리오 B (마우스)**: 홈 → "웜 그라운즈 카페 사이트" → Problems 패널의 문제 3개를 툴 안내만으로 해결 (대비 QuickFix → 역할 확정 → AI alt).
- **시나리오 A (키보드+스크린리더)**: 홈 → ＋ 만들기 → Structure 뷰에서 Space로 조립 → "AI로 시각 디자인 생성" → 역방향 발화로 검증. VoiceOver는 Cmd+F5.
- 어디서든 `?` = 현재 컨텍스트 단축키 낭독.

### 주요 단축키 (Structure 트리)
화살표 탐색 · Space/Cmd+Enter 삽입 · Enter 편집 · Alt+Enter 역할 확정 · Delete 삭제 · Alt+↑↓ 순서 · Cmd+↑↓ 제목 레벨 · Shift+↑↓ 다중 선택 · Cmd+G 묶기 · Cmd+Z 취소 · Alt+S 요약 · Alt+R 남은 작업

## 문서 (docs/)

| 문서 | 내용 |
|---|---|
| [prd.md](docs/prd.md) | 무엇을 왜, 우선순위 |
| [design-tool-spec.md](docs/design-tool-spec.md) | 인터랙션 상세 |
| [data-model.md](docs/data-model.md) | 단일 semantic 모델 |
| [design-system.json/md](docs/design-system.md) | 컴포넌트·토큰·발화 정본 |
| [ai-interface.md](docs/ai-interface.md) | OpenAI 호출 7종 명세 |
| [speech-spec.md](docs/speech-spec.md) | 발화 2채널 명세 |
| [demo-scenario.md](docs/demo-scenario.md) | 시연 대본 = 수용 기준 |
| [golden-rules.md](docs/golden-rules.md) | 사용자 관점 검증 체크리스트 |
| /log (배포 페이지) | 기획 의도·제작 과정 기록 (제출물 2) — `public/log/content.md` |

## 검증 상태

- 진단 엔진 단위 테스트 16개 통과 (심어둔 caramel-on-cream 실패 케이스 포함)
- 툴 UI axe-core 위반 0건 (캔버스 안 사용자 콘텐츠 제외 — 그 위반은 툴의 Problems 패널이 잡는 대상)
- 400px 뷰포트(≈400% 줌) 가로 스크롤 0 (WCAG 1.4.10)
- 사람 검증 필요: 실기기 VoiceOver 시나리오 A 완주, 고대비/그레이스케일 육안

## 배포

정적 빌드(`dist/`) — Vercel에 그대로 배포 가능 (framework: Vite 자동 감지, 설정 불필요).
