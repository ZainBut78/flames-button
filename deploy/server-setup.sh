#!/usr/bin/env bash
# One-time setup of a fresh Hostinger VPS (Ubuntu 24.04) for flamesburton.uk.
# Run as root:
#   DEPLOY_PUBKEY="ssh-ed25519 AAAA... github-actions" bash server-setup.sh
# Safe to re-run: every step checks before it changes anything.
#
# What it does: firewall, Node 24 + pnpm + PM2, MySQL 8 (database + app user), Nginx reverse proxy,
# a `deploy` user for GitHub Actions, the /var/www/flamesburton layout, a production .env with
# generated secrets, cron jobs (emails, order expiry, nightly backups) and, if DNS already points
# here, a Let's Encrypt certificate.
set -Eeuo pipefail

DOMAIN="${DOMAIN:-flamesburton.uk}"
APP_DIR="${APP_DIR:-/var/www/flamesburton}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
DB_NAME="${DB_NAME:-flames_burton}"
DB_USER="${DB_USER:-flames_app}"
LE_EMAIL="${LE_EMAIL:-}"   # optional: email for Let's Encrypt expiry notices

[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
log() { printf '\n▶ %s\n' "$*"; }
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "${1:-40}"; }

log "System packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg ufw nginx mysql-server certbot python3-certbot-nginx git

log "Firewall (SSH + HTTP/HTTPS only; the app port stays private)"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable

log "Node.js 24 + pnpm (corepack) + PM2"
if ! node -v 2>/dev/null | grep -q '^v24'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
corepack enable
command -v pm2 >/dev/null || npm install -g pm2

log "Deploy user: $DEPLOY_USER"
id "$DEPLOY_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$DEPLOY_USER"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
if [ -n "${DEPLOY_PUBKEY:-}" ]; then
  grep -qxF "$DEPLOY_PUBKEY" "/home/$DEPLOY_USER/.ssh/authorized_keys" 2>/dev/null || echo "$DEPLOY_PUBKEY" >> "/home/$DEPLOY_USER/.ssh/authorized_keys"
  chown "$DEPLOY_USER:$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh/authorized_keys"
  chmod 600 "/home/$DEPLOY_USER/.ssh/authorized_keys"
else
  echo "⚠ DEPLOY_PUBKEY not given — add the GitHub Actions public key to /home/$DEPLOY_USER/.ssh/authorized_keys yourself."
fi

log "App folders in $APP_DIR"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$APP_DIR/releases" "$APP_DIR/shared" "$APP_DIR/shared/uploads" /var/backups/flamesburton
chmod 755 "$APP_DIR" "$APP_DIR/shared" "$APP_DIR/shared/uploads"   # Nginx serves uploads straight from disk

log "MySQL database + app user"
systemctl enable --now mysql
if [ ! -f "$APP_DIR/shared/.env" ]; then
  DB_PASS="$(rand 32)"
  mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASS';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost';
FLUSH PRIVILEGES;
SQL

  log "Writing $APP_DIR/shared/.env (fill in Stripe / SMTP / admin later)"
  cat > "$APP_DIR/shared/.env" <<ENV
NODE_ENV=production
APP_URL=https://$DOMAIN

DATABASE_URL=mysql://$DB_USER:$DB_PASS@127.0.0.1:3306/$DB_NAME
DB_POOL_LIMIT=10

BETTER_AUTH_SECRET=$(rand 48)
CRON_SECRET=$(rand 40)

# Google sign-in (optional). Redirect URI: https://$DOMAIN/api/auth/callback/google
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Stripe — card payments appear only when these are set (publishable key is read at build time)
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=

# Email (Hostinger mailbox: smtp.hostinger.com, port 465)
SMTP_HOST=
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
EMAIL_FROM="Flames Burton <orders@$DOMAIN>"

# First admin account, created by: corepack pnpm db:seed
SEED_ADMIN_EMAIL=
SEED_ADMIN_PASSWORD=

WHATSAPP_NUMBER=
SHOW_DEMO_REVIEWS=false
ENV
  chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/shared/.env"
  chmod 600 "$APP_DIR/shared/.env"
else
  echo "• $APP_DIR/shared/.env already exists — left untouched"
fi

