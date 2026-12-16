#!/usr/bin/env bash
# scripts/build-sandbox.sh
# macOS/Linux local fallback: compiles the Flutter Web super app.
#
# The Backoffice preview serves the newest build published to Nexus by Jenkins
# (superapp-web/latest.json). This script MUST NOT copy into
# superapp_backoffice/public/superapp-sandbox: Next.js would serve those stale
# static files before the /superapp-sandbox proxy route and hide newer builds.
#
# Environment (all optional):
#   MOBILE_APP_DIR    Flutter app directory, absolute or relative to the backend dir
#   API_BASE_URL      Backend URL baked into the web app (falls back to MOBILE_API_BASE_URL)
#   FLUTTER_BIN       Flutter executable (default: `flutter` on PATH)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(dirname "$SCRIPT_DIR")"
WORKSPACE_DIR="$(dirname "$BACKEND_DIR")"

# Resolves a directory relative to the backend dir.
resolve_dir() { (cd "$BACKEND_DIR" && cd "$1" 2>/dev/null && pwd) || true; }

if [ -n "${MOBILE_APP_DIR:-}" ]; then
  MOBILE_DIR="$(resolve_dir "$MOBILE_APP_DIR")"
else
  MOBILE_DIR="$(resolve_dir ../super-app)"
  if [ -z "$MOBILE_DIR" ]; then
    MOBILE_DIR="$(resolve_dir ../mobile-super-app)"
  fi
fi
if [ -z "$MOBILE_DIR" ] || [ ! -f "$MOBILE_DIR/pubspec.yaml" ]; then
  echo "Flutter app not found (MOBILE_APP_DIR=${MOBILE_APP_DIR:-unset})." >&2
  exit 1
fi

FLUTTER="${FLUTTER_BIN:-$(command -v flutter || true)}"
if [ -z "$FLUTTER" ]; then
  echo "flutter not found: put it on PATH or set FLUTTER_BIN." >&2
  exit 1
fi

API_BASE="${API_BASE_URL:-${MOBILE_API_BASE_URL:-}}"
API_BASE="${API_BASE%/}"

echo "========================================="
echo "[BUILD] Compiling Flutter Web Super App Sandbox (local fallback)"
echo " Flutter Executable : $FLUTTER"
echo " Working Directory  : $MOBILE_DIR"
if [ -n "$API_BASE" ]; then
  echo " API Base URL       : $API_BASE"
fi
if [ -n "${GIT_SSH_COMMAND:-}" ]; then
  echo " Git SSH Command    : Configured (Deploy Keys Active)"
fi
echo "========================================="

cd "$MOBILE_DIR"
echo "Resolving Flutter dependencies..."
"$FLUTTER" pub get

BUILD_ARGS=(
  build web
  --base-href /superapp-sandbox/
  --release
  --no-tree-shake-icons
  --dart-define=SUPERAPP_BUILD=debug
)
if [ -n "$API_BASE" ]; then
  BUILD_ARGS+=("--dart-define=API_BASE_URL=$API_BASE")
  case "$API_BASE" in
    http://*) BUILD_ARGS+=("--dart-define=ALLOW_CLEARTEXT=true") ;;
  esac
fi

echo "Running: flutter ${BUILD_ARGS[*]}"
"$FLUTTER" "${BUILD_ARGS[@]}"

echo "Local build written to $MOBILE_DIR/build/web"
echo "The Backoffice preview serves the latest build published to Nexus by Jenkins."
