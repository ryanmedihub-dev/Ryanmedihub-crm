import OwnerSetting from "@/models/OwnerSetting";
import { OwnerParamError } from "@/lib/owner/params";
import { ownerRoute } from "@/lib/owner/route";
import { MascotSettingsError, cleanMascotSettings, mascotSettingsFrom } from "@/lib/owner/mascot/settings";

export const preferredRegion = "bom1"; // Mumbai, next to the database (Fixes 02, 5.2)

// The floating agent's settings for the signed-in person: OwnerSetting "ui.mascot.<userId>".
// GET: the saved settings, or the owner's defaults (Astro, 104, …). PUT: the full settings, validated.
const keyOf = (actor) => `ui.mascot.${actor.id || String(actor.email || "").toLowerCase()}`;

export const GET = ownerRoute(async ({ ctx }) => mascotSettingsFrom((await OwnerSetting.findOne({ key: keyOf(ctx.actor) }).lean())?.value), { cacheTtl: 0 });

export const PUT = ownerRoute(async ({ req, ctx }) => {
  let value;
  try {
    value = cleanMascotSettings(await req.json().catch(() => null));
  } catch (err) {
    if (err instanceof MascotSettingsError) throw new OwnerParamError(err.message);
    throw err;
  }
  await OwnerSetting.updateOne({ key: keyOf(ctx.actor) }, { $set: { value, updatedBy: { name: ctx.actor.name, email: ctx.actor.email } } }, { upsert: true });
  return value;
}, { cacheTtl: 0 });
