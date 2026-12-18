"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { MOODS, MOOD_COLOR, moodFor, moodMessage, topAlert } from "@/lib/owner/mascot/mood";
import Mascot from "./Mascot";
import { mascotById } from "./mascots";
import useMascotSettings from "./useMascotSettings";

const EDGE = "max(20px, env(safe-area-inset-%s))";
const DRAG_PX = 6, BUBBLE_MS = 6000, NUDGE_MS = 600, LONG_PRESS_MS = 500, HEADER_PX = 64;
const istDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const store = (kind) => ({
  get: (k) => { try { return window[kind].getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v === null) window[kind].removeItem(k); else window[kind].setItem(k, String(v)); } catch { /* private mode */ } },
});
const local = store("localStorage"), session = store("sessionStorage");

function useMedia(query) {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setOn(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [query]);
  return on;
}

// ?agentCount=N previews a count on dev builds only.
function devCount() {
  if (process.env.NODE_ENV === "production") return null;
  const v = new URLSearchParams(window.location.search).get("agentCount");
  return v !== null && /^\d+$/.test(v) ? Number(v) : null;
}

/*
 * The AI agent floating in the owner panel's corner (owner layout → OwnerShell). Its mood follows the
 * open warning count (the bell's summary, passed in: one request); click opens the page assistant.
 * summary: /api/owner/alerts/summary data; dockOpen / openDock: the assistant dock; aiEnabled: OWNER_AI_ENABLED.
 */
