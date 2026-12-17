"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ExternalLink, Loader2, Send, Sparkles, X } from "lucide-react";
import AssistantMessage from "@/components/owner/AssistantMessage";
import { usePageContext } from "@/components/owner/OwnerNav";
import { Button, Skeleton, buttonClass } from "@/components/ui";
import { ENTITIES } from "@/lib/entities";
import { shortBucket } from "@/lib/owner/format";
import { findNav } from "@/lib/owner/nav";

const THREADS_KEY = "owner:dock-threads";
const KEEP_THREADS = 10;

// Record chips: what is usually worth asking about an open record.
const RECORD_CHIPS = {
  employee: ["Summarise this person's month", "Which of their patients did not convert?", "Compare with the team average"],
  teamLeader: ["Summarise this team's month", "Which agents in this team are behind?", "Compare with the other teams"],
  patient: ["Summarise this patient", "Kitna paisa baaki hai?", "Who brought and counselled this patient?"],
  branch: ["Summarise this branch's month", "What is going wrong here?", "Compare with the other branches"],
  campaign: ["Is campaign ka ROAS kya hai?", "How many patients came from it?", "Should I keep running it?"],
};
const recordChips = (r) => RECORD_CHIPS[r.type] || [`Summarise this ${r.label || "record"}`, "What changed recently?", "Anything unusual here?"];

// One thread per page path (+ record, which is in the path); the last 10 are remembered.
const readThreads = () => { try { return JSON.parse(localStorage.getItem(THREADS_KEY) || "[]"); } catch { return []; } };
const saveThread = (key, id) => {
  const next = [{ key, id }, ...readThreads().filter((t) => t.key !== key)].slice(0, KEEP_THREADS);
  try { localStorage.setItem(THREADS_KEY, JSON.stringify(next)); } catch {}
};
const dropThread = (key) => { try { localStorage.setItem(THREADS_KEY, JSON.stringify(readThreads().filter((t) => t.key !== key))); } catch {} };

async function api(url, init) {
  const res = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || `Request failed (${res.status})`), { status: res.status });
  return json.data;
}

