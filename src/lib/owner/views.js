// Saved table views, per person: OwnerSetting "views:<email>" = { <table id>: [{ name, query, hidden, sort }] }.
import OwnerSetting from "@/models/OwnerSetting";
import { OwnerParamError } from "@/lib/owner/params";

const keyOf = (actor) => `views:${String(actor.email || "").toLowerCase()}`;
const tableId = (t) => { if (!/^[a-z0-9-]{1,40}$/.test(String(t || ""))) throw new OwnerParamError("Unknown table"); return String(t); };
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanViews(views) {
  if (!Array.isArray(views) || views.length > 20) throw new OwnerParamError("At most 20 views per table");
  const seen = new Set();
  return views.map((v) => {
    const name = text(v?.name, 40);
    if (!name) throw new OwnerParamError("Give the view a name");
    if (seen.has(name.toLowerCase())) throw new OwnerParamError(`There is already a view called "${name}"`);
    seen.add(name.toLowerCase());
    const hidden = Array.isArray(v.hidden) ? v.hidden.slice(0, 60).map((h) => text(h, 40)).filter(Boolean) : [];
    return { name, query: new URLSearchParams(text(v.query, 1000)).toString(), hidden, sort: { key: text(v.sort?.key, 40), dir: v.sort?.dir === "asc" ? "asc" : "desc" } };
  });
}

export const listViews = async (table, actor) => ((await OwnerSetting.findOne({ key: keyOf(actor) }).lean())?.value || {})[tableId(table)] || [];
export async function saveViews(body, actor) {
  const table = tableId(body?.table), views = cleanViews(body?.views);
  await OwnerSetting.updateOne({ key: keyOf(actor) }, { $set: { [`value.${table}`]: views, updatedBy: actor } }, { upsert: true });
  return views;
}
