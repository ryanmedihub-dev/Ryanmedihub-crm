import { ask } from "@/lib/owner/ai/ask";
import { assistantOn } from "@/lib/owner/ai/gate";
import { parsePageContext } from "@/lib/owner/ai/pageContext";
import { OwnerParamError } from "@/lib/owner/params";
import { ownerRoute } from "@/lib/owner/route";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

export const maxDuration = 120;

const FIELDS = ["question", "conversationId", "pageContext", "mode"];

// POST { question, conversationId?, pageContext?, mode?: "ask" | "explain" } → { answer, files, trace, logId, conversationId }
export const POST = ownerRoute(async ({ req, ctx }) => {
  assistantOn();
  const body = await req.json().catch(() => ({}));
  const unknown = Object.keys(body || {}).find((k) => !FIELDS.includes(k));
  if (unknown) throw new OwnerParamError(`Unknown field ${unknown}`);
  const mode = body.mode ?? "ask";
  if (!["ask", "explain"].includes(mode)) throw new OwnerParamError("mode must be ask or explain");
  const pageContext = parsePageContext(body.pageContext);
  return ask({ question: body.question, conversationId: body.conversationId || null, channel: "web", userKey: ctx.actor.email, ctx, pageContext, mode });
}, { cacheTtl: 0 });
