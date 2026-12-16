"use client";

import Sidebar from "@/components/Sidebars/CollabSidebar";
import TransactionEditPage from "@/components/transactions/TransactionEditPage";
import { COLLAB_BRANCHES } from "@/lib/branches";

export default function CollabEditTransactionPage() {
  return <TransactionEditPage Sidebar={Sidebar} branchOptions={COLLAB_BRANCHES} defaultBranch="" />;
}
