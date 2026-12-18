"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import { UploadLeads } from "@/components/owner/marketing/entry";

export default function UploadsPage() {
  return <OwnerPage title="Lead uploads" description="Upload campaign leads, and undo an upload." filterBar={false}>{() => <UploadLeads />}</OwnerPage>;
}
