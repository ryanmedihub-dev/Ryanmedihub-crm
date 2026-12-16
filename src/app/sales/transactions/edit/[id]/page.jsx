"use client";

import Sidebar from "@/components/Sidebars/SalesSidebar";
import TransactionEditPage from "@/components/transactions/TransactionEditPage";

export default function SalesEditTransactionPage() {
  return <TransactionEditPage Sidebar={Sidebar} />;
}
