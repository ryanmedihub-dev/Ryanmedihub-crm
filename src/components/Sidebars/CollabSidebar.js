"use client";

import {
  LayoutDashboard,
  HeartPulse,
  ClipboardList,
  UserPlus,
  UserMinus,
  Receipt,
  Wallet,
  Droplets,
  History,
  FileBarChart,
} from "lucide-react";
import AppSidebar from "./AppSidebar";

// Same grouping as reception: check people in, look after PRP, then money and reports.
const SECTIONS = [
  {
    items: [{ label: "Dashboard", href: "/collab/dashboard", icon: LayoutDashboard }],
  },
  {
    title: "Front desk",
    items: [
      { label: "Add patient", href: "/collab/add-patient", icon: UserPlus },
      { label: "Consult form", href: "/collab/book-consult", icon: ClipboardList },
      { label: "Patients", href: "/collab/patients", icon: HeartPulse },
      { label: "Not visited", href: "/collab/not-visited", icon: UserMinus },
    ],
  },
  {
    title: "PRP",
    items: [
      { label: "PRP patients", href: "/collab/prp", icon: Droplets },
      { label: "Old PRP", href: "/collab/old-prp-patients", icon: History },
    ],
  },
  {
    title: "Money",
    items: [
      { label: "Transactions", href: "/collab/transactions", icon: Receipt },
      { label: "Settlement", href: "/collab/collab-settlement", icon: Wallet },
      { label: "Reports", href: "/collab/reports", icon: FileBarChart },
    ],
  },
];

export default function CollabSidebar({ sidebarOpen, setSidebarOpen } = {}) {
  return (
    <AppSidebar
      panel="Collab"
      homeHref="/collab/dashboard"
      roleLabel="Collab staff"
      sections={SECTIONS}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
    />
  );
}
