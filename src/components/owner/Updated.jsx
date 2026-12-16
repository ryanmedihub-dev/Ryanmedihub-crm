"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

const ago = (iso) => {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ago`;
};

// "Updated 2 min ago · Refresh". meta: from useOwnerData.
export default function Updated({ meta, onRefresh, busy }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!meta?.generatedAt) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-gray-500">
      <span aria-live="polite">Updated {ago(meta.generatedAt)}</span>
      <button type="button" onClick={onRefresh} disabled={busy} className="inline-flex items-center gap-1 rounded px-1 font-medium text-indigo-700 hover:underline disabled:opacity-50">
        <RefreshCw className={`w-3 h-3 ${busy ? "animate-spin" : ""}`} aria-hidden />Refresh
      </button>
    </p>
  );
}
