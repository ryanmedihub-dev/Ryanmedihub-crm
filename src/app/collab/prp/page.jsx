"use client";

import CollabSidebar from "@/components/Sidebars/CollabSidebar";
import PrpSessionsPage from "@/components/prp/PrpSessionsPage";

export default function PRPGFCPage() {
  return (
    <div className="flex min-h-screen">
      <CollabSidebar />
      <PrpSessionsPage api="/api/collab/prp" description="Treatment sessions and payments across collab cities." />
    </div>
  );
}
