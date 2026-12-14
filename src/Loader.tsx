import { useEffect, useRef, useState } from "react";

export function Loader({ label = "Ачаалж байна…", small = false }) {
  return <span className={small ? "brand-loader small" : "brand-loader"} role="status">
    <img src="/tastechek-loader.svg" alt={label} />
  </span>;
}

const threshold = 86;

export function PullRefresh({ busy, refresh }: { busy: boolean; refresh: () => void }) {
  const [pull, setPull] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    if (!playing && !busy) setRefreshing(false);
    if (busy) setPull(0);
  }, [busy, playing]);
  const action = useRef(refresh);
  useEffect(() => { action.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(false), 1500);
    return () => clearTimeout(timer);
  }, [playing]);

  useEffect(() => {
    document.documentElement.classList.add("pull-enabled");
    let start: Touch | undefined;
    let distance = 0;
    function cancel() {
      start = undefined;
      distance = 0;
      setPull(0);
    }
    function begin(event: TouchEvent) {
      cancel();
      if (busy || playing || window.scrollY > 0 || event.touches.length !== 1 ||
          document.querySelector('dialog[open], .modal-backdrop, #profile-panel') ||
          (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
      start = event.touches[0];
    }
    function move(event: TouchEvent) {
      if (!start) return;
      const touch = event.touches[0];
      const dy = touch.clientY - start.clientY;
      if (event.touches.length !== 1 || !event.cancelable || window.scrollY > 0 ||
          dy <= 0 || Math.abs(touch.clientX - start.clientX) > dy) return cancel();
      event.preventDefault();
      distance = Math.min(dy, threshold * 1.25);
      setPull(distance);
    }
    function end() {
      if (distance >= threshold) {
        setRefreshing(true);
        setPlaying(true);
        action.current();
      }
      cancel();
    }
    window.addEventListener("touchstart", begin, { passive: true });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", cancel);
    return () => {
      document.documentElement.classList.remove("pull-enabled");
      window.removeEventListener("touchstart", begin);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", cancel);
    };
  }, [busy, playing]);

  if (!pull && !refreshing) return null;
  return <div className="pull-loader" style={{ transform: `translateY(${refreshing ? 0 : Math.min(0, pull - threshold)}px)` }}>
    <Loader label={refreshing ? "Шинэчилж байна…" : pull >= threshold ? "Тавиад шинэчлэх" : "Доош татаж шинэчлэх"} />
  </div>;
}
