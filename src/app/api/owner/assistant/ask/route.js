import { ask } from "@/lib/owner/ai/ask";
import { assistantOn } from "@/lib/owner/ai/gate";
import { ownerRoute } from "@/lib/owner/route";

export const maxDuration = 120;

// POST { question, conversationId? } → { answer, files, trace, logId, conversationId }
export const POST = ownerRoute(async ({ req, ctx }) => {
  assistantOn();
  const body = await req.json().catch(() => ({}));
  return ask({ question: body.question, conversationId: body.conversationId || null, channel: "web", userKey: ctx.actor.email, ctx });
}, { cacheTtl: 0 });
