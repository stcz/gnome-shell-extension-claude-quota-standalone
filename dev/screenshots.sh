#!/bin/sh
# Takes the README screenshots with fake data. Run after: FAKE_CLAUDE=1 MONITOR=2560x1600 dev/run.sh <out>
set -e
cd "$(dirname "$0")"
S=./shell.sh
UUID=claude-quota@stcz.github.io
SB=/home/tester/.local/share/claude-quota/sandbox
docker cp scale.js cq-shell:/tmp/scale.js
$S exec gjs /tmp/scale.js 2 >/dev/null
sleep 2

# Tidy the panel: hide the unsafe-mode warning, add typical status icons for context.
$S eval '
  Main.overview.hide();
  Main.messageTray.getSources().forEach(s => s.destroy());
  const qs = Main.panel.statusArea.quickSettings._indicators;
  qs.get_children().forEach(c => { if (c.constructor.name === "UnsafeModeIndicator") c.hide(); });
  for (const name of ["battery-level-80-symbolic", "audio-volume-medium-symbolic", "network-wireless-signal-excellent-symbolic"])
    qs.insert_child_at_index(new imports.gi.St.Icon({icon_name: name, style_class: "system-status-icon"}), 0);
  "ok"' >/dev/null

# usage <session %used> <session %time> <week %used> <week %time>: writes what /usage prints.
usage() {
  docker exec cq-shell sh -c '
    now=$(date +%s); s=$((now + (100 - $2) * 180)); w=$((now + (100 - $4) * 6048))
    fmt() { date -d "@$1" "+%b %-d, %-I:%M%P" | sed "s/:00//"; }
    printf "{\"is_error\":false,\"result\":\"You are currently using your subscription to power your Claude Code usage\\\\n\\\\nCurrent session: %s%% used · resets %s (UTC)\\\\nCurrent week (all models): %s%% used · resets %s (UTC)\"}\n" \
      "$1" "$(fmt $s)" "$3" "$(fmt $w)" > '$SB'/fake-usage.json' sh "$@"
  docker exec cq-shell touch $SB/.fake-signed-in
  $S eval "Main.panel.statusArea['$UUID'].refresh(); 'ok'" >/dev/null
  sleep 2
}
panel() { $S shot "panel-$1.png" 1040 0 240 32 >/dev/null; }

usage 18 40 22 35; panel calm
usage 42 56 63 55; panel pace
usage 82 62 58 70; panel warning
usage 96 84 91 88; panel critical
setting() { $S exec gsettings --schemadir /home/tester/.local/share/gnome-shell/extensions/$UUID/schemas set org.gnome.shell.extensions.claude-quota "$@"; }
setting show-percentage true
usage 42 56 63 55; panel label
setting show-percentage false

# Popup with the demo state
$S eval "Main.panel.statusArea['$UUID'].menu.open(false); 'ok'" >/dev/null
sleep 1
$S shot desktop-menu.png >/dev/null
$S eval "Main.panel.statusArea['$UUID'].menu.close(false); 'ok'" >/dev/null

# Settings window, signed in
docker exec -d cq-shell sh -c 'export DBUS_SESSION_BUS_ADDRESS=$(cat /tmp/dbus-addr) WAYLAND_DISPLAY=wayland-0; gnome-extensions prefs claude-quota@stcz.github.io'
sleep 5
$S exec gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
  --method org.gnome.Shell.Screenshot.ScreenshotWindow true false false /shots/settings-window.png >/dev/null

# README images
docker exec cq-shell sh -c '
  cd /shots
  F=$(fc-match -f "%{file}" "Adwaita Sans")
  row() { convert "$1" \( -size 760x64 xc:"#000000" -font "$F" -pointsize 24 -fill "#dddddd" -gravity west -annotate +24+0 "$2" \) +append +repage "row-$1"; }
  row panel-calm.png     "Usage behind the time marker: on pace"
  row panel-pace.png     "Weekly usage just past the marker: ahead of pace"
  row panel-warning.png  "Session at 82%%: yellow from 80%%"
  row panel-critical.png "Both at 90%% or more: red"
  row panel-label.png    "Optional: remaining session quota as text"
  convert row-panel-calm.png row-panel-pace.png row-panel-warning.png row-panel-critical.png row-panel-label.png \
    -background "#222226" -splice 0x6 -append +repage -bordercolor "#222226" -border 12 +repage readme-panel.png
  rm -f row-*.png
  convert desktop-menu.png -crop 760x620+1800+0 +repage readme-popup.png
  convert settings-window.png -resize 50% readme-settings.png'
