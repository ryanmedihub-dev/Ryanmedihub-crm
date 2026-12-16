"use client";

import Sidebar from "@/components/Sidebars/CollabSidebar";
import PatientDetailPage from "@/components/patients/PatientDetailPage";

export default function CollabPatientDetailPage() {
  return <PatientDetailPage Sidebar={Sidebar} basePath="/collab" />;
}
