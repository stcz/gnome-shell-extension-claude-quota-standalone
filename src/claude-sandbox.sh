#!/bin/sh
# Runs Claude Code isolated with bubblewrap, only to read the subscription quota.
# The sandbox has its own home (default ~/.local/share/claude-quota/sandbox), sees
# the system read-only and nothing of the user's files; only the network is shared.
#
# Usage: claude-sandbox.sh install | login | status | usage | logout | uninstall
set -eu

SANDBOX_HOME=${CLAUDE_QUOTA_SANDBOX:-${XDG_DATA_HOME:-$HOME/.local/share}/claude-quota/sandbox}

sandbox() {
    mkdir -p "$SANDBOX_HOME"
    bwrap \
        --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
        --symlink usr/bin /bin --symlink usr/sbin /sbin \
        --ro-bind /etc /etc --ro-bind-try /run/systemd/resolve /run/systemd/resolve \
        --proc /proc --dev /dev --tmpfs /tmp \
        --bind "$SANDBOX_HOME" /home/claude \
        --unshare-all --share-net --die-with-parent --new-session \
        --clearenv --setenv HOME /home/claude --setenv LANG C.UTF-8 \
        --setenv PATH /home/claude/.local/bin:/usr/bin \
        "$@"
}

case ${1:-} in
    install)   # Anthropic's official installer, run inside the sandbox
        sandbox sh -c 'if command -v curl >/dev/null; then curl -fsSL https://claude.ai/install.sh
                       else wget -qO- https://claude.ai/install.sh; fi | bash' ;;
    login)     sandbox claude auth login --claudeai ;;
    status)    sandbox claude auth status --json ;;
    usage)     sandbox claude -p /usage --output-format json </dev/null ;;
    logout)    sandbox claude auth logout ;;
    uninstall) rm -rf "$SANDBOX_HOME" ;;
    *) echo "usage: $0 install|login|status|usage|logout|uninstall" >&2; exit 2 ;;
esac
