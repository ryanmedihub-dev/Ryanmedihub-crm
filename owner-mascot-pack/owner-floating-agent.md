# Owner Panel — Floating AI agent mascot ("Astro")

You are Claude Code in the Ryan CRM repo (Next.js 16, plain JS, Tailwind v4). Add a **floating, animated AI agent character** to the owner panel:
- It sits at the bottom-right of every `/owner/**` page.
- Its face and motion change with the number of warning alerts.
- Clicking it opens the AI assistant.

The owner also gets a Settings page to change the character.

**Owner's choice (the defaults):**
```
mascot: astro · size: 104px · eye tracking: on · speech bubble: on · side: right
```

**Design reference:** `mascot-reference.html` (in this pack) is the approved picker page. Its `body(id, u, md)` and `face(f, md)` functions and its CSS keyframes are the **exact** artwork for all 8 characters:
- orb, robo, astro, cubie, jelly, owl, cloud, pixel

Port them faithfully: same SVG shapes, gradients, colours, face parameters, mood rules and animations. Don't redraw them.

**Rules:**
- main branch, one commit per step below
- plain JS, **no new npm dependencies** (pure SVG + CSS)
- `npm run lint`, `npm run check:entity`, `npm run build` and all `node --test` suites green
- report in `docs/owner-panel/REPORT.md` under "Floating agent"

---

## 1. Mood from alerts

`src/lib/owner/mascot/mood.js` (client-safe, unit-tested):
```js
export const MOOD_THRESHOLDS = { attentive: 1, worried: 4, alarmed: 10 };   // 0 → happy
export function moodFor(count, t = MOOD_THRESHOLDS) { /* happy | attentive | worried | alarmed */ }
export const MOOD_COLOR = { happy: "#22c55e", attentive: "#3b82f6", worried: "#f59e0b", alarmed: "#ef4444" };
export function moodMessage(count, topAlertTitle) { /* Hinglish lines below */ }
```

**Count** = open alerts with severity `critical` + `warning` for the **active books**, from `GET /api/owner/alerts/summary`. Info alerts are not counted. This is the same number as the bell badge after Fixes 02; reuse the bell's SWR key so there is **one** request, not two.

**Messages:**

| Count | Message |
|---|---|
| 0 | "Sab theek hai. Kuch poochna hai?" |
| 1–3 | "{n} cheez dekh lo, jab time mile." |
| 4–9 | "{n} warnings hain, dhyaan do." |
| 10+ | "{n} warnings! Abhi dekhna zaroori hai." |

When `count > 0`, add a second line: "Sabse zaroori: {top alert title}" (newest critical, else newest warning; truncate at 60 chars).

Tests:
- 0 → happy; 1, 3 → attentive; 4, 9 → worried; 10, 50 → alarmed
- messages for each band
- custom thresholds

---

## 2. Mascot artwork component

`src/components/owner/mascot/`:
- **`mascots.js`:**
  - the `MASCOTS` list: `{ id, name, description, face: { x, y, s, ink, glow, my } }`, copied from the reference
  - `renderBody(id, uid, mood)` and `renderFace(face, mood)`, returning SVG markup (same as the reference)
  - keep them as string builders, or convert to JSX. Either way the output must be the same shapes.
- **`Mascot.jsx`:** `<Mascot id mood size track={bool} />`
  - renders the wrapper (`.mz`), the ground shadow (`.sh`), the floating layer (`.fl`) and the `<svg viewBox="0 0 120 120">`
  - unique gradient ids per instance via React `useId()`, sanitised for SVG ids. Two mascots on one page must never share gradient ids.
  - `role="img"` + `aria-label="{name}, {mood} mood"`
- **`mascot.css`** (imported by the owner layout only): the reference's keyframes and classes:
  - `bob`, `shadow`, `tilt`, `wob`, `shake`, `pulse`, `squish`, `glowb`, `blink`
  - `.m-happy` / `.m-attentive` / `.m-worried` / `.m-alarmed` motion
  - `.eyes`, `.look`
  
  Wrap all motion in `@media (prefers-reduced-motion: reduce) { animation: none }`. Scope class names under `.owner-ui` to avoid collisions.
- **Eye tracking:** the `.look` group moves by CSS variables `--lx`/`--ly` (max ±2.6px / ±2.2px), set on the mascot's root element **through a ref**.
  - Pointer position relative to the mascot centre, throttled with `requestAnimationFrame`.
  - **Never via React state** (no re-render on pointermove).
  - Off when `track` is false, on touch-only devices (`matchMedia("(hover: none)")`), and under reduced motion.
- **Performance:** pause animations when `document.hidden`, by adding a `.paused` class that sets `animation-play-state: paused`. The SVG is static except CSS, so a mood change re-renders only when the count crosses a threshold.

---

## 3. Floating agent on every owner page

`src/components/owner/mascot/FloatingAgent.jsx`, mounted once in `src/app/owner/layout.jsx` inside `.owner-ui`. Load it with `next/dynamic` (`ssr: false`) so it never delays first paint.

