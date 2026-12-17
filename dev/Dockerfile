# Headless GNOME Shell for testing and screenshots of the extension.
# UBUNTU=26.04 gives GNOME 50, UBUNTU=24.04 gives GNOME 46.
ARG UBUNTU=26.04
FROM ubuntu:${UBUNTU}
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      gnome-shell gjs gir1.2-adw-1 gir1.2-soup-3.0 gir1.2-secret-1 \
      dbus dbus-user-session libglib2.0-bin dconf-cli dconf-gsettings-backend \
      libgl1-mesa-dri adwaita-icon-theme gnome-backgrounds bubblewrap curl ca-certificates \
      fonts-cantarell imagemagick xauth gnome-keyring \
    && (apt-get install -y --no-install-recommends fonts-adwaita || true) \
    && rm -rf /var/lib/apt/lists/*
# Accessibility bus, used by dev/a11y.js to click through the settings window.
RUN apt-get update && apt-get install -y --no-install-recommends at-spi2-core gir1.2-atspi-2.0 \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -m tester
USER tester
ENV XDG_RUNTIME_DIR=/tmp/runtime-tester
