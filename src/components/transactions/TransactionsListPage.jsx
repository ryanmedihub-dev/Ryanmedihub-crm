"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { maskPhone } from "@/utils/phoneUtils";
import { ConfirmDialog, ErrorState, Pagination, Skeleton } from "@/components/ui";

import { useToast } from "@/components/Toast";
import BillGenerator from "@/components/BillGenerator";
import { formatCurrency } from "@/lib/financeUI";
import { METHOD_LABELS } from "@/constants/paymentMethods";
import ReverseTransactionModal from "@/components/finance/ReverseTransactionModal";
import SuspenseManager from "@/components/SuspenseManager";
import ContraManager from "@/components/ContraManager";

import {
  VALID_CATEGORIES,
  NON_TRANSACTION_TABS,
  MULTI_FILTER_KEYS,
  FILTER_KEYS,
  defaultFilters,
  filtersFromParams,
  filterEquals,
  matchingPreset,
  getPresetRange,
  getTodayDate,
  calculateNetAmount,
  formatDateForDisplay,
  formatTime,
  getPatientName,
  getPatientPhone,
  getMedicineName,
  getExpenseGiverName,
} from "./transactionsHelpers";
import { PageHeader, KPIBar, CategoryNavigation, TransactionToolbar } from "./TransactionToolbarUI";
import FilterPanel, { ActiveFilterChips } from "./TransactionFilterPanel";
import { EmptyState } from "./TransactionTableChrome";
import DesktopTable from "./DesktopTable";
import MobileTransactionCard from "./MobileTransactionCard";

