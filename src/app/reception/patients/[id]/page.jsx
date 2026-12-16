"use client";

import Sidebar from "@/components/Sidebars/ReceptionSidebar";
import PatientDetailPage from "@/components/patients/PatientDetailPage";

export default function ReceptionPatientDetailPage() {
  return <PatientDetailPage Sidebar={Sidebar} basePath="/reception" />;
}
