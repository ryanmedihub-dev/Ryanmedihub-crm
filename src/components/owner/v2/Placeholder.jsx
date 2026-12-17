"use client";

import { usePathname } from "next/navigation";
import { Construction } from "lucide-react";
import OwnerPage from "@/components/owner/OwnerPage";
import { EmptyState, Panel } from "@/components/ui";
import { findNav } from "@/lib/owner/nav";

/*
 * Navigation scaffolding for a page a later v2 part builds: title and purpose from nav.js,
 * the usual filter bar, no numbers. Each route file is one line re-exporting this; the part
 * that builds the page replaces the file.
 */
export default function Placeholder() {
  const pathname = usePathname();
  const hit = findNav(pathname);
  const page = hit?.page.href === pathname || !hit ? hit?.page : null;
  const title = page?.label === "Overview" ? hit.dept.label : page?.label || hit?.detail?.title || "Details";
  const part = page?.part || hit?.page.part || hit?.dept.part;
  return (
    <OwnerPage title={title} description={page?.description || hit?.dept.description}>
      {() => (
        <Panel>
          <EmptyState icon={Construction} title={part ? `Coming in part ${part}` : "Coming soon"} description="This page is being built. Its figures will appear here when it is ready." />
        </Panel>
      )}
    </OwnerPage>
  );
}
