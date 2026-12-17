"use client";

import { usePathname } from "next/navigation";
import { Page, PageHeader, Skeleton } from "@/components/ui";
import { findNav } from "@/lib/owner/nav";
import AlertStrip from "./alerts/AlertStrip";
import { DEPARTMENT_LABEL } from "./alerts/alertUi";
import OwnerFilterBar from "./OwnerFilterBar";
import useOwnerFilters from "./useOwnerFilters";

/*
 * Frame of every department page: title, one-line purpose, filter bar, content.
 * children: ({ filters, setFilters, params }) => content. Rendered once the remembered filters
 * are in place, so nothing is loaded for the wrong period. filterBar: OwnerFilterBar props, or
 * false for none, or (same args) => either; pageFilters: (same args) => extra controls in the bar.
 */
export default function OwnerPage({ title, description, actions, defaultPreset = "thisMonth", filterBar: bar = {}, pageFilters, children }) {
  const [filters, setFilters, { ready, params }] = useOwnerFilters(defaultPreset);
  const args = { filters, setFilters, params };
  const filterBar = typeof bar === "function" ? bar(args) : bar;
  const department = findNav(usePathname())?.dept.id;
  return (
    <Page>
      <PageHeader title={title} description={description} actions={typeof actions === "function" ? ready && actions(args) : actions} />
      {filterBar !== false && <OwnerFilterBar filters={filters} setFilters={setFilters} onReset={() => setFilters({ preset: defaultPreset, branch: "All", compare: true })} {...filterBar}>{pageFilters?.(args)}</OwnerFilterBar>}
      {DEPARTMENT_LABEL[department] && <AlertStrip department={department} />}
      {ready ? children(args) : <Skeleton className="h-40" />}
    </Page>
  );
}