/* "Ask about this page": a right-side drawer that sends the page, its filters and the open record with each question. */
export default function AssistantDock({ onClose }) {
  const pathname = usePathname();
  const getContext = usePageContext();
  const [scoped, setScoped] = useState(true);
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [state, setState] = useState("loading"); // loading | ready | off | error
  const [busy, setBusy] = useState(null);
  const [text, setText] = useState("");
  const end = useRef(null);
  const input = useRef(null);

  const found = findNav(pathname);
  const hit = found && (!found.extra.length || found.detail) ? found : null; // only pages the server knows
  const ctx = getContext();
  const { books, ...pageContext } = ctx;
  const key = scoped ? pathname : "whole";
  const assistant = hit?.detail?.assistant || hit?.assistant;
  const chip = scoped
    ? [hit?.dept.label, hit && hit.page.href !== hit.dept.href && hit.page.label, hit?.detail && (ctx.record?.label || hit.detail.title)].filter(Boolean).join(" › ")
    : "The whole business";
  const period = ctx.filters.from && ctx.filters.to ? `${shortBucket(ctx.filters.from)} – ${shortBucket(ctx.filters.to)}` : "";
  const booksLabel = books === "ALL" ? "Combined" : ENTITIES[books]?.label || books;

  // Load this page's thread (or check the assistant is on).
  useEffect(() => {
    let live = true;
    const thread = readThreads().find((t) => t.key === key);
    setMessages([]);
    setConversationId(null);
    setState("loading");
    (async () => {
      try {
        if (thread) {
          try {
            const c = await api(`/api/owner/assistant/conversations?id=${thread.id}`);
            if (!live) return;
            setMessages(c.messages);
            setConversationId(c.id);
          } catch (e) {
            if (e.status !== 404) throw e;
            dropThread(key);
          }
        } else {
          await api("/api/owner/assistant/conversations");
        }
        if (live) setState("ready");
      } catch (e) {
        if (live) setState(e.status === 503 ? "off" : "error");
      }
    })();
    return () => { live = false; };
  }, [key]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, busy]);
  useEffect(() => { if (state === "ready") input.current?.focus(); }, [state]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = useCallback(async (question, mode = "ask") => {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    setBusy(q);
    setMessages((m) => [...m, { role: "user", content: q }]);
    try {
      const r = await api("/api/owner/assistant/ask", {
        method: "POST",
        body: JSON.stringify({ question: q, conversationId, mode, ...(scoped && hit && { pageContext }) }),
      });
      setMessages((m) => [...m, { role: "assistant", content: r.answer, files: r.files, trace: r.trace, logId: r.logId, feedback: null }]);
      setConversationId(r.conversationId);
      saveThread(key, r.conversationId);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: e.status === 503 ? "The assistant is turned off." : `Sorry, that didn't work: ${e.message}` }]);
    } finally {
      setBusy(null);
    }
  }, [busy, conversationId, scoped, hit, pageContext, key]);

  const feedback = async (m, value) => {
    setMessages((all) => all.map((x) => (x === m ? { ...x, feedback: value } : x)));
    try { await api(`/api/owner/assistant/logs/${m.logId}`, { method: "PATCH", body: JSON.stringify({ feedback: value }) }); } catch {}
  };

  const chips = [...(scoped && ctx.record ? recordChips(ctx.record) : []), ...(scoped ? assistant?.suggestions || [] : [])];

  return (
    <aside role="dialog" aria-label="Ask about this page"
      className="drawer-in fixed inset-0 z-[55] flex flex-col bg-white sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[420px] sm:border-l sm:border-gray-200 sm:shadow-xl">
      <header className="flex items-start gap-2 border-b border-gray-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-gray-900"><Sparkles className="h-4 w-4 text-indigo-600" aria-hidden />Ask AI</p>
          <p className="mt-1 truncate text-xs text-gray-500" title={chip}>
            <span className="font-medium text-gray-700">{chip}</span>{scoped && period && ` · ${period}`} · {booksLabel}
          </p>
          {scoped && hit
            ? <button type="button" onClick={() => setScoped(false)} className="mt-1 text-xs text-indigo-700 hover:underline">Ask about the whole business instead</button>
            : hit && <button type="button" onClick={() => setScoped(true)} className="mt-1 text-xs text-indigo-700 hover:underline">Ask about this page</button>}
        </div>
        {conversationId && <Link href={`/owner/assistant?c=${conversationId}`} onClick={onClose} className={buttonClass("ghost", "icon-sm")} aria-label="Open in full Assistant" title="Open in full Assistant"><ExternalLink className="h-4 w-4" aria-hidden /></Link>}
        <button type="button" onClick={onClose} className={buttonClass("ghost", "icon-sm")} aria-label="Close"><X className="h-4 w-4" aria-hidden /></button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 p-4" aria-live="polite">
        {state === "loading" ? <Skeleton className="h-32" /> : state === "off" ? (
          <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600">
            <p className="font-medium text-gray-900">The assistant is turned off</p>
            <p className="mt-1">To use it, your developer sets <code className="rounded bg-gray-100 px-1">OWNER_AI_ENABLED=true</code> (and the OpenAI key) on the server. Nothing else on this page changes.</p>
          </div>
        ) : state === "error" ? (
          <p className="text-sm text-gray-600">Couldn&apos;t reach the assistant. Close this and try again.</p>
        ) : messages.length === 0 && !busy ? (
          <div className="space-y-4">
            {scoped && hit && (
              <Button className="w-full justify-center" onClick={() => send("Explain this page", "explain")}><BookOpen className="h-4 w-4" aria-hidden />Explain this page</Button>
            )}
            {chips.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {chips.map((s) => <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-left text-[13px] text-gray-700 hover:border-indigo-300 hover:bg-indigo-50">{s}</button>)}
              </div>
            )}
            <p className="text-xs text-gray-500">English, Hindi or Hinglish. Answers come from your own data{scoped && hit ? ", using this page's filters unless you name another period" : ""}.</p>
          </div>
        ) : messages.map((m, i) => <AssistantMessage key={i} m={m} onFeedback={feedback} />)}
        {busy && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Checking the data…</p>}
        <div ref={end} />
      </div>

      {state === "ready" && (
        <form className="flex items-end gap-2 border-t border-gray-200 p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <label htmlFor="dock-ask" className="sr-only">Your question</label>
          <textarea id="dock-ask" ref={input} rows={1} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
            placeholder={scoped && hit ? "Ask about this page…" : "Ask about the business…"} className="max-h-32 min-h-[2.5rem] flex-1 resize-y rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          <Button type="submit" variant="primary" disabled={!!busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" aria-hidden /></Button>
        </form>
      )}
    </aside>
  );
}
