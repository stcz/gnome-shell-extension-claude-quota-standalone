// Drives the settings window through the accessibility bus (test only).
// gjs -m a11y.js dump | click <button name> | type <entry name> <text>
import Atspi from 'gi://Atspi';

Atspi.init();
function* walk(node) {
    yield node;
    for (let i = 0; i < node.get_child_count(); i++) {
        const child = node.get_child_at_index(i);
        if (child)
            yield* walk(child);
    }
}
const desktop = Atspi.get_desktop(0);
const nodes = [...walk(desktop)];
const find = (role, name) => nodes.find(n => [role, `push ${role}`].includes(n.get_role_name()) && n.get_name() === name);
const [cmd, a, b] = ARGV;
if (cmd === 'dump') {
    for (const n of nodes)
        if (n.get_name() || /button|entry|text/.test(n.get_role_name()))
            print(`${n.get_role_name()}: ${n.get_name()}`);
} else if (cmd === 'click') {
    const button = find('button', a);
    if (!button)
        throw new Error(`no button "${a}"`);
    button.do_action(0);
} else if (cmd === 'type') {
    const entry = nodes.find(n => /text|entry/.test(n.get_role_name()) && n.get_name() === a);
    if (!entry)
        throw new Error(`no entry "${a}"`);
    entry.set_text_contents(b);
}
if (cmd === 'actions' || cmd === 'act') {
    const node = nodes.find(n => n.get_name() === a && n.get_n_actions?.() > 0);
    if (!node)
        throw new Error(`nothing named "${a}" with actions`);
    const names = [...Array(node.get_n_actions()).keys()].map(i => node.get_action_name(i));
    if (cmd === 'actions')
        print(`${node.get_role_name()}: ${names.join(', ')}`);
    else
        node.do_action(names.indexOf(b));
}
if (cmd === 'focus') {
    const node = nodes.find(n => n.get_role_name() === 'text' && n.get_name() === a);
    if (!node)
        throw new Error(`no text field "${a}"`);
    node.grab_focus();
}
// Types text as key presses through Mutter's remote desktop API ("\n" = Enter).
if (cmd === 'keys') {
    const {default: Gio} = await import('gi://Gio');
    const {default: GLib} = await import('gi://GLib');
    const call = (path, iface, method, params = null) => Gio.DBus.session.call_sync('org.gnome.Mutter.RemoteDesktop',
        path, `org.gnome.Mutter.RemoteDesktop${iface}`, method, params, null, 0, -1, null);
    const [session] = call('/org/gnome/Mutter/RemoteDesktop', '', 'CreateSession').deepUnpack();
    call(session, '.Session', 'Start');
    for (const ch of a.replace(/\\n/g, '\n')) {
        const sym = ch === '\n' ? 0xff0d : ch.charCodeAt(0);
        for (const pressed of [true, false])
            call(session, '.Session', 'NotifyKeyboardKeysym', new GLib.Variant('(ub)', [sym, pressed]));
    }
    call(session, '.Session', 'Stop');
}
