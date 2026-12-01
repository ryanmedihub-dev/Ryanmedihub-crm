"use client";

import {
  LayoutDashboard,
  HeartPulse,
  CalendarPlus,
  Handshake,
  Receipt,
  Gift,
  FileBarChart,
  TrendingUp,
} from "lucide-react";
import AppSidebar from "./AppSidebar";

// Grouped by the day: book and follow patients, watch the agents, then money and reports.
const SECTIONS = [
  {
    items: [{ label: "Dashboard", href: "/sales/dashboard", icon: LayoutDashboard }],
  },
  {
    title: "Patients",
    items: [
      { label: "Book appointment", href: "/sales/book-appointment", icon: CalendarPlus },
      { label: "Patients", href: "/sales/patients", icon: HeartPulse },
    ],
  },
  {
    title: "Team",
    items: [
      { label: "Agents", href: "/sales/agents", icon: Handshake },
      { label: "Performance", href: "/sales/performance", icon: TrendingUp },
    ],
  },
  {
    title: "Money",
    items: [
      { label: "Transactions", href: "/sales/transactions", icon: Receipt },
      { label: "Incentives", href: "/sales/incentives", icon: Gift },
      { label: "Reports", href: "/sales/reports", icon: FileBarChart },
    ],
  },
];

export default function SalesSidebar({ sidebarOpen, setSidebarOpen } = {}) {
  return (
    <AppSidebar
      panel="Sales"
      homeHref="/sales/dashboard"
      roleLabel="Sales team"
      sections={SECTIONS}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
    />
  );
}
