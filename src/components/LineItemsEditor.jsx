"use client";

/*
 * Line items for service and medicine sales (every role's create/edit transaction page).
 * Business rules are unchanged: line total = quantity × rate, and picking a medicine fills
 * an empty rate from its selling price (or MRP). Stock and duplicate hints only inform;
 * they never block saving (the server stays the authority).
 */

import { Minus, Plus, Trash2 } from "lucide-react";
import SearchableSelect from "@/components/SearchableSelect";
import { formatCurrency } from "@/lib/financeUI";
import { buttonClass, inputClass } from "@/components/ui";
import SmartSelect from "@/components/ui/SmartSelect";

<<<<<<< HEAD
const SERVICE_PROCEDURES = ["PRP", "GFC", "Alopecia", "Canacot", "Headwash", "Mesotherapy", "Other"];
const SERVICE_LABELS = { PRP: "PRP", GFC: "GFC", Alopecia: "ALOPECIA", Canacot: "CANACOT", Headwash: "HEADWASH", Mesotherapy: "MESOTHERAPY", Other: "OTHER" };
=======
const SERVICE_PROCEDURES = ["PRP", "GFC", "Alopecia", "Canacot", "Headwash", "Other"];
>>>>>>> redesign/graphite-theme

const blankItem = (kind) =>
  kind === "service"
    ? { id: Date.now(), procedure: "PRP", quantity: 1, perSessionCost: "", totalAmount: 0 }
    : { id: Date.now(), medicineId: "", medicineName: "", quantity: 1, perUnitCost: "", totalAmount: 0 };

const rateField = (kind) => (kind === "service" ? "perSessionCost" : "perUnitCost");

