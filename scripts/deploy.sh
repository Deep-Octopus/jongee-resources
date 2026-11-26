#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
echo "=> Pulling latest commits from origin/main..."

REPO_HTTPS="https://github.com/Deep-Octopus/jongee-resources.git"
pulled=0

if GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=8 git fetch origin main; then
  pulled=1
else
  for mirror in "https://ghfast.top/${REPO_HTTPS}" "https://gh-proxy.com/${REPO_HTTPS}"; do
    echo "=> Direct pull slow/unreachable, trying mirror: ${mirror}"
    if GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=12 git fetch "$mirror" main; then
      pulled=1
      break
    fi
  done
fi

if [ "$pulled" -ne 1 ]; then
  echo "ERROR: Unable to fetch updates from GitHub or mirrors." >&2
  exit 1
fi

git reset --hard FETCH_HEAD

echo "=> Installing dependencies (if needed)..."
npm ci --no-audit --no-fund

echo "=> Building Resource Vault & copying static assets..."
npm run build

mkdir -p dist/.well-known/acme-challenge
chmod -R a+rX dist
echo "=> Deploy finished! Served files:"
ls -lh dist/manifest.json
