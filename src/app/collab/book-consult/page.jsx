"use client";

import Sidebar from "@/components/Sidebars/CollabSidebar";
import BookConsultPage from "@/components/patients/BookConsultPage";
import { COLLAB_BRANCHES } from "@/lib/branches";

export default function CollabBookConsultPage() {
  return <BookConsultPage Sidebar={Sidebar} branchOptions={COLLAB_BRANCHES} agentFieldType="searchable-select" />;
}
