"use client";

import { useSession } from "next-auth/react";
import { branchesOfEntity } from "@/lib/entities";

// Branches offered by a FINANCE page's Branch filter: the active books' branches.
// Ryan → every branch but Mumbai, La Dolce → Mumbai, Combined (or session still loading) → all.
// Non-finance pages (patients, employees, leads) keep ALL_BRANCHES; entry forms are not filters.
export default function useBooksBranches() {
  const { data: session } = useSession();
  return branchesOfEntity(session?.user?.activeEntity || session?.user?.entity);
}
