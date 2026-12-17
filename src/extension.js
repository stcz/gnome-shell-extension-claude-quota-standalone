// Claude Quota: the Claude subscription quota as two stacked bars in the top bar.
// Top bar: current session (5 h). Bottom bar: weekly limit.
// Fill = quota used. Marker = how much of the window's time has passed.
import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Sandbox from './sandbox.js';

const HOUR = 3600;
const LIMITS = [
    {key: 'five_hour', title: 'Current session', span: 5 * HOUR},
    {key: 'seven_day', title: 'Weekly · all models', span: 7 * 24 * HOUR},
];

// Fraction of the window that has passed (0..1), or null if the reset time is unknown.
function timeElapsed(limit, entry) {
    if (!entry.resets_at)
        return null;
    const left = entry.resets_at - Date.now() / 1000;
    return Math.min(1, Math.max(0, 1 - left / limit.span));
}

function formatDuration(seconds) {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor(seconds % 86400 / 3600);
    const m = Math.floor(seconds % 3600 / 60);
    return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

function setColor(cr, c, alpha = 1) {
    cr.setSourceRGBA(c.red / 255, c.green / 255, c.blue / 255, c.alpha / 255 * alpha);
}

function roundedRect(cr, x, y, w, h) {
    const r = h / 2;
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    cr.arc(x + r, y + r, r, Math.PI / 2, 3 * Math.PI / 2);
    cr.closePath();
}

// Draws one bar per entry, stacked. An entry is {used: percent, time: 0..1 or null, level}.
// The track and marker use the text colour; -cq-<level>-color in stylesheet.css colours the fill.
function drawBars(area, entries) {
    const cr = area.get_context();
    const [w, h] = area.get_surface_size();
    const node = area.get_theme_node();
    const fg = node.get_foreground_color();
    const color = name => {
        const [found, c] = node.lookup_color(`-cq-${name}-color`, false);
        return found ? c : fg;
    };
    const n = entries.length;
    const barH = h / (n + (n - 1) * 0.8 + 0.8);
    const over = barH * 0.4, gap = barH * 0.8;
    const markW = Math.max(1, Math.round(barH * 0.35));

    entries.forEach(({used, time, level}, i) => {
        const y = over + i * (barH + gap);
        roundedRect(cr, 0, y, w, barH);
        setColor(cr, fg, 0.28);
        cr.fill();
        if (used > 0) {
            roundedRect(cr, 0, y, Math.max(barH, w * used / 100), barH);
            setColor(cr, color(level));
            cr.fill();
        }
        if (time === null)
            return;
        // Time marker: cut a small gap into the bar, then draw a line sticking out above and below.
        const x = Math.min(w - markW, Math.max(0, Math.round(w * time - markW / 2)));
        cr.setOperator(Cairo.Operator.CLEAR);
        cr.rectangle(x - markW, y, markW * 3, barH);
        cr.fill();
        cr.setOperator(Cairo.Operator.OVER);
        setColor(cr, fg);
        cr.rectangle(x, y - over, markW, barH + 2 * over);
        cr.fill();
    });
    cr.$dispose();
}

function verticalBox(params) {
    const box = new St.BoxLayout(params);
    if ('orientation' in box) // GNOME 48+
        box.orientation = Clutter.Orientation.VERTICAL;
    else
        box.vertical = true;
    return box;
}

const QuotaIndicator = GObject.registerClass(
class QuotaIndicator extends PanelMenu.Button {
    _init(ext) {
        super._init(0.5, 'Claude Quota');
        this._ext = ext;
        this._settings = ext.getSettings();
        this._clock = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._cancellable = new Gio.Cancellable();
        this._usage = {};
        this._error = null;
        this._updated = 0;

        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._bars = new St.DrawingArea({style_class: 'cq-panel-bars', y_align: Clutter.ActorAlign.CENTER});
        this._bars.connect('repaint', area => drawBars(area, LIMITS.map(l => this._entry(l))));
        this._label = new St.Label({style_class: 'cq-panel-label', y_align: Clutter.ActorAlign.CENTER});
        box.add_child(this._bars);
        box.add_child(this._label);
        this.add_child(box);

        this._rows = LIMITS.map(limit => this._addRow(limit));
        this._message = new St.Label({style_class: 'cq-row cq-message'});
        this._message.clutter_text.line_wrap = true;
        this.menu.box.add_child(this._message);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const refresh = this.menu.addAction('Refresh', () => this.refresh());
        this._updatedLabel = new St.Label({
            style_class: 'cq-dim', opacity: 170, x_expand: true, x_align: Clutter.ActorAlign.END,
        });
        refresh.add_child(this._updatedLabel);
        this.menu.addAction('Settings', () => ext.openPreferences());

        // Fresh countdowns on open; fetch again if the data is old or there was an error.
        this.menu.connect('open-state-changed', (menu, open) => {
            if (!open)
                return;
            this.sync();
            if (this._error || Date.now() - this._updated > 60_000)
                this.refresh();
        });
        this.sync();
    }

    _addRow(limit) {
        // A plain box rather than a menu item: inactive menu items are drawn dimmed.
        const box = verticalBox({style_class: 'cq-row', x_expand: true});
        const header = new St.BoxLayout();
        const value = new St.Label({style_class: 'cq-value'});
        header.add_child(new St.Label({text: limit.title, x_expand: true}));
        header.add_child(value);
        const bar = new St.DrawingArea({style_class: 'cq-menu-bar', x_expand: true});
        bar.connect('repaint', area => drawBars(area, [this._entry(limit)]));
        const detail = new St.Label({style_class: 'cq-dim', opacity: 170});
        box.add_child(header);
        box.add_child(bar);
        box.add_child(detail);
        this.menu.box.add_child(box);
        return {limit, box, value, bar, detail};
    }

    _entry(limit) {
        const e = this._usage[limit.key];
        if (!e)
            return {used: 0, time: null, level: 'normal'};
        const used = e.utilization;
        const level = used >= this._settings.get_int('critical-threshold') ? 'critical'
            : used >= this._settings.get_int('warning-threshold') ? 'warning' : 'normal';
        return {used, time: timeElapsed(limit, e), level};
    }

    _clockTime(unix, withDay) {
        const time = this._clock.get_string('clock-format') === '12h' ? '%-l:%M %p' : '%H:%M';
        return GLib.DateTime.new_from_unix_local(unix).format(withDay ? `%a ${time}` : time);
    }

    sync() {
        const session = this._usage.five_hour;
        this._label.visible = this._settings.get_boolean('show-percentage') && !!session;
        this._label.text = session ? `${Math.round(100 - session.utilization)}%` : '';
        this._bars.opacity = this._error ? 120 : 255;
        this._bars.queue_repaint();

        for (const {limit, box, value, bar, detail} of this._rows) {
            const e = this._usage[limit.key];
            box.visible = !!e;
            if (!e)
                continue;
            let text = `${Math.round(100 - e.utilization)}% left`;
            if (e.resets_at) {
                const left = Math.max(0, e.resets_at - Date.now() / 1000);
                text += ` · resets in ${formatDuration(left)} (${this._clockTime(e.resets_at, left > 86400)})`;
            }
            value.text = `${Math.round(e.utilization)}% used`;
            detail.text = text;
            bar.queue_repaint();
        }

        this._message.visible = !!this._error;
        this._message.text = this._error ?? '';
        const minutes = Math.floor((Date.now() - this._updated) / 60_000);
        this._updatedLabel.text = !this._updated ? '' : minutes < 1 ? 'updated just now' : `updated ${minutes} min ago`;
    }

    async refresh() {
        if (this._busy)
            return;
        this._busy = true;
        let usage = null, error = null;
        try {
            usage = await Sandbox.usage(this._ext.path, this._cancellable);
        } catch (e) {
            error = e.message;
        }
        this._busy = false;
        if (this._cancellable.is_cancelled())
            return; // destroyed meanwhile
        if (usage) {
            this._usage = usage;
            this._updated = Date.now();
        }
        this._error = error;
        this.sync();
    }

    stop() {
        this._cancellable.cancel();
    }
});

export default class ClaudeQuotaExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new QuotaIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._settings.connectObject(
            'changed::refresh-interval', () => this._schedule(),
            'changed', () => this._indicator.sync(),
            this);
        this._schedule();
    }

    // Fetches now, then every refresh-interval minutes.
    _schedule() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,
            this._settings.get_int('refresh-interval') * 60, () => {
                this._indicator.refresh();
                return GLib.SOURCE_CONTINUE;
            });
        this._indicator.refresh();
    }

    disable() {
        GLib.source_remove(this._timer);
        this._timer = 0;
        this._settings.disconnectObject(this);
        this._settings = null;
        this._indicator.stop();
        this._indicator.destroy();
        this._indicator = null;
    }
}
