import { aiEnabled } from "@/lib/owner/ai/limits";
import { OwnerParamError } from "@/lib/owner/params";

// Every assistant route starts here: OWNER_AI_ENABLED=true or a 503.
export function assistantOn() {
  if (!aiEnabled()) throw new OwnerParamError("Assistant is turned off", 503);
}
