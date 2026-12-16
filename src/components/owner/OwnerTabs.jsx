"use client";

import { Segmented } from "@/components/reports/FilterBar";
import { Select } from "@/components/ui";

// Tabs on a desktop, a select on a phone. tabs: [{ value, label }].
export default function OwnerTabs({ label, tabs, value, onChange, className = "" }) {
  return (
    <div className={className}>
      <div className="hidden md:block"><Segmented label={label} options={tabs} value={value} onChange={onChange} /></div>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} searchable={false} className="md:hidden">
        {tabs.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
      </Select>
    </div>
  );
}