export default function FloatingAgent({ summary, dockOpen, openDock, aiEnabled }) {
  const { data: auth } = useSession();
  const user = auth?.user?.id || auth?.user?.email || "me";
  const { settings, save } = useMascotSettings(user, { localCache: true });
  const small = useMedia("(max-width: 767px)");
  const touch = useMedia("(hover: none)");

  const preview = devCount();
  const count = preview ?? summary?.badge ?? 0;
  const known = preview !== null || !!summary;
  const t = settings.thresholds;
  const mood = moodFor(count, t);
  const message = moodMessage(count, topAlert(summary?.newest)?.title, t);
  const m = mascotById(settings.id);
  const size = small ? Math.min(settings.size, 72) : settings.size;
  const left = settings.side === "left";
  const show = !(small && !settings.mobile);

  const [hidden, setHidden] = useState(false); // "Aaj ke liye chhupao"
  const [y, setY] = useState(0); // dragged up from the corner, px
  const [hover, setHover] = useState(false);
  const [auto, setAuto] = useState(false); // the bubble shown by itself for a few seconds
  const [live, setLive] = useState(""); // what the screen reader hears (auto-show only)
  const [menu, setMenu] = useState(null); // "menu" | "alerts" (AI off) | null
  const wrap = useRef(null), button = useRef(null), mascotBox = useRef(null), menuRef = useRef(null);
  const drag = useRef(null), skipClick = useRef(false), hoverTimer = useRef(0);

  const maxY = useCallback(() => Math.max(0, window.innerHeight - size - 40 - HEADER_PX), [size]);
  const bottomOf = (dy) => `calc(${EDGE.replace("%s", "bottom")} + ${dy}px)`;

  // Per person: hidden for today, dragged position.
  useEffect(() => {
    setHidden(local.get(`owner-agent-hidden:${user}`) === istDay());
    setY(Math.min(Number(local.get(`owner-agent-y:${user}`)) || 0, maxY()));
  }, [user, maxY]);
  useEffect(() => {
    const fit = () => setY((v) => Math.min(v, maxY()));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [maxY]);

  // Room under the page so the agent never covers its last row (pagers, Save bars).
  useEffect(() => {
    const ui = wrap.current?.closest(".owner-ui");
    if (!ui) return;
    ui.style.setProperty("--o-agent-pad", show ? `${(hidden ? 28 : size) + 24}px` : "0px");
    return () => ui.style.removeProperty("--o-agent-pad");
  }, [show, hidden, size]);

  // The count went up (or the mood band did): a bounce, and the bubble for 6 s. Not on page loads:
  // the last count seen this session is remembered.
  useEffect(() => {
    if (!known) return;
    const key = `owner-agent-seen:${user}`;
    const seen = session.get(key);
    session.set(key, count);
    if (seen === null) return;
    const before = Number(seen);
    const up = count > before || MOODS.indexOf(moodFor(count, t)) > MOODS.indexOf(moodFor(before, t));
    if (!up) return;
    const box = mascotBox.current;
    if (box) { box.classList.remove("agent-nudge"); void box.offsetWidth; box.classList.add("agent-nudge"); }
    const unNudge = setTimeout(() => box?.classList.remove("agent-nudge"), NUDGE_MS);
    let unShow;
    if (settings.bubble && !touch) {
      setAuto(true);
      setLive(message.replace("\n", ". "));
      unShow = setTimeout(() => setAuto(false), BUBBLE_MS);
    }
    return () => { clearTimeout(unNudge); clearTimeout(unShow); };
  }, [count, known]); // eslint-disable-line react-hooks/exhaustive-deps

  // Esc closes the bubble and the menu; a click elsewhere closes the menu.
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape") return;
      setAuto(false); setHover(false);
      if (menu) { setMenu(null); button.current?.focus(); }
    };
    const away = (e) => menu && !wrap.current?.contains(e.target) && setMenu(null);
    window.addEventListener("keydown", esc);
    document.addEventListener("pointerdown", away);
    return () => { window.removeEventListener("keydown", esc); document.removeEventListener("pointerdown", away); };
  }, [menu]);
  useEffect(() => { if (menu === "menu") menuRef.current?.querySelector("[role=menuitem]")?.focus(); }, [menu]);
  useEffect(() => { if (dockOpen) setMenu(null); }, [dockOpen]);

  const activate = () => {
    if (skipClick.current) { skipClick.current = false; return; }
    setAuto(false);
    if (aiEnabled) openDock();
    else setMenu((v) => (v === "alerts" ? null : "alerts"));
  };

  // Drag along the edge (vertical only); a long press on touch opens the menu.
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    const d = { y0: e.clientY, start: y, y, moved: false, long: false, timer: 0 };
    if (e.pointerType !== "mouse") d.timer = setTimeout(() => { d.long = true; setMenu("menu"); }, LONG_PRESS_MS);
    drag.current = d;
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dy = d.y0 - e.clientY;
    if (!d.moved && Math.abs(dy) < DRAG_PX) return;
    if (!d.moved) { d.moved = true; clearTimeout(d.timer); e.currentTarget.setPointerCapture?.(e.pointerId); setAuto(false); setMenu(null); }
    d.y = Math.max(0, Math.min(d.start + dy, maxY()));
    wrap.current.style.bottom = bottomOf(d.y);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    clearTimeout(d.timer);
    if (d.moved) { setY(d.y); local.set(`owner-agent-y:${user}`, Math.round(d.y)); skipClick.current = true; }
    else if (d.long) skipClick.current = true;
  };

  const onKeyDown = (e) => {
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); setMenu("menu"); }
  };
  const onMenuKey = (e) => {
    const items = [...(menuRef.current?.querySelectorAll("[role=menuitem]") || [])];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    }
  };
  const enter = () => { clearTimeout(hoverTimer.current); setHover(true); };
  const leave = () => { hoverTimer.current = setTimeout(() => setHover(false), 150); };

  const hideToday = () => { local.set(`owner-agent-hidden:${user}`, istDay()); setHidden(true); setMenu(null); };
  const unhide = () => { local.set(`owner-agent-hidden:${user}`, null); setHidden(false); };
  const flip = () => { setMenu(null); save({ ...settings, side: left ? "right" : "left" }).catch(() => {}); };

  if (!show) return null;
  const corner = { [left ? "left" : "right"]: EDGE.replace("%s", left ? "left" : "right"), bottom: bottomOf(y), zIndex: "var(--o-z-agent)" };
  const away = dockOpen ? "pointer-events-none opacity-0" : "opacity-100";

  if (hidden) {
    return (
      <div ref={wrap} className={`agent fixed transition-opacity duration-200 ${away}`} style={corner} inert={dockOpen || undefined}>
        <button type="button" onClick={unhide} aria-label={`Show ${m.name}, the AI assistant`} title={`Show ${m.name}`}
          className="grid size-7 place-items-center overflow-hidden rounded-full border border-gray-200 bg-white shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--o-accent)">
          <Mascot id={m.id} mood={mood} size={26} />
        </button>
      </div>
    );
  }

  const label = `AI assistant. ${count ? `${count} warning${count === 1 ? "" : "s"} need${count === 1 ? "s" : ""} attention` : "No warnings"}. ${aiEnabled ? "Open assistant." : "Show alerts."}`;
  const bubble = settings.bubble && !touch && !menu && (hover || auto);
  const side = left ? { left: size + 12 } : { right: size + 12 };
  const pop = `absolute bottom-full mb-2 ${left ? "left-0" : "right-0"} w-64 rounded-xl border border-gray-200 bg-white p-1.5 text-sm shadow-lg`;
  const item = "block w-full rounded-md px-2.5 py-2 text-left text-gray-800 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none";
  const [first, second] = message.split("\n");

  return (
    <div ref={wrap} className={`agent fixed transition-opacity duration-200 ${away}`} style={corner} inert={dockOpen || undefined} onMouseEnter={enter} onMouseLeave={leave}>
      <span className="sr-only" aria-live="polite">{live}</span>

      {bubble && (
        <div className="pointer-events-none absolute w-max max-w-60 rounded-2xl border border-gray-200 bg-white px-3 py-2 text-sm leading-snug text-gray-800 shadow-md" style={{ ...side, bottom: size * 0.3 }}>
          <p>{first}</p>
          {second && <p className="mt-1 text-gray-600">{second}</p>}
          {count > 0 && <Link href="/owner/alerts" className="pointer-events-auto mt-1 inline-block font-medium text-(--o-accent) hover:underline">Dekho →</Link>}
        </div>
      )}

      {menu === "menu" && (
        <div ref={menuRef} role="menu" aria-label={`${m.name} menu`} className={pop} onKeyDown={onMenuKey}>
          {touch && <p className="whitespace-pre-line px-2.5 pb-2 pt-1 text-gray-600">{message}</p>}
          <Link role="menuitem" href="/owner/alerts" onClick={() => setMenu(null)} className={item}>Alerts dekho</Link>
          <Link role="menuitem" href="/owner/settings?tab=assistant" onClick={() => setMenu(null)} className={item}>Mascot badlo</Link>
          <button type="button" role="menuitem" onClick={flip} className={item}>{left ? "Right side le jao" : "Left side le jao"}</button>
          <button type="button" role="menuitem" onClick={hideToday} className={item}>Aaj ke liye chhupao</button>
        </div>
      )}

      {menu === "alerts" && (
        <div role="dialog" aria-label="Alerts" className={`${pop} p-3`}>
          <p className="text-gray-800">{first}</p>
          {(summary?.newest || []).length > 0 && (
            <ul className="mt-2 space-y-1">
              {summary.newest.slice(0, 5).map((a) => (
                <li key={a.id}><Link href={`/owner/alerts?id=${a.id}`} onClick={() => setMenu(null)} className="flex items-start gap-2 rounded px-1 py-0.5 text-gray-700 hover:bg-gray-100">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: a.severity === "critical" ? MOOD_COLOR.alarmed : MOOD_COLOR.worried }} aria-hidden />
                  <span className="line-clamp-2">{a.title}</span>
                </Link></li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-gray-500">AI assistant band hai.</p>
          <Link href="/owner/alerts" onClick={() => setMenu(null)} className="mt-1 inline-block font-medium text-(--o-accent) hover:underline">Alerts dekho →</Link>
        </div>
      )}

      <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={!!menu}
        onClick={activate} onKeyDown={onKeyDown} onContextMenu={(e) => { e.preventDefault(); setMenu("menu"); }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onFocus={enter} onBlur={leave}
        className="relative block touch-none select-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--o-accent)" style={{ width: size, height: size, WebkitTouchCallout: "none" }}>
        <div ref={mascotBox}><Mascot id={m.id} mood={mood} size={size} track={settings.track} /></div>
        {count > 0 && (
          <span aria-hidden className="absolute grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[13px] font-bold leading-none text-white tabular-nums"
            style={{ top: size * 0.02, right: size * 0.02, background: MOOD_COLOR[mood], boxShadow: "0 0 0 2px var(--o-surface)" }}>
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
    </div>
  );
}
