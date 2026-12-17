// The assistant: OpenAI Responses API with function tools, run statelessly (store: false; reasoning
// items passed back encrypted). One engine for the panel page and WhatsApp.
import { HISTORY_TURNS, MAX_ROUNDS, OPENAI_TIMEOUT_MS, TOTAL_TIMEOUT_MS, aiModel, dailyTokenLimit, freeformEnabled } from "@/lib/owner/ai/limits";
import { buildSystemPrompt } from "@/lib/owner/ai/systemPrompt";
import { buildTools, makeDispatcher } from "@/lib/owner/ai/tools";

const OPENAI = "https://api.openai.com/v1/responses";
export const LIMIT_REACHED = "Daily AI limit reached; it resets at midnight.";

// The answer text of a response: its message items' output_text (or refusal) parts.
export function answerText(res) {
  return (res.output || []).filter((o) => o.type === "message")
    .flatMap((m) => (m.content || []).map((c) => (c.type === "output_text" ? c.text : c.type === "refusal" ? c.refusal : "")))
    .join("\n").trim();
}

/*
 * question, history: [{ role: "user" | "assistant", content }], channel: "web" | "whatsapp",
 * pageContext: parsePageContext() output or null, mode: "ask" | "explain",
 * ctx: { entity, actor }. deps (tests): fetch, usedToday() → tokens used today, saveFile(doc) → id,
 * now() → Date, apiKey, model, limit, freeform, totalMs (overall budget; WhatsApp sends files after it).
 * → { answer, files, trace, usage: { input, output }, model, rounds, limited? }
 */
export async function runAssistant({ question, history = [], channel = "web", ctx, pageContext = null, mode = "ask", deps = {} }) {
  const {
    fetch: post = globalThis.fetch, usedToday, saveFile, now = () => new Date(),
    apiKey = process.env.OPENAI_API_KEY, model = aiModel(), limit = dailyTokenLimit(), freeform = freeformEnabled(), totalMs = TOTAL_TIMEOUT_MS,
  } = deps;
  const trace = [], files = [], usage = { input: 0, output: 0 };
  const done = (answer, extra = {}) => ({ answer, files, trace, usage, model, ...extra });

  if (usedToday && (await usedToday()) >= limit) return done(LIMIT_REACHED, { limited: true, rounds: 0 });
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set on the server");

  const instructions = buildSystemPrompt({ channel, entity: ctx.entity, now: now(), pageContext, mode });
  const tools = buildTools({ freeform });
  const dispatch = makeDispatcher(ctx, { saveFile, trace, files, now, freeform });
  const input = [
    ...history.slice(-HISTORY_TURNS).filter((m) => m.content).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content) })),
    { role: "user", content: String(question) },
  ];
  const deadline = Date.now() + totalMs;

  const call = async (extra = {}) => {
    const left = deadline - Date.now();
    if (left < 2_000) throw new Error("The question took too long to answer.");
    const res = await post(OPENAI, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(Math.min(OPENAI_TIMEOUT_MS, left)),
      body: JSON.stringify({ model, instructions, input, tools, store: false, include: ["reasoning.encrypted_content"], parallel_tool_calls: true, ...extra }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${json.error?.message || "request failed"}`);
    // usage field names: input_tokens / output_tokens (older: prompt_tokens / completion_tokens).
    usage.input += json.usage?.input_tokens ?? json.usage?.prompt_tokens ?? 0;
    usage.output += json.usage?.output_tokens ?? json.usage?.completion_tokens ?? 0;
    return json;
  };

  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    const res = await call();
    const calls = (res.output || []).filter((o) => o.type === "function_call");
    if (!calls.length) return done(answerText(res) || "I couldn't find an answer to that.", { rounds: round });
    input.push(...res.output); // every item, reasoning included, before the outputs
    const outputs = await Promise.all(calls.map((c) => dispatch(c.name, c.arguments)));
    calls.forEach((c, i) => input.push({ type: "function_call_output", call_id: c.call_id, output: outputs[i] }));
  }
  // Out of rounds: one last answer from what is known, no more tools.
  input.push({ role: "user", content: "Answer now with what you have found. Say briefly that the question was too broad to finish, and suggest a narrower one." });
  const last = await call({ tool_choice: "none" });
  return done(answerText(last) || "That question was too broad to answer. Please ask about a shorter period or one thing at a time.", { rounds: MAX_ROUNDS + 1, tooBroad: true });
}
