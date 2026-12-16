"use client";

import Sidebar from "@/components/Sidebars/StockSidebar";
import TransactionEditPage from "@/components/transactions/TransactionEditPage";

export default function StocksEditTransactionPage() {
  return <TransactionEditPage Sidebar={Sidebar} />;
}
