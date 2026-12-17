"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { IdCard, UserRound } from "lucide-react";
import AppSidebar from "@/components/Sidebars/AppSidebar";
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

const Crumb = createContext(() => {});

// A record page names itself in the breadcrumbs: useOwnerCrumb(patient.name).
export function useOwnerCrumb(label) {
  const set = useContext(Crumb);
  useEffect(() => {
    set(label || "");
    return () => set("");
  }, [label, set]);
}

/* The owner panel's frame: department nav + header, then the page. Scoped design root: .owner-ui (owner.css). */
export default function OwnerShell({ children }) {
  const [crumb, setCrumb] = useState("");
  return (
    <Crumb.Provider value={setCrumb}>
      <div className="owner-ui flex min-h-screen">
        <AppSidebar panel="Owner" homeHref="/owner/dashboard" roleLabel="Owner" sections={SECTIONS} search={SEARCH} expandable detailLabel={crumb} />
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </Crumb.Provider>
  );
}
