"use client";

import Sidebar from "@/components/Sidebars/SalesSidebar";
import TransactionCreatePage from "@/components/transactions/TransactionCreatePage";

export default function SalesCreateTransactionPage() {
  return <TransactionCreatePage Sidebar={Sidebar} basePath="/sales" />;
}
