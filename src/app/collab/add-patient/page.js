"use client";

import Sidebar from "@/components/Sidebars/CollabSidebar";
import AddPatientPage from "@/components/patients/AddPatientPage";
import { COLLAB_BRANCHES } from "@/lib/branches";

export default function CollabAddPatientPage() {
  return <AddPatientPage Sidebar={Sidebar} branchOptions={COLLAB_BRANCHES} />;
}
