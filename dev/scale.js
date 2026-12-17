// gjs dev/scale.js <scale> — sets the scale of the (only) monitor via Mutter's DisplayConfig D-Bus API.
const {Gio, GLib} = imports.gi;
const scale = parseFloat(ARGV[0] ?? '2');
const call = (method, params) => Gio.DBus.session.call_sync('org.gnome.Mutter.DisplayConfig',
    '/org/gnome/Mutter/DisplayConfig', 'org.gnome.Mutter.DisplayConfig', method, params, null, 0, -1, null);
const [serial, monitors] = call('GetCurrentState', null).deepUnpack();
const [[connector], modes] = monitors[0];
const mode = modes.find(m => m[6]['is-current']?.deepUnpack()) ?? modes[0];
print(`connector ${connector}, mode ${mode[0]}, supported scales ${mode[5]}`);
call('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})',
    [serial, 1, [[0, 0, scale, 0, true, [[connector, mode[0], {}]]]], {}]));
