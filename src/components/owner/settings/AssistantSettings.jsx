"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useToast } from "@/components/Toast";
import { Segmented } from "@/components/reports/FilterBar";
import { Button, ErrorState, Field, Input, Panel, Skeleton } from "@/components/ui";
import Mascot from "@/components/owner/mascot/Mascot";
import { MASCOTS } from "@/components/owner/mascot/mascots";
import useMascotSettings from "@/components/owner/mascot/useMascotSettings";
import { MOOD_COLOR, MOOD_LABEL, moodFor, moodMessage } from "@/lib/owner/mascot/mood";
import { MASCOT_DEFAULTS, MASCOT_SIZES, MASCOT_SIZE_LABEL, cleanThresholds } from "@/lib/owner/mascot/settings";

const PRESETS = [[0, "0 · khush"], [2, "2 · dhyaan"], [6, "6 · fikar"], [14, "14 · alarm"]];
const fresh = () => ({ ...MASCOT_DEFAULTS, thresholds: { ...MASCOT_DEFAULTS.thresholds } });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function Toggle({ label, checked, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-50">
      {label}
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-(--o-accent)" : "bg-gray-300"}`} aria-hidden>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-[left] ${checked ? "left-4.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}

// The big preview: the mascot tilts towards the pointer (style set through a ref, not state).
function Stage({ draft, count, mood }) {
  const box = useRef(null), tilt = useRef(null);
  useEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0, x = 0, y = 0;
    const apply = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (x - r.left - r.width / 2) / (r.width / 2)));
      const dy = Math.max(-1, Math.min(1, (y - r.top - r.height / 2) / (r.height / 2)));
      tilt.current.style.transform = `rotateY(${(dx * 14).toFixed(1)}deg) rotateX(${(-dy * 10).toFixed(1)}deg)`;
    };
    const move = (e) => { x = e.clientX; y = e.clientY; if (!frame) frame = requestAnimationFrame(apply); };
    const leave = () => { if (frame) cancelAnimationFrame(frame); frame = 0; tilt.current.style.transform = ""; };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return (
    <div ref={box} className="relative grid min-h-80 place-items-center overflow-hidden rounded-xl border border-gray-200 bg-gray-100 [perspective:900px]">
      <div className="absolute left-4 top-4 flex items-center gap-2 text-sm font-medium text-gray-800">
        <span className="size-3 rounded-full" style={{ background: MOOD_COLOR[mood] }} aria-hidden />
        {MOOD_LABEL[mood]} · {count} warning{count === 1 ? "" : "s"}
      </div>
      {draft.bubble && (
        <p className="absolute right-4 top-4 max-w-56 whitespace-pre-line rounded-2xl border border-gray-200 bg-white px-3 py-2 text-sm leading-snug text-gray-800">
          {moodMessage(count, count ? "Example: 3 payables overdue" : "", draft.thresholds)}
        </p>
      )}
      <div ref={tilt} className="transition-transform duration-150 ease-out [transform-style:preserve-3d]">
        <Mascot id={draft.id} mood={mood} size={220} track={draft.track} />
      </div>
    </div>
  );
}

