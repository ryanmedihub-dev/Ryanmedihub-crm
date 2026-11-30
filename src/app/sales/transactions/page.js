"use client";

import SalesSidebar from "@/components/Sidebars/SalesSidebar";
import TransactionsListPage from "@/components/transactions/TransactionsListPage";

const CATEGORIES = ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"];

export default function SalesTransactionsPage() {
  return (
    <TransactionsListPage
      Sidebar={SalesSidebar}
      basePath="/sales"
      categories={CATEGORIES}
      allowReverse={false}
      description="Revenue and expenses across every branch."
    />
  );
}
