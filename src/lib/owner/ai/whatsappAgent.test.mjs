import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.OWNER_WHATSAPP_NUMBERS = "+91 98100 00001, 919810000002";
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { TEXT, chunkText, handleOwnerMessage, parseCommand, routeMessages } = await import("./whatsappAgent.js");

const OWNER = "919810000001";
const text = (id, body, from = OWNER) => ({ id, from, type: "text", text: { body } });
const payload = (...messages) => ({ entry: [{ changes: [{ value: { messages, statuses: [{ id: "s1", status: "read" }] } }] }] });

// Fake deps: records what was sent; inbound ids are unique like the index.
function fakeDeps(over = {}) {
  const seen = new Set(), sent = [], calls = [];
  const deps = {
    sent, calls,
    enabled: () => true, voiceOn: () => false,
    inbound: {
      create: async (d) => { if (seen.has(d.waMessageId)) throw Object.assign(new Error("dup"), { code: 11000 }); seen.add(d.waMessageId); },
      update: async (id, set) => calls.push(["update", id, set.status]),
    },
    rateLimit: async () => ({ ok: true }),
    markReadTyping: async (id) => calls.push(["read", id]),
    sendText: async (to, t) => sent.push(["text", t]),
    sendFile: async (to, f) => sent.push(["file", f.fileName]),
    transcribe: async () => "aaj ki sales",
    ask: async ({ question }) => ({ answer: `Answer to ${question}`, files: [] }),
    setBooks: async (k, b) => calls.push(["books", k, b]), booksOf: async () => "ALL", resetChat: async (k) => calls.push(["reset", k]),
    logError: async () => {},
    ...over,
  };
  return deps;
}

test("payload with 2 messages: both routed, statuses ignored", () => {
  const r = routeMessages(payload(text("m1", "hi"), text("m2", "aaj ki sales", "+91 98100 00002")));
  assert.deepEqual(r.map((x) => [x.kind, x.message.id]), [["owner", "m1"], ["owner", "m2"]]);
});

test("unknown number ignored; approval button still goes to the approval handler", () => {
  const button = { id: "b1", from: "910000000000", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "EXPAPPR:x:APPROVE" } } };
  const r = routeMessages(payload(text("u1", "sales?", "919999999999"), button));
  assert.deepEqual(r.map((x) => x.kind), ["approval"]);
});

test("duplicate message id skipped", async () => {
  const deps = fakeDeps();
  assert.equal(await handleOwnerMessage(text("m1", "aaj ki sales"), deps), "done");
  assert.equal(await handleOwnerMessage(text("m1", "aaj ki sales"), deps), "skipped");
  assert.deepEqual(deps.sent, [["text", "Answer to aaj ki sales"]]);
});

test("commands", async () => {
  assert.deepEqual(parseCommand(" Books LaDolce "), { cmd: "books", books: "LADOLCE" });
  assert.deepEqual(parseCommand("naya"), { cmd: "new" });
  assert.deepEqual(parseCommand("MADAD"), { cmd: "help" });
  assert.deepEqual(parseCommand("books"), { cmd: "books", books: undefined });
  assert.equal(parseCommand("books kuch bhi").books, null);
  assert.equal(parseCommand("aaj ki sales"), null);
  const deps = fakeDeps();
  await handleOwnerMessage(text("c1", "books ladolce"), deps);
  await handleOwnerMessage(text("c2", "naya"), deps);
  assert.deepEqual(deps.calls.filter((c) => c[0] === "books" || c[0] === "reset"), [["books", "wa:9810000001", "LADOLCE"], ["reset", "wa:9810000001"]]);
  assert.equal(deps.sent[0][1], TEXT.books("LADOLCE"));
});

test("chunks keep order and never cut a line", () => {
  const lines = Array.from({ length: 300 }, (_, i) => `Line ${i} ${"x".repeat(i % 40)}`);
  const chunks = chunkText(lines.join("\n"), 500);
  assert.ok(chunks.length > 5 && chunks.every((c) => c.length <= 500));
  assert.deepEqual(chunks.join("\n").split("\n"), lines);
  const long = chunkText("word ".repeat(2000), 3800);
  assert.ok(long.every((c) => c.length <= 3800));
});

test("voice off, unsupported type, rate limit, failure", async () => {
  const deps = fakeDeps();
  await handleOwnerMessage({ id: "v1", from: OWNER, type: "audio", audio: { id: "a" } }, deps);
  await handleOwnerMessage({ id: "i1", from: OWNER, type: "image" }, deps);
  assert.deepEqual(deps.sent.map((s) => s[1]), [TEXT.voiceOff, TEXT.unsupported]);
  const voice = fakeDeps({ voiceOn: () => true });
  await handleOwnerMessage({ id: "v2", from: OWNER, type: "audio", audio: { id: "a" } }, voice);
  assert.deepEqual(voice.sent.map((s) => s[1]), ['🎙️ "aaj ki sales"', "Answer to aaj ki sales"]);
  const limited = fakeDeps({ rateLimit: async () => ({ ok: false }) });
  await handleOwnerMessage(text("r1", "q"), limited);
  assert.deepEqual(limited.sent.map((s) => s[1]), [TEXT.limited]);
  const broken = fakeDeps({ ask: async () => { throw new Error("secret stack"); } });
  assert.equal(await handleOwnerMessage(text("e1", "q"), broken), "failed");
  assert.deepEqual(broken.sent.map((s) => s[1]), [TEXT.failed]);
});

test("files: sent after the text; very big ones get a note", async () => {
  const deps = fakeDeps({ ask: async () => ({ answer: "Here", files: [{ fileId: "f1", fileName: "a.xlsx", rows: 10 }, { fileId: "f2", fileName: "b.xlsx", rows: 60_000 }] }) });
  await handleOwnerMessage(text("f", "excel bhejo"), deps);
  assert.deepEqual(deps.sent, [["text", "Here"], ["file", "a.xlsx"], ["text", TEXT.tooBig("b.xlsx")]]);
});

test("document send = upload, then send", async () => {
  process.env.WA_PHONE_ID = "PID";
  process.env.WA_ACCESS_TOKEN = "TOKEN";
  const { sendDocument } = await import("../../whatsapp.js");
  const hits = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    hits.push([String(url), init.body instanceof FormData ? "form" : JSON.parse(init.body)]);
    return { ok: true, json: async () => (String(url).endsWith("/media") ? { id: "MEDIA1" } : { messages: [{ id: "w1" }] }) };
  };
  try {
    const r = await sendDocument("919810000001", { buffer: Buffer.from("x"), fileName: "a.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", caption: "10 rows" });
    assert.ok(r);
  } finally {
    globalThis.fetch = real;
  }
  assert.match(hits[0][0], /\/PID\/media$/);
  assert.equal(hits[0][1], "form");
  assert.match(hits[1][0], /\/PID\/messages$/);
  assert.deepEqual(hits[1][1].document, { id: "MEDIA1", filename: "a.xlsx", caption: "10 rows" });
});
