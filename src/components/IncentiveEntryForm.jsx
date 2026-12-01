"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import SearchableSelect from "@/components/SearchableSelect";
import { useToast } from "@/components/Toast";
import { INCENTIVE_PURPOSES, purposeForRole } from "@/constants/incentivePurposes";
import { ALL_BRANCHES } from "@/lib/branches";
import { AlertCircle, Loader2, User, Building2 } from "lucide-react";
import { buttonClass, inputClass } from "@/components/ui";
import { formatCurrency } from "@/lib/financeUI";
import SmartSelect from "@/components/ui/SmartSelect";

const getTodayIST = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const inputCls = inputClass(false);
const labelCls = "block text-[13px] font-medium text-gray-700 mb-1.5";

export default function IncentiveEntryForm({ picker }) {
  const toast = useToast();
  const { data: session } = useSession();

  const [patientId, setPatientId] = useState("");
  const [patientLabel, setPatientLabel] = useState("");

  const [employeeOptions, setEmployeeOptions] = useState([]);
  const [employeeSearching, setEmployeeSearching] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [employeeLabel, setEmployeeLabel] = useState("");

  const [purpose, setPurpose] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(getTodayIST());
  const [branch, setBranch] = useState(
    ALL_BRANCHES.includes(session?.user?.branch) ? session.user.branch : "",
  );
  const [remarks, setRemarks] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState([]);

  useEffect(() => {
    if (!branch && ALL_BRANCHES.includes(session?.user?.branch)) {
      setBranch(session.user.branch);
    }
  }, [session?.user?.branch]);

  const searchEmployees = async (term) => {
    setEmployeeSearching(true);
    try {
      const json = await fetch(
        `/api/employees/get?search=${encodeURIComponent(term || "")}`,
      ).then((r) => r.json());
      setEmployeeOptions(json.employees || []);
    } catch {
      setEmployeeOptions([]);
    } finally {
      setEmployeeSearching(false);
    }
  };

  const canSubmit =
    patientId && employeeId && purpose && branch && parseFloat(amount) > 0 && !submitting;

  const handleSubmit = async () => {
    setError("");
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/incentives", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient: patientId,
          employee: employeeId,
          purpose,
          amount: parseFloat(amount),
          date,
          branch,
          remarks,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to record incentive");
        return;
      }
      setRecent((prev) => [
        {
          id: data.incentive?._id || `${Date.now()}`,
          patientLabel,
          employeeLabel,
          purpose,
          amount: parseFloat(amount),
        },
        ...prev,
      ]);
      toast.success(`Incentive of ${formatCurrency(amount)} recorded for ${employeeLabel}`);
      
      setPatientId("");
      setPatientLabel("");
      setAmount("");
      setRemarks("");
    } catch {
      setError("Failed to record incentive");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-gray-200 p-5 sm:p-6" aria-labelledby="incentive-title">
      <h2 id="incentive-title" className="text-sm font-semibold text-gray-900">New incentive</h2>
      <p className="mt-1 text-[13px] leading-5 text-gray-500 mb-5 max-w-2xl">
        Record an incentive earned by an employee against a patient. This tops up that
        employee&apos;s Incentive payable for the month — a real amount owed, paid later
        through the normal payable flow.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>
            Patient <span className="text-red-500">*</span>
          </label>
          <SearchableSelect
            options={picker.options}
            value={patientId}
            onChange={(v, obj) => {
              if (obj) picker.addToCache?.(obj);
              setPatientId(v);
              setPatientLabel(obj?.personal?.name || "");
            }}
            placeholder="Search and select a patient..."
            valueKey="_id"
            formatOption={(p) =>
              `${p.personal?.name || "N/A"}${p.personal?.phone ? " · " + p.personal.phone : ""}`
            }
            onSearch={picker.onSearch}
            searching={picker.searching}
          />
        </div>

        <div>
          <label className={labelCls}>
            Employee <span className="text-red-500">*</span>
          </label>
          <SearchableSelect
            options={employeeOptions}
            value={employeeId}
            onChange={(v, obj) => {
              setEmployeeId(v);
              setEmployeeLabel(obj?.name || "");
              if (obj?.incentiveRate) setAmount(String(obj.incentiveRate));
              setPurpose(purposeForRole(obj?.role));
            }}
            placeholder="Search and select an employee..."
            valueKey="_id"
            formatOption={(e) =>
              `${e.name}${e.employeeId ? ` (${e.employeeId})` : ""} — ${e.role}${e.phone ? " · " + e.phone : ""}`
            }
            onSearch={searchEmployees}
            searching={employeeSearching}
          />
        </div>

        <div className="md:col-span-2 border-t border-gray-100" aria-hidden />

        <div>
          <label className={labelCls}>
            Purpose <span className="text-red-500">*</span>
          </label>
          <SmartSelect
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            className={inputCls}
          >
            <option value="">Select</option>
            {INCENTIVE_PURPOSES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </SmartSelect>
        </div>

        <div>
          <label className={labelCls}>
            Amount (₹) <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputCls}
            placeholder="0"
          />
        </div>

        <div>
          <label className={labelCls}>Date</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>
            Branch <span className="text-red-500">*</span>
          </label>
          <SmartSelect
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className={inputCls}
          >
            <option value="">Select</option>
            {ALL_BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </SmartSelect>
        </div>

        <div>
          <label className={labelCls}>Remarks</label>
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className={inputCls}
            placeholder="Optional"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
        <p className="text-xs text-gray-500"><span className="text-rose-500">*</span> Required</p>
        <button type="button" onClick={handleSubmit} disabled={!canSubmit} aria-busy={submitting || undefined} className={buttonClass("primary")}>
          {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
          {submitting ? "Saving…" : "Record incentive"}
        </button>
      </div>

      {recent.length > 0 && (
        <div className="mt-6 border-t border-gray-100 pt-4">
          <p className="text-xs font-medium text-gray-500 mb-2">
            Recorded this session ({recent.length})
          </p>
          <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg">
            {recent.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="flex items-center gap-1.5 text-gray-700">
                  <User className="w-3.5 h-3.5 text-gray-400" />
                  {r.employeeLabel}
                  <span className="text-gray-400">·</span>
                  <Building2 className="w-3.5 h-3.5 text-gray-400" />
                  {r.patientLabel || "Patient"}
                  <span className="text-gray-400">·</span>
                  <span className="text-gray-500">{r.purpose}</span>
                </span>
                <span className="font-semibold text-gray-900">
                  {formatCurrency(r.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
