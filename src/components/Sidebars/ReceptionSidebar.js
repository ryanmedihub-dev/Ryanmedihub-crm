"use client";

import {
  LayoutDashboard,
  HeartPulse,
  ClipboardList,
  UserPlus,
  UserMinus,
  Receipt,
  Gift,
  Droplets,
  History,
  FileBarChart,
} from "lucide-react";
import AppSidebar from "./AppSidebar";

// Grouped by the desk's day: check people in, look after PRP, then money and reports.
const SECTIONS = [
  {
    items: [{ label: "Dashboard", href: "/reception/dashboard", icon: LayoutDashboard }],
  },
  {
    title: "Front desk",
    items: [
      { label: "Add patient", href: "/reception/add-patient", icon: UserPlus },
      { label: "Consult form", href: "/reception/book-consult", icon: ClipboardList },
      { label: "Patients", href: "/reception/patients", icon: HeartPulse },
      { label: "Not visited", href: "/reception/not-visited", icon: UserMinus },
    ],
  },
  {
    title: "PRP",
    items: [
      { label: "PRP patients", href: "/reception/prp", icon: Droplets },
      { label: "Old PRP", href: "/reception/old-prp-patients", icon: History },
    ],
  },
  {
    title: "Money",
    items: [
      { label: "Transactions", href: "/reception/transactions", icon: Receipt },
      { label: "Incentives", href: "/reception/incentives", icon: Gift },
      { label: "Reports", href: "/reception/reports", icon: FileBarChart },
    ],
  },
];

export default function ReceptionSidebar({ sidebarOpen, setSidebarOpen } = {}) {
  return (
    <AppSidebar
      panel="Reception"
      homeHref="/reception/dashboard"
      roleLabel="Reception staff"
      sections={SECTIONS}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
    />
  );
}
