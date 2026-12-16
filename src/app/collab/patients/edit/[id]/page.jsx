"use client";

import Sidebar from "@/components/Sidebars/CollabSidebar";
import PatientEditPage from "@/components/patients/PatientEditPage";
import { COLLAB_BRANCHES } from "@/lib/branches";

export default function CollabPatientEditPage() {
  return <PatientEditPage Sidebar={Sidebar} branchOptions={COLLAB_BRANCHES} />;
}
