"use client";

import { useEffect } from "react";

/*
 * Keyboard behaviour for legacy overlays (.overlay-in), matching what the shared <Modal>
 * (a native <dialog>) gets from the browser:
 *  - Escape presses the top-most overlay's own Close button
 *  - focus moves into an overlay when it opens and returns to the trigger when it closes
 *  - Tab / Shift+Tab cycle inside the top-most overlay
 * Native dialogs are left alone.
 */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const topOverlay = () => {
  if (document.querySelector("dialog[open]")) return null;
  const all = document.querySelectorAll(".overlay-in");
  return all[all.length - 1] || null;
};
const focusables = (el) => [...el.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);

export default function OverlayEscape() {
  useEffect(() => {
    const returnTo = new WeakMap();

    const onKey = (e) => {
      const top = topOverlay();
      if (!top) return;
      if (e.key === "Escape" && !e.defaultPrevented) {
        const close = top.querySelector('button[aria-label="Close"], button[aria-label^="Close "]');
        if (close && !close.disabled) { e.preventDefault(); close.click(); }
      } else if (e.key === "Tab") {
        const items = focusables(top);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (!top.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };

    // Overlays mount and unmount with React state, so watch the DOM for them.
    const seen = new Set();
    const sync = () => {
      const now = new Set(document.querySelectorAll(".overlay-in"));
      for (const el of now) {
        if (seen.has(el)) continue;
        seen.add(el);
        returnTo.set(el, document.activeElement);
        if (!el.contains(document.activeElement)) {
          const items = focusables(el);
          // prefer the first form field; fall back to the first control
          (items.find((n) => /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName)) || items[0])?.focus({ preventScroll: true });
        }
      }
      for (const el of [...seen]) {
        if (now.has(el)) continue;
        seen.delete(el);
        const back = returnTo.get(el);
        if (back && back.isConnected && !topOverlay()) back.focus({ preventScroll: true });
      }
    };
    // At most one check per frame, however many DOM changes a render makes.
    let frame = 0;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); }); };
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("keydown", onKey);
    return () => { mo.disconnect(); cancelAnimationFrame(frame); window.removeEventListener("keydown", onKey); };
  }, []);
  return null;
}
