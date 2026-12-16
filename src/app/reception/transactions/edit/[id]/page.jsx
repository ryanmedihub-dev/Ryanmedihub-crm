"use client";

import Sidebar from "@/components/Sidebars/ReceptionSidebar";
import TransactionEditPage from "@/components/transactions/TransactionEditPage";

export default function ReceptionEditTransactionPage() {
  return <TransactionEditPage Sidebar={Sidebar} />;
}