function AllTransactionsPageInner({ Sidebar, basePath = "/admin", categories, allowReverse = true, description, branchOptions }) {
  // Which category tabs this role sees (admin: all of them).
  const allowedCats = categories || [...VALID_CATEGORIES];
  const defaultCat = allowedCats.includes("ALL") ? "ALL" : allowedCats[0];
  const { data: session } = useSession();
  const role = session?.user?.role;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const toast = useToast();

  const [transactions, setTransactions] = useState([]);
  const [total, setTotal] = useState(0);

  const [stats, setStats] = useState({
    ALL: { count: 0, total: 0 },
    TRANSPLANT: { count: 0, total: 0 },
    SERVICE: { count: 0, total: 0 },
    MEDICINE: { count: 0, total: 0 },
    EXPENSE: { count: 0, total: 0 },
  });

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false); // first response arrived
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);

  const [activeCategory, setActiveCategory] =
    useState(() => {
      const category =
        searchParams.get("category");

      return VALID_CATEGORIES.has(category) && allowedCats.includes(category)
        ? category
        : defaultCat;
    });

  const [appliedFilters, setAppliedFilters] =
    useState(() =>
      filtersFromParams(searchParams)
    );

  const [draftFilters, setDraftFilters] =
    useState(() =>
      filtersFromParams(searchParams)
    );

  const [tableSearch, setTableSearch] =
    useState("");

  const [debouncedSearch, setDebouncedSearch] =
    useState("");

  const [showFilters, setShowFilters] =
    useState(false);

  const [pendingOnly, setPendingOnly] =
    useState(false);

  const [perPage, setPerPage] = useState(25);
  const [deleting, setDeleting] = useState(false);
  const reqId = useRef(0);

  const [sortConfig, setSortConfig] =
    useState({
      key: "date",
      direction: "desc",
    });

  const [expandedId, setExpandedId] =
    useState(null);

  const [expandedInfo, setExpandedInfo] =
    useState(null);

  const [expandedLoading, setExpandedLoading] =
    useState(false);

  const [deleteTarget, setDeleteTarget] =
    useState(null);

  const [reverseTarget, setReverseTarget] =
    useState(null);

  const [billTransaction, setBillTransaction] =
    useState(null);

  // The page number belongs to one filter set: change a filter and it is back to 1
  // without a second request.
  const filterKey = JSON.stringify([activeCategory, appliedFilters, debouncedSearch, pendingOnly, sortConfig, perPage]);
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = useCallback((p) => setPageState({ key: filterKey, page: p }), [filterKey]);

  const searchDebounceRef = useRef(null);

  const handleSearch = (value) => {
    setTableSearch(value);

    clearTimeout(searchDebounceRef.current);

    searchDebounceRef.current =
      setTimeout(() => {
        setDebouncedSearch(value);
      }, 350);
  };

  
  
  const buildFilterParams = useCallback(
    (overrides = {}) => {
      const p = new URLSearchParams({
        category: activeCategory,
        ...overrides,
      });

      const addArray = (key) => {
        if (appliedFilters[key]?.length) {
          p.set(key, appliedFilters[key].join(","));
        }
      };

      addArray("branch");
      addArray("paymentMethod");
      addArray("procedure");
      addArray("furtherMode");
      addArray("expenseCategory");
      addArray("expenseType");
      addArray("entryType");

      if (appliedFilters.dateFrom) p.set("dateFrom", appliedFilters.dateFrom);
      if (appliedFilters.dateTo) p.set("dateTo", appliedFilters.dateTo);
      if (debouncedSearch) p.set("search", debouncedSearch);
      if (activeCategory === "EXPENSE" && pendingOnly) p.set("approvalStatus", "PENDING");

      return p;
    },
    [activeCategory, appliedFilters, debouncedSearch, pendingOnly]
  );

  const fetchData = useCallback(
    async (refresh = false) => {
      if (
        NON_TRANSACTION_TABS.includes(
          activeCategory
        )
      ) {
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const id = ++reqId.current;
      try {
        refresh
          ? setRefreshing(true)
          : setLoading(true);

        setError(null);

        const p = buildFilterParams({
          page,
          limit: perPage,
          sortKey: sortConfig.key,
          sortDir: sortConfig.direction,
        });

        const res = await fetch(
          `/api/transactions/get-all?${p.toString()}`,
          {
            credentials: "include",
          }
        );

        if (!res.ok) {
          throw new Error(
            `HTTP ${res.status}`
          );
        }

        const data = await res.json();
        if (id !== reqId.current) return; // superseded by a newer request

        if (!data.success) {
          throw new Error(
            data.message ||
              data.error ||
              "Failed to load transactions"
          );
        }

        setTransactions(
          data.transactions || []
        );

        setTotal(data.total || 0);

        if (data.stats) {
          
          
          const revenueAndExpense = ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"];
          const all = revenueAndExpense.reduce(
            (acc, cat) => {
              const s = data.stats[cat] || { count: 0, total: 0 };
              return { count: acc.count + (s.count || 0), total: acc.total + (s.total || 0) };
            },
            { count: 0, total: 0 },
          );
          setStats({ ...data.stats, ALL: all });
        }
      } catch (err) {
        if (id !== reqId.current) return;
        setError(err.message);
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoaded(true);
        }
      }
    },
    [
      activeCategory,
      buildFilterParams,
      page,
      perPage,
      sortConfig,
    ]
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (activeCategory !== "EXPENSE") {
      setPendingOnly(false);
    }
  }, [activeCategory]);

  useEffect(() => {
    const params = new URLSearchParams();

    if (activeCategory !== defaultCat) {
      params.set(
        "category",
        activeCategory
      );
    }

    Object.entries(appliedFilters).forEach(
      ([key, value]) => {
        if (Array.isArray(value)) {
          if (value.length) {
            params.set(key, value.join(","));
          }
        } else if (value) {
          params.set(key, value);
        }
      }
    );

    const qs = params.toString();

    router.replace(
      qs ? `${pathname}?${qs}` : pathname,
      { scroll: false }
    );
  }, [
    activeCategory,
    appliedFilters,
    pathname,
    router,
  ]);

  const toggleExpand = async (row) => {
    if (expandedId === row._id) {
      setExpandedId(null);
      return;
    }

    setExpandedId(row._id);
    setExpandedInfo(null);

    const receivableId =
      row.receivableId ||
      row.externalParty?.linkedReceivableId;

    const payableId =
      row.payableId ||
      row.externalParty?.linkedPayableId;

    if (!receivableId && !payableId) {
      return;
    }

    setExpandedLoading(true);

    try {
      const endpoint = receivableId
        ? `/api/receivables/${receivableId}`
        : `/api/payables/${payableId}`;

      const res = await fetch(endpoint);
      const data = await res.json();

      if (res.ok) {
        setExpandedInfo({
          type: receivableId
            ? "receivable"
            : "payable",
          data:
            data.receivable ||
            data.payable,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setExpandedLoading(false);
    }
  };

  const handleSort = (key) => {
    setSortConfig((previous) => ({
      key,
      direction:
        previous.key === key &&
        previous.direction === "asc"
          ? "desc"
          : "asc",
    }));
  };

  const applyFilters = () => {
    setAppliedFilters(draftFilters);
  };

  const clearFilters = () => {
    const defaults = defaultFilters();

    setDraftFilters(defaults);
    setAppliedFilters(defaults);
    setTableSearch("");
    setDebouncedSearch("");
  };

  const removeFilter = (key, value) => {
    const update = (filters) => {
      if (
        MULTI_FILTER_KEYS.includes(key)
      ) {
        return {
          ...filters,
          [key]: value
            ? filters[key].filter(
                (v) => v !== value
              )
            : [],
        };
      }

      
      
      if (key === "dateFrom" || key === "dateTo") {
        return { ...filters, [key]: getTodayDate() };
      }

      return {
        ...filters,
        [key]: "",
      };
    };

    setDraftFilters(update);
    setAppliedFilters(update);
  };

  
  
  const onDatePreset = (key) => {
    const range = getPresetRange(key);
    setDraftFilters((f) => ({ ...f, ...range }));
    setAppliedFilters((f) => ({ ...f, ...range }));
  };

  // Custom range from the toolbar applies at once (dates are the primary filter).
  const onDateChange = (key, value) => {
    setDraftFilters((f) => ({ ...f, [key]: value }));
    setAppliedFilters((f) => ({ ...f, [key]: value }));
  };

  const activeDatePreset = matchingPreset(
    appliedFilters.dateFrom,
    appliedFilters.dateTo
  );

  const pages = Math.max(
    1,
    Math.ceil(total / perPage)
  );

  const current = Math.min(page, pages);


  const hasPendingChanges =
    FILTER_KEYS.some(
      (key) =>
        !filterEquals(
          draftFilters[key],
          appliedFilters[key]
        )
    );

  const hasActiveFilters =
    MULTI_FILTER_KEYS.some(
      (key) =>
        appliedFilters[key]?.length > 0
    ) ||
    appliedFilters.dateFrom !==
      getTodayDate() ||
    appliedFilters.dateTo !==
      getTodayDate() ||
    !!tableSearch;

  
  
  const activeFilterCount =
    MULTI_FILTER_KEYS.reduce(
      (sum, key) => sum + (appliedFilters[key]?.length || 0),
      0
    );

  const openBill = (row) => {
    setBillTransaction(row);
  };

  const onEditRow = (row) => {
    router.push(`${basePath}/transactions/edit/${row._id}`);
  };

  
  
  
  const fetchAllMatchingFilters = async () => {
    const BATCH_SIZE = 2000;
    let batchPage = 1;
    let all = [];
    for (;;) {
      const p = buildFilterParams({
        page: batchPage,
        limit: BATCH_SIZE,
        sortKey: sortConfig.key,
        sortDir: sortConfig.direction,
      });
      const res = await fetch(`/api/transactions/get-all?${p.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.success) throw new Error(data.message || data.error || "Failed to load transactions");

      const batch = data.transactions || [];
      all = all.concat(batch);

      const grandTotal = data.total || 0;
      if (batch.length === 0 || all.length >= grandTotal) break;
      batchPage += 1;
    }
    return all;
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const allRows = await fetchAllMatchingFilters();
      if (!allRows.length) {
        toast?.error?.("No transactions match the current filters");
        return;
      }

      const headers = [
        "Date",
        "Patient Name",
        "Phone",
        "Branch",
        "Category",
        "Procedure",
        "Medicine Name",
        "Quantity",
        "Payment Type",
        "Payment Method",
        "Account / Bank (Further Mode)",
        "Receipt Mode",
        "Original Amount",
        "TransID / Card No",
        "Discount",
        "Net Amount",
        "Pending Amount",
        "Remarks",
        "Created By",
        "Date & Time",
        "Total Edits",
        "Cost Type",
        "Entry Type",
        "Expense Category",
        "Expense Type",
        "Paid To / Received From Type",
        "Vendor Contact",
        "Commission Receiver",
        "Counsellor",
        "Per Session Cost",
        "Per Unit Cost",
        "GST Base Amount",
        "GST Rate %",
        "GST Amount",
        "Invoice Total",
        "TDS Rate %",
        "TDS Amount",
        "TDS Category",
        "External Party",
        "External Party Direction",
        "External Party Method",
        "Collab Our Share",
        "Collab Clinic Share",
        "Linked To",
        "Settlement",
        "Reversed",
        "Reversal Reason",
        "Approval Status",
        "Approval By",
        "Approval Date",
        "Receipt Files",
        "Created By Email",
        "Created From Branch",
        "Last Edited By",
        "Last Edited At",
        "Last Edit Changes",
      ];

      const dateTime = (d) => (d ? `${formatDateForDisplay(d)} ${formatTime(d)}`.trim() : "");

      const csvRows = allRows.map((row) => {
        const rowCategory = row.transactionCategory || row.category || "TRANSPLANT";
        const isExpense = rowCategory === "EXPENSE";
        const isMedicine = rowCategory === "MEDICINE";
        const discount = Number(row.discount) || 0;
        const net = calculateNetAmount(row);
        const tax = row.taxDetails || {};
        const ext = row.externalParty || {};
        const lastEdit = row.editors?.[row.editors.length - 1];

        return [
          formatDateForDisplay(row.date),
          isExpense ? getExpenseGiverName(row) : getPatientName(row),
          isExpense ? "" : maskPhone(getPatientPhone(row), role),
          row.branch || "",
          rowCategory,
          isMedicine
            ? ""
            : isExpense
              ? row.expenseType || row.expense || row.expenseCategory || ""
              : row.procedure || "",
          isMedicine ? getMedicineName(row) : "",
          isMedicine ? (row.quantity ?? "") : "",
          row.paymentType || "",
          METHOD_LABELS[row.method] || row.method || "",
          row.furtherMode || "",
          row.receiptMode || "",
          Math.round((net + discount) * 100) / 100,
          row.paymentId || "",
          discount,
          net,
          row.patient?.payments?.pendingAmount ?? "",
          row.remarks || "",
          row.createdBy?.name || "",
          dateTime(row.createdBy?.date || row.createdAt),
          row.editors?.length || 0,
          row.costType || "",
          row.entryType || "",
          row.expense || "",
          row.expenseType || "",
          row.expenseGiver?.type || "",
          row.expenseGiver?.vendorId?.contact || "",
          row.commissionReceiver?.name ? `${row.commissionReceiver.name} (${row.commissionReceiver.type || ""})` : "",
          row.patient?.counselling?.counsellor?.name || "",
          row.perSessionCost ?? "",
          row.perUnitCost ?? "",
          tax.baseAmount ?? "",
          tax.gstRate ?? "",
          tax.gstAmount ?? "",
          tax.invoiceTotal ?? "",
          tax.tdsApplied ? tax.tdsRate ?? "" : "",
          tax.tdsApplied ? tax.tdsAmount ?? "" : "",
          tax.tdsApplied ? tax.tdsCategory || "" : "",
          ext.name || "",
          ext.direction ? ext.direction.replace("_", " ") : "",
          ext.method ? METHOD_LABELS[ext.method] || ext.method : "",
          row.collabSplit?.ourShare || "",
          row.collabSplit?.clinicShare || "",
          row.linkedDocType || "",
          row.isSettlement ? "Yes" : "",
          row.isReversed ? "Yes" : row.reversalOf ? "Reversal entry" : "",
          row.reversalReason || "",
          row.approvalStatus || "",
          row.approvalActionBy?.name || "",
          dateTime(row.approvalActionBy?.date),
          (row.receipts || []).map((r) => r.url).filter(Boolean).join(" | "),
          row.createdBy?.email || "",
          row.createdBy?.branch || "",
          lastEdit?.name || "",
          dateTime(lastEdit?.date),
          (lastEdit?.updatedFields || []).map((u) => `${u.name}: ${u.previousValue ?? ""} → ${u.newValue ?? ""}`).join("; "),
        ];
      });

      const csv = [headers, ...csvRows]
        .map((line) => line.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
        .join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `transactions_${activeCategory.toLowerCase()}_${getTodayDate()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast?.success?.(`Exported ${allRows.length.toLocaleString()} transaction${allRows.length === 1 ? "" : "s"}`);
    } catch (err) {
      toast?.error?.(err.message || "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const pad = `max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-8 pb-5 sm:pb-7 ${Sidebar ? "pt-16 lg:pt-7" : "pt-5 sm:pt-7"}`;

  // Before the first response: a skeleton shaped like the page, inside the shell.
  if (!loaded) {
    return (
      <div className={`min-h-screen ${Sidebar ? "lg:flex" : ""}`}>
        {Sidebar && <Sidebar />}
        <main className={Sidebar ? "flex-1 min-w-0" : "w-full"}>
          <div className={pad} aria-busy="true" aria-label="Loading transactions">
            {error ? (
              <section className="bg-white border border-gray-200 rounded-xl">
                <ErrorState title="Couldn't load transactions" description={error} onRetry={() => fetchData()} />
              </section>
            ) : (
              <>
                <Skeleton className="h-7 w-44 mb-2" />
                <Skeleton className="h-4 w-72 mb-6" />
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-gray-100 border border-gray-200 rounded-xl overflow-hidden mb-6">
                  {Array.from({ length: 5 }).map((_, n) => (
                    <div key={n} className="bg-white px-5 py-4"><Skeleton className="h-3.5 w-24" /><Skeleton className="h-6 w-28 mt-2.5" /></div>
                  ))}
                </div>
                <section className="bg-white border border-gray-200 rounded-xl">
                  <div className="flex gap-4 px-4 h-11 items-center border-b border-gray-200">{Array.from({ length: 6 }).map((_, n) => <Skeleton key={n} className="h-3.5 w-20" />)}</div>
                  <div className="px-4 py-3 border-b border-gray-200"><Skeleton className="h-9 w-80" /></div>
                  {Array.from({ length: 8 }).map((_, n) => (
                    <div key={n} className="flex items-center gap-6 px-4 h-12 border-b border-gray-100 last:border-0">
                      <Skeleton className="h-3.5 w-20" /><Skeleton className="h-3.5 w-44" /><Skeleton className="h-3.5 w-24" /><Skeleton className="h-3.5 w-20 ml-auto" />
                    </div>
                  ))}
                </section>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-gray-50 ${
        Sidebar ? "lg:flex" : ""
      }`}
    >
      {Sidebar && <Sidebar />}

      <main
        className={
          Sidebar ? "flex-1 min-w-0" : "w-full"
        }
      >
        <div className={pad}>
          <PageHeader
            description={description}
            activeCategory={activeCategory}
            refreshing={refreshing}
            onRefresh={() => fetchData(true)}
            onExport={handleExport}
            exporting={exporting}
            onCreate={() =>
              router.push(
                `${basePath}/transactions/create`
              )
            }
            hasExport={
              !NON_TRANSACTION_TABS.includes(
                activeCategory
              )
            }
          />

          <KPIBar stats={stats} />

          <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="px-2 sm:px-3 border-b border-gray-200">
              <CategoryNavigation
                allowed={allowedCats}
                activeCategory={activeCategory}
                stats={stats}
                onChange={setActiveCategory}
              />
            </div>

            {!NON_TRANSACTION_TABS.includes(
              activeCategory
            ) && (
              <TransactionToolbar
                search={tableSearch}
                onSearch={handleSearch}
                showFilters={showFilters}
                onToggleFilters={() =>
                  setShowFilters((v) => !v)
                }
                pendingOnly={pendingOnly}
                onPendingToggle={() =>
                  setPendingOnly((v) => !v)
                }
                activeCategory={activeCategory}
                hasActiveFilters={
                  hasActiveFilters
                }
                activeFilterCount={activeFilterCount}
                onClear={clearFilters}
                activeDatePreset={activeDatePreset}
                onDatePreset={onDatePreset}
                dateFrom={appliedFilters.dateFrom}
                dateTo={appliedFilters.dateTo}
                onDateChange={onDateChange}
              />
            )}

            {showFilters &&
              !NON_TRANSACTION_TABS.includes(
                activeCategory
              ) && (
                <FilterPanel
                  branchOptions={branchOptions}
                  activeCategory={activeCategory}
                  draftFilters={draftFilters}
                  setDraftFilters={
                    setDraftFilters
                  }
                  applyFilters={applyFilters}
                  hasPendingChanges={
                    hasPendingChanges
                  }
                  appliedFilters={
                    appliedFilters
                  }
                  removeFilter={removeFilter}
                  onReset={clearFilters}
                />
              )}

            {!NON_TRANSACTION_TABS.includes(activeCategory) && (
              <ActiveFilterChips appliedFilters={appliedFilters} removeFilter={removeFilter} />
            )}

            {error && !NON_TRANSACTION_TABS.includes(activeCategory) ? (
              <ErrorState title="Couldn't load transactions" description={error} onRetry={() => fetchData(true)} />
            ) : activeCategory === "SUSPENSE" ? (
              <SuspenseManager />
            ) : activeCategory === "CONTRA" ? (
              <ContraManager />
            ) : transactions.length === 0 ? (
              <EmptyState
                hasFilters={
                  hasActiveFilters
                }
              />
            ) : (
              <div aria-busy={loading || undefined} className={`transition-opacity duration-150 ${loading ? "opacity-60" : ""}`}>
                <DesktopTable
                  category={activeCategory}
                  rows={transactions}
                  sortConfig={sortConfig}
                  onSort={handleSort}
                  onDelete={setDeleteTarget}
                  onReverse={allowReverse ? setReverseTarget : undefined}
                  onBill={openBill}
                  onEdit={onEditRow}
                  expandedId={expandedId}
                  onExpand={toggleExpand}
                  linkedInfo={expandedInfo}
                  linkedLoading={
                    expandedLoading
                  }
                />

                <div className="md:hidden">
                  {transactions.map((row) => (
                    <MobileTransactionCard
                      key={row._id}
                      row={row}
                      category={activeCategory}
                      expanded={
                        expandedId === row._id
                      }
                      onExpand={() =>
                        toggleExpand(row)
                      }
                      onDelete={
                        setDeleteTarget
                      }
                      onReverse={allowReverse ? setReverseTarget : undefined}
                      onBill={openBill}
                      onEdit={onEditRow}
                      linkedInfo={expandedInfo}
                      linkedLoading={expandedLoading}
                    />
                  ))}
                </div>

                <Pagination
                  page={current}
                  pageSize={perPage}
                  total={total}
                  onPage={setPage}
                  onPageSize={setPerPage}
                  sizes={[10, 25, 50, 100]}
                  loading={loading}
                />
              </div>
            )}
          </section>
        </div>
      </main>

      {}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete this transaction?"
          message={`${formatCurrency(deleteTarget.amount)} on ${formatDateForDisplay(deleteTarget.date)} will be deleted. This can't be undone.`}
          confirmLabel="Delete transaction"
          busy={deleting}
          onClose={() => setDeleteTarget(null)}
          onConfirm={async () => {
            setDeleting(true);
            try {
              const category = deleteTarget.transactionCategory || deleteTarget.category || "TRANSPLANT";
              const endpoint =
                category === "TRANSPLANT" ? "/api/transactions/transplant/delete"
                : category === "SERVICE" ? "/api/transactions/service/delete"
                : category === "MEDICINE" ? "/api/transactions/medicine/delete"
                : "/api/transactions/expense/delete";
              const res = await fetch(endpoint, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ transactionId: deleteTarget._id }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || "Delete failed");
              toast.success("Transaction deleted");
              setDeleteTarget(null);
              fetchData(true);
            } catch (err) {
              toast.error(err.message || "Delete failed");
            } finally {
              setDeleting(false);
            }
          }}
        />
      )}

      {reverseTarget && (
        <ReverseTransactionModal
          transaction={reverseTarget}
          onClose={() =>
            setReverseTarget(null)
          }
          onDone={() => fetchData(true)}
        />
      )}

      {billTransaction && (
        <BillGenerator
          transactionId={
            billTransaction.patient &&
            billTransaction.costType ===
              "Revenue"
              ? typeof billTransaction.patient ===
                "object"
                ? billTransaction.patient._id
                : billTransaction.patient
              : billTransaction._id
          }
          onClose={() =>
            setBillTransaction(null)
          }
        />
      )}
    </div>
  );
}

export default function TransactionsListPage(props) {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <AllTransactionsPageInner {...props} />
    </Suspense>
  );
}
