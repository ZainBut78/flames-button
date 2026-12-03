#!/usr/bin/env bash
# Runs ON THE VPS as the deploy user (GitHub Actions pipes it over SSH):
#   ssh deploy@host "bash -s -- <git-sha>" < deploy/remote-deploy.sh
# Expects /tmp/flamesburton-<sha>.tgz (uploaded just before) and the layout made by server-setup.sh:
#   $APP_DIR/shared/.env        production settings (never in git)
#   $APP_DIR/shared/uploads/    product photos uploaded in the admin panel
#   $APP_DIR/releases/<id>/     one folder per deploy
#   $APP_DIR/current ->         the live release (PM2 runs from here)
# Zero-surprise: the new release is installed, migrated and built while the old one keeps serving;
# only then is `current` switched. If the health check fails, it switches straight back.
set -Eeuo pipefail

SHA="${1:?usage: remote-deploy.sh <git-sha>}"
APP_DIR="${APP_DIR:-/var/www/flamesburton}"
KEEP="${KEEP_RELEASES:-5}"
PORT="${PORT:-3000}"
TARBALL="/tmp/flamesburton-$SHA.tgz"
RELEASE="$APP_DIR/releases/$(date -u +%Y%m%d%H%M%S)-${SHA:0:7}"

log() { printf '\n▶ %s\n' "$*"; }
[ -f "$TARBALL" ] || { echo "✗ $TARBALL not found"; exit 1; }
[ -f "$APP_DIR/shared/.env" ] || { echo "✗ $APP_DIR/shared/.env is missing — create it first (see docs/deploy.md)"; exit 1; }

export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"
export NEXT_TELEMETRY_DISABLED=1

log "Unpacking ${SHA:0:7} into $RELEASE"
mkdir -p "$RELEASE"
tar -xzf "$TARBALL" -C "$RELEASE"
rm -f "$TARBALL"
ln -sfn "$APP_DIR/shared/.env" "$RELEASE/.env"
mkdir -p "$RELEASE/storage"
ln -sfn "$APP_DIR/shared/uploads" "$RELEASE/storage/uploads"
cd "$RELEASE"

# Reuse the previous build cache so builds stay quick.
PREV="$(readlink -f "$APP_DIR/current" 2>/dev/null || true)"
if [ -n "$PREV" ] && [ -d "$PREV/.next/cache" ]; then mkdir -p .next && cp -a "$PREV/.next/cache" .next/; fi

log "Installing dependencies"
corepack pnpm install --frozen-lockfile --prefer-offline

log "Running database migrations"
corepack pnpm db:migrate

log "Building"
corepack pnpm build

log "Switching live release"
ln -sfn "$RELEASE" "$APP_DIR/current.new" && mv -Tf "$APP_DIR/current.new" "$APP_DIR/current"
cd "$APP_DIR/current"
pm2 startOrReload "$APP_DIR/current/ecosystem.config.cjs" --update-env
pm2 save > /dev/null

log "Health check"
ok=""
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/api/health" > /dev/null; then ok=1; break; fi
  sleep 2
done
if [ -z "$ok" ]; then
  echo "✗ New release is not healthy."
  if [ -n "$PREV" ] && [ -d "$PREV" ]; then
    echo "↩ Rolling back to $PREV"
    ln -sfn "$PREV" "$APP_DIR/current.new" && mv -Tf "$APP_DIR/current.new" "$APP_DIR/current"
    pm2 startOrReload "$APP_DIR/current/ecosystem.config.cjs" --update-env
  fi
  exit 1
fi

log "Cleaning up old releases (keeping $KEEP)"
ls -1dt "$APP_DIR"/releases/*/ | tail -n +"$((KEEP + 1))" | xargs -r rm -rf

echo "✓ Deployed ${SHA:0:7} → $RELEASE"
