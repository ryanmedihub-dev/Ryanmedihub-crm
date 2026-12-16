"use client";

import Sidebar from "@/components/Sidebars/ReceptionSidebar";
import BookConsultPage from "@/components/patients/BookConsultPage";

export default function ReceptionBookConsultPage() {
  return <BookConsultPage Sidebar={Sidebar} />;
}
