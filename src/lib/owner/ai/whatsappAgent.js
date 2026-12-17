// The owner assistant on WhatsApp (part 11). routeMessages sorts a webhook payload; handleOwnerMessage
// answers one owner message. Every outside call comes in `deps`, so whatsappAgent.test.mjs needs no
// network or database; whatsappDeps() wires the real ones.

export const last10 = (phone) => String(phone || "").replace(/\D/g, "").slice(-10);
export const ownerNumbers = () => new Set((process.env.OWNER_WHATSAPP_NUMBERS || "").split(",").map(last10).filter((n) => n.length === 10));

export const TEXT = {
  limited: "Thoda ruk jaiye, bahut saare sawaal ek saath aa gaye. 10 minute mein dobara poochiye.",
  voiceOff: "Voice notes abhi band hain, please type karke poochiye.",
  voiceFailed: "Voice note samajh nahi aaya. Please type karke poochiye.",
  unsupported: "Abhi main sirf text aur voice note samajhta hoon.",
  failed: "Maaf kijiye, abhi jawab nahi nikal paya. Dobara try kariye ya panel mein dekhiye.",
  off: "Assistant abhi band hai.",
  reset: "Naya conversation shuru. Poochiye!",
  tooBig: (name) => `"${name}" file bahut badi hai, panel ke Downloads se nikaliye.`,
  books: (b) => `Books: *${BOOKS_LABEL[b]}*. Ab saare jawab inhi books se aayenge.`,
};
const BOOKS_LABEL = { ALL: "Combined (Ryan + La Dolce)", RYAN: "Ryan Medihub", LADOLCE: "La Dolce" };
const BOOKS_WORD = { ryan: "RYAN", ladolce: "LADOLCE", "la dolce": "LADOLCE", all: "ALL", combined: "ALL" };

export const HELP = [
  "*Ryan Clinic assistant* 🤖",
  "Kuch bhi poochiye, English, Hindi ya Hinglish mein. Jaise:",
  "1. Aaj ki total sales kitni hai?",
  "2. Last 7 days sales agent-wise",
  "3. Is mahine ka sabse zyada kamai wala din",
  "4. Kaun se patients ka paisa pending hai? Top 10",
  "5. Salary pending for this month",
  "6. Meta vs Google this month",
  "",
  "Commands:",
  "• *naya* / *reset*: naya conversation",
  "• *books ryan* / *books ladolce* / *books all*: kaunsi books",
  "• *help* / *madad*: yeh message",
  "Badi list ho to Excel file bhi aayegi. Voice note bhi bhej sakte hain.",
].join("\n");

// Owner text → { cmd: "help" | "new" | "books", books? } or null (a question).
export function parseCommand(text) {
  const t = String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (["help", "madad", "menu", "/help", "?"].includes(t)) return { cmd: "help" };
  if (["new", "reset", "naya", "/new"].includes(t)) return { cmd: "new" };
  const b = t.match(/^books?(?: (.+))?$/);
  if (b) return { cmd: "books", books: b[1] ? BOOKS_WORD[b[1]] || null : undefined };
  return null;
}

// Every message of the payload (all entries / changes), sorted. Status events and unknown senders are dropped.
// → [{ kind: "approval" | "owner", message }]
export function routeMessages(payload, owners = ownerNumbers()) {
  const out = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const message of change?.value?.messages || []) {
        if (message?.type === "interactive" && message.interactive?.type === "button_reply") out.push({ kind: "approval", message });
        else if (owners.has(last10(message?.from))) out.push({ kind: "owner", message });
      }
    }
  }
  return out;
}

