import crypto from "node:crypto";
import path from "node:path";

const FOLDER_RE = /^ryan-clinic(\/[A-Za-z0-9_-]{1,80}){1,4}$/;
// Migration keys: same folder rules + a file name that ends in a known extension.
const KEY_RE = /^ryan-clinic(\/[A-Za-z0-9_-]{1,80}){1,4}\/[A-Za-z0-9_.-]{1,200}\.(jpg|jpeg|png|webp|gif|pdf)$/;

export const isValidFolder = (folder) => typeof folder === "string" && FOLDER_RE.test(folder);

export const isValidKey = (key) =>
  typeof key === "string" && !key.includes("..") && KEY_RE.test(key);

export function slug(originalName = "") {
  const dot = originalName.lastIndexOf(".");
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  return base.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "file";
}

export const randomSuffix = () => crypto.randomBytes(16).toString("base64url");

export const buildKey = (folder, originalName, ext) =>
  `${folder}/${slug(originalName)}_${randomSuffix()}.${ext}`;

export const keyExt = (key) => key.slice(key.lastIndexOf(".") + 1).toLowerCase();

// Absolute path for a key, or null if it would escape root. Callers validate the
// key shape first; this is the last line of defence.
export function resolveKey(root, key) {
  if (typeof key !== "string" || key.startsWith("/") || key.includes("\\") || key.includes("\0")) return null;
  const rootAbs = path.resolve(root);
  const abs = path.resolve(rootAbs, key);
  return abs.startsWith(rootAbs + path.sep) ? abs : null;
}
