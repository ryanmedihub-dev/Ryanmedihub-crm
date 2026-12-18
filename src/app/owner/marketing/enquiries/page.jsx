"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import Enquiries from "@/components/owner/sales/Enquiries";

export default function EnquiriesPage() {
  return <OwnerPage title="Website enquiries" description="Enquiries saved in the CRM by source, and which became patients." filterBar={{ branch: false, compare: false }}>{(args) => <Enquiries {...args} lens="marketing" />}</OwnerPage>;
}
