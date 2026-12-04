# Phase 1 — Storage service for the KVM2

Read `00_README.md` first. Build it in a new folder `storage-service/` at the repo root with its **own** `package.json` (it is deployed separately; the Next.js app must not import from it and the Next build must ignore it — check `jsconfig.json` / eslint ignores).

## Service (`storage-service/`)

Node 20+, Express, `multer` (memory storage, limit 12 MB), `sharp`. Files:

```
storage-service/
  package.json            # "type": "module", start script
  src/server.js           # routes
  src/keys.js             # key building + path safety
  src/images.js           # sharp processing
  .env.example            # PORT, STORAGE_ROOT, STORAGE_API_KEY, PUBLIC_BASE_URL, MAX_BYTES
  ecosystem.config.cjs    # pm2
  nginx/files.conf        # Nginx site
  DEPLOY.md               # step-by-step for the server
  test/*.test.mjs         # node --test
```

### Endpoints (all behind the secret, listen on 127.0.0.1 only — Nginx in front)

**`POST /v1/files`** — multipart: `file`, `folder` (e.g. `ryan-clinic/66f1.../aadhar` or `ryan-clinic/receipts/expense`), optional `key` (only used by the migration, see below).
- Auth: header `Authorization: Bearer <STORAGE_API_KEY>`, compared with `crypto.timingSafeEqual`. 401 otherwise.
- Validate MIME **and** magic bytes (read the first bytes; don't trust `file.mimetype`) against JPEG/PNG/WebP/GIF/PDF; extension must agree. 415 otherwise.
- `folder` must match `^ryan-clinic(/[A-Za-z0-9_-]{1,80}){1,4}$`. 400 otherwise.
- Key = `${folder}/${slug(originalName)}_${randomSuffix}.${ext}` — `slug` = `[^a-zA-Z0-9_-]` → `_`, max 60 chars, fallback `file`; `randomSuffix` = 16 random bytes base64url.
- Images (not GIF — animated GIFs break): `sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })`, re-encode in the **same** format (jpeg q80 mozjpeg, png compressionLevel 9, webp q80). If the result is bigger than the input, keep the input. Strip metadata (EXIF can contain GPS).
- Write atomically: write to `<STORAGE_ROOT>/.tmp/<uuid>`, `fsync`, then `rename` into place (`mkdir -p` the folder). File mode `0644`, dirs `0755`.
- Response `201 { key, url: PUBLIC_BASE_URL + "/" + key, size, contentType }`.
- Migration mode: if `key` is supplied, use it verbatim (after the same path-safety check, and it must start with `ryan-clinic/`) instead of generating one, **skip image re-processing** (copy bytes as-is), and if the file already exists with the same size + sha256 return `200` with `{ existed: true }` (idempotent re-runs).

**`DELETE /v1/files`** — JSON `{ key }`. Same auth. `key` must start with `ryan-clinic/`, no `..`, no leading `/`, no backslashes, and the resolved absolute path must stay inside `STORAGE_ROOT` (check with `path.resolve` + `startsWith(root + path.sep)`). Missing file → `200 { deleted: false, notFound: true }`. Never delete directories.

**`HEAD /v1/files/<key>`** — same auth, returns size and sha256 (header `x-sha256`) — the migration's verify step uses it.

**`GET /health`** — no auth, `{ ok: true, freeBytes }` (use `fs.statfs`). Don't expose paths.

Everything else 404. JSON errors `{ error: "message" }`. Request logging with method, path, status, ms, key — no secrets, no bodies.

### Tests (`node --test`)
Path traversal (`../`, encoded `%2e%2e`, absolute paths, backslashes) rejected; wrong key 401; a `.png` with JPEG bytes rejected; a 2500px JPEG comes out ≤2000px and still JPEG; migration-mode re-upload of the same bytes returns `existed: true`; delete of a missing file returns `notFound`.

## Nginx (`nginx/files.conf`)

One server block for `files.ryanmedihub.com`:
- `location /v1/` → `proxy_pass http://127.0.0.1:<PORT>`; `client_max_body_size 12m`; `limit_req` (e.g. 10 r/s burst 20) keyed on IP.
- `location /health` → proxy.
- `location /ryan-clinic/` → `root <STORAGE_ROOT>`; `autoindex off`; `try_files $uri =404`; `add_header X-Robots-Tag "noindex, nofollow" always`; `add_header X-Content-Type-Options nosniff always`; `add_header Cache-Control "public, max-age=31536000, immutable"` (keys never change — a new upload gets a new random name); correct `types` so `.pdf` → `application/pdf`, served **inline**; `add_header Access-Control-Allow-Origin https://<crm domain>` for fetch-based downloads.
- Deny everything else (`location / { return 404; }`), deny dotfiles (`.tmp`).
- HTTPS via certbot (HSTS on `ryanmedihub.com` uses `includeSubDomains`, so the subdomain **must** be HTTPS before anyone opens a file).

## `DEPLOY.md` (for Sachin to run on the KVM2)

Write exact copy-paste commands, assuming Ubuntu on Hostinger KVM2 with root/sudo:
1. DNS: `A` record `files` → KVM2 IP (Hostinger DNS or wherever the domain is).
2. Install Node 20 LTS, pm2, Nginx, certbot (skip whatever is already installed — the server may already run other things; check before touching existing Nginx sites).
3. Create a system user `storage`, `STORAGE_ROOT=/var/www/crm-files` owned by it; the service runs as that user.
4. Copy `storage-service/` (git clone or `scp`), `npm ci --omit=dev`, create `.env` with a 48-byte random `STORAGE_API_KEY` (`openssl rand -base64 48`).
5. `pm2 start ecosystem.config.cjs && pm2 save && pm2 startup`.
6. Enable the Nginx site, `nginx -t`, reload, `certbot --nginx -d files.ryanmedihub.com`.
7. Firewall: `ufw allow 80,443/tcp` + SSH; the service port is **not** opened (it binds 127.0.0.1).
8. **Backups — required, Cloudinary did this for us before:** a nightly cron that `rsync`s / `rclone`s `/var/www/crm-files` to a second location (the other KVM server or a Backblaze B2 / Hostinger backup bucket), keeps 14 days, and writes a log. Plus turn on Hostinger's automatic VPS backups in hPanel. Include a restore command.
9. Disk monitoring: a daily cron that emails/logs when free space < 15% (`/health` also reports it).
10. Smoke test with `curl` (upload a test image with the key, open the returned URL, delete it).

## Done when

- `cd storage-service && npm test` passes.
- `DEPLOY.md`, `nginx/files.conf`, `ecosystem.config.cjs`, `.env.example` exist and agree on port, root and domain.
- The Next.js `npm run build` still passes (service folder ignored).
