// 설정 — API 키(메모리만), 테마, UI 배율, 고대비, 모션, 포커스 링 (저시력 개인화 2층)
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";

export type ThemePref = "system" | "light" | "dark";

export function applyPersonalization(p: {
  theme: ThemePref;
  scale: number;
  contrast: "normal" | "high";
  motion: "system" | "reduce";
  focusRing: number;
}) {
  const root = document.documentElement;
  root.dataset.theme = p.theme;
  root.dataset.contrast = p.contrast;
  root.dataset.motion = p.motion === "reduce" ? "reduce" : "";
  root.style.setProperty("--ui-scale", String(p.scale));
  root.style.setProperty("--focus-ring-width", `${p.focusRing}px`);
}

const stored = {
  theme: "system" as ThemePref,
  scale: 1,
  contrast: "normal" as "normal" | "high",
  motion: "system" as "system" | "reduce",
  focusRing: 2,
};

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const apiKey = useAppStore((s) => s.apiKey);
  const setApiKey = useAppStore((s) => s.setApiKey);
  const announce = useAppStore((s) => s.announce);
  const [key, setKey] = useState(apiKey ?? "");
  const [prefs, setPrefs] = useState({ ...stored });
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const update = <K extends keyof typeof stored>(k: K, v: (typeof stored)[K]) => {
    const next = { ...prefs, [k]: v };
    setPrefs(next);
    Object.assign(stored, next);
    applyPersonalization(next);
  };

  const save = () => {
    setApiKey(key.trim() || null);
    announce(key.trim() ? "API 키 저장됨, 메모리에만. 새로고침 시 재입력." : "목업 모드. 키 없이 체험 가능.");
    onClose();
  };

  return (
    <dialog
      className="app-dialog"
      ref={ref}
      aria-label="설정"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 style={{ marginTop: 0 }}>설정</h2>
      <div className="form-grid">
        <div className="props-field">
          <label htmlFor="set-key">OpenAI API 키 (메모리에만 보관, 저장·전송 안 함)</label>
          <input
            id="set-key"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="비워두면 목업 모드"
            autoFocus
          />
        </div>
        <div className="props-field">
          <label htmlFor="set-theme">테마</label>
          <select id="set-theme" value={prefs.theme} onChange={(e) => update("theme", e.target.value as ThemePref)}>
            <option value="system">OS 설정 따름</option>
            <option value="light">라이트</option>
            <option value="dark">다크 (빛 민감 대응)</option>
          </select>
        </div>
        <div className="props-field">
          <label htmlFor="set-scale">UI 배율 (캔버스 줌과 독립): {Math.round(prefs.scale * 100)}%</label>
          <input
            id="set-scale"
            type="range"
            min="1"
            max="2"
            step="0.25"
            value={prefs.scale}
            onChange={(e) => update("scale", Number(e.target.value))}
          />
        </div>
        <div className="props-field">
          <label htmlFor="set-contrast">고대비</label>
          <select
            id="set-contrast"
            value={prefs.contrast}
            onChange={(e) => update("contrast", e.target.value as "normal" | "high")}
          >
            <option value="normal">기본</option>
            <option value="high">고대비</option>
          </select>
        </div>
        <div className="props-field">
          <label htmlFor="set-motion">모션</label>
          <select
            id="set-motion"
            value={prefs.motion}
            onChange={(e) => update("motion", e.target.value as "system" | "reduce")}
          >
            <option value="system">OS 설정 따름</option>
            <option value="reduce">모션 감소</option>
          </select>
        </div>
        <div className="props-field">
          <label htmlFor="set-ring">포커스 링 두께: {prefs.focusRing}px</label>
          <input
            id="set-ring"
            type="range"
            min="2"
            max="5"
            step="1"
            value={prefs.focusRing}
            onChange={(e) => update("focusRing", Number(e.target.value))}
          />
        </div>
        <div className="dialog-actions">
          <button className="btn" onClick={onClose}>닫기 (Esc)</button>
          <button className="btn btn-primary" onClick={save}>저장</button>
        </div>
      </div>
    </dialog>
  );
}