/* Settings → Assistant: pick the floating agent's character and how it behaves (per person). */
export default function AssistantSettings() {
  const toast = useToast();
  const { data: auth } = useSession();
  const { settings, loaded, error, save } = useMascotSettings(auth?.user?.id || auth?.user?.email || "me");
  const [draft, setDraft] = useState(null);
  const [count, setCount] = useState(0); // preview only
  const [limits, setLimits] = useState(null); // threshold inputs as typed
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loaded && !draft) { setDraft(settings); setLimits(settings.thresholds); }
  }, [loaded, settings, draft]);

  const limitError = useMemo(() => {
    if (!limits) return "";
    try { cleanThresholds(limits); return ""; } catch (e) { return e.message; }
  }, [limits]);

  if (error && !loaded) return <ErrorState description={error.message} />;
  if (!draft) return <Skeleton className="h-96" />;

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setLimit = (k, v) => {
    const next = { ...limits, [k]: v };
    setLimits(next);
    try { set({ thresholds: cleanThresholds(next) }); } catch { /* shown under the inputs; Save waits */ }
  };
  const mood = moodFor(count, draft.thresholds);
  const selected = MASCOTS.find((m) => m.id === draft.id);
  const dirty = !same(draft, settings);

  const write = async (next, done) => {
    setBusy(true);
    try { await save(next); setDraft(next); setLimits(next.thresholds); toast.success(done); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Stage draft={draft} count={count} mood={mood} />
        <Panel title={selected.name} description={selected.description} bodyClassName="space-y-5">
          <div>
            <label htmlFor="mascot-count" className="mb-1 block text-[13px] text-gray-600">Preview: warnings (critical + warning alerts). Doesn&apos;t change real alerts.</label>
            <div className="flex items-center gap-3">
              <input id="mascot-count" type="range" min={0} max={20} step={1} value={count} onChange={(e) => setCount(Number(e.target.value))} className="h-9 flex-1 accent-(--o-accent)" />
              <span className="w-8 text-right text-2xl font-semibold tabular-nums text-gray-900">{count}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map(([n, text]) => (
                <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)}
                  className={`h-8 rounded-lg border px-3 text-[13px] ${count === n ? "border-(--o-accent) font-medium text-(--o-accent)" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>{text}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[13px] text-gray-600">Corner mein size</p>
            <Segmented label="Size" value={draft.size} onChange={(v) => set({ size: v })} options={MASCOT_SIZES.map((s) => ({ value: s, label: `${MASCOT_SIZE_LABEL[s]} ${s}` }))} />
          </div>
          <div>
            <p className="mb-1.5 text-[13px] text-gray-600">Side</p>
            <Segmented label="Side" value={draft.side} onChange={(v) => set({ side: v })} options={[{ value: "right", label: "Right" }, { value: "left", label: "Left" }]} />
          </div>
          <div className="space-y-2">
            <Toggle label="Aankhein cursor dekhein (eye tracking)" checked={draft.track} onChange={(v) => set({ track: v })} />
            <Toggle label="Speech bubble" checked={draft.bubble} onChange={(v) => set({ bubble: v })} />
            <Toggle label="Mobile pe bhi dikhao" checked={draft.mobile} onChange={(v) => set({ mobile: v })} />
          </div>
          <fieldset>
            <legend className="mb-1.5 text-[13px] text-gray-600">Mood thresholds (warnings)</legend>
            <div className="grid grid-cols-3 gap-2">
              {["attentive", "worried", "alarmed"].map((k) => (
                <Field key={k} label={MOOD_LABEL[k]} htmlFor={`mt-${k}`}>
                  <Input id={`mt-${k}`} type="number" min={1} max={999} inputMode="numeric" value={limits[k]} invalid={!!limitError} onChange={(e) => setLimit(k, e.target.value)} />
                </Field>
              ))}
            </div>
            {limitError && <p className="mt-1.5 text-[13px] text-rose-700" role="alert">{limitError}</p>}
          </fieldset>
          <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-4">
            <Button variant="primary" loading={busy} disabled={!dirty || !!limitError} onClick={() => write(draft, "Assistant saved")}>Save</Button>
            <Button disabled={busy} onClick={() => write(fresh(), "Back to the default (Astro)")}>Reset to default</Button>
            {dirty && <span className="self-center text-[13px] text-gray-500">Not saved yet</span>}
          </div>
        </Panel>
      </div>

      <section aria-labelledby="mascot-grid">
        <h2 id="mascot-grid" className="mb-3 text-sm font-semibold text-gray-900">8 characters</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {MASCOTS.map((m) => {
            const on = m.id === draft.id;
            return (
              <button key={m.id} type="button" aria-pressed={on} onClick={() => set({ id: m.id })}
                className={`rounded-xl bg-white p-3 text-center transition-transform duration-150 hover:-translate-y-0.5 ${on ? "border-2 border-(--o-accent)" : "border border-gray-200"}`}>
                <div className="flex justify-center"><Mascot id={m.id} mood={mood} size={110} /></div>
                <b className="mt-1 block text-[15px] text-gray-900">{m.name}</b>
                <small className="block text-[13px] leading-snug text-gray-600">{m.description}</small>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
