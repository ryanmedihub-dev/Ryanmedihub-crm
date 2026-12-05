# Deploying the storage service on the Hostinger KVM2

Ubuntu 22.04/24.04, run as root (or prefix with `sudo`). Values used throughout:

| Thing | Value |
|---|---|
| Domain | `files.ryanmedihub.com` |
| Files on disk | `/var/www/crm-files` (`STORAGE_ROOT`) |
| Service | Node on `127.0.0.1:4100` (`PORT`), pm2 app `crm-storage`, user `storage` |
| Code | `/opt/crm-storage` |

If you change any of these, change them in `.env`, `nginx/files.conf` and this file together.

---

## 1. DNS

In the DNS panel for `ryanmedihub.com` (Hostinger hPanel → Domains → DNS, or wherever the domain's nameservers point) add:

```
Type A    Name files    Points to <KVM2 public IPv4>    TTL 300
```

Check from your laptop: `nslookup files.ryanmedihub.com` → the KVM2 IP. Don't continue to step 6 until it resolves.

## 2. Install Node 20 LTS, pm2, Nginx, certbot (skip what's already there)

The server may already run other sites — **look first, change nothing existing**:

```bash
node -v; pm2 -v; nginx -v; certbot --version
ls /etc/nginx/sites-enabled/
```

Install only what's missing:

```bash
# Node 20 (only if `node -v` is missing or < 20)
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs

# pm2
npm install -g pm2

# Nginx + certbot
apt-get update && apt-get install -y nginx certbot python3-certbot-nginx rsync
```

## 3. User and storage folder

```bash
id storage 2>/dev/null || useradd --system --create-home --shell /usr/sbin/nologin storage
mkdir -p /var/www/crm-files/ryan-clinic
chown -R storage:storage /var/www/crm-files
chmod 755 /var/www/crm-files /var/www/crm-files/ryan-clinic
```

Nginx (user `www-data`) only needs to *read* the files; the 0755/0644 modes the service writes give it that.

## 4. Code + `.env`

```bash
mkdir -p /opt/crm-storage && chown storage:storage /opt/crm-storage
# Option A — from git (repo must be reachable from the server):
sudo -u storage git clone --depth 1 <repo-url> /tmp/crm-repo && \
  cp -r /tmp/crm-repo/storage-service/. /opt/crm-storage/ && rm -rf /tmp/crm-repo
# Option B — from your laptop, in the repo root:
#   scp -r storage-service/* storage-service/.env.example root@<KVM2-IP>:/opt/crm-storage/
chown -R storage:storage /opt/crm-storage

cd /opt/crm-storage
sudo -u storage npm ci --omit=dev

sudo -u storage cp .env.example .env
KEY=$(openssl rand -base64 48 | tr -d '\n')
sudo -u storage sed -i "s|^STORAGE_API_KEY=.*|STORAGE_API_KEY=$KEY|" .env
chmod 600 .env
echo "$KEY"   # copy this once into Vercel as STORAGE_API_KEY, then clear your terminal
unset KEY
```

The key never goes into git, Slack, or `NEXT_PUBLIC_*` variables.

## 5. Start with pm2 (as the `storage` user)

```bash
cd /opt/crm-storage
sudo -u storage pm2 start ecosystem.config.cjs   # runs `node --env-file=.env src/server.js` directly
sudo -u storage pm2 save
pm2 startup systemd -u storage --hp /home/storage   # run the command it prints
curl -s http://127.0.0.1:4100/health                # {"ok":true,"freeBytes":...}
```

> **Why `script: "node"` + `interpreter: "none"`:** with the usual `script: "src/server.js"`, pm2 starts it through its own wrapper, so `process.argv[1]` is pm2's file. `server.js` only calls `app.listen()` when `import.meta.url` matches `argv[1]`, so the process stays up but never listens. Launching `node` itself keeps `argv[1]` = `src/server.js`. Don't "simplify" it back.

Logs: `sudo -u storage pm2 logs crm-storage`. Restart after a code update: `sudo -u storage pm2 restart crm-storage`.

## 6. Nginx site + HTTPS

```bash
# CORS: the conf.d map allows https://ryanmedihub.com and https://www.ryanmedihub.com (the CRM);
# files.conf sends Access-Control-Allow-Origin $cors_origin. Edit the map if the CRM origin changes.
cp /opt/crm-storage/nginx/cors-origin.conf /etc/nginx/conf.d/crm-storage-cors.conf
cp /opt/crm-storage/nginx/files.conf /etc/nginx/sites-available/files.ryanmedihub.com
ln -s /etc/nginx/sites-available/files.ryanmedihub.com /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx

certbot --nginx -d files.ryanmedihub.com --redirect
nginx -t && systemctl reload nginx
```

`ryanmedihub.com` sends HSTS with `includeSubDomains`, so browsers refuse plain-HTTP on `files.` — HTTPS must work **before** the CRM points at it. Certbot renews itself (`systemctl list-timers | grep certbot`).

## 7. Firewall

```bash
ufw status
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw enable
```

Port 4100 is **not** opened — the service binds to 127.0.0.1 only. Also check Hostinger hPanel → VPS → Firewall doesn't block 80/443.

## 8. Backups (required — Cloudinary used to do this for us)

### 8a. Hostinger automatic backups
hPanel → VPS → Backups → enable automatic weekly backups (and take a manual snapshot now).

### 8b. Nightly off-server copy, 14 days kept

Pick **one** target.

**Option 1 — the other KVM server over SSH** (daily hard-linked snapshots, so 14 days cost little more than 1):

```bash
# On the KVM2, as root:
ssh-keygen -t ed25519 -N "" -f /root/.ssh/crm_backup
ssh-copy-id -i /root/.ssh/crm_backup.pub backup@<OTHER-SERVER-IP>   # a user that owns /backups/crm-files there
ssh -i /root/.ssh/crm_backup backup@<OTHER-SERVER-IP> "mkdir -p /backups/crm-files"

cat > /usr/local/bin/crm-files-backup.sh <<'EOF'
#!/bin/bash
set -uo pipefail   # failures are caught by the && chain below
DEST=backup@<OTHER-SERVER-IP>
DIR=/backups/crm-files
SSH="ssh -i /root/.ssh/crm_backup"
TODAY=$(date +%F)
LOG=/var/log/crm-files-backup.log
{
  echo "== $(date -Is) start" &&
  rsync -a --delete --exclude='.tmp/' -e "$SSH" \
    --link-dest="$DIR/latest" /var/www/crm-files/ "$DEST:$DIR/$TODAY/" &&
  $SSH "$DEST" "ln -sfn $DIR/$TODAY $DIR/latest && find $DIR -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +" &&
  echo "== $(date -Is) ok"
} >> "$LOG" 2>&1 || { echo "== $(date -Is) FAILED" >> "$LOG"; logger -t crm-backup "crm-files backup FAILED"; exit 1; }
EOF
chmod 700 /usr/local/bin/crm-files-backup.sh
/usr/local/bin/crm-files-backup.sh && tail -3 /var/log/crm-files-backup.log
```

Restore (whole tree or one file) from that server:

```bash
rsync -a -e "ssh -i /root/.ssh/crm_backup" backup@<OTHER-SERVER-IP>:/backups/crm-files/latest/ /var/www/crm-files/
# or a specific day:   .../crm-files/2026-12-01/ryan-clinic/<patientId>/  /var/www/crm-files/ryan-clinic/<patientId>/
chown -R storage:storage /var/www/crm-files
```

**Option 2 — Backblaze B2 (or any S3 bucket) with rclone:**

```bash
curl https://rclone.org/install.sh | bash
rclone config      # new remote named "b2", type b2, account id + app key; create bucket crm-files-backup
                   # in the B2 console set the bucket's lifecycle to "keep prior versions for 14 days"

cat > /usr/local/bin/crm-files-backup.sh <<'EOF'
#!/bin/bash
set -uo pipefail   # failures are caught by the && chain below
LOG=/var/log/crm-files-backup.log
{
  echo "== $(date -Is) start" &&
  rclone sync /var/www/crm-files b2:crm-files-backup --exclude '.tmp/**' --fast-list &&
  echo "== $(date -Is) ok"
} >> "$LOG" 2>&1 || { echo "== $(date -Is) FAILED" >> "$LOG"; logger -t crm-backup "crm-files backup FAILED"; exit 1; }
EOF
chmod 700 /usr/local/bin/crm-files-backup.sh
/usr/local/bin/crm-files-backup.sh && tail -3 /var/log/crm-files-backup.log
```

Restore: `rclone copy b2:crm-files-backup /var/www/crm-files && chown -R storage:storage /var/www/crm-files` (older versions: `rclone copy --b2-versions ...` or the B2 console).

### Schedule it (either option)

```bash
echo '30 2 * * * root /usr/local/bin/crm-files-backup.sh' > /etc/cron.d/crm-files-backup
```

Check it weekly: `tail /var/log/crm-files-backup.log` should end in `ok` with today's date.

## 9. Disk monitoring

```bash
cat > /usr/local/bin/crm-disk-check.sh <<'EOF'
#!/bin/bash
FREE=$(df --output=pcent /var/www/crm-files | tail -1 | tr -dc '0-9')
FREE=$((100 - FREE))
if [ "$FREE" -lt 15 ]; then
  MSG="crm-files disk low: ${FREE}% free on $(hostname)"
  logger -t crm-disk "$MSG"
  echo "$(date -Is) $MSG" >> /var/log/crm-disk.log
  # If mail is set up on this server, also:  echo "$MSG" | mail -s "$MSG" you@example.com
fi
EOF
chmod 755 /usr/local/bin/crm-disk-check.sh
echo '0 8 * * * root /usr/local/bin/crm-disk-check.sh' > /etc/cron.d/crm-disk-check
```

`https://files.ryanmedihub.com/health` also returns `freeBytes` — any uptime monitor (UptimeRobot etc.) can watch it.

## 10. Smoke test

From the server (or your laptop with the key in `KEY`):

```bash
KEY=$(grep ^STORAGE_API_KEY= /opt/crm-storage/.env | cut -d= -f2-)
B=https://files.ryanmedihub.com

curl -s $B/health
convert -size 50x50 xc:red /tmp/t.jpg 2>/dev/null || curl -so /tmp/t.jpg https://picsum.photos/50.jpg

# upload
curl -s -H "Authorization: Bearer $KEY" -F "file=@/tmp/t.jpg;type=image/jpeg" \
  -F folder=ryan-clinic/smoke/test $B/v1/files
# → {"key":"ryan-clinic/smoke/test/t_<random>.jpg","url":"https://files.ryanmedihub.com/...",...}

curl -sI <url from above>          # 200, content-type image/jpeg, x-robots-tag noindex
curl -sI $B/ryan-clinic/smoke/     # 404 (no listing)
curl -s  -o /dev/null -w '%{http_code}\n' $B/v1/files -X POST   # 401 without the key

# delete
curl -s -X DELETE -H "Authorization: Bearer $KEY" -H 'content-type: application/json' \
  -d '{"key":"<key from above>"}' $B/v1/files
# → {"deleted":true}
unset KEY
```

## Updating the service later

```bash
cd /opt/crm-storage
# copy the new files in (step 4, option A or B — never overwrite .env)
sudo -u storage npm ci --omit=dev
sudo -u storage pm2 restart crm-storage
```
