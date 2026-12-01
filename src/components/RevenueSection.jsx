"use client";

import { useSession } from "next-auth/react";
import TransactionSectionCard from "@/components/TransactionSectionCard";
import PatientPicker from "@/components/PatientPicker";
import LineItemsEditor from "@/components/LineItemsEditor";
import MethodField from "@/components/MethodField";
import ReceivableLinkField from "@/components/ReceivableLinkField";
import ReceiptUpload from "@/components/ReceiptUpload";
import SearchableSelect from "@/components/SearchableSelect";
import TransactionSummaryPanel from "@/components/TransactionSummaryPanel";
import { ALL_BRANCHES } from "@/lib/branches";
import { Scissors, Heart, Pill, Wallet, Save, Loader2 } from "lucide-react";
import { formatCurrency } from "@/lib/financeUI";
import SmartSelect from "@/components/ui/SmartSelect";

const SERVICE_PROCEDURES = ["PRP", "GFC", "Alopecia", "Canacot", "Headwash", "Mesotherapy", "Other"];

const CATEGORY_META = {
  TRANSPLANT: { icon: Scissors, label: "Transplant" },
  SERVICE: { icon: Heart, label: "Service (PRP/GFC)" },
  MEDICINE: { icon: Pill, label: "Medicine Sale" },
};

