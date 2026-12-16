"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, FileDown, Loader2, MessageSquare, Pencil, Plus, Send, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import Markdown from "@/components/owner/Markdown";
import OwnerPage from "@/components/owner/OwnerPage";
import { useToast } from "@/components/Toast";
import { Button, ConfirmDialog, EmptyState, ErrorState, Skeleton, buttonClass } from "@/components/ui";
import { formatCount } from "@/lib/owner/format";
import useCrmData from "@/lib/useCrmData";

const SUGGESTED = [
  "Aaj ki total sales kitni hai?",
  "Last 7 days sales agent-wise",
  "Is mahine ka sabse zyada kamai wala din",
  "Which counsellor has the best conversion this month?",
  "Kaun se patients ka paisa pending hai? Top 10",
  "Meta vs Google this month: spend, leads, ROAS",
  "Salary pending for this month",
  "Stock expiring in 30 days",
];
// What the "working" line names, from words in the question.
const TOPICS = [
  [/sale|kamai|revenue|earn|collect|paisa|payment/i, "sales"], [/patient|marij|consult|convert/i, "patient"], [/surgery|graft|ot\b/i, "surgery"],
  [/salary|payable|expense|kharch|profit|bank|cash/i, "finance"], [/meta|google|lead|campaign|spend|roas/i, "marketing"],
  [/stock|inventory|expir/i, "inventory"], [/staff|agent|counsel|employee|team/i, "team"], [/candidate|hiring|onboard|hr\b/i, "HR"], [/collab/i, "collab"],
];
const topicOf = (q) => TOPICS.find(([rx]) => rx.test(q))?.[1];

async function api(url, init) {
  const res = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json.data;
}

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