log "Nginx site for $DOMAIN"
cat > "/etc/nginx/sites-available/flamesburton" <<NGINX
server {
  listen 80;
  listen [::]:80;
  server_name $DOMAIN www.$DOMAIN;
  client_max_body_size 3m;   # product photos are capped at 2 MB by the app

  # Uploaded product photos straight from disk.
  location /uploads/ {
    alias $APP_DIR/shared/uploads/;
    add_header Cache-Control "public, max-age=31536000, immutable";
    add_header X-Content-Type-Options nosniff;
  }
  # Next.js build assets are content-hashed: cache forever.
  location /_next/static/ {
    proxy_pass http://127.0.0.1:3000;
    add_header Cache-Control "public, max-age=31536000, immutable";
  }
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;          # REQUIRED: rate limiting trusts only this header
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 60s;
  }
}
NGINX
ln -sfn /etc/nginx/sites-available/flamesburton /etc/nginx/sites-enabled/flamesburton
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

log "PM2 starts on boot as $DEPLOY_USER"
env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$DEPLOY_USER" --hp "/home/$DEPLOY_USER" >/dev/null

log "Cron helper + jobs for $DEPLOY_USER"
cat > /usr/local/bin/flamesburton-cron <<'CRONHELPER'
#!/usr/bin/env bash
# Usage: flamesburton-cron email-outbox|expire-orders — calls the app's protected cron endpoint.
set -euo pipefail
APP_DIR="${APP_DIR:-/var/www/flamesburton}"
SECRET="$(grep -E '^CRON_SECRET=' "$APP_DIR/shared/.env" | cut -d= -f2-)"
curl -fsS -X POST -H "Authorization: Bearer $SECRET" -H "X-Real-IP: 127.0.0.1" "http://127.0.0.1:3000/api/cron/$1" >/dev/null
CRONHELPER
chmod 755 /usr/local/bin/flamesburton-cron

cat > /usr/local/bin/flamesburton-backup <<'BACKUP'
#!/usr/bin/env bash
# Nightly backup of the database + uploaded photos; keeps 14 days. Copy these off the server too.
set -euo pipefail
APP_DIR="${APP_DIR:-/var/www/flamesburton}"
OUT=/var/backups/flamesburton
URL="$(grep -E '^DATABASE_URL=' "$APP_DIR/shared/.env" | cut -d= -f2-)"
proto="${URL#mysql://}"; creds="${proto%%@*}"; rest="${proto#*@}"
user="${creds%%:*}"; pass="${creds#*:}"; hostport="${rest%%/*}"; db="${rest#*/}"
MYSQL_PWD="$pass" mysqldump --no-tablespaces --single-transaction -h "${hostport%%:*}" -u "$user" "$db" | gzip > "$OUT/db-$(date +%F).sql.gz"
tar czf "$OUT/uploads-$(date +%F).tgz" -C "$APP_DIR/shared" uploads
find "$OUT" -type f -mtime +14 -delete
BACKUP
chmod 755 /usr/local/bin/flamesburton-backup

CRON_FILE="$(mktemp)"
cat > "$CRON_FILE" <<'CRON'
# Flames Burton — managed by deploy/server-setup.sh
* * * * *   /usr/local/bin/flamesburton-cron email-outbox
*/5 * * * * /usr/local/bin/flamesburton-cron expire-orders
0 3 * * *   /usr/local/bin/flamesburton-backup
CRON
crontab -u "$DEPLOY_USER" "$CRON_FILE"
rm -f "$CRON_FILE"

log "HTTPS certificate"
SERVER_IP="$(curl -fsS https://api.ipify.org || true)"
DNS_IP="$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)"
if [ -n "$SERVER_IP" ] && [ "$SERVER_IP" = "$DNS_IP" ]; then
  if [ -n "$LE_EMAIL" ]; then CONTACT=(-m "$LE_EMAIL" --no-eff-email); else CONTACT=(--register-unsafely-without-email); fi
  certbot --nginx --non-interactive --agree-tos --redirect "${CONTACT[@]}" -d "$DOMAIN" -d "www.$DOMAIN" || echo "⚠ certbot failed — check that www.$DOMAIN also points here, then re-run this script"
else
  echo "⚠ $DOMAIN points to '${DNS_IP:-nothing}', this server is '$SERVER_IP'. Set the DNS A records, wait, then re-run this script for HTTPS."
fi

cat <<DONE

✓ Server ready.
Next:
  1. Edit $APP_DIR/shared/.env  (SEED_ADMIN_EMAIL/PASSWORD, SMTP, Stripe, WHATSAPP_NUMBER)
  2. Push to main on GitHub — the pipeline builds and deploys.
  3. After the FIRST deploy, as $DEPLOY_USER:  cd $APP_DIR/current && corepack pnpm db:seed
DONE
