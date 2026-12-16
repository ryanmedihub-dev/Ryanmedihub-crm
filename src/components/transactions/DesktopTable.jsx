import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Clock,
  Edit2,
  FileText,
  Receipt,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useSession } from "next-auth/react";
import { formatCurrency } from "@/lib/financeUI";
import { maskPhone } from "@/utils/phoneUtils";
import { canWriteTransaction } from "@/lib/transactionPermissions";
import { UNSETTLED_METHODS } from "@/constants/bankRouting";
import TransactionStatusBadges from "@/components/finance/StatusBadges";
import {
  calculateNetAmount,
  formatDateForDisplay,
  formatTime,
  getExpenseGiverName,
  getMedicineName,
  getPatientName,
  getPatientPhone,
} from "./transactionsHelpers";
import { CategoryBadge, MethodBadge } from "./TransactionBadges";
import TransactionDetails from "./TransactionDetails";

export default function DesktopTable({
  category,
  rows,
  sortConfig,
  onSort,
  onDelete,
  onReverse,
  onBill,
  onEdit,
  expandedId,
  onExpand,
  linkedInfo,
  linkedLoading,
}) {
  const { data: session } = useSession();
  const role = session?.user?.role;
  const getColumns = () => {
    const base = [["date", "Date"]];

    if (category === "EXPENSE") {
      return [
        ...base,
        ["party", "Paid to"],
        ["description", "Category"],
        ["method", "Method"],
        ["branch", "Branch"],
        ["amount", "Amount"],
        ["actions", ""],
      ];
    }

    if (category === "ALL") {
      return [
        ...base,
        ["category", "Type"],
        ["party", "Party"],
        ["description", "Details"],
        ["method", "Method"],
        ["branch", "Branch"],
        ["amount", "Amount"],
        ["actions", ""],
      ];
    }

    
    return [
      ...base,
      ["party", "Patient"],
      ["description", category === "MEDICINE" ? "Medicine" : "Procedure"],
      ["method", "Method"],
      ["branch", "Branch"],
      ["amount", "Amount"],
      ["actions", ""],
    ];
  };

  const columns = getColumns();

  const SortButton = ({ column }) => {
    if (!["date", "amount", "branch", "method"].includes(column)) return null;
    if (sortConfig.key !== column) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300" />;
    }
    return sortConfig.direction === "asc" ? (
      <ArrowUp className="w-3 h-3 text-gray-900" />
    ) : (
      <ArrowDown className="w-3 h-3 text-gray-900" />
    );
  };

  const renderCell = (row, key) => {
    const rowCategory = row.transactionCategory || row.category || "TRANSPLANT";
    const isExpense = rowCategory === "EXPENSE";

    switch (key) {
      case "date":
        return (
          <div>
            <p className="text-gray-900 whitespace-nowrap">{formatDateForDisplay(row.date)}</p>
            {formatTime(row.date) && <p className="text-xs text-gray-500 whitespace-nowrap">{formatTime(row.date)}</p>}
          </div>
        );

      case "category":
        return <CategoryBadge category={rowCategory} />;

      case "party": {
        const name = isExpense ? getExpenseGiverName(row) : getPatientName(row);
        const phone = !isExpense ? maskPhone(getPatientPhone(row), role) : "";
        return (
          <div className="min-w-0">
            <p className="font-medium text-gray-900 truncate max-w-[200px]">{name}</p>
            {phone && <p className="text-xs text-gray-500 tabular-nums">{phone}</p>}
          </div>
        );
      }

      case "description": {
        const text = isExpense
          ? row.expenseType || row.expense || row.expenseCategory || "Expense"
          : rowCategory === "MEDICINE"
            ? getMedicineName(row)
            : row.procedure || "—";
        return (
          <div className="min-w-0 max-w-[280px]">
            <p className="text-gray-700 truncate">{text}</p>
            <div className="flex items-center gap-2 text-xs text-gray-500 min-w-0">
              {row.furtherMode && (
                <span className="truncate">{row.costType === "Expenses" ? "Paid from" : "Received in"} {row.furtherMode}</span>
              )}
              {UNSETTLED_METHODS.includes(row.method) && (
                <span className="inline-flex items-center gap-1 text-amber-700 shrink-0"><Clock className="w-3 h-3" />Unsettled</span>
              )}
              {row.receipts?.length > 0 && (
                <span className="inline-flex items-center gap-1 shrink-0"><Receipt className="w-3 h-3" />{row.receipts.length}</span>
              )}
              {(row.taxDetails?.gstAmount || row.taxDetails?.tdsAmount) && <span className="shrink-0">Tax</span>}
            </div>
          </div>
        );
      }

      case "method":
        return <MethodBadge method={row.method} />;

      case "branch":
        return <span className="text-gray-600">{row.branch || "—"}</span>;

      case "amount":
        return (
          <span className={`font-medium tabular-nums whitespace-nowrap ${isExpense ? "text-rose-700" : "text-gray-900"}`}>
            {isExpense ? "−" : ""}{formatCurrency(calculateNetAmount(row))}
          </span>
        );

      case "actions":
        return (
          <div className="flex items-center justify-end gap-0.5 transition-opacity duration-150 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
            <button
              onClick={() => onBill(row)}
              className="grid place-items-center w-8 h-8 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-800 transition-colors"
              title="Bill"
              aria-label="Bill transaction"
            >
              <FileText className="w-4 h-4" />
            </button>

            {!canWriteTransaction(session?.user, "update", row) && (
            <button
              onClick={() => onEdit(row)}
              className="grid place-items-center w-8 h-8 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-800 transition-colors"
              title="Update"
              aria-label="Update transaction"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            )}

            {onReverse && (
            <button
              onClick={() => onReverse(row)}
              disabled={!!row.reversalOf || !!row.isReversed || !(row.amount > 0)}
              className="grid place-items-center w-8 h-8 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-800 transition-colors disabled:opacity-30 disabled:pointer-events-none"
              title="Reverse"
              aria-label="Reverse transaction"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            )}

            {!canWriteTransaction(session?.user, "delete", row) && (
            <button
              onClick={() => onDelete(row)}
              className="grid place-items-center w-8 h-8 rounded-md text-gray-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
              title="Delete"
              aria-label="Delete transaction"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-200">
          <tr>
            <th className="w-10 pl-3" aria-label="Expand" />
            {columns.map(([key, label]) => (
              <th
                key={key}
                className={`px-4 h-9 text-left text-xs font-medium text-gray-500 ${
                  key === "amount" ? "text-right" : key === "actions" ? "text-right" : ""
                }`}
              >
                {label ? (
                  <button
                    onClick={() =>
                      ["date", "amount", "branch", "method"].includes(key) && onSort(key)
                    }
                    className={`inline-flex items-center gap-1.5 ${
                      ["date", "amount", "branch", "method"].includes(key)
                        ? "hover:text-slate-900"
                        : ""
                    }`}
                  >
                    {label}
                    <SortButton column={key} />
                  </button>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>

        {}
        <tbody>
          {rows.flatMap((row) => {
            const expanded = expandedId === row._id;
            const mainRow = (
              <tr
                key={`${row._id}-main`}
                className={`group border-b border-gray-100 transition-colors duration-150 ${expanded ? "bg-gray-50 border-transparent" : "hover:bg-gray-50/70"}`}
              >
                <td className="pl-3 py-2 align-middle">
                  <button
                    onClick={() => onExpand(row)}
                    aria-expanded={expanded}
                    aria-label={expanded ? "Hide details" : "Show details"}
                    className="grid place-items-center w-7 h-7 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-900 transition-colors duration-150"
                  >
                    <ChevronRight className={`w-4 h-4 transition-transform duration-200 ease-(--ease-out) ${expanded ? "rotate-90" : ""}`} />
                  </button>
                </td>
                {columns.map(([key]) => (
                  <td
                    key={key}
                    className={`px-4 py-2 align-middle ${key === "amount" || key === "actions" ? "text-right" : ""}`}
                  >
                    {renderCell(row, key)}
                    {key === "description" && <TransactionStatusBadges row={row} onShowDetail={() => onExpand(row)} />}
                  </td>
                ))}
              </tr>
            );
            if (!expanded) return [mainRow];
            const detailRow = (
              <tr key={`${row._id}-detail`} className="border-b border-gray-200 bg-gray-50">
                <td colSpan={columns.length + 1} className="p-0">
                  <div className="animate-tab-in">
                    <TransactionDetails row={row} linkedInfo={linkedInfo} linkedLoading={linkedLoading} />
                  </div>
                </td>
              </tr>
            );
            return [mainRow, detailRow];
          })}
        </tbody>
      </table>
    </div>
  );
}
