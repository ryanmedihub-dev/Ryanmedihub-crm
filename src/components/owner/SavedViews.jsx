"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, Trash2 } from "lucide-react";
import { useToast } from "@/components/Toast";
import { Button, Input, Modal, buttonClass } from "@/components/ui";
import useCrmData from "@/lib/useCrmData";

/*
 * Saved views of a table: the page's filters (its URL), the hidden columns and the sort, under a name.
 * Kept per person on the server (/api/owner/settings/views), so they follow the login.
 */
export default function SavedViews({ table, hidden, sort, onApply }) {
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, error, mutate } = useCrmData(open ? `/api/owner/settings/views?table=${table}` : null);
  const views = data?.data || [];

  const save = async (next) => {
    setBusy(true);
    try {
      const res = await fetch("/api/owner/settings/views", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, views: next }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save");
      await mutate(json, { revalidate: false });
      return true;
    } catch (e) {
      toast.error(e.message, "View not saved");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async (e) => {
    e.preventDefault();
    if (await save([...views, { name, query: window.location.search.slice(1), hidden, sort }])) setName("");
  };
  const apply = (v) => {
    router.replace(v.query ? `${pathname}?${v.query}` : pathname, { scroll: false });
    onApply(v);
    setOpen(false);
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "icon-sm")} aria-label="Saved views" title="Saved views"><Bookmark className="h-4 w-4" aria-hidden /></button>
      {open && (
        <Modal title="Saved views" description="The filters, columns and sort order, kept for your login." size="sm" onClose={() => setOpen(false)}>
          {error ? <p className="text-sm text-rose-700">{error.message}</p> : !data ? <p className="text-sm text-gray-500">Loading…</p> : (
            <>
              {views.length > 0 ? (
                <ul className="mb-4 divide-y divide-gray-100">
                  {views.map((v) => (
                    <li key={v.name} className="flex items-center gap-2 py-1">
                      <button type="button" onClick={() => apply(v)} className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm font-medium text-gray-900 hover:bg-gray-50">{v.name}</button>
                      <button type="button" disabled={busy} onClick={() => save(views.filter((x) => x.name !== v.name))} className={buttonClass("ghost", "icon-sm")} aria-label={`Delete the view ${v.name}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mb-4 text-sm text-gray-500">No saved views yet.</p>}
              <form onSubmit={add} className="flex gap-2">
                <Input aria-label="Name of the new view" placeholder="Save what is on screen as…" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
                <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>Save</Button>
              </form>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
