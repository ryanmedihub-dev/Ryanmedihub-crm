"use client";

import { mutate } from "swr";
import { formatMoney } from "@/lib/owner/format";

// Severity colours, defined once (bell, strip, center, record rail).
export const SEVERITY = {
  critical: { label: "Critical", dot: "bg-rose-600", pill: "bg-rose-50 text-rose-700" },
  warning: { label: "Warning", dot: "bg-amber-500", pill: "bg-amber-50 text-amber-800" },
  info: { label: "Info", dot: "bg-sky-500", pill: "bg-sky-50 text-sky-700" },
};
export const DEPARTMENT_LABEL = { clinic: "Clinic", surgery: "Surgery", sales: "Sales", marketing: "Marketing", finance: "Finance", collab: "Collab", people: "HR & People", inventory: "Inventory" };

export function timeAgo(date, now = Date.now()) {
  if (!date) return "";
  const m = Math.round((now - new Date(date).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
export const figure = (a) => [a.count ? a.count.toLocaleString("en-IN") : null, a.amount ? formatMoney(Math.round(a.amount)) : null].filter(Boolean).join(" · ");

// Every alerts view reloads after a change.
export const reloadAlerts = () => mutate((key) => typeof key === "string" && key.startsWith("/api/owner/alerts"));

export async function alertRequest(url, body, method = "PATCH") {
  const res = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  await reloadAlerts();
  return json.data;
}
export const alertAction = (id, body) => alertRequest(`/api/owner/alerts/${id}`, body);
