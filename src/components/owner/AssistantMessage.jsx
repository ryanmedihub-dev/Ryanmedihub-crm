"use client";

import { ChevronDown, FileDown, ThumbsDown, ThumbsUp } from "lucide-react";
import Markdown from "@/components/owner/Markdown";
import { formatCount } from "@/lib/owner/format";

// One assistant chat message (full Assistant page and the page dock): answer, file chips, "How I got this", 👍/👎.
function HowIGotThis({ trace }) {
  if (!trace?.length) return null;
  return (
    <details className="group mt-2 text-xs text-gray-500">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 hover:text-gray-700">
        <ChevronDown size={14} className="transition group-open:rotate-180" aria-hidden /> How I got this
      </summary>
      <ul className="mt-1.5 space-y-1 border-l-2 border-gray-100 pl-3">
        {trace.map((t, i) => (
          <li key={i}>
            <span className="font-medium text-gray-700">{t.name}</span>
            {t.args && Object.keys(t.args).length > 0 && <span className="break-all"> {JSON.stringify(t.args)}</span>}
            <span className="tabular-nums"> · {formatCount(t.rows || 0)} rows · {(t.ms / 1000).toFixed(1)}s</span>
            {t.error && <span className="text-red-600"> · {t.error}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function AssistantMessage({ m, onFeedback }) {
  if (m.role === "user") return <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-blue-600 px-3.5 py-2 text-sm text-white">{m.content}</div>;
  return (
    <div className="max-w-full rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-4 py-3 sm:max-w-[92%]">
      <Markdown text={m.content} />
      {m.files?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {m.files.map((f) => (
            <a key={f.fileId} href={`/api/owner/assistant/files/${f.fileId}`} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100">
              <FileDown size={14} aria-hidden /> {f.fileName} <span className="font-normal text-gray-500 tabular-nums">{formatCount(f.rows || 0)} rows</span>
            </a>
          ))}
        </div>
      )}
      <HowIGotThis trace={m.trace} />
      {m.logId && (
        <div className="mt-2 flex gap-1">
          {[["up", ThumbsUp, "Good answer"], ["down", ThumbsDown, "Bad answer"]].map(([v, Icon, label]) => (
            <button key={v} type="button" aria-label={label} aria-pressed={m.feedback === v} onClick={() => onFeedback(m, m.feedback === v ? null : v)}
              className={`rounded-md p-1.5 ${m.feedback === v ? "bg-blue-50 text-blue-700" : "text-gray-400 hover:bg-gray-100 hover:text-gray-600"}`}>
              <Icon size={14} aria-hidden />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

