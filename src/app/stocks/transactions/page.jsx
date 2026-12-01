"use client";

import StockSidebar from "@/components/Sidebars/StockSidebar";
import TransactionsListPage from "@/components/transactions/TransactionsListPage";

const CATEGORIES = ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"];

export default function StockTransactionsListPage() {
  return (
    <TransactionsListPage
      Sidebar={StockSidebar}
      basePath="/stocks"
      categories={CATEGORIES}
      allowReverse={false}
      description="Sales and expenses, including medicine sold from stock."
    />
  );
}
