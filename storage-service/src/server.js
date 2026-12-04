import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import express from "express";
import multer from "multer";
import { isValidFolder, isValidKey, buildKey, keyExt, resolveKey } from "./keys.js";
import { TYPES, sniff, extMatches, processImage } from "./images.js";

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const digest = (s) => crypto.createHash("sha256").update(String(s)).digest();

async function statFile(abs) {
  try {
    const buf = await fs.readFile(abs);
    return { size: buf.length, sha256: sha256(buf) };
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "EISDIR") return null;
    throw e;
  }
}

async function writeAtomic(root, abs, buf) {
  const tmpDir = path.join(root, ".tmp");
  await fs.mkdir(tmpDir, { recursive: true, mode: 0o755 });
  await fs.mkdir(path.dirname(abs), { recursive: true, mode: 0o755 });
  const tmp = path.join(tmpDir, crypto.randomUUID());
  const fh = await fs.open(tmp, "w", 0o644);
  try {
    await fh.writeFile(buf);
    await fh.sync();
  } finally {
    await fh.close();
  }
  try {
    await fs.rename(tmp, abs);
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}

export function createApp({ root, apiKey, publicBaseUrl, maxBytes = 12 * 1024 * 1024 }) {
  if (!root || !apiKey || apiKey.length < 32 || !publicBaseUrl) {
    throw new Error("STORAGE_ROOT, STORAGE_API_KEY (>=32 chars) and PUBLIC_BASE_URL are required");
  }
  const base = publicBaseUrl.replace(/\/+$/, "");
  const keyDigest = digest(apiKey);
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");

  // Request log: method, path, status, ms, key. No secrets, no bodies.
  app.use((req, res, next) => {
    const t0 = Date.now();
    res.on("finish", () => {
      const p = req.path.startsWith("/v1/files/") ? "/v1/files/:key" : req.path;
      console.log(JSON.stringify({ m: req.method, p, s: res.statusCode, ms: Date.now() - t0, key: res.locals.key }));
    });
    next();
  });

  const fail = (res, status, error) => res.status(status).json({ error });

  app.get("/health", async (_req, res) => {
    try {
      const s = await fs.statfs(root);
      res.json({ ok: true, freeBytes: s.bavail * s.bsize });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  const auth = (req, res, next) => {
    const h = req.get("authorization") || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    if (!token || !crypto.timingSafeEqual(digest(token), keyDigest)) return fail(res, 401, "Unauthorized");
    next();
  };

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1, fields: 5 } });
  const single = (req, res, next) =>
    upload.single("file")(req, res, (err) => {
      if (!err) return next();
      if (err.code === "LIMIT_FILE_SIZE") return fail(res, 413, "File too large");
      return fail(res, 400, "Invalid upload");
    });

  app.post("/v1/files", auth, single, async (req, res, next) => {
    try {
      const file = req.file;
      if (!file) return fail(res, 400, "No file provided");
      const migrationKey = req.body?.key;
      const type = sniff(file.buffer);
      const mimeOk = !!type && TYPES[type].mimes.includes(file.mimetype);

      if (migrationKey !== undefined) {
        // Migration mode: verbatim key, bytes copied as-is, idempotent.
        if (!isValidKey(migrationKey)) return fail(res, 400, "Invalid key");
        if (!extMatches(type, keyExt(migrationKey))) return fail(res, 415, "File type not allowed");
        const abs = resolveKey(root, migrationKey);
        if (!abs) return fail(res, 400, "Invalid key");
        res.locals.key = migrationKey;
        const body = { key: migrationKey, url: `${base}/${migrationKey}`, size: file.size, contentType: TYPES[type].contentType };
        const existing = await statFile(abs);
        if (existing) {
          if (existing.size === file.size && existing.sha256 === sha256(file.buffer)) return res.status(200).json({ ...body, existed: true });
          return fail(res, 409, "A different file already exists at this key");
        }
        await writeAtomic(root, abs, file.buffer);
        return res.status(201).json(body);
      }

      const folder = req.body?.folder;
      if (!isValidFolder(folder)) return fail(res, 400, "Invalid folder");
      const ext = path.extname(file.originalname || "").slice(1).toLowerCase();
      if (!mimeOk || !extMatches(type, ext)) return fail(res, 415, "File type not allowed");

      let out;
      try {
        out = await processImage(file.buffer, type);
      } catch {
        return fail(res, 415, "Invalid image");
      }
      const key = buildKey(folder, file.originalname, ext);
      const abs = resolveKey(root, key);
      if (!abs) return fail(res, 400, "Invalid folder");
      res.locals.key = key;
      await writeAtomic(root, abs, out);
      res.status(201).json({ key, url: `${base}/${key}`, size: out.length, contentType: TYPES[type].contentType });
    } catch (e) {
      next(e);
    }
  });

  app.delete("/v1/files", auth, express.json({ limit: "4kb" }), async (req, res, next) => {
    try {
      const key = req.body?.key;
      const abs = typeof key === "string" && key.startsWith("ryan-clinic/") && !key.includes("..") ? resolveKey(root, key) : null;
      if (!abs) return fail(res, 400, "Invalid key");
      res.locals.key = key;
      const st = await fs.lstat(abs).catch(() => null);
      if (!st) return res.json({ deleted: false, notFound: true });
      if (!st.isFile()) return fail(res, 400, "Not a file");
      await fs.unlink(abs);
      res.json({ deleted: true });
    } catch (e) {
      next(e);
    }
  });

  app.head(/^\/v1\/files\/(.+)$/, auth, async (req, res, next) => {
    try {
      const key = req.params[0];
      const abs = key.startsWith("ryan-clinic/") && !key.includes("..") ? resolveKey(root, key) : null;
      if (!abs) return res.status(400).end();
      res.locals.key = key;
      const st = await statFile(abs);
      if (!st) return res.status(404).end();
      res.set({ "content-length": String(st.size), "x-sha256": st.sha256 }).status(200).end();
    } catch (e) {
      next(e);
    }
  });

  app.use((_req, res) => fail(res, 404, "Not found"));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(JSON.stringify({ error: err.code || err.name || "Error" }));
    if (!res.headersSent) fail(res, err.status && err.status < 500 ? err.status : 500, err.status && err.status < 500 ? "Bad request" : "Internal error");
  });
  return app;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const port = Number(process.env.PORT || 4100);
  const app = createApp({
    root: process.env.STORAGE_ROOT,
    apiKey: process.env.STORAGE_API_KEY,
    publicBaseUrl: process.env.PUBLIC_BASE_URL,
    maxBytes: Number(process.env.MAX_BYTES || 12 * 1024 * 1024),
  });
  app.listen(port, "127.0.0.1", () => console.log(JSON.stringify({ listening: `127.0.0.1:${port}` })));
}
