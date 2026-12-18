"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Segmented } from "@/components/reports/FilterBar";
import { Badge } from "@/components/ui";
import { ENTITIES, ENTITY_COOKIE, isMultiEntityUser, parseEntity } from "@/lib/entities";

const ONE_YEAR = 60 * 60 * 24 * 365;

function readEntityCookie() {
  if (typeof document === "undefined") return null;
  const row = document.cookie.split("; ").find((r) => r.startsWith(`${ENTITY_COOKIE}=`));
  return parseEntity(row ? decodeURIComponent(row.split("=")[1]) : "");
}

// Full label from md up, short label below (Ryan / LDC / All).
const opt = (value, full, short) => ({
  value,
  label: (
    <>
      <span className="hidden md:inline">{full}</span>
      <span className="md:hidden">{short}</span>
    </>
  ),
});
const OPTIONS = [
  opt("RYAN", ENTITIES.RYAN.label, "Ryan"),
  opt("LADOLCE", ENTITIES.LADOLCE.label, "LDC"),
  opt("ALL", "Combined", "All"),
];

/**
 * Books switcher for super-admin / owner / Ryan admins: Ryan Medihub | La Dolce | Combined.
 * Writes the crm_entity cookie the server reads on every request, then reloads so every SWR
 * cache, page state and Redis-scoped response is fresh (correctness over smoothness).
 */
export default function EntitySwitcher() {
  const { data: session } = useSession();
  const [value, setValue] = useState("ALL");
  useEffect(() => setValue(readEntityCookie() || "ALL"), []);

  if (!isMultiEntityUser(session?.user)) return null;

  const choose = (next) => {
    if (next === value) return;
    document.cookie = `${ENTITY_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; SameSite=Lax`;
    setValue(next);
    window.location.reload();
  };

  // Segmented from 1100px; a compact dropdown below, so the breadcrumb keeps its room.
  return (
    <>
      <div className="hidden min-[1100px]:block"><Segmented label="Books" options={OPTIONS} value={value} onChange={choose} /></div>
      <select aria-label="Books" value={value} onChange={(e) => choose(e.target.value)}
        className="min-[1100px]:hidden h-8 pl-2 pr-6 rounded-lg border border-gray-200 bg-white text-[13px] font-medium text-gray-700">
        <option value="RYAN">Ryan</option><option value="LADOLCE">LDC</option><option value="ALL">All</option>
      </select>
    </>
  );
}

/** Quiet badge naming a fixed-entity user's books (super-admin / owner see the switcher instead). */
export function EntityBadge({ className }) {
  const { data: session } = useSession();
  const user = session?.user;
  if (!user || isMultiEntityUser(user)) return null;
  const label = ENTITIES[parseEntity(user.entity)]?.label;
  if (!label) return null;
  return (
    <Badge tone="gray" className={className}>
      <span className="sr-only">Books: </span>
      {label}
    </Badge>
  );
}
