"use client";

import Sidebar from "@/components/Sidebars/ReceptionSidebar";
import PatientEditPage from "@/components/patients/PatientEditPage";

export default function ReceptionPatientEditPage() {
  return <PatientEditPage Sidebar={Sidebar} />;
}
