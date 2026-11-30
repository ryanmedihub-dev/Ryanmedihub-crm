"use client";

import CollabSidebar from "@/components/Sidebars/CollabSidebar";
import TransactionsListPage from "@/components/transactions/TransactionsListPage";
import { COLLAB_BRANCHES } from "@/lib/branches";

const CATEGORIES = ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"];

export default function CollabTransactionsPage() {
  return (
    <TransactionsListPage
      Sidebar={CollabSidebar}
      basePath="/collab"
      categories={CATEGORIES}
      allowReverse={false}
      branchOptions={COLLAB_BRANCHES}
      description="Revenue and expenses across the collab cities."
    />
  );
}
