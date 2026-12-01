"use client";

import SalesSidebar from "@/components/Sidebars/SalesSidebar";
import TransactionsListPage from "@/components/transactions/TransactionsListPage";

<<<<<<< HEAD
const calculateNetAmount = (transaction) => {
  if (!transaction) return 0;
  return Math.max(0, parseFloat(transaction.amount) || 0);
};

const getTodayDate = () => new Date().toISOString().split("T")[0];

const formatDateForDisplay = (date) => {
  if (!date) return "N/A";
  return new Date(date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(parseFloat(amount) || 0);

const PAYMENT_METHODS = ["upi", "cash", "card", "banking", "bajaj_loan", "fibe_loan", "hdfc_skin_bank_transfer", "hdfc_ryan_medihub_bank_transfer", "icici_medihub_bank_transfer", "other"];
const TRANSPLANT_PROCEDURES = ["Sapphire FUE", "DHI", "Turkish DHI", "Beard Transplant"];
const SERVICE_PROCEDURES = ["PRP", "GFC", "Alopecia", "Headwash", "Canacot", "Mesotherapy"];
const TRANSACTION_CATEGORIES = [
  { value: "TRANSPLANT", label: "Transplant", icon: User },
  { value: "SERVICE", label: "Services", icon: User },
  { value: "MEDICINE", label: "Medicine", icon: User },
  { value: "EXPENSE", label: "Expenses", icon: User },
];

const getCategoryGradientClass = (categoryValue, isActive) => {
  if (!isActive) return "bg-gray-50 text-gray-600 hover:bg-gray-100";
  const gradients = {
    TRANSPLANT: "bg-gradient-to-r from-indigo-500 to-indigo-600 text-white shadow-md",
    SERVICE: "bg-gradient-to-r from-pink-500 to-pink-600 text-white shadow-md",
    MEDICINE: "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-md",
    EXPENSE: "bg-gradient-to-r from-rose-500 to-rose-600 text-white shadow-md",
  };
  return gradients[categoryValue] || "bg-gray-50 text-gray-600";
};

function ApprovalBadge({ status }) {
  if (status === "PENDING") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200">
        <Clock className="w-3 h-3" />Pending Approval
      </span>
    );
  }
  if (status === "REJECTED") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-gray-100 text-gray-600 border border-gray-200">
        <XCircle className="w-3 h-3" />Rejected
      </span>
    );
  }
  return null;
}

function StatCard({ title, value, icon: Icon, gradient, count, iconBg, iconColor }) {
  return (
    <div className={`bg-linear-to-br ${gradient} p-4 sm:p-6 rounded-2xl shadow-lg text-white relative overflow-hidden transform hover:scale-105 transition-transform duration-300`}>
      <div className="absolute top-0 right-0 w-24 h-24 sm:w-32 sm:h-32 bg-white/10 rounded-full -mr-12 -mt-12 sm:-mr-16 sm:-mt-16" />
      <div className="relative">
        <div className="flex justify-between items-start mb-3 sm:mb-4">
          <div className="flex-1 min-w-0">
            <p className="text-white/90 text-xs sm:text-sm font-medium mb-1 truncate">{title}</p>
            <h3 className="text-xl sm:text-2xl lg:text-3xl font-bold truncate">{value}</h3>
          </div>
          <div className={`${iconBg} p-2 sm:p-3 rounded-xl shrink-0 ml-2`}>
            <Icon className={`w-4 h-4 sm:w-6 sm:h-6 ${iconColor}`} />
          </div>
        </div>
        <p className="text-white/80 text-xs sm:text-sm font-medium truncate">{count}</p>
      </div>
    </div>
  );
}

