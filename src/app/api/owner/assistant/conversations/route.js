import mongoose from "mongoose";
import { assistantOn } from "@/lib/owner/ai/gate";
import { OwnerParamError } from "@/lib/owner/params";
import { ownerRoute } from "@/lib/owner/route";
import OwnerAiConversation from "@/models/OwnerAiConversation";
import OwnerAiLog from "@/models/OwnerAiLog";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// The signed-in user's web chats. Only owner AI records change here.
const mine = (ctx) => ({ userKey: ctx.actor.email, channel: "web", deleted: false });
const one = (ctx, id) => {
  if (!mongoose.isValidObjectId(id)) throw new OwnerParamError("Chat not found", 404);
  return { _id: id, ...mine(ctx) };
};

// GET → last 30 chats; GET ?id= → one chat with its messages.
export const GET = ownerRoute(async ({ query, ctx }) => {
  assistantOn();
  if (query.id) {
    const c = await OwnerAiConversation.findOne(one(ctx, query.id)).lean();
    if (!c) throw new OwnerParamError("Chat not found", 404);
    const logs = new Map((await OwnerAiLog.find({ _id: { $in: c.messages.map((m) => m.logId).filter(Boolean) } }).select("trace feedback").lean()).map((l) => [String(l._id), l]));
    return {
      id: String(c._id), title: c.title,
      messages: c.messages.map((m) => {
        const log = m.logId && logs.get(String(m.logId));
        return { role: m.role, content: m.content, at: m.at, files: m.files || [], logId: m.logId ? String(m.logId) : null, trace: log?.trace || [], feedback: log?.feedback || null };
      }),
    };
  }
  const list = await OwnerAiConversation.find(mine(ctx)).sort({ updatedAt: -1 }).limit(30).select("title updatedAt").lean();
  return list.map((c) => ({ id: String(c._id), title: c.title, updatedAt: c.updatedAt }));
}, { cacheTtl: 0 });

// PATCH { id, title } → rename.
export const PATCH = ownerRoute(async ({ req, ctx }) => {
  assistantOn();
  const { id, title } = await req.json().catch(() => ({}));
  const t = String(title || "").trim().slice(0, 60);
  if (!t) throw new OwnerParamError("Type a name");
  const c = await OwnerAiConversation.findOneAndUpdate(one(ctx, id), { $set: { title: t } }, { returnDocument: "after", timestamps: false });
  if (!c) throw new OwnerParamError("Chat not found", 404);
  return { id: String(c._id), title: c.title };
}, { cacheTtl: 0 });

// DELETE ?id= → hidden (kept for the activity log).
export const DELETE = ownerRoute(async ({ query, ctx }) => {
  assistantOn();
  const c = await OwnerAiConversation.findOneAndUpdate(one(ctx, query.id), { $set: { deleted: true } });
  if (!c) throw new OwnerParamError("Chat not found", 404);
  return { id: query.id };
}, { cacheTtl: 0 });
