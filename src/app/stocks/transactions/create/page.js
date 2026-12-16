"use client";

import Sidebar from "@/components/Sidebars/StockSidebar";
import TransactionCreatePage from "@/components/transactions/TransactionCreatePage";

export default function StocksCreateTransactionPage() {
  return <TransactionCreatePage Sidebar={Sidebar} basePath="/stocks" />;
}