### Placement
- `position: fixed`, bottom-right: `right: max(20px, env(safe-area-inset-right))`, `bottom: max(20px, env(safe-area-inset-bottom))`.
- z-index above page content and the alert strip, **below** modals, drawers and toasts. Use the existing z-index scale, or add `--o-z-agent` between content and overlays.
- `side: "left"` setting mirrors it to bottom-left.
- **Size:** 104px desktop (setting). On screens < 768px, `min(size, 72)`.
- Must not cover important controls: the DataGrid pager and the AssistantDock input.
  - Add bottom padding to `.owner-ui` main content equal to the agent height + 24px.
  - When the AssistantDock (part 02) is open, the agent hides (fade out). It returns when the dock closes.

### Visuals
- The chosen `<Mascot>` with the current mood.
- **Badge** (top-right of the mascot) when `count > 0`:
  - background `MOOD_COLOR[mood]`, white bold number, 2px ring in the page surface colour
  - "99+" above 99
- **Speech bubble** (setting on):
  - appears to the left of the mascot (right of it when side = left) with `moodMessage(...)`
  - **Desktop:** shown on hover/focus, and **auto-shown for 6 s** whenever the count **increases** or the mood band changes upward. Never auto-shown on every page load: remember the last seen count in `sessionStorage`.
  - **Mobile:** shown on long-press only.
  - Max width 240px. Pointer-events none, except the "Dekho →" link to `/owner/alerts`.
- **New-warning nudge:** when the count increases, play one quick bounce (CSS class for 600 ms). No sound.

### Interactions
- **Click / Enter / Space:** opens the AssistantDock (part 02) with the current page context.
  - If `OWNER_AI_ENABLED` is off, open a small popover instead: the alert summary (top 5) + "AI assistant band hai" + link to Alerts.
- **Right-click / long-press menu** (small popover, keyboard accessible):
  - "Alerts dekho" → `/owner/alerts`
  - "Mascot badlo" → `/owner/settings?tab=assistant`
  - "Left side le jao" / "Right side le jao"
  - "Aaj ke liye chhupao" (hides until next day; stored per user)
- **Drag:** the user can drag it vertically along its edge (not free-floating); the position is remembered.
  - A small drag threshold (6px) so clicks still work.
  - Snap back inside the viewport on resize.
- **Hidden state:** when hidden for today, show a 28px round "Astro" dot in the same corner; click restores it.

### Accessibility
- The root is a `<button>` with `aria-label`, e.g. "AI assistant. 3 warnings need attention. Open assistant."
- The speech bubble is `aria-live="polite"`, announced only when it auto-shows.
- Focus ring visible. Esc closes the bubble and menu.

---

## 4. Settings → "Assistant" tab

Add a tab **"Assistant"** to `/owner/settings` (v2 part 04 page), the in-panel version of the approved picker:
1. **Character grid:** the 8 mascots as live cards (name + description from `MASCOTS`), selected card outlined in the accent. Click to select.
2. **Live preview stage:**
   - the selected mascot large (220px)
   - a **warnings slider** (0–20) + quick chips 0 / 2 / 6 / 14 to preview the moods (preview only; doesn't change real alerts)
   - pointer tilt and eye tracking as in the reference
3. **Options:**
   - size (Chhota 64 / Medium 84 / Bada 104)
   - eye tracking on/off
   - speech bubble on/off
   - side right/left
   - show on mobile on/off (default on)
   - **mood thresholds** (attentive / worried / alarmed numbers, validated ascending, defaults 1 / 4 / 10)
4. **"Save"** writes the settings; **"Reset to default"** restores Astro, 104, tracking on, bubble on, right.

### Storage
`OwnerSetting` key `ui.mascot.<userId>` → `{ id, size, track, bubble, side, mobile, thresholds }`.
- API `GET/PUT /api/owner/settings/mascot`: owner + super-admin, validates the id against `MASCOTS`, size ∈ {64, 84, 104}, booleans, thresholds.
- When nothing is saved, the default is the owner's choice: `{ id: "astro", size: 104, track: true, bubble: true, side: "right", mobile: true, thresholds: {1, 4, 10} }`.
- The client also caches the settings in `localStorage` (try/catch) so the agent paints instantly on load, then reconciles with the API.
- "Hidden for today" and drag position live in localStorage only.

---

## 5. Checks

1. **Unit tests:**
   - `mood.test.mjs`
   - `mascotSettings.test.mjs` (validation, defaults)
   - unique-id test: rendering two `Mascot`s gives distinct gradient ids. If a jsdom-free check is hard, test the id generator.
2. **Manual / browser** (write results in the report; screenshots if you can run a browser):
   - Every `/owner/**` page shows Astro bottom-right at 104px.
   - Mood changes when alert counts change. Simulate with the Settings preview slider, and on dev with a temporary local override flag `?agentCount=N` that only works when `NODE_ENV !== "production"`.
   - Click opens the AssistantDock; the agent hides while the dock is open.
   - Right-click menu works; hide-for-today shows the dot; drag works and is remembered.
   - Light and dark, 1440px and 390px widths.
   - With reduced motion, the character is static and readable.
   - Other role panels never show the agent.
   - Lighthouse/Performance: no long tasks from the agent, and no layout shift (CLS) added on owner pages.
3. README checks (lint, check:entity, build, tests).

Commits:
- `owner: mascot mood logic + artwork component`
- `owner: floating AI agent on owner pages`
- `owner: settings assistant tab (choose mascot)`

When all checks are green, **push to `origin/main`** (owner approved pushes for owner-panel work). Commit only these files. The owner's own uncommitted changes stay out.
