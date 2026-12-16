"use client";

import {
  Boxes, FileDown, Handshake, HeartPulse, IdCard, IndianRupee, LayoutDashboard, Megaphone, PhoneCall, Sparkles, Stethoscope, UserRound, UsersRound, Wallet,
} from "lucide-react";
import AppSidebar from "@/components/Sidebars/AppSidebar";

const SECTIONS = [
  { items: [{ label: "Overview", href: "/owner/dashboard", icon: LayoutDashboard, exact: true }] },
  {
    title: "Business",
    items: [
      { label: "Sales & Revenue", href: "/owner/sales", icon: IndianRupee },
      { label: "Patients", href: "/owner/patients", icon: HeartPulse },
      ...(process.env.NEXT_PUBLIC_OWNER_CALLS === "true" ? [{ label: "Leads & Calls", href: "/owner/leads-calls", icon: PhoneCall }] : []),
      { label: "Marketing", href: "/owner/marketing", icon: Megaphone },
    ],
  },
  {
    title: "Operations",
    items: [
      { label: "Surgery & OT", href: "/owner/surgery", icon: Stethoscope },
      { label: "Inventory", href: "/owner/inventory", icon: Boxes },
      { label: "Collab Clinics", href: "/owner/collab", icon: Handshake, ryanOnly: true },
    ],
  },
  {
    title: "People",
    items: [
      { label: "Team", href: "/owner/team", icon: UsersRound },
      { label: "HR", href: "/owner/hr", icon: IdCard },
    ],
  },
  { title: "Money", items: [{ label: "Finance", href: "/owner/finance", icon: Wallet }] },
  {
    title: "Tools",
    items: [
      { label: "Downloads", href: "/owner/downloads", icon: FileDown },
      { label: "AI Assistant", href: "/owner/assistant", icon: Sparkles },
    ],
  },
];

// Records the header search (Ctrl/⌘ + K) finds besides pages.
async function load(q) {
  const res = await fetch(`/api/owner/search?q=${encodeURIComponent(q)}`, { credentials: "include" });
  if (!res.ok) throw new Error("search failed");
  const { data } = await res.json();
  return [
    ...data.patients.map((p) => ({ label: p.name, hint: [p.phone, p.branch].filter(Boolean).join(" · "), href: `/owner/patients/${p.id}`, icon: UserRound, group: "Patients" })),
    ...data.staff.map((e) => ({ label: e.name, hint: [e.role, e.branch, e.active ? "" : "Left"].filter(Boolean).join(" · "), href: `/owner/team/${e.id}`, icon: IdCard, group: "Staff" })),
  ];
}
const SEARCH = { label: "Search patients, staff, pages", load };

export default function OwnerSidebar() {
  return <AppSidebar panel="Owner" homeHref="/owner/dashboard" roleLabel="Owner" sections={SECTIONS} search={SEARCH} />;
}
