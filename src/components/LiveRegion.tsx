// aria-live — speech-spec §4: 단일 노드 재사용, 연속 발화 300ms 디바운스 병합(최신만).
// assertive는 하드 블록 거부 전용 — 즉시 반영.
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/useAppStore";

export function LiveRegion() {
  const live = useAppStore((s) => s.live);
  const [politeText, setPoliteText] = useState("");
  const [assertiveText, setAssertiveText] = useState("");
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!live) return;
    if (live.politeness === "assertive") {
      if (timer.current) window.clearTimeout(timer.current);
      setAssertiveText(live.text);
      setPoliteText("");
    } else {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setPoliteText(live.text);
        setAssertiveText("");
      }, 300);
    }
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [live]);

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {politeText}
      </div>
      <div aria-live="assertive" aria-atomic="true" className="visually-hidden">
        {assertiveText}
      </div>
      {/* 저시력: 마지막 발화를 상태 표시줄에도 (시각 대응물 — G1-4 역방향) */}
      <div className="status-line" aria-hidden="true">
        {live?.text ?? ""}
      </div>
    </>
  );
}
