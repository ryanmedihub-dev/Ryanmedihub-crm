"use client";

/*
 * Promise-based replacement for window.confirm, rendered with the shared ConfirmDialog:
 *   if (!(await confirmAction({ message: "Delete this?", confirmLabel: "Delete" }))) return;
 * A plain string works too. Resolves true on confirm, false on cancel / Esc / backdrop.
 */
import { createRoot } from "react-dom/client";
import { ConfirmDialog } from "./index";

export function confirmAction(opts) {
  const o = typeof opts === "string" ? { message: opts } : opts || {};
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      // Unmount after the current event finishes (never during React's own render).
      setTimeout(() => { root.unmount(); host.remove(); }, 0);
    };
    root.render(
      <ConfirmDialog
        title={o.title || "Are you sure?"}
        message={o.message}
        confirmLabel={o.confirmLabel || "Confirm"}
        tone={o.tone || "danger"}
        onConfirm={() => done(true)}
        onClose={() => done(false)}
      />,
    );
  });
}
