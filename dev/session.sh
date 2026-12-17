#!/bin/sh
# Runs inside the container: installs the extension with the repo's install.sh, then starts a
# headless GNOME Shell. The D-Bus address goes to /tmp/dbus-addr for `docker exec`.
# FAKE_CLAUDE=1 puts dev/fake-claude.sh into the sandbox in place of Claude Code.
mkdir -p "$XDG_RUNTIME_DIR" && chmod 700 "$XDG_RUNTIME_DIR"
# GTK 4 reads the font from the settings portal, which is missing here.
mkdir -p ~/.config/gtk-4.0 && printf "[Settings]\ngtk-font-name=Adwaita Sans 11\n" > ~/.config/gtk-4.0/settings.ini
# Test helper that allows Eval and screenshots over D-Bus.
mkdir -p ~/.local/share/gnome-shell/extensions && cp -r /repo/dev/shotdriver@local ~/.local/share/gnome-shell/extensions/
if [ "${FAKE_CLAUDE:-}" = 1 ]; then
    sb=~/.local/share/claude-quota/sandbox
    mkdir -p $sb/.local/bin $sb/.local/share/claude/versions
    install -m 755 /repo/dev/fake-claude.sh $sb/.local/share/claude/versions/2.1.352
    ln -sf /home/claude/.local/share/claude/versions/2.1.352 $sb/.local/bin/claude
fi
# GNOME Shell needs a system bus; a private session-type bus is enough here.
dbus-daemon --session --address=unix:path=/tmp/system_bus_socket --fork
export DBUS_SYSTEM_BUS_ADDRESS=unix:path=/tmp/system_bus_socket
exec dbus-run-session -- sh -c '
  echo "$DBUS_SESSION_BUS_ADDRESS" > /tmp/dbus-addr
  /repo/install.sh > /tmp/install.log 2>&1
  gsettings set org.gnome.shell disable-user-extensions false
  gsettings set org.gnome.shell enabled-extensions "$EXTENSIONS"
  gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
  gsettings set org.gnome.desktop.interface color-scheme "${COLOR_SCHEME:-prefer-dark}"
  exec gnome-shell --headless --no-x11 --virtual-monitor "${MONITOR:-1280x800}"
'
