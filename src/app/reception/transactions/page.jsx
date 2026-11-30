"use client";

import ReceptionSidebar from "@/components/Sidebars/ReceptionSidebar";
import TransactionsListPage from "@/components/transactions/TransactionsListPage";

const CATEGORIES = ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"];

export default function ReceptionTransactionsPage() {
  return (
    <TransactionsListPage
      Sidebar={ReceptionSidebar}
      basePath="/reception"
      categories={CATEGORIES}
      allowReverse={false}
      branchOptions={null}
      description="Revenue and expenses recorded at your branch."
    />
  );
}
