#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
echo "=> Pulling latest commits from origin/main..."
git pull --ff-only origin main

echo "=> Installing dependencies (if needed)..."
npm ci --no-audit --no-fund

echo "=> Building Resource Vault & copying static assets..."
npm run build

chmod -R a+rX dist
echo "=> Deploy finished! Served files:"
ls -lh dist/manifest.json
