#!/usr/bin/env bash
# One command from a fresh login to Landed running on the demo site.
#   scripts/deploy.sh            -> development environment, installed on your demo site
#   scripts/deploy.sh production -> production environment (needed for the judges' install link)
set -euo pipefail
cd "$(dirname "$0")/.."
ENV="${1:-development}"
export PATH="$HOME/.local/node24/bin:$PATH"          # Forge CLI supports Node 22/24
PROXY="${LANDED_PROXY:-http://127.0.0.1:7890}"
export https_proxy="$PROXY" HTTPS_PROXY="$PROXY" http_proxy="$PROXY" HTTP_PROXY="$PROXY"
export FORGE_DISABLE_ANALYTICS=1

LOGDIR=$(mktemp -d)
step() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }

step "Forge login"
forge whoami || { echo "Not logged in. Run: forge login"; exit 1; }

step "Tests"
npm test --silent

if grep -q '00000000-0000-0000-0000-000000000000' manifest.yml; then
  step "Registering the app (first run only)"
  SPACE_ID="${LANDED_DEV_SPACE:-$(forge developer-spaces list --json 2>/dev/null | grep -oE '"id": *"[0-9a-f-]+"' | head -1 | grep -oE '[0-9a-f-]{36}' || true)}"
  if [ -z "$SPACE_ID" ]; then
    SPACE_ID=$(forge developer-spaces create "Landed" --non-interactive --json | grep -oE '[0-9a-f-]{36}' | head -1)
  fi
  forge register "Landed" -s "$SPACE_ID" --accept-terms --non-interactive
fi

step "Demo site"
if ! forge site provision --non-interactive 2>&1 | tee $LOGDIR/site.log; then
  grep -qiE "already|active" $LOGDIR/site.log && echo "Demo site already exists, continuing." || { echo "Site provisioning failed"; exit 1; }
fi

step "Lint"
forge lint

step "Deploy ($ENV)"
forge deploy -e "$ENV" --non-interactive

step "Install / upgrade on the demo site (Jira)"
if ! forge install -e "$ENV" --demo-site -p Jira --confirm-scopes --non-interactive 2>&1 | tee $LOGDIR/install.log; then
  if grep -qiE "already installed" $LOGDIR/install.log; then
    forge install --upgrade -e "$ENV" --demo-site -p Jira --confirm-scopes --non-interactive
  else
    exit 1
  fi
fi

APP_ID=$(grep -oE 'ari:cloud:ecosystem::app/[0-9a-f-]+' manifest.yml | sed 's#.*/##')
step "Done"
echo "App id:        $APP_ID"
echo "MCP endpoint:  https://mcp.atlassian.com/forge/$APP_ID"
echo "Next: Jira -> Apps -> Manage apps -> Landed settings -> 'Create demo tickets'."
if [ "$ENV" = production ]; then
  echo "Judges' link: developer.atlassian.com/console -> Landed -> Distribution -> Edit -> Sharing -> copy installation link."
fi
