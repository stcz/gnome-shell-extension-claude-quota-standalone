#!/bin/sh
# Usage: dev/run.sh [output-dir]
# Starts a detached container "cq-shell" with a headless GNOME Shell and the extension installed.
# Env: IMAGE (default claude-quota-gnome:26.04), MONITOR, COLOR_SCHEME, FAKE_CLAUDE=1.
# The security options let bubblewrap create its sandbox inside the container (test only).
set -e
OUT=$(realpath -m "${1:-./shots}")
cd "$(dirname "$0")/.."
mkdir -p "$OUT" && chmod 777 "$OUT"
docker rm -f cq-shell >/dev/null 2>&1 || true
docker run -d --name cq-shell \
  --security-opt seccomp=unconfined --security-opt apparmor=unconfined --security-opt systempaths=unconfined \
  -e EXTENSIONS="['claude-quota@stcz.github.io', 'shotdriver@local']" -e MONITOR -e COLOR_SCHEME -e FAKE_CLAUDE \
  -v "$PWD:/repo:ro" \
  -v "$OUT:/shots" \
  "${IMAGE:-claude-quota-gnome:26.04}" sh /repo/dev/session.sh