export default function LineItemsEditor({ kind, items, onChange, medicines = [] }) {
  const rf = rateField(kind);
  const isMed = kind === "medicine";
  const noun = isMed ? "medicine" : "service";

  const addItem = () => onChange([...items, blankItem(kind)]);
  const removeItem = (id) => items.length > 1 && onChange(items.filter((i) => i.id !== id));

  const updateItem = (id, field, value) => {
    onChange(
      items.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        if (isMed && field === "medicineId" && value) {
          const med = medicines.find((m) => m._id === value);
          if (med) {
            updated.medicineName = med.name;
            if (!updated.perUnitCost) updated.perUnitCost = med.soldAmt || med.mrp || "";
          }
        }
        if (field === "quantity" || field === rf || (isMed && field === "medicineId")) {
          const qty = parseFloat(updated.quantity);
          const price = parseFloat(updated[rf]);
          updated.totalAmount = !isNaN(qty) && !isNaN(price) ? qty * price : 0;
        }
        return updated;
      }),
    );
  };

  const step = (item, delta) => {
    const next = Math.max(1, (parseInt(item.quantity, 10) || 0) + delta);
    updateItem(item.id, "quantity", next);
  };

  const subtotal = items.reduce((s, i) => s + (parseFloat(i.totalAmount) || 0), 0);
  const units = items.reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0);

  return (
    <section className="px-5 py-6 sm:px-6" aria-labelledby={`${kind}-items-title`}>
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h3 id={`${kind}-items-title`} className="text-sm font-semibold text-gray-900">
          {isMed ? "Medicines" : "Services"}
          <span className="ml-2 text-xs font-normal text-gray-500 tabular-nums">
            {items.length} {items.length === 1 ? "line" : "lines"} · {units} {isMed ? (units === 1 ? "unit" : "units") : units === 1 ? "session" : "sessions"}
          </span>
        </h3>
      </div>

      {/* Column labels (desktop) */}
      <div className="hidden 2xl:grid grid-cols-[1.5rem_minmax(0,1fr)_8.5rem_8rem_7rem_2rem] gap-3 px-1 pb-2 text-xs font-medium text-gray-500">
        <span aria-hidden>#</span>
        <span>{isMed ? "Medicine" : "Service"}</span>
        <span>Quantity</span>
        <span>{isMed ? "Rate per unit" : "Rate per session"}</span>
        <span className="text-right">Amount</span>
        <span className="sr-only">Remove</span>
      </div>

      <ul className="space-y-2">
        {items.map((item, index) => {
          const med = isMed ? medicines.find((m) => m._id === item.medicineId) : null;
          const stock = med ? Number(med.totalQuantity) : null;
          const overStock = med && stock !== null && !isNaN(stock) && (parseFloat(item.quantity) || 0) > stock;
          const duplicate = isMed && item.medicineId && items.findIndex((i) => i.medicineId === item.medicineId) !== index;
          const rowLabel = `${noun} line ${index + 1}`;
          return (
            <li
              key={item.id}
              className="grid grid-cols-[8.5rem_9rem_minmax(0,1fr)_auto] 2xl:grid-cols-[1.5rem_minmax(0,1fr)_8.5rem_8rem_7rem_2rem] items-start gap-x-3 gap-y-2 rounded-lg border border-gray-200 bg-white p-3 2xl:border-0 2xl:p-1 2xl:rounded-none"
            >
              <span className="hidden 2xl:block pt-2 text-xs text-gray-400 tabular-nums" aria-hidden>{index + 1}</span>

              <div className="min-w-0 col-span-4 2xl:col-span-1">
                {isMed ? (
                  <SearchableSelect
                    options={medicines}
                    value={item.medicineId}
                    onChange={(v) => updateItem(item.id, "medicineId", v)}
                    placeholder="Search medicine…"
                    valueKey="_id"
                    formatOption={(m) => `${m.name} · ${m.totalQuantity ?? 0} in stock · MRP ${formatCurrency(m.mrp)}`}
                    className="w-full"
                    aria-label={`Medicine for ${rowLabel}`}
                  />
                ) : (
                  <SmartSelect
                    aria-label={`Service for ${rowLabel}`}
                    value={item.procedure}
                    onChange={(e) => updateItem(item.id, "procedure", e.target.value)}
                    className={inputClass(false, "pr-8")}
                  >
                    {SERVICE_PROCEDURES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </SmartSelect>
                )}
                {med && (
                  <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-500 tabular-nums">
                    <span className={stock <= 0 ? "text-rose-700" : ""}>{stock > 0 ? `${stock} in stock` : "Out of stock"}</span>
                    <span>MRP {formatCurrency(med.mrp)}</span>
                    {med.soldAmt ? <span>Selling {formatCurrency(med.soldAmt)}</span> : null}
                  </p>
                )}
                {(overStock || duplicate) && (
                  <p className="mt-1 text-xs text-amber-700" role="status">
                    {overStock ? `Only ${stock} in stock. ` : ""}
                    {duplicate ? "Already added on another line." : ""}
                  </p>
                )}
              </div>

              {/* Quantity stepper */}
              <div className="flex items-center h-9 rounded-lg border border-gray-200 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-3 focus-within:ring-indigo-500/15">
                <button type="button" onClick={() => step(item, -1)} disabled={(parseInt(item.quantity, 10) || 0) <= 1} aria-label={`Decrease quantity, ${rowLabel}`} className="grid place-items-center w-8 h-full text-gray-500 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-40">
                  <Minus className="w-3.5 h-3.5" aria-hidden />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={item.quantity}
                  onChange={(e) => updateItem(item.id, "quantity", e.target.value)}
                  aria-label={`Quantity, ${rowLabel}`}
                  className="w-full min-w-0 h-full text-center text-sm tabular-nums text-gray-900 bg-transparent outline-none focus-visible:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button type="button" onClick={() => step(item, 1)} aria-label={`Increase quantity, ${rowLabel}`} className="grid place-items-center w-8 h-full text-gray-500 hover:bg-gray-50 hover:text-gray-900">
                  <Plus className="w-3.5 h-3.5" aria-hidden />
                </button>
              </div>

              {/* Rate */}
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400 pointer-events-none" aria-hidden>₹</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={item[rf]}
                  onChange={(e) => updateItem(item.id, rf, e.target.value)}
                  placeholder="0"
                  aria-label={`${isMed ? "Rate per unit" : "Rate per session"}, ${rowLabel}`}
                  className={inputClass(false, "pl-7 tabular-nums")}
                />
              </div>

              <p className="self-center text-right text-sm font-medium text-gray-900 tabular-nums min-w-20">
                <span className="2xl:hidden text-xs font-normal text-gray-500 mr-1">Amount</span>
                {formatCurrency(item.totalAmount)}
              </p>

              <button
                type="button"
                onClick={() => removeItem(item.id)}
                disabled={items.length === 1}
                aria-label={`Remove ${rowLabel}`}
                title={items.length === 1 ? `At least one ${noun} is required` : `Remove ${noun}`}
                className={buttonClass("danger-ghost", "icon-sm", "self-center justify-self-end")}
              >
                <Trash2 className="w-4 h-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-100 pt-3">
        <button type="button" onClick={addItem} className={buttonClass("secondary", "sm")}>
          <Plus className="w-4 h-4" aria-hidden />
          Add {noun}
        </button>
        <p className="text-sm text-gray-600">
          Subtotal <span className="ml-2 font-semibold text-gray-900 tabular-nums">{formatCurrency(subtotal)}</span>
        </p>
      </div>
    </section>
  );
}
