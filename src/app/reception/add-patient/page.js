"use client";

import Sidebar from "@/components/Sidebars/ReceptionSidebar";
import AddPatientPage from "@/components/patients/AddPatientPage";

export default function ReceptionAddPatientPage() {
  return <AddPatientPage Sidebar={Sidebar} />;
}