// Text in pieces of at most `max` characters, cut at paragraph or line ends (a longer line on its own is cut at spaces).
export function chunkText(text, max = 3800) {
  const lines = String(text || "").split("\n");
  const pieces = [];
  for (const line of lines) {
    if (line.length <= max) { pieces.push(line); continue; }
    let rest = line;
    while (rest.length > max) {
      const at = rest.lastIndexOf(" ", max) > 0 ? rest.lastIndexOf(" ", max) : max;
      pieces.push(rest.slice(0, at));
      rest = rest.slice(at).trimStart();
    }
    pieces.push(rest);
  }
  const chunks = [];
  let cur = "";
  for (const p of pieces) {
    const next = cur ? `${cur}\n${p}` : p;
    if (next.length > max) {
      chunks.push(cur);
      cur = p;
    } else cur = next;
  }
  if (cur.trim()) chunks.push(cur);
  return chunks.map((c) => c.replace(/^\n+|\n+$/g, "")).filter(Boolean);
}

/*
 * One owner message. deps:
 *   enabled(), voiceOn(), inbound.create(doc) (throws { code: 11000 } on a repeat), inbound.update(id, set),
 *   rateLimit(key, opts) → { ok }, markReadTyping(id), sendText(to, text), sendFile(to, file) (file from the answer),
 *   transcribe(message) → text | null, ask({ question, userKey, phone }) → { answer, files, error? },
 *   setBooks(userKey, books), booksOf(userKey), resetChat(userKey), logError(doc).
 * → "skipped" | "done" | "failed"
 */
export async function handleOwnerMessage(message, deps) {
  const phone = message.from;
  const key = last10(phone);
  const userKey = `wa:${key}`;
  try {
    await deps.inbound.create({ waMessageId: message.id, from: key, type: message.type });
  } catch (e) {
    if (e?.code === 11000) return "skipped"; // Meta sent it again
    throw e;
  }
  const finish = (status, error) => deps.inbound.update(message.id, { status, ...(error && { error }) }).then(() => status, () => status);
  try {
    await deps.markReadTyping(message.id).catch(() => {});
    if (!deps.enabled()) {
      await deps.sendText(phone, TEXT.off);
      return finish("done");
    }
    if (!(await deps.rateLimit(`owner-wa:${key}`, { limit: 20, windowSec: 600 })).ok) {
      await deps.sendText(phone, TEXT.limited);
      return finish("done");
    }

    let question;
    if (message.type === "text") {
      question = String(message.text?.body || "").trim();
      const c = parseCommand(question);
      if (c?.cmd === "help") { await deps.sendText(phone, HELP); return finish("done"); }
      if (c?.cmd === "new") { await deps.resetChat(userKey); await deps.sendText(phone, TEXT.reset); return finish("done"); }
      if (c?.cmd === "books") {
        if (c.books) await deps.setBooks(userKey, c.books);
        const now = c.books || (await deps.booksOf(userKey));
        await deps.sendText(phone, c.books === null ? `Samjha nahi. Likhiye: books ryan / books ladolce / books all.\n${TEXT.books(now)}` : TEXT.books(now));
        return finish("done");
      }
    } else if (message.type === "audio") {
      if (!deps.voiceOn()) { await deps.sendText(phone, TEXT.voiceOff); return finish("done"); }
      question = await deps.transcribe(message);
      if (!question) { await deps.sendText(phone, TEXT.voiceFailed); return finish("done"); }
      await deps.sendText(phone, `🎙️ "${question}"`);
    } else {
      await deps.sendText(phone, TEXT.unsupported);
      return finish("done");
    }
    if (!question) return finish("done");

    const r = await deps.ask({ question, userKey, phone });
    if (r.error) {
      await deps.sendText(phone, TEXT.failed);
      return finish("failed", "assistant failed (see OwnerAiLog)");
    }
    for (const chunk of chunkText(r.answer)) await deps.sendText(phone, chunk);
    for (const file of r.files || []) {
      if (file.rows > 50_000) await deps.sendText(phone, TEXT.tooBig(file.fileName));
      else await deps.sendFile(phone, file);
    }
    return finish("done");
  } catch (e) {
    console.error("[owner-wa]", e);
    await deps.logError?.({ userKey, question: message.text?.body || `(${message.type})`, error: e.message }).catch(() => {});
    await deps.sendText(phone, TEXT.failed).catch(() => {});
    return finish("failed", String(e.message || e).slice(0, 300));
  }
}
