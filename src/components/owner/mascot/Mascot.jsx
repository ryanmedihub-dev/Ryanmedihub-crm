"use client";

import { memo, useEffect, useId, useMemo, useRef } from "react";
import { mascotById, renderBody, renderFace, svgIdPrefix } from "./mascots";

const clamp = (v) => Math.max(-1, Math.min(1, v));
const noTracking = () => typeof window === "undefined"
  || window.matchMedia("(hover: none)").matches
  || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/*
 * One character (mascot.css draws the motion). id: a MASCOTS id; mood: happy | attentive | worried |
 * alarmed; size: px; track: the eyes follow the pointer. The pupils move by --lx / --ly set on the
 * root through a ref, one update per animation frame: no React state, no re-render on pointer move.
 */
function Mascot({ id = "astro", mood = "happy", size = 104, track = false, className = "" }) {
  const root = useRef(null);
  const u = svgIdPrefix(useId()); // gradient ids unique per instance
  const m = mascotById(id);
  // The markup is built from constants only (no user text), so injecting it is safe.
  const svg = useMemo(() => ({ __html: renderBody(m.id, u, mood) + renderFace(m.face, mood) }), [m, u, mood]);

  useEffect(() => {
    const el = root.current;
    if (!el || !track || noTracking()) return;
    let frame = 0, x = 0, y = 0;
    const apply = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const dx = clamp((x - (r.left + r.width / 2)) / (window.innerWidth / 2));
      const dy = clamp((y - (r.top + r.height / 2)) / (window.innerHeight / 2));
      el.style.setProperty("--lx", `${(dx * 2.6).toFixed(2)}px`);
      el.style.setProperty("--ly", `${(dy * 2.2).toFixed(2)}px`);
    };
    const move = (e) => { x = e.clientX; y = e.clientY; if (!frame) frame = requestAnimationFrame(apply); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      if (frame) cancelAnimationFrame(frame);
      el.style.removeProperty("--lx");
      el.style.removeProperty("--ly");
    };
  }, [track]);

  // A hidden tab doesn't animate.
  useEffect(() => {
    const el = root.current;
    const sync = () => el?.classList.toggle("paused", document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  return (
    <div ref={root} className={`mz m-${mood} ${className}`} style={{ width: size, height: size }}>
      <div className="sh" />
      <div className="fl" style={{ width: size, height: size }}>
        <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={`${m.name}, ${mood} mood`} style={{ overflow: "visible" }} dangerouslySetInnerHTML={svg} />
      </div>
    </div>
  );
}

export default memo(Mascot);
