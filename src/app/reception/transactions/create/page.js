"use client";

import Sidebar from "@/components/Sidebars/ReceptionSidebar";
import IncentiveTabSwitcher from "@/components/IncentiveTabSwitcher";
import TransactionCreatePage from "@/components/transactions/TransactionCreatePage";

export default function ReceptionCreateTransactionPage() {
  return <TransactionCreatePage Sidebar={Sidebar} basePath="/reception" IncentiveForm={IncentiveTabSwitcher} />;
}
