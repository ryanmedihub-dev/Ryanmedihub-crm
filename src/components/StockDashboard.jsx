"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  MapPin, Package, Search, X, Plus, ShoppingCart, Eye, Pencil, RefreshCw,
  ArrowLeftRight, ArrowRight, SlidersHorizontal, Download,
} from "lucide-react";
import {
  Page, Card, Stats, Status, Chip, Btn, IconBtn, DataTable, Empty,
  input, inr, compact, num, day, td, tr,
} from "@/components/stocks/ui";
import SmartSelect from "@/components/ui/SmartSelect";
import { exportWorkbook } from "@/lib/exportToExcel";

const BRANCHES = ["All", "Delhi", "Mumbai", "Hyderabad", "Noida", "Gurgaon"];

export default function StockDashboard({ config = {} }) {
  const {
    SidebarComponent,
    title        = "Stock overview",
    subtitle,
    showAddStock  = false,
    addStockPath  = "/stocks/create",
    showPurchase  = false,
    purchasePath  = "/stocks/addStock",
    editBasePath  = null,
    viewBasePath  = null,
  } = config;

  const router = useRouter();
  const { data: session } = useSession();

  const [stocks,        setStocks]       = useState([]);
  const [statistics,    setStatistics]   = useState({ totalItems: 0, totalStockValue: 0, lowStockCount: 0, expiredCount: 0 });
  const [locationStats, setLocationStats] = useState([]);
  const [transfers,     setTransfers]    = useState([]);
  const [loading,       setLoading]      = useState(true);
  const [refreshing,    setRefreshing]   = useState(false);
  const [searchTerm,    setSearchTerm]   = useState("");
  const [filterLow,     setFilterLow]    = useState(false);
  const [filterExpired, setFilterExp]    = useState(false);
  const [threshold,     setThreshold]    = useState(10);
  const [selectedLoc,   setSelectedLoc]  = useState("All");
  const [branchLocked,  setBranchLocked] = useState(false);

  const userBranch = session?.user?.branch;

  useEffect(() => { fetchStocks(); }, []);

  const fetchStocks = async (overrides = {}) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      const loc = overrides.location  ?? selectedLoc;
      const low = overrides.lowStock  ?? filterLow;
      const exp = overrides.expired   ?? filterExpired;
      const q   = overrides.search    ?? searchTerm;
      const thr = overrides.threshold ?? threshold;

      if (q)                    params.append("search",    q);
      if (loc && loc !== "All") params.append("location",  loc);
      if (low) { params.append("lowStock", "true"); params.append("threshold", thr.toString()); }
      if (exp)                  params.append("expired",   "true");

      const url = `/api/stocks/get${params.toString() ? `?${params}` : ""}`;
      const [res, transferRes] = await Promise.all([fetch(url), fetch("/api/stocks/transfer")]);
      const data = await res.json();

      const transferData = await transferRes.json();
      if (transferData.success) setTransfers(transferData.data || []);

      if (data.success) {
        setStocks(data.data);
        setStatistics(data.statistics);
        setLocationStats(data.locationStats || []);
        setBranchLocked(!!data.branchRestricted);
        if (data.branchRestricted && data.userBranch) setSelectedLoc(data.userBranch);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleExport = () => exportWorkbook({
    books: false, // stock is shared, not books data
    filename: `Stocks_${selectedLoc}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    sheets: [{
      name: "Stocks",
      rows: stocks.map((s) => ({
        Product: s.name,
        Branch: s.location || "",
        Quantity: s.totalQuantity ?? 0,
        Unit: s.unit || "",
        Weight: s.weight ?? "",
        MRP: s.mrp ?? 0,
        "Purchase Amt": s.purchaseAmt ?? 0,
        "Sold Amt": s.soldAmt ?? 0,
        "GST No": s.gstNo || "",
        Expiry: s.expiry ? new Date(s.expiry).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "",
        "Created By": s.createdBy?.name || "",
      })),
      colWidths: [30, 12, 10, 8, 8, 12, 14, 12, 18, 12, 18],
      currencyCols: ["MRP", "Purchase Amt", "Sold Amt"],
    }],
  });

  const handleRefresh = () => { setRefreshing(true); fetchStocks(); };

  const handleClear = () => {
    const resetLoc = branchLocked && userBranch ? userBranch : "All";
    setSearchTerm(""); setFilterLow(false); setFilterExp(false); setSelectedLoc(resetLoc);
    fetchStocks({ search: "", lowStock: false, expired: false, location: resetLoc });
  };

  const handleLocationChange = (loc) => {
    if (branchLocked) return;
    setSelectedLoc(loc);
    fetchStocks({ location: loc });
  };

  const isLow     = (qty) => qty <= threshold;
  const isExpired = (d)   => d && new Date(d) <= new Date();
  const hasFilters = searchTerm || filterLow || filterExpired || selectedLoc !== "All";

  // transfers come back branch-scoped; narrow further to the picked branch
  const visibleTransfers = selectedLoc === "All"
    ? transfers
    : transfers.filter((t) => t.from === selectedLoc || t.to === selectedLoc);

  const lead = subtitle || (branchLocked ? `${userBranch} branch only` : "Every branch");

  return (
    <Page
      sidebar={SidebarComponent}
      section="Overview"
      title={title}
      lead={lead}
      actions={
        <>
          <IconBtn icon={RefreshCw} label="Refresh" onClick={handleRefresh} disabled={refreshing || loading} />
          <Btn icon={Download} onClick={handleExport} disabled={loading || !stocks.length}>Download Excel</Btn>
          {showPurchase && (
            <Btn icon={ShoppingCart} onClick={() => router.push(purchasePath)}>Record purchase</Btn>
          )}
          {showAddStock && (
            <Btn variant="primary" icon={Plus} onClick={() => router.push(addStockPath)}>New product</Btn>
          )}
        </>
      }
    >
      <Stats
        items={[
          { label: "Products",   value: num(statistics.totalItems), onClick: hasFilters ? handleClear : undefined },
          { label: "Stock value", value: inr(statistics.totalStockValue) },
          { label: "Running low", value: num(statistics.lowStockCount), tone: statistics.lowStockCount ? "amber" : undefined,
            onClick: () => { setFilterLow(true); fetchStocks({ lowStock: true }); } },
          { label: "Expired",    value: num(statistics.expiredCount), tone: statistics.expiredCount ? "rose" : undefined,
            onClick: () => { setFilterExp(true); fetchStocks({ expired: true }); } },
        ]}
      />

      {locationStats.length > 0 && (
        <Card
          flush
          title="Branches"
          note={branchLocked ? undefined : selectedLoc === "All" ? "Select a branch to filter the products below" : `Showing ${selectedLoc} · select it again to clear`}
        >
          <div className="max-h-[22rem] overflow-y-auto">
            <table className="min-w-full">
              <thead className="sticky top-0 z-10 bg-gray-50 text-xs text-gray-500">
                <tr className="border-b border-gray-200">
                  <th className="px-5 h-9 text-left font-medium">Branch</th>
                  <th className="px-4 h-9 text-right font-medium">Products</th>
                  <th className="px-4 h-9 text-right font-medium">Units</th>
                  <th className="px-4 h-9 text-right font-medium">Value</th>
                  <th className="px-5 h-9 text-right font-medium">Attention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {locationStats.map((ls) => {
                  const active = selectedLoc === ls.location;
                  const pick = () => !branchLocked && handleLocationChange(active ? "All" : ls.location);
                  return (
                    <tr
                      key={ls.location}
                      onClick={pick}
                      aria-selected={active}
                      className={`transition-colors duration-150 ${branchLocked ? "" : "cursor-pointer"} ${active ? "bg-indigo-50/60" : branchLocked ? "" : "hover:bg-gray-50"}`}
                    >
                      <td className="px-5 py-2">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); pick(); }}
                          disabled={branchLocked}
                          aria-pressed={active}
                          className="flex items-center gap-2 text-left text-gray-900 font-medium disabled:cursor-default"
                        >
                          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${active ? "bg-indigo-600" : "bg-gray-300"}`} />
                          {ls.location}
                        </button>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-gray-700">{num(ls.totalItems)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-gray-700">{num(ls.availableQty)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-gray-900">{inr(ls.stockValue)}</td>
                      <td className="px-5 py-2">
                        <div className="flex justify-end gap-3">
                          {ls.lowStockCount > 0 && <Status tone="low">{ls.lowStockCount} low</Status>}
                          {ls.expiredCount > 0 && <Status tone="bad">{ls.expiredCount} expired</Status>}
                          {!ls.lowStockCount && !ls.expiredCount && <span className="text-gray-300">—</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card flush>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search products"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchStocks()}
              className={`${input} pl-9`}
            />
          </div>

          {branchLocked ? (
            <Chip icon={MapPin}>{userBranch}</Chip>
          ) : (
            <SmartSelect
              value={selectedLoc}
              onChange={(e) => handleLocationChange(e.target.value)}
              className={`${input} sm:w-44 sm:shrink-0`}
            >
              {BRANCHES.map((b) => <option key={b} value={b}>{b === "All" ? "All branches" : b}</option>)}
            </SmartSelect>
          )}

          <label className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-500 shadow-xs">
            Low at
            <input
              type="number"
              min="1"
              value={threshold}
              onChange={(e) => setThreshold(+e.target.value)}
              className="w-12 bg-transparent text-right font-medium tabular-nums text-slate-900 focus:outline-none"
            />
          </label>

          <button
            onClick={() => { const n = !filterLow; setFilterLow(n); fetchStocks({ lowStock: n }); }}
            className={`h-9 rounded-lg border px-3 text-sm font-medium shadow-xs transition-colors duration-150 ${
              filterLow ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            Low stock
          </button>
          <button
            onClick={() => { const n = !filterExpired; setFilterExp(n); fetchStocks({ expired: n }); }}
            className={`h-9 rounded-lg border px-3 text-sm font-medium shadow-xs transition-colors duration-150 ${
              filterExpired ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            Expired
          </button>

          <div className="ml-auto flex items-center gap-2">
            {hasFilters && <Btn variant="ghost" icon={X} onClick={handleClear}>Clear</Btn>}
            <Btn variant="primary" icon={SlidersHorizontal} onClick={() => fetchStocks()}>Apply</Btn>
          </div>
        </div>
      </Card>

      <Card
        flush
        title={loading ? "Products" : `${num(stocks.length)} ${stocks.length === 1 ? "product" : "products"}`}
        note={hasFilters ? "Filtered view" : null}
        action={
          showAddStock && (
            <Btn variant="ghost" icon={Plus} onClick={() => router.push(addStockPath)}>New product</Btn>
          )
        }
      >
        <DataTable
          minWidth={880}
          loading={loading && "Loading stock"}
          head={[
            "Product", "Branch",
            { label: "Qty", align: "right" },
            { label: "MRP", align: "right" },
            { label: "Buy", align: "right" },
            { label: "Sell", align: "right" },
            "Expiry", "Status",
            ...(editBasePath || viewBasePath ? [{ label: "", align: "right" }] : []),
          ]}
          empty={
            stocks.length === 0 && !loading ? (
              <Empty
                icon={Package}
                title="No products here"
                hint={
                  hasFilters
                    ? "Nothing matches these filters. Clear them to see the full list."
                    : showAddStock
                    ? "Add your first product to start tracking stock."
                    : "Nothing has been added to this branch yet."
                }
                action={
                  !hasFilters && showAddStock ? (
                    <Btn variant="primary" icon={Plus} onClick={() => router.push(addStockPath)}>New product</Btn>
                  ) : hasFilters ? (
                    <Btn icon={X} onClick={handleClear}>Clear filters</Btn>
                  ) : null
                }
              />
            ) : null
          }
          footer={
            stocks.length > 0 &&
            `${num(stocks.length)} of ${num(statistics.totalItems)} products${hasFilters ? " · filtered" : ""}`
          }
        >
          {stocks.map((stock) => {
            const expired = isExpired(stock.expiry);
            const low     = isLow(stock.totalQuantity);
            return (
              <tr key={stock._id} className={tr}>
                <td className={`${td} font-medium text-slate-900`}>
                  <span className="whitespace-nowrap">{stock.name}</span>
                </td>
                <td className={td}>
                  {stock.location ? <span className="whitespace-nowrap text-gray-600">{stock.location}</span> : <span className="text-gray-300">—</span>}
                </td>
                <td className={`${td} text-right font-semibold tabular-nums ${low ? "text-amber-600" : "text-slate-900"}`}>
                  {num(stock.totalQuantity)}
                  {stock.unit && <span className="ml-1 text-xs font-normal text-slate-400">{stock.unit}</span>}
                </td>
                <td className={`${td} text-right tabular-nums`}>{inr(stock.mrp)}</td>
                <td className={`${td} text-right tabular-nums text-slate-500`}>{stock.purchaseAmt ? inr(stock.purchaseAmt) : "—"}</td>
                <td className={`${td} text-right tabular-nums text-slate-500`}>{stock.soldAmt ? inr(stock.soldAmt) : "—"}</td>
                <td className={`${td} whitespace-nowrap text-slate-500`}>{stock.expiry ? day(stock.expiry) : "—"}</td>
                <td className={td}>
                  {expired ? <Status tone="bad">Expired</Status> : low ? <Status tone="low">Low</Status> : <Status tone="ok">In stock</Status>}
                </td>
                {(editBasePath || viewBasePath) && (
                  <td className={td}>
                    <div className="flex justify-end gap-0.5">
                      {editBasePath && (
                        <IconBtn icon={Pencil} label="Edit" onClick={() => router.push(`${editBasePath}/${stock._id}`)} />
                      )}
                      {viewBasePath && (
                        <IconBtn icon={Eye} label="View" onClick={() => router.push(`${viewBasePath}/${stock._id}`)} />
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </DataTable>
      </Card>

      {visibleTransfers.length > 0 && (
        <Card
          flush
          title="Internal transfers"
          note={selectedLoc === "All" ? "Stock moved between branches" : `Touching ${selectedLoc}`}
          action={
            <Btn variant="ghost" icon={ArrowRight} onClick={() => router.push("/stocks/transfer")}>Transfer stock</Btn>
          }
        >
          <DataTable
            minWidth={720}
            head={["Date", "Product", "Route", { label: "Qty", align: "right" }, "Note", "By"]}
            footer={
              visibleTransfers.length > 25 &&
              `Showing the 25 most recent of ${num(visibleTransfers.length)} transfers`
            }
          >
            {visibleTransfers.slice(0, 25).map((t, i) => (
              <tr key={`${t.stockId}-${t.date}-${i}`} className={tr}>
                <td className={`${td} whitespace-nowrap text-slate-500`}>{day(t.date)}</td>
                <td className={`${td} font-medium text-slate-900`}>{t.stockName}</td>
                <td className={td}>
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-slate-600">
                    {t.from}
                    <ArrowLeftRight className="h-3 w-3 text-amber-500" />
                    {t.to}
                  </span>
                </td>
                <td className={`${td} text-right font-semibold tabular-nums text-slate-900`}>
                  {num(t.quantity)}
                  {t.unit && <span className="ml-1 text-xs font-normal text-slate-400">{t.unit}</span>}
                </td>
                <td className={`${td} text-slate-500`}>{t.remarks || "—"}</td>
                <td className={`${td} whitespace-nowrap text-slate-500`}>{t.by}</td>
              </tr>
            ))}
          </DataTable>
        </Card>
      )}
    </Page>
  );
}
