// Talks to the official Claude Code, which runs in a bubblewrap sandbox (claude-sandbox.sh),
// and reads the subscription quota from its /usage command. Used by extension.js and prefs.js.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

export const SANDBOX_HOME = GLib.build_filenamev([GLib.get_user_data_dir(), 'claude-quota', 'sandbox']);
const CLAUDE = GLib.build_filenamev([SANDBOX_HOME, '.local', 'bin', 'claude']);

export const hasBubblewrap = () => GLib.find_program_in_path('bwrap') !== null;

// Version of the Claude Code in the sandbox, or null if it is not installed.
// The installer links .local/bin/claude to .../versions/<version> (a path inside the sandbox).
export function installedVersion() {
    try {
        return GLib.path_get_basename(GLib.file_read_link(CLAUDE));
    } catch {
        return GLib.file_test(CLAUDE, GLib.FileTest.EXISTS) ? 'unknown version' : null;
    }
}

// Starts `claude-sandbox.sh <command>` with stdout and stderr piped.
export function spawn(dir, command, flags = Gio.SubprocessFlags.NONE) {
    const launcher = new Gio.SubprocessLauncher({
        flags: flags | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
    });
    launcher.setenv('CLAUDE_QUOTA_SANDBOX', SANDBOX_HOME, true);
    return launcher.spawnv(['sh', GLib.build_filenamev([dir, 'claude-sandbox.sh']), command]);
}

// Runs a command to the end and returns its output. Throws with the last line of stderr if it fails.
export async function run(dir, command, cancellable = null) {
    const proc = spawn(dir, command);
    const id = cancellable?.connect(() => proc.force_exit());
    try {
        const [stdout, stderr] = await proc.communicate_utf8_async(null, cancellable);
        if (!proc.get_successful())
            throw new Error(stderr.trim().split('\n').pop() || `claude-sandbox.sh ${command} failed`);
        return stdout;
    } finally {
        if (id)
            cancellable.disconnect(id);
    }
}

// `claude auth status` exits with 1 when signed out, but prints the JSON either way.
export async function status(dir) {
    const proc = spawn(dir, 'status');
    const [stdout, stderr] = await proc.communicate_utf8_async(null, null);
    try {
        return JSON.parse(stdout);
    } catch {
        throw new Error(stderr.trim().split('\n').pop() || 'Could not read the sign-in status');
    }
}

// Returns {five_hour, seven_day}, each {utilization: percent used, resets_at: unix seconds or null}.
export async function usage(dir, cancellable = null) {
    if (!hasBubblewrap())
        throw new Error('bubblewrap (bwrap) is not installed.');
    if (!installedVersion())
        throw new Error('Claude Code is not set up yet. Open Settings.');
    const result = JSON.parse(await run(dir, 'usage', cancellable)).result ?? '';
    const quota = parseUsage(result);
    if (!quota.five_hour && !quota.seven_day)
        throw new Error('Claude Code reported no quota. Sign in with your Claude subscription in Settings.');
    return quota;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PATTERNS = {
    five_hour: /^Current session: (\d+)% used.*?resets (.+?)(?: \(([^)]+)\))?$/m,
    seven_day: /^Current week \(all models\): (\d+)% used.*?resets (.+?)(?: \(([^)]+)\))?$/m,
};

// Parses the text /usage prints, for example:
//   Current session: 40% used · 1h 5m of 5h · resets Dec 18, 2am (Europe/Berlin)
//   Current week (all models): 36% used · day 7 of 7 · resets Dec 18, 4am (Europe/Berlin)
export function parseUsage(text, now = GLib.DateTime.new_now_local()) {
    const quota = {};
    for (const [key, re] of Object.entries(PATTERNS)) {
        const m = text.match(re);
        if (m)
            quota[key] = {utilization: Number(m[1]), resets_at: parseReset(m[2], m[3], now)};
    }
    return quota;
}

// "Dec 18, 2am" or "2:30pm" in the named time zone: the next such moment after now.
function parseReset(text, tzName, now) {
    const m = text.match(/^(?:([A-Z][a-z]{2}) (\d{1,2}), )?(\d{1,2})(?::(\d{2}))?(am|pm)$/);
    if (!m)
        return null;
    const tz = (tzName && GLib.TimeZone.new_identifier(tzName)) || GLib.TimeZone.new_local();
    const today = now.to_timezone(tz);
    const hour = Number(m[3]) % 12 + (m[5] === 'pm' ? 12 : 0);
    let t = GLib.DateTime.new(tz, today.get_year(),
        m[1] ? MONTHS.indexOf(m[1]) + 1 : today.get_month(),
        m[1] ? Number(m[2]) : today.get_day_of_month(),
        hour, Number(m[4] ?? 0), 0);
    if (t.compare(now) < 0)
        t = m[1] ? t.add_years(1) : t.add_days(1);
    return t.to_unix();
}