export default function RevenueSection({
  category,
  data,
  onChange,
  picker,
  items,
  onItemsChange,
  medicines,
  patientLabel,
  onSave,
  saving = false,
  saveLabel = "Save Transaction",
  methodOptions,
  forEdit = false,
  collapsibleRouting = !forEdit,
  singleItem = false,
  branches,
}) {
  const meta = CATEGORY_META[category];
  const isLineItems = (category === "SERVICE" || category === "MEDICINE") && !singleItem;
  const isSingleServiceOrMedicine = (category === "SERVICE" || category === "MEDICINE") && singleItem;
  const rateField = category === "SERVICE" ? "perSessionCost" : "perUnitCost";
  const set = (patch) => onChange({ ...data, ...patch });

  const total = isLineItems
    ? items.reduce((sum, i) => sum + (parseFloat(i.totalAmount) || 0), 0) - (parseFloat(data.discount) || 0)
    : isSingleServiceOrMedicine
      ? (parseFloat(data.quantity) || 0) * (parseFloat(data[rateField]) || 0) - (parseFloat(data.discount) || 0)
      : parseFloat(data.amount) || 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 self-start bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        <TransactionSectionCard title="Patient Information" icon={meta.icon}>
          <PatientPicker
            picker={picker}
            value={data}
            onChange={onChange}
            allowWalkIn={category !== "TRANSPLANT"}
          />
        </TransactionSectionCard>

        {category === "TRANSPLANT" && (
          <TransactionSectionCard title="Procedure Details">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                  Procedure <span className="text-red-500">*</span>
                </label>
                <SmartSelect
                  value={data.procedure}
                  onChange={(e) => set({ procedure: e.target.value })}
                  className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
                >
                  <option value="Sapphire FUE">Sapphire FUE</option>
                  <option value="DHI">DHI</option>
                  <option value="Turkish DHI">Turkish DHI</option>
                  <option value="Beard Transplant">Beard Transplant</option>
                </SmartSelect>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                  Payment Type <span className="text-red-500">*</span>
                </label>
                <SmartSelect
                  value={data.paymentType}
                  onChange={(e) => set({ paymentType: e.target.value })}
                  className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
                >
                  <option value="Booking">Booking</option>
                  <option value="Pending">Pending</option>
                  <option value="Full-payment">Full Payment</option>
                </SmartSelect>
              </div>
            </div>
          </TransactionSectionCard>
        )}

        {isLineItems && (
          <LineItemsEditor
            kind={category === "SERVICE" ? "service" : "medicine"}
            items={items}
            onChange={onItemsChange}
            medicines={medicines}
          />
        )}

        {isSingleServiceOrMedicine && (
          <TransactionSectionCard title={category === "SERVICE" ? "Service Details" : "Medicine Details"}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-1">
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                  {category === "SERVICE" ? "Service Type" : "Medicine"} <span className="text-red-500">*</span>
                </label>
                {category === "SERVICE" ? (
                  <SmartSelect
                    value={data.procedure}
                    onChange={(e) => set({ procedure: e.target.value })}
                    className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
                  >
                    {SERVICE_PROCEDURES.map((p) => (
                      <option key={p} value={p}>{p.toUpperCase()}</option>
                    ))}
                  </SmartSelect>
                ) : (
                  <SearchableSelect
                    options={medicines}
                    value={data.medicineId}
                    onChange={(v, obj) => set({ medicineId: v, medicineName: obj?.name || data.medicineName })}
                    placeholder="Select medicine"
                    valueKey="_id"
                    formatOption={(m) => `${m.name} (Stock: ${m.totalQuantity}) - MRP: ${formatCurrency(m.mrp)}`}
                  />
                )}
              </div>
              <div>
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Quantity</label>
                <input
                  type="number"
                  value={data.quantity}
                  onChange={(e) => set({ quantity: Number(e.target.value) })}
                  min="1"
                  className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                  {category === "SERVICE" ? "Per Session Cost" : "Per Unit Cost"}
                </label>
                <input
                  type="number"
                  value={data[rateField]}
                  onChange={(e) => set({ [rateField]: e.target.value })}
                  min="0"
                  className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
                />
              </div>
            </div>
          </TransactionSectionCard>
        )}

        <TransactionSectionCard title="Transaction Details" icon={Wallet}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {category === "TRANSPLANT" && (
              <div>
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                  Amount (₹) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  value={data.amount}
                  onChange={(e) => set({ amount: e.target.value })}
                  min="0"
                  className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
                  placeholder="Enter amount"
                />
              </div>
            )}
            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Discount (₹)</label>
              <input
                type="number"
                value={data.discount}
                onChange={(e) => set({ discount: Number(e.target.value) })}
                min="0"
                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
              />
            </div>

            <MethodField
              category={category}
              branch={data.branch}
              value={data}
              onChange={set}
              methodOptions={methodOptions}
              forEdit={forEdit}
              collapsibleRouting={collapsibleRouting}
            />
            {!forEdit && !data.isWalkIn && data.patient && (
              <ReceivableLinkField
                patientId={data.patient}
                amount={total}
                method={data.method}
                value={data.receivableAllocationChoice}
                onChange={(choice) => set({ receivableAllocationChoice: choice })}
              />
            )}
          </div>
        </TransactionSectionCard>

        <TransactionSectionCard title="Branch, Date & Remarks">
          <BranchDateRemarks data={data} onChange={set} branches={branches} />
        </TransactionSectionCard>

        <TransactionSectionCard title="Receipts / Documents">
          <ReceiptUpload
            receipts={data.receipts || []}
            onChange={(receipts) => set({ receipts })}
            section={category.toLowerCase()}
            patientId={data.isWalkIn ? undefined : data.patient || undefined}
          />
        </TransactionSectionCard>
      </div>

      <div className="lg:col-span-1">
        <div className="lg:sticky lg:top-6">
          <TransactionSummaryPanel
            category={category}
            amount={
              isLineItems
                ? total + (parseFloat(data.discount) || 0)
                : isSingleServiceOrMedicine
                  ? (parseFloat(data.quantity) || 0) * (parseFloat(data[rateField]) || 0)
                  : data.amount
            }
            discount={data.discount}
            method={data.method}
            who={{ patientLabel }}
            externalParty={data.method === "paid_to_external" ? data.externalParty : undefined}
          />
          {onSave && (
            <button
              onClick={onSave}
              disabled={saving}
              className="w-full mt-4 h-10 px-4 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 active:bg-indigo-800 transition-colors press disabled:opacity-50 font-medium flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? "Saving..." : saveLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function BranchDateRemarks({ data, onChange, branches }) {
  const list = branches || ALL_BRANCHES;
  const { data: session } = useSession();
  const canBackDate = ["admin", "super-admin"].includes(session?.user?.role);
  const todayIST = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Branch</label>
        <SmartSelect
          value={data.branch}
          onChange={(e) => onChange({ branch: e.target.value })}
          className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
        >
          {list.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </SmartSelect>
      </div>
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Date</label>
        <input
          type="date"
          value={data.date}
          onChange={(e) => onChange({ date: e.target.value })}
          min={canBackDate ? undefined : todayIST}
          className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
        />
        {!canBackDate && (
          <p className="text-xs text-gray-400 mt-1">
            Back-dated entries require an admin.
          </p>
        )}
      </div>
      <div>
        <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Remarks</label>
        <input
          type="text"
          value={data.remarks}
          onChange={(e) => onChange({ remarks: e.target.value })}
          className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg hover:border-gray-300 focus:outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 transition-[border-color,box-shadow] duration-150"
        />
      </div>
    </div>
  );
}
