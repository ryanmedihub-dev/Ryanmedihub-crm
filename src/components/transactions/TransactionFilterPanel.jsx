import { Building2, CreditCard, Landmark, Link2, Tag } from "lucide-react";
import useBooksBranches from "@/lib/useBooksBranches";
import { METHOD_LABELS } from "@/constants/paymentMethods";
import { FURTHER_MODES } from "@/constants/bankRouting";
import useMasterData from "@/lib/useMasterData";
import { ENTRY_TYPE_FILTER_OPTIONS } from "@/constants/entryTypes";
import SearchableMultiSelect from "@/components/SearchableMultiSelect";
import {
  MULTI_FILTER_KEYS,
  NON_TRANSACTION_TABS,
  REVENUE_CATEGORIES,
  SERVICE_PROCEDURES,
  TRANSPLANT_PROCEDURES,
  UNTRACKED_FURTHER_MODE,
} from "./transactionsHelpers";
import { FilterChip } from "./TransactionBadges";
import { buttonClass } from "@/components/ui";

/* "More filters": every list filter except dates and search (those sit in the toolbar).
   Choices are drafted here and applied together, so the list reloads once. */
export default function FilterPanel({
  activeCategory,
  draftFilters,
  setDraftFilters,
  applyFilters,
  hasPendingChanges,
  onReset,
  branchOptions: branchOptionsProp, // null hides the filter (single-branch roles: the server scopes it)
}) {
  const { expenseCategories, getExpenseTypes } = useMasterData();
  // Not passed → the active books' branches (Ryan never lists Mumbai, La Dolce only Mumbai).
  const booksBranches = useBooksBranches();
  const branchOptions = branchOptionsProp === undefined ? booksBranches : branchOptionsProp;

  return (
    <form
      id="tx-filter-panel"
      onSubmit={(e) => {
        e.preventDefault();
        applyFilters();
      }}
      className="expand-in border-b border-gray-200 bg-gray-50/70 px-4 sm:px-5 py-4"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {branchOptions && (
        <SearchableMultiSelect
          label="Branch"
          icon={Building2}
          allLabel="All Branches"
          value={draftFilters.branch}
          onChange={(v) =>
            setDraftFilters((f) => ({
              ...f,
              branch: v,
            }))
          }
          options={branchOptions.map((b) => ({
            value: b,
            label: b,
          }))}
        />
        )}

        <SearchableMultiSelect
          label="Payment method"
          icon={CreditCard}
          allLabel="All Methods"
          value={draftFilters.paymentMethod}
          onChange={(v) =>
            setDraftFilters((f) => ({
              ...f,
              paymentMethod: v,
            }))
          }
          options={Object.keys(METHOD_LABELS).map((m) => ({
            value: m,
            label: METHOD_LABELS[m] || m,
          }))}
        />

        {!NON_TRANSACTION_TABS.includes(activeCategory) && (
          <SearchableMultiSelect
            label="Entry type"
            icon={Link2}
            allLabel="All Entry Types"
            value={draftFilters.entryType}
            onChange={(v) =>
              setDraftFilters((f) => ({
                ...f,
                entryType: v,
              }))
            }
            options={ENTRY_TYPE_FILTER_OPTIONS.filter((o) => o.value).map((o) => ({
              value: o.value,
              label: o.label.replace(/ only$/, ""),
            }))}
          />
        )}

        {(activeCategory === "ALL" || activeCategory === "TRANSPLANT" || activeCategory === "SERVICE") && (
          <SearchableMultiSelect
            label="Procedure"
            icon={Tag}
            allLabel="All Procedures"
            value={draftFilters.procedure}
            onChange={(v) =>
              setDraftFilters((f) => ({
                ...f,
                procedure: v,
              }))
            }
            options={[...TRANSPLANT_PROCEDURES, ...SERVICE_PROCEDURES].map((p) => ({
              value: p,
              label: p,
            }))}
          />
        )}

        {(REVENUE_CATEGORIES.includes(activeCategory) || activeCategory === "EXPENSE" || activeCategory === "ALL") && (
          <SearchableMultiSelect
            label={activeCategory === "EXPENSE" ? "Paid from" : "Received in"}
            icon={Landmark}
            allLabel="All Accounts"
            value={draftFilters.furtherMode}
            onChange={(v) =>
              setDraftFilters((f) => ({
                ...f,
                furtherMode: v,
              }))
            }
            options={[
              {
                value: UNTRACKED_FURTHER_MODE,
                label: "Untracked",
              },
              ...FURTHER_MODES.map((m) => ({
                value: m,
                label: m,
              })),
            ]}
          />
        )}

        {(activeCategory === "EXPENSE" || activeCategory === "ALL") && (
          <>
            <SearchableMultiSelect
              label="Expense category"
              allLabel="All Categories"
              value={draftFilters.expenseCategory}
              onChange={(v) =>
                setDraftFilters((f) => ({
                  ...f,
                  expenseCategory: v,
                  expenseType: [],
                }))
              }
              options={expenseCategories.map((c) => ({
                value: c,
                label: c,
              }))}
            />

            <SearchableMultiSelect
              label="Expense type"
              allLabel="All Types"
              value={draftFilters.expenseType}
              onChange={(v) =>
                setDraftFilters((f) => ({
                  ...f,
                  expenseType: v,
                }))
              }
              options={(draftFilters.expenseCategory.length
                ? [...new Set(draftFilters.expenseCategory.flatMap((c) => getExpenseTypes(c)))]
                : [...new Set(expenseCategories.flatMap((c) => getExpenseTypes(c)))]
              ).map((t) => ({
                value: t,
                label: t,
              }))}
            />
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <p className="mr-auto text-xs text-gray-500" aria-live="polite">
          {hasPendingChanges ? "Changes not applied yet." : "Pick one or more values in any filter."}
        </p>
        {onReset && (
          <button type="button" onClick={onReset} className={buttonClass("ghost")}>
            Reset
          </button>
        )}
        <button type="submit" disabled={!hasPendingChanges} className={buttonClass("primary")}>
          Apply filters
        </button>
      </div>
    </form>
  );
}

/* Applied (non-date) filters as removable chips. Shown whether or not the panel is open. */
export function ActiveFilterChips({ appliedFilters, removeFilter }) {
  if (!MULTI_FILTER_KEYS.some((k) => appliedFilters[k]?.length)) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 sm:px-5 py-2.5 border-b border-gray-200">
      <span className="text-xs text-gray-500 mr-1">Filtered by</span>

      {appliedFilters.branch.map((v) => (
        <FilterChip key={`branch-${v}`} label={`Branch: ${v}`} onRemove={() => removeFilter("branch", v)} />
      ))}

      {appliedFilters.paymentMethod.map((v) => (
        <FilterChip
          key={`method-${v}`}
          label={`Method: ${METHOD_LABELS[v] || v}`}
          onRemove={() => removeFilter("paymentMethod", v)}
        />
      ))}

      {appliedFilters.procedure.map((v) => (
        <FilterChip key={`procedure-${v}`} label={`Procedure: ${v}`} onRemove={() => removeFilter("procedure", v)} />
      ))}

      {appliedFilters.furtherMode.map((v) => (
        <FilterChip
          key={`account-${v}`}
          label={`Account: ${v === UNTRACKED_FURTHER_MODE ? "Untracked" : v}`}
          onRemove={() => removeFilter("furtherMode", v)}
        />
      ))}

      {appliedFilters.expenseCategory.map((v) => (
        <FilterChip
          key={`expense-category-${v}`}
          label={`Category: ${v}`}
          onRemove={() => removeFilter("expenseCategory", v)}
        />
      ))}

      {appliedFilters.expenseType.map((v) => (
        <FilterChip key={`expense-type-${v}`} label={`Type: ${v}`} onRemove={() => removeFilter("expenseType", v)} />
      ))}

      {appliedFilters.entryType.map((v) => (
        <FilterChip
          key={`entry-${v}`}
          label={`Entry: ${ENTRY_TYPE_FILTER_OPTIONS.find((o) => o.value === v)?.label || v}`}
          onRemove={() => removeFilter("entryType", v)}
        />
      ))}
    </div>
  );
}
