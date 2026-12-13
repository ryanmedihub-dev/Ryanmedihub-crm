"use client";

import {
  LayoutDashboard,
  ClipboardList,
  UserCheck,
  FileCheck2,
  UsersRound,
  FileSignature,
} from "lucide-react";
import AppSidebar from "./AppSidebar";

const SECTIONS = [
  {
    items: [
      { label: "Dashboard", href: "/hr-admin/dashboard", icon: LayoutDashboard, exact: true },
    ],
  },
  {
    title: "Hiring",
    items: [
      { label: "Candidates", href: "/hr-admin/candidates", icon: ClipboardList, exact: true },
      { label: "Selected", href: "/hr-admin/candidates/selected", icon: UserCheck },
    ],
  },
  {
    title: "Onboarding",
    items: [
      { label: "Onboarding", href: "/hr-admin/onboarding", icon: FileCheck2 },
    ],
  },
  {
    title: "Team",
    items: [
      { label: "Employees", href: "/hr-admin/employees", icon: UsersRound },
      { label: "Offer letters", href: "/hr-admin/offer-letters", icon: FileSignature },
    ],
  },
];

export default function HRAdminSidebar({ sidebarOpen, setSidebarOpen } = {}) {
  return (
    <AppSidebar
      panel="HR Admin"
      homeHref="/hr-admin/dashboard"
      roleLabel="HR admin"
      sections={SECTIONS}
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
    />
  );
}
