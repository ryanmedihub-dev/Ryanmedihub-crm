// Node module hooks for running server code outside Next: resolves "@/…" to src/, and stubs
// the Next / NextAuth runtime modules (only the entity/guard logic is exercised by scripts).
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = path.join(ROOT, "src");
const stub = (code) => ({ url: "data:text/javascript," + encodeURIComponent(code), shortCircuit: true });

const STUBS = {
  "next/headers": "export const cookies = async () => ({ get: () => globalThis.__entityCookie }); export const headers = async () => new Headers();",
  "next-auth": "export default () => () => {}; export const getServerSession = async () => globalThis.__session ?? null;",
  "next-auth/next": "export const getServerSession = async () => globalThis.__session ?? null;",
  "next-auth/providers/credentials": "export default (o) => o;",
};

export async function resolve(spec, ctx, next) {
  if (STUBS[spec]) return stub(STUBS[spec]);
  if (spec.startsWith("@/")) {
    // "@/" resolves inside the src/ tree of the importing file, so a second checkout (e.g. a
    // git worktree of an older commit) can be loaded side by side; scripts fall back to ours.
    const parent = ctx.parentURL?.startsWith("file:") ? fileURLToPath(ctx.parentURL) : "";
    const i = parent.lastIndexOf(`${path.sep}src${path.sep}`);
    const srcRoot = i >= 0 ? parent.slice(0, i + 4) : SRC;
    const base = path.join(srcRoot, spec.slice(2));
    for (const c of [base, base + ".js", path.join(base, "index.js")]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return next(pathToFileURL(c).href, ctx);
    }
  }
  try {
    return await next(spec, ctx);
  } catch (e) {
    // Extensionless relative / package-subpath imports that the bundler would resolve.
    if (!spec.endsWith(".js")) return next(spec + ".js", ctx);
    throw e;
  }
}
