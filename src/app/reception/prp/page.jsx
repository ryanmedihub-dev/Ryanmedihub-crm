"use client";

import ReceptionSidebar from "@/components/Sidebars/ReceptionSidebar";
import PrpSessionsPage from "@/components/prp/PrpSessionsPage";

export default function PRPGFCPage() {
  return (
    <div className="flex min-h-screen">
      <ReceptionSidebar />
      <PrpSessionsPage api="/api/reception/prp" description="Daily treatment sessions and payments for your branch." canDelete />
    </div>
  );
}
