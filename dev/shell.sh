#!/bin/sh
# Usage: dev/shell.sh eval '<js>'  |  dev/shell.sh shot <file.png> [x y w h]  |  dev/shell.sh exec <cmd...>
cmd=$1; shift
run() { docker exec cq-shell sh -c 'export DBUS_SESSION_BUS_ADDRESS=$(cat /tmp/dbus-addr) WAYLAND_DISPLAY=wayland-0; "$@"' sh "$@"; }
case $cmd in
  eval) run gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1" ;;
  shot) if [ $# -ge 5 ]; then
          run gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
            --method org.gnome.Shell.Screenshot.ScreenshotArea "$2" "$3" "$4" "$5" false "/shots/$1"
        else
          run gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
            --method org.gnome.Shell.Screenshot.Screenshot false false "/shots/$1"
        fi ;;
  exec) run "$@" ;;
esac
