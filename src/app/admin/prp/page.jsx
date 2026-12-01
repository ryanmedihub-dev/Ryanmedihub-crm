"use client";

<<<<<<< HEAD
import { useState, useEffect, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useToast } from "@/components/Toast";
import { maskPhone } from "@/utils/phoneUtils";
import {
  Droplets,
  Plus,
  Search,
  Calendar,
  IndianRupee,
  CheckCircle2,
  Clock,
  RefreshCw,
  X,
  CreditCard,
  ChevronDown,
  Loader2,
  Building2,
  Tag,
  FlaskConical,
  Filter,
  Download,
  Pill,
  Leaf,
  Sparkles,
} from "lucide-react";

const METHODS = ["cash", "upi", "card", "banking", "bajaj_loan", "fibe_loan", "other"];

const PROCEDURES = ["PRP", "GFC", "Canacot", "Biotin", "Mesotherapy"];

const PROC_CONFIG = {
  PRP: {
    label: "PRP",
    gradient: "from-indigo-500 to-indigo-600",
    badgeBg: "bg-indigo-100 text-indigo-700",
    dotBg: "bg-indigo-500",
    activeBorder: "border-indigo-500 bg-indigo-50 text-indigo-700",
    saveBtnBg: "bg-indigo-600 hover:bg-indigo-700",
    icon: Droplets,
  },
  GFC: {
    label: "GFC",
    gradient: "from-violet-500 to-violet-600",
    badgeBg: "bg-violet-100 text-violet-700",
    dotBg: "bg-violet-500",
    activeBorder: "border-violet-500 bg-violet-50 text-violet-700",
    saveBtnBg: "bg-violet-600 hover:bg-violet-700",
    icon: FlaskConical,
  },
  Canacot: {
    label: "Canacot",
    gradient: "from-teal-500 to-teal-600",
    badgeBg: "bg-teal-100 text-teal-700",
    dotBg: "bg-teal-500",
    activeBorder: "border-teal-500 bg-teal-50 text-teal-700",
    saveBtnBg: "bg-teal-600 hover:bg-teal-700",
    icon: Pill,
  },
  Biotin: {
    label: "Biotin",
    gradient: "from-amber-500 to-amber-600",
    badgeBg: "bg-amber-100 text-amber-700",
    dotBg: "bg-amber-500",
    activeBorder: "border-amber-500 bg-amber-50 text-amber-700",
    saveBtnBg: "bg-amber-600 hover:bg-amber-700",
    icon: Leaf,
  },
  Mesotherapy: {
    label: "Mesotherapy",
    gradient: "from-fuchsia-500 to-fuchsia-600",
    badgeBg: "bg-fuchsia-100 text-fuchsia-700",
    dotBg: "bg-fuchsia-500",
    activeBorder: "border-fuchsia-500 bg-fuchsia-50 text-fuchsia-700",
    saveBtnBg: "bg-fuchsia-600 hover:bg-fuchsia-700",
    icon: Sparkles,
  },
};

const fmt = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n || 0);

const fmtTime = (d) =>
  d
    ? new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
    : "—";

const todayISO = () => new Date().toISOString().split("T")[0];

function TypeBadge({ type }) {
  const cfg = PROC_CONFIG[type] || PROC_CONFIG.PRP;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${cfg.badgeBg}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function ProcToggle({ value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {PROCEDURES.map((p) => {
        const cfg = PROC_CONFIG[p];
        const active = value === p;
        return (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border-2 transition ${
              active ? cfg.activeBorder : "border-gray-200 text-gray-500 hover:border-gray-300"
            }`}
          >
            <cfg.icon className="w-4 h-4" />
            {p}
          </button>
        );
      })}
    </div>
  );
}
=======
import PrpSessionsPage from "@/components/prp/PrpSessionsPage";
>>>>>>> redesign/graphite-theme

export default function AdminPRPPage() {
  return (
    <PrpSessionsPage
      api="/api/reception/prp"
      description="Every branch: scheduled sessions and their payments."
      exportPrefix="Admin_PRP_GFC"
    />
  );
}
