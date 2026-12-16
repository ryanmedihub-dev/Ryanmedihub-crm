"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";
import { DEFINITIONS } from "@/lib/owner/definitions";

// ⓘ with a one-line definition: hover, keyboard focus or tap. The bubble spans the nearest
// positioned parent (a card), so it can't run off a phone screen.
export default function InfoTip({ id, text, label }) {
  const def = DEFINITIONS[id];
  const body = text || def?.short;
  const tipId = useId();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (e) => (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) && setOpen(false);
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  if (!body) return null;
  return (
    <span ref={ref} className="inline-flex" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={`What is ${label || def?.label || "this"}?`}
        aria-describedby={open ? tipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        className="relative z-10 -m-1 p-1 rounded text-gray-400 hover:text-gray-700"
      >
        <Info className="w-3.5 h-3.5" aria-hidden />
      </button>
      {open && (
        <span id={tipId} role="tooltip" className="absolute left-2 right-2 top-9 z-30 max-w-xs rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-normal leading-5 text-gray-700 shadow-lg whitespace-normal">
          {body}
        </span>
      )}
    </span>
  );
}
