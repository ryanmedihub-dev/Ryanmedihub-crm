"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import { CasesTable, RESTART_NOTE } from "@/components/owner/collab/collabUi";

export default function CollabCasesPage() {
  return (
    <OwnerPage title="Collab cases" description="Cases from collab clinics. Click a case for its money and history." filterBar={{ branch: false, compare: false }}>
      {({ filters, setFilters, params }) => <><p className="mb-4 text-[13px] text-gray-500">{RESTART_NOTE}</p><CasesTable filters={filters} setFilters={setFilters} params={params} /></>}
    </OwnerPage>
  );
}