function DeleteConfirmModal({ transaction, onClose, onConfirm }) {
  const [deleting, setDeleting] = useState(false);
  const handleDelete = async () => { setDeleting(true); await onConfirm(); setDeleting(false); };
  const netAmount = calculateNetAmount(transaction);
  const hasDiscount = parseFloat(transaction?.discount || 0) > 0;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full mx-4">
        <div className="p-6 sm:p-8">
          <div className="w-12 h-12 sm:w-16 sm:h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4"><AlertCircle className="w-6 h-6 sm:w-8 sm:h-8 text-red-600" /></div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 text-center mb-2">Delete Transaction?</h2>
          <p className="text-gray-600 text-center mb-4 sm:mb-6 text-sm sm:text-base">Are you sure you want to delete this transaction? This action cannot be undone.</p>
          <div className="bg-gray-50 rounded-xl p-3 sm:p-4 mb-4 sm:mb-6 space-y-2">
            <div className="flex justify-between items-center"><span className="text-sm text-gray-600">Category:</span><span className="font-bold text-gray-900 text-sm sm:text-base">{transaction?.transactionCategory || "Uncategorized"}</span></div>
            <div className="flex justify-between items-center"><span className="text-sm text-gray-600">Amount:</span><span className="font-bold text-emerald-600 text-sm sm:text-base">{formatCurrency(netAmount)}</span></div>
            {hasDiscount && <div className="flex justify-between items-center"><span className="text-sm text-gray-600">Discount:</span><span className="font-bold text-amber-600 text-sm sm:text-base">-{formatCurrency(transaction?.discount || 0)}</span></div>}
            <div className="flex justify-between items-center pt-2 border-t border-gray-200"><span className="text-sm text-gray-600">Date:</span><span className="font-medium text-gray-900 text-sm sm:text-base">{formatDateForDisplay(transaction?.date)}</span></div>
          </div>
          <div className="flex flex-col xs:flex-row gap-3">
            <button onClick={onClose} disabled={deleting} className="flex-1 px-4 sm:px-6 py-2.5 sm:py-3 border-2 border-gray-200 rounded-xl hover:bg-gray-50 transition-all font-semibold text-gray-700 disabled:opacity-50 text-sm sm:text-base">Cancel</button>
            <button onClick={handleDelete} disabled={deleting} className="flex-1 px-4 sm:px-6 py-2.5 sm:py-3 bg-red-500 text-white rounded-xl hover:bg-red-600 transition-all font-semibold disabled:opacity-50 flex items-center justify-center gap-2 text-sm sm:text-base">
              {deleting ? <><Loader2 className="w-4 h-4 animate-spin" />Deleting...</> : <><Trash2 className="w-4 h-4" />Delete</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Input({ label, type = "text", value, onChange, icon: Icon, required, placeholder, min, max }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-gray-700 mb-2 block">{label} {required && <span className="text-red-500">*</span>}</span>
      <div className="relative">
        {Icon && <Icon className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 sm:w-5 sm:h-5" />}
        <input type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} placeholder={placeholder} min={min} max={max}
          className={`w-full border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 transition-all text-sm sm:text-base ${Icon ? "pl-9 sm:pl-11 pr-4" : "px-4"} py-2.5 sm:py-3`} />
      </div>
    </label>
  );
}

function Select({ label, value, onChange, options, required, icon: Icon }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold text-gray-700 mb-2 block">{label} {required && <span className="text-red-500">*</span>}</span>
      <div className="relative">
        {Icon && <Icon className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 sm:w-5 sm:h-5 pointer-events-none" />}
        <select value={value} onChange={(e) => onChange(e.target.value)} required={required}
          className={`w-full border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 bg-white transition-all appearance-none text-sm sm:text-base ${Icon ? "pl-9 sm:pl-11 pr-8 sm:pr-10" : "px-4 pr-8 sm:pr-10"} py-2.5 sm:py-3`}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronLeft className="absolute right-2 sm:right-3 top-1/2 transform -translate-y-1/2 rotate-90 text-gray-400 w-4 h-4 sm:w-5 sm:h-5 pointer-events-none" />
      </div>
    </label>
  );
}

function DataTable({ category, rows, onDelete, onSort, sortConfig, pagination, onGenerateBill }) {
  const router = useRouter();
  const { data: session } = useSession();
  const userRole = session?.user?.role || "";

  const hasUndefinedCategory = (row) => { const cat = row.transactionCategory || row.category; return !cat || cat === ""; };

  const getColumns = () => {
    const base = [{ key: "date", label: "Date", sortable: true, width: "110px" }];
    switch (category) {
      case "TRANSPLANT": return [...base,
        { key: "patient", label: "Patient", sortable: true, width: "160px" },
        { key: "procedure", label: "Procedure", sortable: true, width: "130px" },
        { key: "paymentType", label: "Payment Type", sortable: true, width: "120px" },
        { key: "amount", label: "Amount", sortable: true, width: "130px" },
        { key: "method", label: "Method", sortable: true, width: "110px" },
        { key: "paymentId", label: "Trans ID", sortable: true, width: "150px" },
        { key: "branch", label: "Branch", sortable: true, width: "110px" },
        { key: "actions", label: "Actions", sortable: false, width: "120px" },
      ];
      case "SERVICE": return [...base,
        { key: "patient", label: "Patient/Customer", sortable: true, width: "160px" },
        { key: "procedure", label: "Service", sortable: true, width: "100px" },
        { key: "quantity", label: "Sessions", sortable: true, width: "90px" },
        { key: "perSessionCost", label: "Per Session", sortable: true, width: "120px" },
        { key: "amount", label: "Total", sortable: true, width: "130px" },
        { key: "method", label: "Method", sortable: true, width: "110px" },
        { key: "paymentId", label: "Trans ID", sortable: true, width: "150px" },
        { key: "batchId", label: "Batch", sortable: false, width: "100px" },
        { key: "branch", label: "Branch", sortable: true, width: "110px" },
        { key: "actions", label: "Actions", sortable: false, width: "120px" },
      ];
      case "MEDICINE": return [...base,
        { key: "patient", label: "Patient/Customer", sortable: true, width: "160px" },
        { key: "medicine", label: "Medicine", sortable: true, width: "160px" },
        { key: "quantity", label: "Qty", sortable: true, width: "80px" },
        { key: "perUnitCost", label: "Per Unit", sortable: true, width: "110px" },
        { key: "amount", label: "Total", sortable: true, width: "130px" },
        { key: "method", label: "Method", sortable: true, width: "110px" },
        { key: "paymentId", label: "Trans ID", sortable: true, width: "150px" },
        { key: "batchId", label: "Batch", sortable: false, width: "100px" },
        { key: "branch", label: "Branch", sortable: true, width: "110px" },
        { key: "actions", label: "Actions", sortable: false, width: "120px" },
      ];
      case "EXPENSE": return [...base,
        { key: "expense", label: "Expense", sortable: true, width: "160px" },
        { key: "expenseType", label: "Type", sortable: true, width: "150px" },
        { key: "expenseGiver", label: "Paid To", sortable: false, width: "160px" },
        { key: "amount", label: "Amount", sortable: true, width: "130px" },
        { key: "method", label: "Method", sortable: true, width: "110px" },
        { key: "paymentId", label: "Trans ID", sortable: true, width: "150px" },
        { key: "branch", label: "Branch", sortable: true, width: "110px" },
        { key: "approvalStatus", label: "Status", sortable: false, width: "140px" },
        { key: "actions", label: "Actions", sortable: false, width: "120px" },
      ];
      default: return base;
    }
  };

  const columns = getColumns();

  const getProcedureColor = (proc) => {
    const colors = { "sapphire fue": "bg-indigo-100 text-indigo-700 border-indigo-200", dhi: "bg-purple-100 text-purple-700 border-purple-200", "turkish dhi": "bg-pink-100 text-pink-700 border-pink-200", "beard transplant": "bg-amber-100 text-amber-700 border-amber-200", prp: "bg-emerald-100 text-emerald-700 border-emerald-200", gfc: "bg-cyan-100 text-cyan-700 border-cyan-200", alopecia: "bg-rose-100 text-rose-700 border-rose-200", headwash: "bg-sky-100 text-sky-700 border-sky-200", canacot: "bg-lime-100 text-lime-700 border-lime-200", mesotherapy: "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200" };
    return colors[proc?.toLowerCase()] || "bg-gray-100 text-gray-700 border-gray-200";
  };

  const getMethodColor = (method) => {
    const colors = { cash: "bg-emerald-100 text-emerald-700 border-emerald-200", upi: "bg-blue-100 text-blue-700 border-blue-200", card: "bg-purple-100 text-purple-700 border-purple-200", banking: "bg-indigo-100 text-indigo-700 border-indigo-200", bajaj_loan: "bg-orange-100 text-orange-700 border-orange-200", fibe_loan: "bg-amber-100 text-amber-700 border-amber-200", hdfc_skin_bank_transfer: "bg-sky-100 text-sky-700 border-sky-200", hdfc_ryan_medihub_bank_transfer: "bg-teal-100 text-teal-700 border-teal-200", icici_medihub_bank_transfer: "bg-rose-100 text-rose-700 border-rose-200" };
    return colors[method?.toLowerCase()] || "bg-gray-100 text-gray-700 border-gray-200";
  };

  const SortIcon = ({ columnKey }) => {
    if (sortConfig.key !== columnKey) return <ArrowUpDown className="w-3 h-3 sm:w-4 sm:h-4 text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity" />;
    return sortConfig.direction === "asc" ? <ChevronLeft className="w-3 h-3 sm:w-4 sm:h-4 rotate-90 text-indigo-600" /> : <ChevronRight className="w-3 h-3 sm:w-4 sm:h-4 rotate-90 text-indigo-600" />;
  };

  const gridTemplateColumns = columns.map((col) => col.width).join(" ");
  const getPatientName = (row) => { if (row.patient && typeof row.patient === "object") return row.patient.personal?.name || "N/A"; return row.patientName || "Walk-in Customer"; };
  const getPatientPhone = (row) => { const raw = (row.patient && typeof row.patient === "object") ? row.patient.personal?.phone || "" : row.patientPhone || ""; return maskPhone(raw, userRole); };
  const getMedicineName = (row) => { if (row.medicineId && typeof row.medicineId === "object") return row.medicineId.name || "N/A"; return "N/A"; };
  const getExpenseGiverName = (row) => { if (row.expenseGiver?.type === "VENDOR") { if (typeof row.expenseGiver.vendorId === "object") return row.expenseGiver.vendorId?.name || row.expenseGiver.name || "N/A"; return row.expenseGiver.name || "N/A"; } return row.expenseGiver?.name || "N/A"; };

  return (
    <div className="flex flex-col h-full bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
      <div className="hidden md:grid items-center bg-linear-to-r from-slate-50 to-slate-100 border-b border-slate-200 min-h-13 px-2" style={{ gridTemplateColumns }}>
        {columns.map((col) => (
          <div key={col.key} className={`px-2 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wide truncate ${col.sortable ? "cursor-pointer hover:bg-slate-200/50 transition-colors duration-150 group" : ""}`} onClick={() => col.sortable && onSort(col.key)}>
            <div className="flex items-center gap-1.5"><span className="truncate">{col.label}</span>{col.sortable && <SortIcon columnKey={col.key} />}</div>
          </div>
        ))}
      </div>

      <div className="md:hidden bg-linear-to-r from-slate-50 to-slate-100 border-b border-slate-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <div><h3 className="text-sm font-bold text-slate-900">{category} Records</h3><p className="text-xs text-slate-600">Showing {rows.length} of {pagination.total}</p></div>
          <div className="text-right"><p className="text-xs font-medium text-slate-700">Sorted by</p><p className="text-sm font-bold text-indigo-700">{sortConfig.key.replace(/([A-Z])/g, " $1").trim()}</p></div>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 sm:py-16 px-4">
            <div className="w-16 h-16 bg-indigo-50 rounded-full flex items-center justify-center mb-4"><Search className="w-8 h-8 text-indigo-400" /></div>
            <h3 className="text-lg font-semibold text-slate-900 mb-2">No records found</h3>
            <p className="text-sm text-slate-600 text-center max-w-md">Try adjusting your search filters or add a new transaction</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((row, i) => {
              const netAmount = calculateNetAmount(row);
              const hasDiscount = parseFloat(row.discount || 0) > 0;
              const rowCategory = row.transactionCategory || row.category || "TRANSPLANT";

              return (
                <div key={row._id || i}>
                  <div className="group transition-all duration-200 hover:bg-indigo-50/30">
                    <div className="hidden md:grid items-center min-h-16 px-2" style={{ gridTemplateColumns }}>
                      <div className="px-2 py-3"><div className="text-sm font-medium text-slate-900">{formatDateForDisplay(row.date)}</div></div>

                      {rowCategory === "TRANSPLANT" && (<>
                        <div className="px-2 py-3"><div className="text-sm font-semibold text-slate-900 truncate">{getPatientName(row)}</div><div className="text-xs text-slate-600 font-medium">{getPatientPhone(row) || "No phone"}</div></div>
                        <div className="px-2 py-3"><span className={`inline-flex px-2 py-1 rounded-lg text-xs font-semibold border ${getProcedureColor(row.procedure)}`}>{row.procedure}</span></div>
                        <div className="px-2 py-3"><span className="inline-flex px-2 py-1 rounded-lg text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200">{row.paymentType}</span></div>
                        <div className="px-2 py-3"><div className="text-center"><div className="text-sm font-bold text-emerald-700">{formatCurrency(netAmount)}</div>{hasDiscount && <div className="flex items-center justify-center gap-1 mt-1"><Tag className="w-3 h-3 text-amber-500" /><span className="text-xs text-amber-600 font-medium">-{formatCurrency(row.discount)}</span></div>}</div></div>
                        <div className="px-2 py-3"><span className={`inline-flex px-2 py-1 rounded-lg text-xs font-semibold border ${getMethodColor(row.method)}`}>{row.method?.replace(/_/g, " ").toUpperCase()}</span></div>
                        <div className="px-2 py-3">{row.paymentId ? <div className="bg-slate-100 px-2 py-1 rounded text-xs font-mono text-slate-700 truncate">{row.paymentId}</div> : <span className="text-xs text-slate-400">-</span>}</div>
                        <div className="px-2 py-3"><span className="inline-flex px-2 py-1 rounded-lg text-xs font-semibold bg-purple-100 text-purple-700 border border-purple-200">{row.branch}</span></div>
                      </>)}

                      {rowCategory === "SERVICE" && (<>
                        <div className="px-2 py-3"><div className="text-sm font-semibold text-slate-900 truncate">{getPatientName(row)}</div><div className="text-xs text-slate-600 font-medium">{getPatientPhone(row) || "No phone"}</div></div>
                        <div className="px-2 py-3"><span className={`inline-flex px-2 py-1 rounded-lg text-xs font-semibold border ${getProcedureColor(row.procedure)}`}>{row.procedure}</span></div>
                        <div className="px-2 py-3 text-center"><div className="text-sm font-bold text-indigo-700">{row.quantity || 1}</div></div>
                        <div className="px-2 py-3 text-center"><div className="text-sm font-medium text-slate-900">{formatCurrency(row.perSessionCost || 0)}</div></div>
                        <div className="px-2 py-3"><div className="text-center"><div className="text-sm font-bold text-emerald-700">{formatCurrency(netAmount)}</div>{hasDiscount && <div className="flex items-center justify-center gap-1 mt-1"><Tag className="w-3 h-3 text-amber-500" /><span className="text-xs text-amber-600 font-medium">-{formatCurrency(row.discount)}</span></div>}</div></div>
                        <div className="px-2 py-3"><span className={`inline-flex px-2 py-1 rounded-lg text-xs font-semibold border ${getMethodColor(row.method)}`}>{row.method?.replace(/_/g, " ").toUpperCase()}</span></div>
                        <div className="px-2 py-3">{row.paymentId ? <div className="bg-slate-100 px-2 py-1 rounded text-xs font-mono text-slate-700 truncate">{row.paymentId}</div> : <span className="text-xs text-slate-400">-</span>}</div>
                        <div className="px-2 py-3">{row.batchId ? <div className="flex items-center gap-1"><Package className="w-3 h-3 text-indigo-600" /><span className="text-xs font-mono text-indigo-700">{row.batchId.slice(-8)}</span></div> : <span className="text-xs text-slate-400">-</span>}</div>
                        <div className="px-2 py-3"><span className="inline-flex px-2 py-1 rounded-lg text-xs font-semibold bg-purple-100 text-purple-700 border border-purple-200">{row.branch}</span></div>
                      </>)}

                      {rowCategory === "MEDICINE" && (<>
                        <div className="px-2 py-3"><div className="text-sm font-semibold text-slate-900 truncate">{getPatientName(row)}</div><div className="text-xs text-slate-600 font-medium">{getPatientPhone(row) || "No phone"}</div></div>
                        <div className="px-2 py-3"><div className="text-sm font-semibold text-slate-900 truncate">{getMedicineName(row)}</div></div>
                        <div className="px-2 py-3 text-center"><div className="text-sm font-bold text-indigo-700">{row.quantity || 1}</div></div>
                        <div className="px-2 py-3 text-center"><div className="text-sm font-medium text-slate-900">{formatCurrency(row.perUnitCost || 0)}</div></div>
                        <div className="px-2 py-3"><div className="text-center"><div className="text-sm font-bold text-emerald-700">{formatCurrency(netAmount)}</div>{hasDiscount && <div className="flex items-center justify-center gap-1 mt-1"><Tag className="w-3 h-3 text-amber-500" /><span className="text-xs text-amber-600 font-medium">-{formatCurrency(row.discount)}</span></div>}</div></div>
                        <div className="px-2 py-3"><span className={`inline-flex px-2 py-1 rounded-lg text-xs font-semibold border ${getMethodColor(row.method)}`}>{row.method?.replace(/_/g, " ").toUpperCase()}</span></div>
                        <div className="px-2 py-3">{row.paymentId ? <div className="bg-slate-100 px-2 py-1 rounded text-xs font-mono text-slate-700 truncate">{row.paymentId}</div> : <span className="text-xs text-slate-400">-</span>}</div>
                        <div className="px-2 py-3">{row.batchId ? <div className="flex items-center gap-1"><Package className="w-3 h-3 text-indigo-600" /><span className="text-xs font-mono text-indigo-700">{row.batchId.slice(-8)}</span></div> : <span className="text-xs text-slate-400">-</span>}</div>
                        <div className="px-2 py-3"><span className="inline-flex px-2 py-1 rounded-lg text-xs font-semibold bg-purple-100 text-purple-700 border border-purple-200">{row.branch}</span></div>
                      </>)}

                      {rowCategory === "EXPENSE" && (<>
                        <div className="px-2 py-3"><div className="text-sm font-semibold text-slate-900 truncate">{row.expense || row.expenseCategory || "N/A"}</div></div>
                        <div className="px-2 py-3"><div className="text-sm text-slate-900 truncate">{row.expenseType || "-"}</div></div>
                        <div className="px-2 py-3"><div className="text-sm text-slate-900 truncate">{getExpenseGiverName(row)}</div></div>
                        <div className="px-2 py-3 text-right"><div className="text-sm font-bold text-rose-600">{formatCurrency(row.amount)}</div></div>
                        <div className="px-2 py-3"><span className={`inline-flex px-2 py-1 rounded-lg text-xs font-semibold border ${getMethodColor(row.method)}`}>{row.method?.replace(/_/g, " ").toUpperCase()}</span></div>
                        <div className="px-2 py-3">{row.paymentId ? <div className="bg-slate-100 px-2 py-1 rounded text-xs font-mono text-slate-700 truncate">{row.paymentId}</div> : <span className="text-xs text-slate-400">-</span>}</div>
                        <div className="px-2 py-3"><span className="inline-flex px-2 py-1 rounded-lg text-xs font-semibold bg-purple-100 text-purple-700 border border-purple-200">{row.branch}</span></div>
                        <div className="px-2 py-3"><ApprovalBadge status={row.approvalStatus} /></div>
                      </>)}

                      <div className="px-2 py-3">
                        <div className="flex items-center gap-2">
                          <button onClick={() => onGenerateBill(row)} className="p-2 hover:bg-emerald-100 rounded-lg transition-colors text-emerald-600 hover:text-emerald-800" title="Generate Bill"><Bill size={18} /></button>
                          <button onClick={() => router.push(`/sales/transactions/edit/${row._id}`)} className="p-2 hover:bg-indigo-100 rounded-lg transition-colors text-indigo-600 hover:text-indigo-800" title="Edit record"><Edit2 size={18} /></button>
                          <button onClick={() => onDelete(row)} className="p-2 hover:bg-red-100 rounded-lg transition-colors text-red-600 hover:text-red-800" title="Delete record"><Trash2 size={18} /></button>
                        </div>
                      </div>
                    </div>

                    <div className="md:hidden p-4">
                      <div className="space-y-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className={`px-2 py-1 rounded text-xs font-semibold ${rowCategory === "TRANSPLANT" ? getProcedureColor(row.procedure) : rowCategory === "SERVICE" ? getProcedureColor(row.procedure) : rowCategory === "MEDICINE" ? "bg-emerald-100 text-emerald-700 border border-emerald-200" : "bg-rose-100 text-rose-700 border border-rose-200"}`}>
                                {rowCategory === "TRANSPLANT" || rowCategory === "SERVICE" ? row.procedure : rowCategory === "MEDICINE" ? getMedicineName(row) : row.expense || row.expenseCategory || "Expense"}
                              </span>
                              <span className={`px-2 py-1 rounded text-xs font-semibold ${getMethodColor(row.method)}`}>{row.method?.replace(/_/g, " ").toUpperCase()}</span>
                              {hasUndefinedCategory(row) && <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-100 text-amber-700 rounded text-xs font-semibold border border-amber-200"><AlertCircle className="w-3 h-3" />Uncategorized</span>}
                            </div>
                            <h4 className="text-base font-bold text-slate-900">{rowCategory !== "EXPENSE" ? getPatientName(row) : getExpenseGiverName(row)}</h4>
                            {rowCategory !== "EXPENSE" && <p className="text-sm text-slate-600 font-medium">{getPatientPhone(row)}</p>}
                            {rowCategory === "EXPENSE" && <p className="text-sm text-slate-600 font-medium">{[row.expense || row.expenseCategory || "General Expense", row.expenseType].filter(Boolean).join(" • ")}</p>}
                          </div>
                          <div className="text-right">
                            <div className={`text-lg font-bold ${rowCategory === "EXPENSE" ? "text-rose-600" : "text-emerald-700"}`}>{formatCurrency(netAmount)}</div>
                            <p className="text-xs text-slate-500">{formatDateForDisplay(row.date)}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {(rowCategory === "SERVICE" || rowCategory === "MEDICINE") && (<><div><p className="text-xs text-slate-500 mb-1">{rowCategory === "SERVICE" ? "Sessions" : "Quantity"}</p><p className="text-sm font-semibold text-indigo-700">{row.quantity || 1}</p></div><div><p className="text-xs text-slate-500 mb-1">{rowCategory === "SERVICE" ? "Per Session" : "Per Unit"}</p><p className="text-sm font-semibold text-slate-700">{formatCurrency(rowCategory === "SERVICE" ? row.perSessionCost : row.perUnitCost)}</p></div></>)}
                          {rowCategory === "TRANSPLANT" && <div><p className="text-xs text-slate-500 mb-1">Payment Type</p><p className="text-sm font-semibold text-blue-700">{row.paymentType || "N/A"}</p></div>}
                          {rowCategory === "EXPENSE" && <div><p className="text-xs text-slate-500 mb-1">Expense Category</p><p className="text-sm font-semibold text-rose-700">{row.expense || row.expenseCategory || "N/A"}</p></div>}
                          {rowCategory === "EXPENSE" && <div><p className="text-xs text-slate-500 mb-1">Expense Type</p><p className="text-sm font-semibold text-rose-700">{row.expenseType || "N/A"}</p></div>}
                          {rowCategory === "EXPENSE" && (row.approvalStatus === "PENDING" || row.approvalStatus === "REJECTED") && <div><p className="text-xs text-slate-500 mb-1">Approval</p><ApprovalBadge status={row.approvalStatus} /></div>}
                          <div><p className="text-xs text-slate-500 mb-1">Branch</p><p className="text-sm font-semibold text-purple-700">{row.branch}</p></div>
                          <div><p className="text-xs text-slate-500 mb-1">Transaction ID</p><p className="text-sm font-mono text-slate-700 truncate">{row.paymentId || "-"}</p></div>
                          {row.batchId && <div className="col-span-2"><p className="text-xs text-slate-500 mb-1">Batch ID</p><p className="text-sm font-mono text-indigo-700">{row.batchId.slice(-8)}</p></div>}
                        </div>
                        {row.remarks && <div><p className="text-xs text-slate-500 mb-1">Remarks</p><p className="text-sm text-slate-700">{row.remarks}</p></div>}
                        <div className="flex items-center justify-end pt-3 border-t border-slate-200">
                          <div className="flex items-center gap-2">
                            <button onClick={() => onGenerateBill(row)} className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-sm font-medium hover:bg-emerald-100 transition-colors"><Bill size={14} />Bill</button>
                            <button onClick={() => router.push(`/sales/transactions/edit/${row._id}`)} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-sm font-medium hover:bg-indigo-100 transition-colors"><Edit2 size={14} />Edit</button>
                            <button onClick={() => onDelete(row)} className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 rounded-lg text-sm font-medium hover:bg-rose-100 transition-colors"><Trash2 size={14} />Delete</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 py-4">
          <div className="text-sm text-slate-600"><span className="font-medium text-slate-900">{pagination.startIdx + 1}-{pagination.endIdx}</span><span className="mx-2">of</span><span className="font-medium text-slate-900">{pagination.total.toLocaleString()}</span><span className="ml-2">records</span></div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-600 hidden sm:inline">Show</span>
              <select className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white font-medium transition-all" value={pagination.perPage} onChange={(e) => { pagination.setPerPage(Number(e.target.value)); pagination.setPage(1); }}>
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <span className="text-sm text-slate-600 hidden sm:inline">per page</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => pagination.setPage((p) => Math.max(1, p - 1))} disabled={pagination.page <= 1} className="p-2 rounded-lg border border-slate-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 hover:border-slate-400 transition-all"><ChevronLeft className="w-4 h-4" /></button>
              <div className="flex items-center gap-1 mx-2">
                {(() => {
                  const pages = []; const totalPages = pagination.pages; const currentPage = pagination.page;
                  if (currentPage > 2) { pages.push(1); if (currentPage > 3) pages.push("..."); }
                  for (let i = Math.max(1, currentPage - 1); i <= Math.min(totalPages, currentPage + 1); i++) pages.push(i);
                  if (currentPage < totalPages - 1) { if (currentPage < totalPages - 2) pages.push("..."); pages.push(totalPages); }
                  return pages.map((page, idx) =>
                    page === "..." ? <span key={idx} className="px-2 text-slate-400">...</span> :
                    <button key={idx} onClick={() => pagination.setPage(page)} className={`w-8 h-8 rounded-lg text-sm font-medium transition-all ${page === currentPage ? "bg-indigo-600 text-white border border-indigo-600" : "text-slate-700 hover:bg-slate-100 border border-transparent"}`}>{page}</button>
                  );
                })()}
              </div>
              <button onClick={() => pagination.setPage((p) => Math.min(pagination.pages, p + 1))} disabled={pagination.page >= pagination.pages} className="p-2 rounded-lg border border-slate-300 bg-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 hover:border-slate-400 transition-all"><ChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
=======
const CATEGORIES = ["TRANSPLANT", "SERVICE", "MEDICINE", "EXPENSE"];
>>>>>>> redesign/graphite-theme

export default function SalesTransactionsPage() {
  return (
    <TransactionsListPage
      Sidebar={SalesSidebar}
      basePath="/sales"
      categories={CATEGORIES}
      allowReverse={false}
      description="Revenue and expenses across every branch."
    />
  );
}
