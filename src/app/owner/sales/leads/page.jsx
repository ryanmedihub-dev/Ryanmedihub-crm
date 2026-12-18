"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import Enquiries from "@/components/owner/sales/Enquiries";

export default function SalesLeadsPage() {
  return <OwnerPage title="Leads" description="Enquiries from the website, forms and collab clinics, and who became a patient." filterBar={{ branch: false, compare: false }}>{(args) => <Enquiries {...args} />}</OwnerPage>;
}
