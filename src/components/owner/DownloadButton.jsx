"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui";
import { ownerUrl } from "./useOwnerData";

// Downloads a dataset with the same filters the table shows.
export default function DownloadButton({ dataset, filters, extra, label = "Download", size = "sm" }) {
  const toast = useToast();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const download = async (format) => {
    setOpen(false);
    setBusy(true);
    try {
      const res = await fetch(ownerUrl("/api/owner/export", filters, { ...extra, dataset, format }), { credentials: "include" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file could not be made");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || `${dataset}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      const rows = Number(res.headers.get("X-Row-Count") || 0).toLocaleString("en-IN");
      if (res.headers.get("X-Truncated") === "1") toast.warning(`Only the first ${rows} rows are in the file. Choose a shorter period for the rest.`, "Downloaded");
      else toast.success(`${rows} rows`, "Downloaded");
    } catch (e) {
      toast.error(e.message, "Download failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="relative inline-flex">
      <Button size={size} icon={Download} loading={busy} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}<ChevronDown className="w-3.5 h-3.5 text-gray-400" aria-hidden />
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-36 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
          {[["xlsx", "Excel"], ["csv", "CSV"]].map(([f, text]) => (
            <button key={f} type="button" role="menuitem" onClick={() => download(f)} className="block w-full rounded-md px-2.5 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-100">{text}</button>
          ))}
        </div>
      )}
    </div>
  );
}
