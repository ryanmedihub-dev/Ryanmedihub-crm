// The assistant's activity log: list (page + download) and daily token use. Owner AI records only.
import OwnerAiLog from "@/models/OwnerAiLog";
import { escapeRegex } from "@/lib/escapeRegex";
import { istDayBucket, istPeriodBounds } from "@/lib/dates";

export function logMatch({ from, to, channel, feedback, q, failed }) {
  const at = istPeriodBounds(from, to);
  return {
    ...(at && { at }),
    ...(channel && { channel }),
    ...(feedback === "none" ? { feedback: null } : feedback && { feedback }),
    ...(failed === "1" && { error: { $nin: [null, ""] } }),
    ...(q && { question: { $regex: escapeRegex(String(q).slice(0, 100)), $options: "i" } }),
  };
}

const view = (l) => ({
  id: String(l._id), at: l.at, channel: l.channel, userKey: l.userKey, question: l.question, answer: l.answer,
  tools: [...new Set((l.trace || []).map((t) => t.name))].join(", "), trace: l.trace || [], tokens: (l.tokensIn || 0) + (l.tokensOut || 0),
  tokensIn: l.tokensIn || 0, tokensOut: l.tokensOut || 0, seconds: l.ms != null ? Math.round(l.ms / 100) / 10 : null,
  feedback: l.feedback || "", error: l.error || "", files: (l.files || []).length,
});

export async function logList(filters, { page = 1, pageSize = 25 } = {}) {
  const match = logMatch(filters);
  const [rows, total, days] = await Promise.all([
    OwnerAiLog.find(match).sort({ at: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    OwnerAiLog.countDocuments(match),
    OwnerAiLog.aggregate([{ $match: match }, { $group: { _id: istDayBucket("$at"), web: { $sum: { $cond: [{ $eq: ["$channel", "web"] }, { $add: ["$tokensIn", "$tokensOut"] }, 0] } }, whatsapp: { $sum: { $cond: [{ $eq: ["$channel", "whatsapp"] }, { $add: ["$tokensIn", "$tokensOut"] }, 0] } }, questions: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  return { rows: rows.map(view), total, page, pageSize, days: days.map((d) => ({ bucket: d._id, web: d.web, whatsapp: d.whatsapp, questions: d.questions })) };
}

export async function* logRows(filters) {
  for await (const l of OwnerAiLog.find(logMatch(filters)).sort({ at: -1 }).lean().cursor()) yield view(l);
}
