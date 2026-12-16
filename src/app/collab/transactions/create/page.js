"use client";

import Sidebar from "@/components/Sidebars/CollabSidebar";
import CollabCaseForm from "@/components/CollabCaseForm";
import CollabSettlementPanel from "@/components/CollabSettlementPanel";
import TransactionCreatePage from "@/components/transactions/TransactionCreatePage";
import { COLLAB_BRANCHES } from "@/lib/branches";

export default function CollabCreateTransactionPage() {
  return (
    <TransactionCreatePage
      Sidebar={Sidebar}
      basePath="/collab"
      branchOptions={COLLAB_BRANCHES}
      defaultBranch=""
      CaseForm={CollabCaseForm}
      SettlementPanel={CollabSettlementPanel}
    />
  );
}
