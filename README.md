# Claude Quota for GNOME Shell

A GNOME Shell extension that shows how much of your Claude subscription quota is left. The top bar shows two
small stacked bars: the **current session** (5 hours) on top and the **weekly limit** below. The fill shows how
much quota you have used. A thin marker shows how much of the time window has passed. If the fill stays behind
the marker, your quota will last until the reset.

![Popup with the current session at 42% and the weekly limit at 63%](docs/popup.png)

You don't need Claude Code on your system. The extension installs the official Claude Code into a
[bubblewrap](https://github.com/containers/bubblewrap) sandbox with its own folder and reads the quota from there.

## Reading the bars

![Five states of the top bar](docs/panel.png)

| | |
|---|---|
| **Top bar** | Current session (5-hour window) |
| **Bottom bar** | Weekly limit, all models |
| **Fill** | Quota used |
| **White marker** | Time passed in the window. If the fill goes past the marker, you are using quota faster than time passes. |
| **Colour** | Yellow from 80% used, red from 90% (adjustable in Settings) |
| **Popup** | Used and left in percent, time until the reset, and the reset time |

## Requirements

- GNOME Shell 46 to 50, for example Ubuntu 24.04 LTS to 26.04 LTS or Fedora 40 to 44 (tested on 46 and 50).
- `bubblewrap`, and `curl` or `wget`. On Ubuntu: `sudo apt install bubblewrap curl`
- A Claude subscription with usage limits, such as Pro or Max.
- About 300 MB of disk space for Claude Code.

## Install

```sh
git clone https://github.com/stcz/gnome-shell-extension-claude-quota-standalone.git
cd gnome-shell-extension-claude-quota-standalone
./install.sh
```

On Wayland, GNOME loads newly installed extensions at login. Log out and back in, then enable it:

```sh
gnome-extensions enable claude-quota@stcz.github.io
```

## Set up

Open the settings: click the bars, then **Settings**. Or run `gnome-extensions prefs claude-quota@stcz.github.io`.

1. **Install** downloads Claude Code into the sandbox with Anthropic's official installer.
2. **Sign in** opens claude.ai in your browser. Approve the sign-in there. If the page shows a code, paste it
   into the field in Settings.

The bars fill in within a few seconds. After that the extension updates every 5 minutes, and whenever you open the
popup and the data is more than a minute old.

![Settings window](docs/settings.png)

Settings also has options to show the remaining session quota as text next to the bars, change the refresh
interval, and set the yellow and red thresholds.

## How it works

The quota is the same data that claude.ai shows under Settings › Usage. Anthropic offers no official API for it.
Anthropic's terms also don't allow other apps to sign in to claude.ai or to store Claude session tokens. So this
extension doesn't sign in itself. Instead:

- `claude-sandbox.sh` runs the unmodified Claude Code in bubblewrap. Its home folder is
  `~/.local/share/claude-quota/sandbox`. It sees the system read-only, has network access, and can't see your home
  folder or your session (no D-Bus, no display).
- The sign-in happens in Claude Code's own flow. Claude Code stores its login inside the sandbox folder, as it would
  in a normal install. The extension never reads it.
- Every few minutes the extension runs `claude -p /usage`. This takes about a second and uses no quota. The extension
  then reads the session and weekly lines from the output.
- Claude Code in the sandbox updates itself. Its login is separate from any other Claude Code you use.

## Update and uninstall

To update, run `git pull && ./install.sh`.

To uninstall, first click **Remove** in Settings. This deletes Claude Code and its sign-in, which is the same as
running `rm -rf ~/.local/share/claude-quota`. Then run:

```sh
gnome-extensions uninstall claude-quota@stcz.github.io
```

## Troubleshooting

- **The popup shows a message instead of bars.** It names the problem: bubblewrap is missing, Claude Code isn't set
  up, or Claude Code reported no quota. The last one usually means you aren't signed in with a subscription.
- **Check the sandbox by hand:**
  ```sh
  sh ~/.local/share/gnome-shell/extensions/claude-quota@stcz.github.io/claude-sandbox.sh usage
  ```
  This prints the JSON that Claude Code returns. You can also pass `status`, `login` or `logout` instead of `usage`.
- **Shell log:** `journalctl -f -o cat /usr/bin/gnome-shell`
- The extension reads text that Claude Code prints. If a Claude Code update changes that text, the popup says that
  no quota was found. Please open an issue in that case.

## Development

| Path | Purpose |
|---|---|
| `src/extension.js` | Top bar bars, popup and refresh timer |
| `src/prefs.js` | Settings window: install, sign in, options |
| `src/sandbox.js` | Runs the sandbox script and parses the `/usage` output |
| `src/claude-sandbox.sh` | The bubblewrap wrapper around Claude Code |
| `dev/` | Test setup: headless GNOME Shell in Docker |

The test setup runs a real GNOME Shell without a display and installs the extension with `install.sh`.
`FAKE_CLAUDE=1` replaces Claude Code with `dev/fake-claude.sh`, so no account is needed.

```sh
docker build -t claude-quota-gnome:26.04 dev                                   # GNOME 50
docker build --build-arg UBUNTU=24.04 -t claude-quota-gnome:24.04 dev          # GNOME 46
FAKE_CLAUDE=1 MONITOR=2560x1600 dev/run.sh shots    # start the shell (IMAGE=... picks the version)
dev/screenshots.sh                                  # the images in docs/, written to shots/
dev/shell.sh eval 'Main.panel.statusArea["claude-quota@stcz.github.io"]._usage'
docker logs cq-shell                                # shell log
```

`dev/run.sh` relaxes Docker's seccomp, AppArmor and `/proc` restrictions so bubblewrap can run inside the test
container. Use these options only for testing.

## Disclaimer

This is an independent project. It is not affiliated with or endorsed by Anthropic. It installs and runs the
unmodified Claude Code, which is subject to Anthropic's terms.

## License

[MIT](LICENSE)
