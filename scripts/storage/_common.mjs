// Shared helpers for the Cloudinary → KVM2 migration scripts.
// Run every script from the repo root with:  node --env-file=.env scripts/storage/<script>.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient, BSON } from "mongodb";
import { parseCloudinaryUrl } from "../../src/utils/fileUrl.js";

const { EJSON } = BSON;

export { parseCloudinaryUrl, EJSON };

export const args = process.argv.slice(2);
export const flag = (name) => args.includes(name);
export const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

export const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "out");
fs.mkdirSync(OUT, { recursive: true });
export const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

export function readJson(file) {
  // "inventory.json" → out/inventory.json; any existing path is used as given.
  const abs = fs.existsSync(file) ? file : path.join(OUT, file);
  return JSON.parse(fs.readFileSync(abs, "utf8"));
}
// Atomic write: a crash mid-write never leaves a half-written state file.
export function writeJson(file, data) {
  const abs = path.isAbsolute(file) ? file : path.join(OUT, file);
  fs.writeFileSync(`${abs}.tmp`, JSON.stringify(data, null, 1));
  // Windows: rename fails with EPERM/EBUSY while anything (antivirus, indexer, a
  // reader) has the target open for a moment. Retry for up to ~5 s.
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(`${abs}.tmp`, abs);
      return abs;
    } catch (e) {
      if (i >= 100 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

export function requireEnv(...names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) {
    console.error(`Missing env: ${missing.join(", ")}  (run with node --env-file=.env …)`);
    process.exit(2);
  }
}

export const CLOUD = () => process.env.CLOUDINARY_CLOUD_NAME;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const cloudUrlRe = () =>
  new RegExp(`https?://res\\.cloudinary\\.com/${esc(CLOUD())}/[^\\s"'<>)\\]]+`, "g");

export async function connect() {
  requireEnv("MONGODB_URI");
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  return { client, db: client.db() };
}

const isPlain = (v) => v && typeof v === "object" && !v._bsontype && !(v instanceof Date) && !Buffer.isBuffer(v);

/**
 * Walk every collection and every document; call onRef for each string field
 * that contains a Cloudinary URL of this cloud.
 * ref = { collection, id (EJSON), path, value, urls[], publicIdPath?, publicId? }
 * Fields whose path can't be addressed with dot notation (keys with "." or a
 * leading "$") are reported as unpatchable instead.
 */
export async function scanDb(db, onRef, { onUnpatchable = () => {}, log = () => {} } = {}) {
  const re = cloudUrlRe();
  const cols = (await db.listCollections({}, { nameOnly: false }).toArray())
    .filter((c) => c.type !== "view" && !c.name.startsWith("system."))
    .map((c) => c.name)
    .sort();
  const stats = {};
  for (const name of cols) {
    let docs = 0;
    let refs = 0;
    for await (const doc of db.collection(name).find({})) {
      docs++;
      const id = EJSON.serialize(doc._id);
      const visit = (v, p, parent, badPath) => {
        if (typeof v === "string") {
          const urls = v.match(re);
          if (!urls) return;
          refs++;
          const ref = { collection: name, id, path: p, value: v, urls: [...new Set(urls)] };
          // Sibling publicId next to a matched receipt url: { url, publicId }
          if (parent && p.endsWith(".url") && typeof parent.publicId === "string") {
            ref.publicIdPath = p.replace(/url$/, "publicId");
            ref.publicId = parent.publicId;
          }
          (badPath ? onUnpatchable : onRef)(ref);
        } else if (Array.isArray(v)) {
          v.forEach((x, i) => visit(x, `${p}.${i}`, v, badPath));
        } else if (isPlain(v)) {
          for (const [k, x] of Object.entries(v)) {
            visit(x, p ? `${p}.${k}` : k, v, badPath || k.includes(".") || k.startsWith("$"));
          }
        }
      };
      const { _id, ...rest } = doc;
      visit(rest, "", null, false);
    }
    stats[name] = { docs, refs };
    log(`  ${name}: ${docs} docs, ${refs} refs`);
  }
  return stats;
}

/** Real file type from magic bytes → extension, or null. */
export function sniffExt(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  const head = buf.toString("latin1", 0, 12);
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) return "gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "webp";
  if (head.startsWith("%PDF-")) return "pdf";
  return null;
}
const EXT_OK = { jpg: ["jpg", "jpeg"], png: ["png"], gif: ["gif"], webp: ["webp"], pdf: ["pdf"] };

/**
 * Target storage key for a Cloudinary public_id, valid for the storage
 * service's key rule: ryan-clinic/ + 1–4 folders of [A-Za-z0-9_-]{1,80} +
 * a [A-Za-z0-9_.-] file name ending in the real extension.
 * Public ids outside ryan-clinic/ go under ryan-clinic/legacy/.
 */
export function targetKey(publicId, ext) {
  let parts = publicId.split("/").map((s) => s.replace(/[^A-Za-z0-9_.-]/g, "_"));
  if (parts[0] !== "ryan-clinic") parts = ["ryan-clinic", "legacy", ...parts];
  let file = parts.pop().replace(/\.{2,}/g, "_").replace(/^\.+/, "").slice(0, 180) || "file";
  let folders = parts.slice(1).map((s) => s.replace(/\./g, "_").slice(0, 80)).filter(Boolean);
  if (folders.length === 0) folders = ["legacy"];
  if (folders.length > 4) folders = [...folders.slice(0, 3), folders.slice(3).join("_").slice(0, 80)];
  const cur = file.includes(".") ? file.slice(file.lastIndexOf(".") + 1).toLowerCase() : "";
  if (!EXT_OK[ext].includes(cur)) file = `${file}.${ext}`;
  return `ryan-clinic/${folders.join("/")}/${file}`;
}

export const withSuffix = (key, n) => key.replace(/(\.[a-z0-9]+)$/i, `_${n}$1`);

/** Storage service base (STORAGE_UPLOAD_URL = <base>/v1/files). */
export function storage() {
  requireEnv("STORAGE_UPLOAD_URL", "STORAGE_API_KEY", "STORAGE_PUBLIC_BASE_URL");
  const upload = process.env.STORAGE_UPLOAD_URL.replace(/\/+$/, "");
  return {
    upload,
    health: upload.replace(/\/v1\/files$/, "/health"),
    auth: { Authorization: `Bearer ${process.env.STORAGE_API_KEY}` },
    publicBase: process.env.STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, ""),
  };
}

export const assetId = (p) => `${p.resourceType}:${p.publicId}`;
