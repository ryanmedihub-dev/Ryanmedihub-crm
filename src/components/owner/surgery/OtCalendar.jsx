"use client";

import { useState } from "react";
import { EmptyState } from "@/components/ui";
import { formatBucket, formatCount } from "@/lib/owner/format";
import { addDays, bucketOf } from "@/lib/owner/periods";
import { Balance, SurgeryDialog } from "./surgeryUi";

// The OT calendar on CSS grid. rows: surgery.schedule rows of the range.
const monthEnd = (day) => addDays(`${addDays(`${day.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);
// First and last day a view shows. Weeks start on Monday; a month is filled to whole weeks (42 days at most).
export function rangeOf(view, day) {
  if (view === "day") return { from: day, to: day };
  if (view === "month") return { from: bucketOf(`${day.slice(0, 7)}-01`, "week"), to: addDays(bucketOf(monthEnd(day), "week"), 6) };
  const from = bucketOf(day, "week");
  return { from, to: addDays(from, 6) };
}
export const stepDay = (view, day, way) => (view === "day" ? addDays(day, way) : view === "week" ? addDays(day, 7 * way) : way > 0 ? addDays(monthEnd(day), 1) : `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-01`);

const TONE = { scheduled: "border-l-blue-500", today: "border-l-indigo-600 bg-indigo-50/50", done: "border-l-emerald-500" };
const LEGEND = [["bg-blue-500", "Scheduled"], ["bg-indigo-600", "Today"], ["bg-emerald-500", "Done"]];

function Card({ r, onOpen }) {
  return (
    <button type="button" onClick={() => onOpen(r)} className={`block w-full min-w-0 rounded-md border border-l-[3px] bg-white px-2 py-1.5 text-left text-xs hover:bg-gray-50 ${TONE[r.state]} ${r.noDoctor ? "border-dashed border-y-amber-400 border-r-amber-400" : "border-y-gray-200 border-r-gray-200"}`}>
      <span className="block truncate text-[13px] font-medium text-gray-900">{r.name || "Unnamed patient"}</span>
      <span className="block truncate text-gray-600">{[r.technique || "No technique", r.graftsNeeded && `${formatCount(r.graftsNeeded)} grafts`].filter(Boolean).join(" · ")}</span>
      <span className={`block truncate ${r.noDoctor ? "text-amber-800" : "text-gray-600"}`}>{[r.doctor || "No doctor recorded", r.seniorTech].filter(Boolean).join(" · ")}</span>
      <span className="block truncate text-gray-500"><Balance r={r} /></span>
    </button>
  );
}

const roomsOf = (rows) => {
  const m = new Map();
  for (const r of rows) {
    const key = `${r.branch}|${r.place}|${r.ot ?? ""}`;
    if (!m.has(key)) m.set(key, { key, branch: r.branch || "No branch", place: r.place, ot: r.ot, rows: [] });
    m.get(key).rows.push(r);
  }
  return [...m.values()].sort((a, b) => a.branch.localeCompare(b.branch) || a.place.localeCompare(b.place) || (a.ot ?? 999) - (b.ot ?? 999));
};
const Room = ({ room }) => <><span className="block text-[13px] font-medium text-gray-900">{room.ot === null ? "OT not recorded" : `OT ${room.ot}`}</span><span className="block truncate text-xs text-gray-500">{room.place}{room.place !== room.branch.toUpperCase() && ` · ${room.branch}`}</span></>;

function Week({ rows, from, today, onOpen, onDay }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const cell = "border-b border-r border-gray-100 p-1.5";
  return (
    <div className="max-h-[75vh] overflow-auto">
      <div role="table" aria-label="Surgeries this week by OT and day" className="grid min-w-[72rem]" style={{ gridTemplateColumns: "9rem repeat(7, minmax(8.5rem, 1fr))" }}>
        <div role="row" className="contents">
          <span role="columnheader" className="sticky left-0 top-0 z-20 border-b border-r border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium text-gray-500">Location and OT</span>
          {days.map((d) => <span role="columnheader" key={d} className={`sticky top-0 z-10 border-b border-r border-gray-200 bg-gray-50 text-xs ${d === today ? "text-indigo-700" : "text-gray-600"}`}><button type="button" onClick={() => onDay(d)} className="w-full px-2 py-2 text-left font-medium hover:underline">{formatBucket(d)} <span className="font-normal tabular-nums text-gray-500">({rows.filter((r) => r.day === d).length})</span></button></span>)}
        </div>
        {roomsOf(rows).map((room) => (
          <div role="row" key={room.key} className="contents">
            <div role="rowheader" className="sticky left-0 z-10 border-b border-r border-gray-200 bg-white px-3 py-2"><Room room={room} /></div>
            {days.map((d) => <div role="cell" key={d} className={`${cell} ${d === today ? "bg-indigo-50/30" : ""} min-w-0 space-y-1.5`}>{room.rows.filter((r) => r.day === d).map((r) => <Card key={r.id} r={r} onOpen={onOpen} />)}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Day({ rows, onOpen }) {
  return (
    <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {roomsOf(rows).map((room) => (
        <section key={room.key} className="min-w-0 rounded-xl border border-gray-200 bg-gray-50/60">
          <header className="border-b border-gray-200 px-3 py-2"><Room room={room} /></header>
          <div className="space-y-2 p-2">{room.rows.map((r) => <Card key={r.id} r={r} onOpen={onOpen} />)}</div>
        </section>
      ))}
    </div>
  );
}

function Month({ rows, from, to, month, today, onDay }) {
  const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const per = new Map(); for (const r of rows) per.set(r.day, [...(per.get(r.day) || []), r]);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[40rem] grid-cols-7">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="border-b border-r border-gray-200 bg-gray-50 px-2 py-2 text-xs font-medium text-gray-500">{d}</span>)}
        {days.map((d) => {
          const list = per.get(d) || [], noDoctor = list.filter((r) => r.noDoctor).length;
          return (
            <button key={d} type="button" onClick={() => onDay(d)} aria-label={`${formatBucket(d)}: ${list.length} surgeries`} className={`min-h-24 border-b border-r border-gray-100 p-2 text-left align-top hover:bg-gray-50 ${d.slice(0, 7) === month ? "" : "bg-gray-50/60 opacity-60"}`}>
              <span className={`inline-grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs tabular-nums ${d === today ? "bg-indigo-600 font-semibold text-white" : "text-gray-600"}`}>{Number(d.slice(8))}</span>
              {list.length > 0 && <span className="mt-1 flex items-center gap-1.5 text-[13px] font-medium tabular-nums text-gray-900"><span className={`h-2 w-2 rounded-full ${d > today ? "bg-blue-500" : d === today ? "bg-indigo-600" : "bg-emerald-500"}`} aria-hidden />{list.length} {list.length === 1 ? "surgery" : "surgeries"}</span>}
              {noDoctor > 0 && <span className="mt-0.5 block text-xs text-amber-800">{noDoctor} without a doctor</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function OtCalendar({ view, day, today, rows, onDay }) {
  const [open, setOpen] = useState(null);
  const { from, to } = rangeOf(view, day);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-gray-100 px-4 py-2.5 text-xs text-gray-600">
        {LEGEND.map(([dot, label]) => <span key={label} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />{label}</span>)}
        {view !== "month" && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-4 rounded border border-dashed border-amber-500" aria-hidden />No doctor recorded</span>}
      </div>
      {view === "month" ? <Month rows={rows} from={from} to={to} month={day.slice(0, 7)} today={today} onDay={onDay} />
        : !rows.length ? <EmptyState title={view === "day" ? "No surgeries on this day" : "No surgeries in this week"} description={from > today ? "The CRM has no surgery dated here yet." : undefined} />
        : view === "day" ? <Day rows={rows} onOpen={setOpen} /> : <Week rows={rows} from={from} today={today} onOpen={setOpen} onDay={onDay} />}
      {open && <SurgeryDialog r={open} onClose={() => setOpen(null)} />}
    </>
  );
}
