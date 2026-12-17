// Settings: set up Claude Code in its sandbox, sign in, and choose panel options.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import * as Sandbox from './sandbox.js';

Gio._promisify(Gio.Subprocess.prototype, 'wait_async');
Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async');

const PLANS = {pro: 'Claude Pro', max: 'Claude Max', team: 'Claude Team', enterprise: 'Claude Enterprise'};

export default class ClaudeQuotaPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        window.add(page);
        window.set_default_size(640, 620);
        const toast = title => window.add_toast(new Adw.Toast({title, timeout: 5}));

        // Claude Code in the sandbox, and the account
        const setup = new Adw.PreferencesGroup({
            title: 'Claude Code',
            description: 'Claude Quota reads your quota with the official Claude Code. It runs in a ' +
                'bubblewrap sandbox with its own folder and cannot see your files.',
        });
        page.add(setup);
        const install = new Adw.ActionRow({title: 'Claude Code in the sandbox'});
        const installButton = new Gtk.Button({valign: Gtk.Align.CENTER});
        install.add_suffix(installButton);
        setup.add(install);
        const account = new Adw.ActionRow();
        const accountButton = new Gtk.Button({valign: Gtk.Align.CENTER});
        account.add_suffix(accountButton);
        setup.add(account);
        const codeRow = new Adw.EntryRow({
            title: 'Paste the code here if the browser shows one', show_apply_button: true, visible: false,
        });
        setup.add(codeRow);

        // Panel options
        const panel = new Adw.PreferencesGroup({title: 'Panel'});
        page.add(panel);
        const spinRow = (key, title, subtitle, lower, upper) => {
            const row = new Adw.SpinRow({
                title, subtitle, adjustment: new Gtk.Adjustment({lower, upper, step_increment: 1}),
            });
            settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
            panel.add(row);
        };
        const percentage = new Adw.SwitchRow({
            title: 'Show percentage', subtitle: 'Remaining session quota next to the bars',
        });
        settings.bind('show-percentage', percentage, 'active', Gio.SettingsBindFlags.DEFAULT);
        panel.add(percentage);
        spinRow('refresh-interval', 'Refresh interval', 'Minutes between updates', 1, 60);
        spinRow('warning-threshold', 'Yellow from', 'Percent of the quota used', 1, 100);
        spinRow('critical-threshold', 'Red from', 'Percent of the quota used', 1, 100);

        let signedIn = false;
        let login = null; // the running `claude auth login`
        let closed = false;

        const update = async () => {
            const version = Sandbox.installedVersion();
            installButton.visible = Sandbox.hasBubblewrap();
            install.subtitle = !Sandbox.hasBubblewrap()
                ? 'bubblewrap is missing. Install it, for example: sudo apt install bubblewrap'
                : version ? `Installed (${version})` : 'Not installed. Downloads about 300 MB from claude.ai.';
            installButton.label = version ? 'Remove' : 'Install';
            installButton.css_classes = [version ? 'destructive-action' : 'suggested-action'];
            account.visible = !!version;
            if (!version)
                return;

            accountButton.visible = false;
            try {
                const status = await Sandbox.status(this.path);
                signedIn = status.loggedIn && status.authMethod === 'claude.ai';
                if (signedIn) {
                    const until = status.loginExpiresAt &&
                        GLib.DateTime.new_from_iso8601(status.loginExpiresAt, null)?.to_local().format('%x');
                    account.title = status.email ?? 'Signed in';
                    account.subtitle = [PLANS[status.subscriptionType] ?? status.subscriptionType,
                        until && `signed in until ${until}`].filter(Boolean).join(' · ');
                } else {
                    account.title = 'Sign in with your Claude account';
                    account.subtitle = 'Opens claude.ai in your browser';
                }
                accountButton.label = signedIn ? 'Sign out' : 'Sign in';
                accountButton.css_classes = signedIn ? [] : ['suggested-action'];
                accountButton.visible = true;
            } catch (e) {
                account.title = 'Could not read the sign-in status';
                account.subtitle = e.message;
            }
        };

        installButton.connect('clicked', async () => {
            installButton.sensitive = false;
            try {
                if (Sandbox.installedVersion()) {
                    await Sandbox.run(this.path, 'uninstall');
                    toast('Claude Code and its sign-in were removed');
                } else {
                    installButton.label = 'Installing…';
                    await Sandbox.run(this.path, 'install');
                    toast('Claude Code installed');
                }
            } catch (e) {
                toast(e.message);
            }
            installButton.sensitive = true;
            await update();
        });

        accountButton.connect('clicked', async () => {
            if (signedIn) {
                await Sandbox.run(this.path, 'logout').catch(e => toast(e.message));
                await update();
                return;
            }
            // `claude auth login` prints a claude.ai URL, then waits for the browser
            // or for a code pasted on its stdin.
            accountButton.sensitive = false;
            account.subtitle = 'Starting…';
            login = Sandbox.spawn(this.path, 'login', Gio.SubprocessFlags.STDIN_PIPE);
            const out = new Gio.DataInputStream({base_stream: login.get_stdout_pipe()});
            const readUrl = async () => {
                for (;;) {
                    const [line] = await out.read_line_async(GLib.PRIORITY_DEFAULT, null);
                    if (line === null)
                        return;
                    const url = new TextDecoder().decode(line).match(/https:\/\/\S+/)?.[0];
                    if (!url)
                        continue;
                    codeRow.visible = true;
                    try {
                        Gio.AppInfo.launch_default_for_uri(url, null);
                        account.subtitle = 'Finish signing in in your browser';
                    } catch {
                        account.subtitle = `Open this link in your browser: ${url}`;
                        account.subtitle_selectable = true;
                    }
                }
            };
            readUrl().catch(() => {});
            try {
                await login.wait_async(null);
            } catch {}
            if (closed)
                return;
            if (!login.get_successful())
                toast('Sign-in did not finish');
            login = null;
            codeRow.visible = false;
            account.subtitle_selectable = false;
            accountButton.sensitive = true;
            await update();
        });

        // Apply button or Enter: hand the code to `claude auth login`.
        const sendCode = () => {
            const code = codeRow.text.trim();
            codeRow.text = '';
            if (login && code)
                login.get_stdin_pipe().write_all(new TextEncoder().encode(`${code}\n`), null);
        };
        codeRow.connect('apply', sendCode);
        codeRow.connect('entry-activated', sendCode);

        window.connect('close-request', () => {
            closed = true;
            login?.force_exit();
            return false;
        });
        update();
    }
}
