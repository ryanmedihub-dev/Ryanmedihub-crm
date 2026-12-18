"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import { SettlementsTable } from "@/components/owner/collab/collabUi";

export default function CollabSettlementsPage() {
  return (
    <OwnerPage title="Collab settlements" description="Money settled with collab clinics. Click one for the cases it covered." filterBar={{ branch: false, compare: false }}>
      {({ filters, setFilters, params }) => <SettlementsTable filters={filters} setFilters={setFilters} params={params} />}
    </OwnerPage>
  );
}
