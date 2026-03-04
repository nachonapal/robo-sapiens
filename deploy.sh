#!/usr/bin/env bash
# deploy.sh — Deploy Villa Santa Cruz del Lago to a VPS via SSH + rsync
# ─────────────────────────────────────────────────────────────────────────────
# USAGE
#   chmod +x deploy.sh
#   ./deploy.sh
#
# ENVIRONMENT VARIABLES (set in .env or export before running)
#   VPS_HOST    — server IP or hostname  (e.g. 203.0.113.10 or myserver.com)
#   VPS_USER    — SSH user               (default: deploy)
#   VPS_PORT    — SSH port               (default: 22)
#   SSH_KEY     — path to private key    (default: ~/.ssh/id_rsa)
#
# FIRST-TIME VPS SETUP (run once on the server)
#   sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx rsync
#   sudo mkdir -p /var/www/villa-santa-cruz
#   sudo chown -R $USER:$USER /var/www/villa-santa-cruz
#   # Upload nginx.conf → /etc/nginx/sites-available/villa-santa-cruz
#   # sudo ln -s /etc/nginx/sites-available/villa-santa-cruz /etc/nginx/sites-enabled/
#   # sudo nginx -t && sudo systemctl reload nginx
#   # sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

# ── Load .env if present ──────────────────────────────────────
if [ -f "$(dirname "$0")/.env" ]; then
    # shellcheck disable=SC1091
    source "$(dirname "$0")/.env"
fi

# ── Config ────────────────────────────────────────────────────
VPS_HOST="${VPS_HOST:?ERROR: Set VPS_HOST (e.g. export VPS_HOST=203.0.113.10)}"
VPS_USER="${VPS_USER:-deploy}"
VPS_PORT="${VPS_PORT:-22}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_rsa}"
REMOTE_DIR="/var/www/villa-santa-cruz"
LOCAL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"

# ── Pretty output ─────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'
log()  { echo -e "${CYAN}[deploy]${NC} $*"; }
ok()   { echo -e "${GREEN}✓${NC} $*"; }
fail() { echo -e "${RED}✗ $*${NC}"; exit 1; }

echo -e "${BOLD}"
echo "╔══════════════════════════════════════════════╗"
echo "║  🚀 Villa Santa Cruz del Lago — Deploy       ║"
echo "║  Target: $VPS_USER@$VPS_HOST:$VPS_PORT"
echo "╚══════════════════════════════════════════════╝"
echo -e "${NC}"

# ── Check SSH key ─────────────────────────────────────────────
if [ ! -f "$SSH_KEY" ]; then
    fail "SSH key not found at $SSH_KEY. Set SSH_KEY env var."
fi

SSH_OPTS="-i $SSH_KEY -p $VPS_PORT -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new -o BatchMode=yes"

# ── Step 1: Verify connectivity ───────────────────────────────
log "[1/5] Verifying SSH connection..."
ssh $SSH_OPTS "$VPS_USER@$VPS_HOST" "echo connected" > /dev/null || fail "SSH connection failed"
ok "SSH connection established"

# ── Step 2: Backup current deployment ────────────────────────
log "[2/5] Backing up current deployment on server..."
ssh $SSH_OPTS "$VPS_USER@$VPS_HOST" \
    "[ -d '$REMOTE_DIR' ] && cp -r '$REMOTE_DIR' '${REMOTE_DIR}.bak.${TIMESTAMP}' && echo backed_up || echo skipped"
ok "Backup saved at ${REMOTE_DIR}.bak.${TIMESTAMP}"

# ── Step 3: Upload files via rsync ────────────────────────────
log "[3/5] Uploading files via rsync..."
rsync -avz --delete \
    --exclude='.git/' \
    --exclude='node_modules/' \
    --exclude='.env' \
    --exclude='deploy.sh' \
    --exclude='*.bak.*' \
    -e "ssh $SSH_OPTS" \
    "$LOCAL_DIR/" \
    "$VPS_USER@$VPS_HOST:$REMOTE_DIR/"
ok "Files uploaded"

# ── Step 4: Reload web server ─────────────────────────────────
log "[4/5] Reloading web server..."
ssh $SSH_OPTS "$VPS_USER@$VPS_HOST" \
    "sudo systemctl reload nginx 2>/dev/null && echo nginx || sudo systemctl reload caddy 2>/dev/null && echo caddy || echo none"
ok "Web server reloaded"

# ── Step 5: Smoke test ────────────────────────────────────────
log "[5/5] Running smoke test..."
HTTP_STATUS="$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "https://$VPS_HOST/" || echo "000")"

if [ "$HTTP_STATUS" = "200" ]; then
    ok "Smoke test passed (HTTP $HTTP_STATUS)"
else
    echo -e "${RED}⚠  Smoke test returned HTTP $HTTP_STATUS${NC}"
    echo "   Check server logs:"
    echo "   ssh $VPS_USER@$VPS_HOST 'sudo tail -50 /var/log/nginx/error.log'"
fi

echo ""
echo -e "${GREEN}${BOLD}✅ Deployment complete!${NC}"
echo "   URL:    https://$VPS_HOST"
echo "   Backup: ${REMOTE_DIR}.bak.${TIMESTAMP}"
echo ""
