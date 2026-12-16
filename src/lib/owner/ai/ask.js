// A question from a channel: conversation history in, answer + log + conversation out.
import mongoose from "mongoose";
import OwnerAiConversation from "@/models/OwnerAiConversation";
import OwnerAiFile from "@/models/OwnerAiFile";
import OwnerAiLog from "@/models/OwnerAiLog";
import { runAssistant } from "@/lib/owner/ai/engine";
import { KEEP_MESSAGES } from "@/lib/owner/ai/limits";
import { OwnerParamError } from "@/lib/owner/params";

// Tokens used today (IST) by every channel.
export async function tokensToday() {
  const start = new Date(`${new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00+05:30`);
  const [r] = await OwnerAiLog.aggregate([{ $match: { at: { $gte: start } } }, { $group: { _id: null, n: { $sum: { $add: ["$tokensIn", "$tokensOut"] } } } }]);
  return r?.n || 0;
}

/*
 * channel web: conversationId picks the chat (none = new). channel whatsapp: one rolling chat per
 * userKey (the phone). → { answer, files, trace, logId, conversationId, error? }
 */
export async function ask({ question, channel, userKey, ctx, conversationId }) {
  const q = String(question || "").trim().slice(0, 2000);
  if (!q) throw new OwnerParamError("Type a question");
  let convo = null;
  if (conversationId) {
    if (!mongoose.isValidObjectId(conversationId)) throw new OwnerParamError("Chat not found", 404);
    convo = await OwnerAiConversation.findOne({ _id: conversationId, userKey, channel, deleted: false });
    if (!convo) throw new OwnerParamError("Chat not found", 404);
  } else if (channel === "whatsapp") {
    convo = await OwnerAiConversation.findOne({ userKey, channel, deleted: false }).sort({ updatedAt: -1 });
  }
  if (!convo) convo = new OwnerAiConversation({ channel, userKey, title: q.slice(0, 60), messages: [], books: ctx.entity });

  const started = Date.now();
  let result, error = null;
  try {
    result = await runAssistant({
      question: q, history: convo.messages.map((m) => ({ role: m.role, content: m.content })), channel, ctx,
      deps: { usedToday: tokensToday, saveFile: async (doc) => (await OwnerAiFile.create({ ...doc, userKey }))._id },
    });
  } catch (e) {
    console.error("[owner-ai] ask", e);
    error = e.message;
    result = { answer: "Sorry, I couldn't answer that just now. Please try again in a minute.", files: [], trace: [], usage: { input: 0, output: 0 } };
  }
  const log = await OwnerAiLog.create({
    channel, userKey, conversationId: convo._id, question: q, answer: result.answer, trace: result.trace, model: result.model,
    tokensIn: result.usage.input, tokensOut: result.usage.output, ms: Date.now() - started, rounds: result.rounds, files: result.files, books: ctx.entity, error,
  });
  convo.messages.push({ role: "user", content: q }, { role: "assistant", content: result.answer, logId: log._id, files: result.files });
  if (convo.messages.length > KEEP_MESSAGES) convo.messages = convo.messages.slice(-KEEP_MESSAGES);
  await convo.save();
  return { answer: result.answer, files: result.files, trace: result.trace, logId: String(log._id), conversationId: String(convo._id), error: error ? "failed" : undefined, limited: result.limited };
}
