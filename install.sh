#!/bin/sh
# Installs the Claude Quota GNOME Shell extension for the current user.
set -eu
cd "$(dirname "$0")"
UUID=claude-quota@stcz.github.io

if ! command -v gnome-extensions >/dev/null; then
    echo "gnome-extensions was not found. Is GNOME Shell installed?" >&2
    exit 1
fi
command -v bwrap >/dev/null ||
    echo "Note: bubblewrap is missing. Install it, for example: sudo apt install bubblewrap" >&2

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gnome-extensions pack src --force --out-dir="$tmp" \
    --extra-source=sandbox.js --extra-source=claude-sandbox.sh
gnome-extensions install --force "$tmp/$UUID.shell-extension.zip"

gnome-extensions enable "$UUID" 2>/dev/null || true
echo "Claude Quota is installed. If it does not show up in the top bar, log out and back in"
echo "(GNOME on Wayland loads new extensions at login) and run: gnome-extensions enable $UUID"
echo "Then set it up in its settings: gnome-extensions prefs $UUID"
