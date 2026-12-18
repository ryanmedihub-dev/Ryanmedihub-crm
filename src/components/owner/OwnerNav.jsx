"use client";

import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { IdCard, Sparkles, UserRound } from "lucide-react";
import AppSidebar from "@/components/Sidebars/AppSidebar";
import dynamic from "next/dynamic";
import AlertBell from "@/components/owner/alerts/AlertBell";
import useCrmData from "@/lib/useCrmData";
import { sessionEntity } from "@/lib/entities";
import { parseOwnerFilters } from "@/lib/owner/filters";
import { navSections } from "@/lib/owner/nav";

const SECTIONS = navSections();

// Records the header search (Ctrl/⌘ + K) finds besides pages.
async function load(q) {
  const res = await fetch(`/api/owner/search?q=${encodeURIComponent(q)}`, { credentials: "include" });
  if (!res.ok) throw new Error("search failed");
  const { data } = await res.json();
  return [
    ...data.patients.map((p) => ({ label: p.name, hint: [p.phone, p.branch].filter(Boolean).join(" · "), href: `/owner/clinic/patients/${p.id}`, icon: UserRound, group: "Patients" })),
    ...data.staff.map((e) => ({ label: e.name, hint: [e.role, e.branch, e.active ? "" : "Left"].filter(Boolean).join(" · "), href: `/owner/people/staff/${e.id}`, icon: IdCard, group: "Staff" })),
  ];
}
const SEARCH = { label: "Search patients, staff, pages", load };

const Shell = createContext(null);

/*
 * A record page registers its record: the breadcrumb shows the label and the page assistant knows
 * what is open. record: { type (RECORD_TYPES in nav.js), id, label } or null while loading.
 */
export function useRegisterRecord(record) {
  const { setRecord } = useContext(Shell) || {};
  const { type, id, label } = record || {};
  useEffect(() => {
    if (!setRecord || !id) return;
    setRecord({ type, id: String(id), label: label || "" });
    return () => setRecord(null);
  }, [setRecord, type, id, label]);
}

// A figure on screen, so the assistant can explain "the 62% you see". Only for explanation: answers use tools.
export function useRegisterVisible(label, value) {
  const visible = useContext(Shell)?.visible;
  useEffect(() => {
    if (!visible || !label || value == null || value === "") return;
    visible.set(label, String(value));
    return () => { visible.delete(label); };
  }, [visible, label, value]);
}

// The live page context sent with a page-assistant question (checked again by the server).
export function usePageContext() {
  const { record, visible } = useContext(Shell) || {};
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: session } = useSession();
  return useCallback(() => {
    const { preset, from, to, branch, compare } = parseOwnerFilters(params);
    return {
      route: pathname,
      filters: preset === "custom" ? { from, to, branch, compare } : { preset, branch, compare },
      record: record || null,
      visible: [...(visible?.entries() || [])].slice(0, 12).map(([label, value]) => ({ label, value })),
      books: session?.user ? sessionEntity(session) : "ALL",
    };
  }, [pathname, params, record, visible, session]);
}

// Opens the page assistant from anywhere in the panel.
// The assistant's code loads when it is first opened (Fixes 02, 5.7).
const AssistantDock = dynamic(() => import("@/components/owner/AssistantDock"), { ssr: false });
// The floating agent: client-only, after first paint.
const FloatingAgent = dynamic(() => import("@/components/owner/mascot/FloatingAgent"), { ssr: false });

export const useOpenAssistant = () => useContext(Shell)?.openDock || (() => {});

/* The owner panel's frame: department nav + header, then the page, plus the page assistant. Design root: .owner-ui (owner.css). */
// aiEnabled: OWNER_AI_ENABLED (read on the server by the layout).
export default function OwnerShell({ children, aiEnabled = true }) {
  const [record, setRecord] = useState(null);
  const [dock, setDock] = useState(false);
  const visible = useRef(new Map()).current;
  const openDock = useCallback(() => setDock(true), []);
  const value = useMemo(() => ({ record, setRecord, visible, openDock }), [record, visible, openDock]);
  // Open alerts: the bell and the department badges (critical + warning). Re-checked every 2 minutes.
  const { data: alertsJson } = useCrmData("/api/owner/alerts/summary", { refreshInterval: 120_000 });
  const alerts = alertsJson?.data;
  const sections = useMemo(() => SECTIONS.map((s) => ({ ...s, items: s.items.map((i) => {
    const d = alerts?.byDepartment?.[i.id];
    return d ? { ...i, badge: d.critical + d.warning } : i;
  }) })), [alerts]);

  // Ctrl/⌘ + J toggles the page assistant.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setDock((d) => !d);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ask = (
    <>
    <AlertBell summary={alerts} />
    <button type="button" onClick={() => setDock((d) => !d)} aria-expanded={dock} title="Ask about this page (Ctrl J)"
      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-gray-200 bg-white text-[13px] font-medium text-gray-700 hover:bg-gray-50 hover:text-gray-900">
      <Sparkles className="w-3.5 h-3.5 text-indigo-600" aria-hidden /><span className="hidden md:inline">Ask AI</span>
    </button>
    </>
  );

  return (
    <Shell.Provider value={value}>
      <div className="owner-ui flex min-h-screen">
        <AppSidebar panel="Owner" homeHref="/owner/dashboard" roleLabel="Owner" sections={sections} search={SEARCH} expandable detailLabel={record?.label} actions={ask} />
        {/* --o-agent-pad: room for the floating agent under the last row (set by FloatingAgent). */}
        <div className="flex-1 min-w-0" style={{ paddingBottom: "var(--o-agent-pad, 0px)" }}>{children}</div>
        {dock && <Suspense><AssistantDock onClose={() => setDock(false)} /></Suspense>}
        <FloatingAgent summary={alerts} dockOpen={dock} openDock={openDock} aiEnabled={aiEnabled} />
      </div>
    </Shell.Provider>
  );
}
