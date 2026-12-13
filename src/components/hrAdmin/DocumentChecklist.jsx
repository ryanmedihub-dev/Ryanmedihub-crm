"use client";

import { HR_DOCUMENTS, HR_DOCUMENT_GROUPS } from "@/constants/hrDocuments";

const BY_GROUP = HR_DOCUMENT_GROUPS.map((g) => [g, HR_DOCUMENTS.filter((d) => d.group === g)]);

/** "Documents to collect" picker. keys: Set of HR_DOCUMENTS keys; onChange(nextSet). */
export default function DocumentChecklist({ keys, onChange }) {
  const toggle = (key) => { const n = new Set(keys); n.has(key) ? n.delete(key) : n.add(key); onChange(n); };
  const toggleGroup = (docs, on) => { const n = new Set(keys); docs.forEach((d) => (on ? n.add(d.key) : n.delete(d.key))); onChange(n); };

  return (
    <section>
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h3 className="text-sm font-semibold text-gray-900">Documents to collect</h3>
        <p className={`text-[13px] tabular-nums ${keys.size ? "text-gray-500" : "text-rose-600"}`} aria-live="polite">
          {keys.size ? `${keys.size} document${keys.size === 1 ? "" : "s"} will be requested` : "Pick at least one document"}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {BY_GROUP.map(([group, docs]) => {
          const on = docs.filter((d) => keys.has(d.key)).length;
          return (
            <div key={group} className="rounded-lg border border-gray-200">
              <label className="flex items-center gap-2.5 px-3 py-2 border-b border-gray-100 bg-gray-50/70 rounded-t-lg cursor-pointer">
                <input
                  type="checkbox"
                  className="size-4 accent-indigo-600"
                  checked={on === docs.length}
                  ref={(el) => el && (el.indeterminate = on > 0 && on < docs.length)}
                  onChange={(e) => toggleGroup(docs, e.target.checked)}
                />
                <span className="text-xs font-medium uppercase tracking-wide text-gray-500">{group}</span>
              </label>
              <ul className="p-1">
                {docs.map((d) => (
                  <li key={d.key}>
                    <label className="flex items-start gap-2.5 px-2 py-1.5 rounded-md hover:bg-gray-50 cursor-pointer">
                      <input type="checkbox" className="size-4 mt-0.5 accent-indigo-600" checked={keys.has(d.key)} onChange={() => toggle(d.key)} />
                      <span className="min-w-0">
                        <span className="block text-sm text-gray-900">{d.label}</span>
                        {d.hint && <span className="block text-xs text-gray-500">{d.hint}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
