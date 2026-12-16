"use client";

import Sidebar from "@/components/Sidebars/SurgerySidebar";
import PatientDetailPage from "@/components/patients/PatientDetailPage";

export default function SurgeryPatientDetailPage() {
  return <PatientDetailPage Sidebar={Sidebar} basePath="/surgery" consultationForm={false} />;
}
