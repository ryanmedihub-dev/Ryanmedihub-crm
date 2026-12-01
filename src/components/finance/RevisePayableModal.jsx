"use client";

import { useState } from "react";
import { X, Loader2, Ban, Trash2, PenSquare } from "lucide-react";
import { confirmAction } from "@/components/ui/confirm";
import { formatCurrency } from "@/lib/financeUI";

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-gray-400 hover:border-gray-300 focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15";
const labelClass = "mb-1.5 block text-[13px] font-medium text-gray-700";

export default function RevisePayableModal({ payable, onClose, onSuccess, toast }) {
  const [totalAmount, setTotalAmount] = useState(String(payable.totalAmount));
  const [dueDate, setDueDate] = useState(payable.dueDate ? payable.dueDate.split("T")[0] : "");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const save = async (extra = {}) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/payables/${payable._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totalAmount: totalAmount !== String(payable.totalAmount) ? totalAmount : undefined,
          dueDate: dueDate || null,
          note,
          ...extra,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Payable updated");
        onSuccess();
      } else if (data.requiresCascadeConfirmation) {
        const alsoCancelTds = await confirmAction(
          "This payable has a linked TDS payable.\n\n" +
            "OK — cancel BOTH this payable and its linked TDS payable.\n" +
            "Cancel — leave both as they are (you can then handle the TDS payable separately).",
        );
        if (alsoCancelTds) {
          await save({ ...extra, cascadeTds: true });
          return;
        }
        toast.info("No changes made — the linked TDS payable was left untouched.");
      } else {
        toast.error(data.error || "Failed to update payable");
      }
    } catch (error) {
      console.error("Error updating payable:", error);
      toast.error("Failed to update payable");
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAction(
      `Permanently delete this payable?\n\n` +
        `  ${payable.payee?.label || "Payable"} · ${formatCurrency(payable.totalAmount)}\n\n` +
        `Cancelling instead keeps the record and the audit trail. Delete cannot be undone.`,
    );
    if (!ok) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/payables/${payable._id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) return toast.error(data.error || "Failed to delete payable");
      toast.success("Payable deleted");
      onSuccess();
    } catch (error) {
      console.error("Error deleting payable:", error);
      toast.error("Failed to delete payable");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 overlay-in z-50 flex items-center justify-center bg-gray-950/40 p-3 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-2xl">

        {}
        <div className="flex shrink-0 items-center justify-between border-b border-gray-100 bg-white px-5 pt-4 pb-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-[15px] font-semibold text-slate-900">Revise Payable</h3>
              <p className="mt-0.5 text-[13px] text-slate-500">Adjust amount, due date, or lifecycle</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ml-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="space-y-5 p-4 sm:p-6">

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="truncate text-sm font-semibold text-slate-900">{payable.payee?.label}</p>
              <p className="mt-1 text-xs text-slate-500">
                Already paid:{" "}
                <span className="font-semibold text-emerald-700">{formatCurrency(payable.paid)}</span>
              </p>
            </div>

            <div>
              <label className={labelClass}>Total Amount Owed (₹)</label>
              <input
                type="number"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                min="0"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Note</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                className={`${inputClass} resize-none`}
                placeholder="Reason for the change (optional)"
              />
            </div>
          </div>
        </div>

        {}
        <div className="flex shrink-0 flex-col gap-2 border-t border-gray-100 bg-gray-50/70 px-5 py-3 sm:px-6">
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto h-9 rounded-lg border border-gray-200 bg-white px-3.5 text-sm font-medium text-gray-700 shadow-xs transition-colors hover:bg-gray-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => save()}
              disabled={submitting}
              className="flex w-full flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-600 h-9 px-3.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Changes"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => save({ isCancelled: !payable.isCancelled })}
            disabled={submitting}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              payable.isCancelled
                ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                : "bg-red-50 text-red-700 hover:bg-red-100"
            }`}
          >
            <Ban className="h-4 w-4" />
            {payable.isCancelled ? "Reinstate Payable" : "Cancel Payable"}
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg h-9 px-3.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            Delete Permanently
          </button>
        </div>
      </div>
    </div>
  );
}