function Message({ m, onFeedback }) {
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

function Chats({ list, current, onPick, onNew, onRename, onDelete }) {
  return (
    <div className="space-y-2">
      <Button className="w-full" onClick={onNew}><Plus size={16} aria-hidden /> New chat</Button>
      {list.length === 0 ? <p className="px-1 text-xs text-gray-500">Your chats appear here.</p> : (
        <ul className="space-y-0.5">
          {list.map((c) => (
            <li key={c.id} className={`group flex items-center rounded-lg ${c.id === current ? "bg-blue-50" : "hover:bg-gray-50"}`}>
              <button type="button" onClick={() => onPick(c.id)} className={`min-w-0 flex-1 truncate px-2.5 py-2 text-left text-sm ${c.id === current ? "font-medium text-blue-800" : "text-gray-700"}`} title={c.title}>{c.title || "Untitled"}</button>
              <button type="button" aria-label={`Rename ${c.title}`} onClick={() => onRename(c)} className="rounded p-1.5 text-gray-400 hover:text-gray-700 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"><Pencil size={13} aria-hidden /></button>
              <button type="button" aria-label={`Delete ${c.title}`} onClick={() => onDelete(c)} className="mr-1 rounded p-1.5 text-gray-400 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"><Trash2 size={13} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Assistant() {
  const toast = useToast();
  const { data: listJson, error: listError, mutate: reloadList } = useCrmData("/api/owner/assistant/conversations", { keepPreviousData: true });
  const list = listJson?.data || [];
  const [current, setCurrent] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(null); // the question being answered
  const [drawer, setDrawer] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const end = useRef(null);
  const asked = useRef(false);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, busy]);

  const open = async (id) => {
    setDrawer(false);
    if (!id) { setCurrent(null); setMessages([]); return; }
    setCurrent(id);
    setLoadingChat(true);
    try {
      setMessages((await api(`/api/owner/assistant/conversations?id=${id}`)).messages);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoadingChat(false);
    }
  };

  const send = useCallback(async (question, conversationId) => {
    const q = question.trim();
    if (!q) return;
    setText("");
    setBusy(q);
    setMessages((m) => [...m, { role: "user", content: q }]);
    try {
      const r = await api("/api/owner/assistant/ask", { method: "POST", body: JSON.stringify({ question: q, conversationId }) });
      setMessages((m) => [...m, { role: "assistant", content: r.answer, files: r.files, trace: r.trace, logId: r.logId, feedback: null }]);
      setCurrent(r.conversationId);
      reloadList();
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: `Sorry, that didn't work: ${e.message}` }]);
    } finally {
      setBusy(null);
    }
  }, [reloadList]);

  // ?q= from the Overview "Ask" box: sent once, then taken out of the address.
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const url = new URL(window.location.href);
    const q = url.searchParams.get("q");
    if (!q) return;
    url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    send(q, null);
  }, [send]);

  const feedback = async (m, value) => {
    setMessages((all) => all.map((x) => (x === m ? { ...x, feedback: value } : x)));
    try {
      await api(`/api/owner/assistant/logs/${m.logId}`, { method: "PATCH", body: JSON.stringify({ feedback: value }) });
    } catch (e) {
      toast.error(e.message);
    }
  };
  const rename = async (c) => {
    const title = window.prompt("Name this chat", c.title);
    if (!title?.trim()) return;
    try {
      await api("/api/owner/assistant/conversations", { method: "PATCH", body: JSON.stringify({ id: c.id, title }) });
      reloadList();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const remove = async () => {
    try {
      await api(`/api/owner/assistant/conversations?id=${deleting.id}`, { method: "DELETE" });
      if (deleting.id === current) open(null);
      reloadList();
      setDeleting(null);
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (listError?.status === 503) return <EmptyState title="Assistant is turned off" description="Ask your developer to set OWNER_AI_ENABLED=true on the server." />;
  if (listError) return <ErrorState description={listError.message} onRetry={() => reloadList()} />;

  const chats = <Chats list={list} current={current} onPick={open} onNew={() => open(null)} onRename={rename} onDelete={setDeleting} />;
  const topic = busy && topicOf(busy);
  return (
    <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden lg:block">{chats}</aside>
      <div className="lg:hidden">
        <Button variant="secondary" size="sm" onClick={() => setDrawer((d) => !d)} aria-expanded={drawer}><MessageSquare size={14} aria-hidden /> Chats</Button>
        {drawer && <div className="mt-2 rounded-xl border border-gray-200 bg-white p-3">{chats}</div>}
      </div>

      <section aria-label="Chat" className="flex min-h-[60vh] flex-col rounded-xl border border-gray-200 bg-gray-50/60">
        <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-5" aria-live="polite">
          {loadingChat ? <Skeleton className="h-40" /> : messages.length === 0 && !busy ? (
            <div className="mx-auto max-w-2xl py-6 text-center">
              <p className="text-base font-semibold text-gray-900">Ask about your clinic</p>
              <p className="mt-1 text-sm text-gray-500">English, Hindi or Hinglish. Answers come from your own data; long lists come as an Excel file.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTED.map((s) => <button key={s} type="button" onClick={() => send(s, current)} className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 hover:border-blue-300 hover:bg-blue-50">{s}</button>)}
              </div>
            </div>
          ) : messages.map((m, i) => <Message key={i} m={m} onFeedback={feedback} />)}
          {busy && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" aria-hidden /> Checking {topic ? `${topic} ` : ""}data…</p>}
          <div ref={end} />
        </div>
        <form className="flex items-end gap-2 border-t border-gray-200 bg-white p-3 rounded-b-xl" onSubmit={(e) => { e.preventDefault(); if (!busy) send(text, current); }}>
          <label htmlFor="ask" className="sr-only">Your question</label>
          <textarea id="ask" rows={1} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!busy) send(text, current); } }}
            placeholder="e.g. Last 7 days sales agent-wise" className="max-h-40 min-h-[2.5rem] flex-1 resize-y rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
          <Button type="submit" disabled={!!busy || !text.trim()} aria-label="Send"><Send size={16} aria-hidden /></Button>
        </form>
      </section>

      {deleting && <ConfirmDialog title="Delete this chat?" message={`"${deleting.title}" will be removed from your list.`} confirmLabel="Delete" onConfirm={remove} onClose={() => setDeleting(null)} />}
    </div>
  );
}

export default function AssistantPage() {
  return (
    <OwnerPage title="AI Assistant" description="Ask anything about sales, patients, staff, money or marketing." filterBar={false}
      actions={<Link href="/owner/assistant/activity" className={buttonClass("secondary", "sm")}>Activity</Link>}>
      {() => <Assistant />}
    </OwnerPage>
  );
}
