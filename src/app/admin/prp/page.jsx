"use client";

import PrpSessionsPage from "@/components/prp/PrpSessionsPage";

export default function AdminPRPPage() {
  return (
    <PrpSessionsPage
      api="/api/reception/prp"
      description="Every branch: scheduled sessions and their payments."
      exportPrefix="Admin_PRP_GFC"
    />
  );
}
