// Settings window (same layout as Google Meet ISO's): sidebar plus grouped rows. Every control saves straight away.
import type { DeviceState, LogLine, Settings, UpdateState } from '../shared/types';
import { button, h, icon, iconButton, popup, textField, toggle, type Child } from '@neriftafu/app-core/ui/kit';
import { toast, vt } from './store';

let s: Settings;
let pane = 'servers';
const call = async <T,>(n: string, ...a: unknown[]): Promise<T> => { const r = await vt.call(n, ...a); if (!r.ok && r.error) toast(r.error, 'bad'); return r.value as T; };
const set = async (p: Partial<Settings>) => { const n = await call<Settings>('setSettings', p); if (n) s = n; else void render(); };
/** Set on the show PC: choosing its files and folders, and (from another device) anything that could run programs on it. */
const away = !!vt.web;
const locked = !!vt.web && !vt.web.local;
const only = (v: string) => h('span.s-dim', `${v}${v ? '  ·  ' : ''}Set on the show PC`);

const row = (label: Child, ctrl: Child | Child[], note = '') => h('div.s-row', h('div.s-label', h('div', label, note ? h('div.s-cap', note) : null)), h('div.s-ctrl', ...(Array.isArray(ctrl) ? ctrl : [ctrl])));
const section = (t: string, rows: Child[], sub = '') => h('section.s-section', h('div.s-head', h('h2', t), sub ? h('p', sub) : null), h('div.s-group', ...rows));
const tog = (v: boolean, fn: (v: boolean) => void) => toggle(v, fn, { cls: 's-switch' }).el;
function field(v: string | number, fn: (v: string) => void, cls = ''): HTMLInputElement {
  const i = h('input.s-field', { type: 'text', spellcheck: 'false' }) as HTMLInputElement;
  if (cls) i.className += ' ' + cls;
  i.value = String(v);
  i.addEventListener('change', () => fn(i.value.trim()));
  i.addEventListener('keydown', (e) => e.key === 'Enter' && i.blur());
  return i;
}
function num(v: number, min: number, max: number, fn: (n: number) => void): HTMLInputElement {
  const i = field(v, (t) => { const n = Math.min(max, Math.max(min, Math.round(Number(t)))); if (!Number.isFinite(n)) { i.value = String(v); return; } i.value = String(n); fn(n); }, 'num');
  return i;
}
const sbtn = (label: string, fn: () => void) => { const b = h('button.s-btn', label) as HTMLButtonElement; b.addEventListener('click', fn); return b; };

/** Sound outputs on this PC, by name (ids differ between windows). */
async function outputs(): Promise<HTMLElement> {
  const list = (await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? []).filter((d) => d.kind === 'audiooutput' && d.label && !['default', 'communications'].includes(d.deviceId)).map((d) => d.label);
  const names = [...new Set(list)];
  if (s.previewOutput && !names.includes(s.previewOutput)) names.unshift(s.previewOutput);
  return popup([{ value: '', label: 'Windows default' }, ...names.map((n) => ({ value: n, label: list.includes(n) ? n : `${n} (not connected)` }))], s.previewOutput, (v) => void set({ previewOutput: v })).el;
}

const PANES: Record<string, { label: string; icon: string; build: () => Promise<HTMLElement[]> | HTMLElement[] }> = {
  servers: { label: 'Servers', icon: 'database', build: async () => {
    const st = await call<DeviceState[]>('deviceStates');
    const edit = (n: number, p: Partial<Settings['devices'][number]>) => {
      const list = structuredClone(s.devices);
      if (p.name !== undefined && (!p.name || list.some((d, k) => k !== n && d.name === p.name))) return void render();
      Object.assign(list[n], p);
      void set({ devices: list }).then(render);
    };
    const cards = s.devices.map((d, n) => {
      const x = st.find((y) => y.name === d.name);
      return section(d.name, [
        row(h('span', h(`span.dot.${x?.connected ? 'ok' : 'bad'}`), `  ${x?.connected ? `CasparCG ${x.version}` : x?.error || 'Connecting'}`), s.devices.length > 1 ? sbtn('Remove', () => void set({ devices: s.devices.filter((_, k) => k !== n) }).then(render)) : null),
        row('Name', field(d.name, (v) => edit(n, { name: v })), 'Rundowns refer to servers by this name'),
        row('Address', field(d.host, (v) => edit(n, { host: v || '127.0.0.1' }))), row('Port', num(d.port, 1, 65535, (v) => edit(n, { port: v }))),
        row('Media folder', away ? only(d.media || 'Found automatically') : [h('span.s-dim', d.media || 'Found automatically'), sbtn('Choose…', () => void call<string>('browseFolder').then((f) => { if (f) edit(n, { media: f }); })), d.media ? sbtn('Reset', () => edit(n, { media: '' })) : null], 'Where previews read clips from. Found automatically when the server is on this PC'),
        row('Thumbnails from', field(d.scanner ?? '', (v) => edit(n, { scanner: v })), 'Media scanner address. Empty = port 8000 on the server'),
        row('Preview channel (F8)', num(d.preview, 0, 99, (v) => edit(n, { preview: v })), '0 makes F8 use the local preview'),
        row('Shadow server', tog(d.shadow, (v) => edit(n, { shadow: v })), 'Repeats every rundown command on this server too'),
      ]);
    });
    return [...cards, h('div.s-footer-actions', sbtn('Add server', () => { let k = s.devices.length + 1; while (s.devices.some((d) => d.name === `Server ${k}`)) k++; void set({ devices: [...s.devices, { name: `Server ${k}`, host: '127.0.0.1', port: 5250, preview: 0, shadow: false }] }).then(render); }))];
  } },
  playback: { label: 'Playback', icon: 'play', build: async () => [
    section('Transport', [row('Skip length (seconds)', num(s.skipSeconds, 1, 600, (v) => void set({ skipSeconds: v })), 'Used by back and forward')]),
    section('Clip preview', [row('Sound output', away ? only(s.previewOutput || 'Windows default') : await outputs(), away ? 'Here, preview sound plays on this device' : 'Where preview sound plays. It stays silent if this is unplugged'), row('ffmpeg', away ? only(s.ffmpeg || 'Found automatically') : [h('span.s-dim', s.ffmpeg || 'Found automatically'), sbtn('Choose…', () => void call<string>('browseExe').then((f) => { if (f) void set({ ffmpeg: f }).then(render); })), s.ffmpeg ? sbtn('Reset', () => void set({ ffmpeg: '' }).then(render)) : null], 'Makes small preview copies of clips this PC cannot play directly, such as ProRes')], 'Previews play the file itself. They do not use the server.'),
  ] },
  rundown: { label: 'Rundown', icon: 'list', build: () => [section('Rundown', [
    row('Compact rows', tog(s.compact, (v) => void set({ compact: v }))), row('Mark items as used', tog(s.markUsed, (v) => void set({ markUsed: v }))),
    row('Preview after auto step', tog(s.autoStepPreview, (v) => void set({ autoStepPreview: v }))), row('Ask before Clear Channel (F12)', tog(s.confirmClear, (v) => void set({ confirmClear: v }))),
  ]), section('Shell commands', [row('Allow Shell Command items', locked ? only(s.allowShell ? 'On' : 'Off') : tog(s.allowShell, (v) => void set({ allowShell: v })), 'They can run any program on this PC. Leave off unless you trust the rundowns you open')])] },
  web: { label: 'Web Interface', icon: 'globe', build: async () => {
    const w = await call<{ state: string; addresses: string[] }>('webInfo');
    if (locked) return [section('Web interface', [row('Web interface', only('On')), row('Allow other devices', only(s.web.lan ? 'On' : 'Off')), row('Access code', only(''))])];
    const put = (p: Partial<Settings['web']>) => void set({ web: { ...s.web, ...p } }).then(later);
    return [section('Web interface', [
      row('Web interface', tog(s.web.enabled, (v) => put({ enabled: v })), w.state), row('Port', num(s.web.port, 1024, 65535, (v) => put({ port: v })), away ? 'This page stops working when the port changes' : ''),
      row('Allow other devices', tog(s.web.lan, (v) => put({ lan: v })), 'Phones, tablets and computers on this network. Windows may ask to allow it'),
      row('Access code', [field(s.web.code, (v) => { if (v === s.web.code) return; if (v.length < 6) { toast('Use at least 6 characters', 'bad'); return void render(); } put({ code: v }); toast('Access code changed'); }, 's-code'), away ? null : sbtn('Random', () => void call<Settings>('webNewCode').then((x) => { s = x; void render(); }))], away ? 'At least 6 characters. Changing it signs every device out, including this one' : 'At least 6 characters. It stays until you change it, which signs every device out'),
      ...(s.web.enabled ? [row('Address', h('div.s-mono', ...[`http://127.0.0.1:${s.web.port}`, ...w.addresses.map((a) => `http://${a}:${s.web.port}`)].map((a) => h('div', a))), s.web.lan ? 'Open one of these on the other device and enter the code' : 'This computer only'), away ? null : h('div.s-row', sbtn('Open here', () => void call('webOpen')))] : []),
    ], 'The whole client in a browser, sharing the same rundowns. Anyone with the code can edit and play. The connection is not encrypted, so use it on a network you trust.')];
  } },
  remote: { label: 'Remote Control', icon: 'osc', build: async () => {
    const sv = await call<Record<string, string>>('services');
    const b = 'http://127.0.0.1:' + s.http.port;
    return [
      section('HTTP', [row('HTTP control', tog(s.http.enabled, (v) => void set({ http: { ...s.http, enabled: v } }).then(later)), sv.http), row('Port', num(s.http.port, 1024, 65535, (v) => void set({ http: { ...s.http, port: v } }).then(later))),
        h('div.s-row', h('div.s-mono', `${b}/layer/1-10/play   pause   stop   back   forward   next   prev`, h('br'), `${b}/take/2-10/1-10/cut   cutplay   fade   fadeplay   (from, to)`, h('br'), `${b}/playlist/1/load   play   next   prev   (number or name)`, h('br'), `${b}/item/<remote id>/play   stop   load   …`, h('br'), `${b}/overlay/5/show   hide   toggle   (playback overlay of a channel)`))], 'Only this computer can use it.'),
      section('OSC', [row('OSC control', tog(s.osc.enabled, (v) => void set({ osc: { ...s.osc, enabled: v } }).then(later)), sv.osc), row('Port', num(s.osc.port, 1024, 65535, (v) => void set({ osc: { ...s.osc, port: v } }).then(later)))], 'Uses the same /control/… addresses as the original client.'),
      section('Playback overlay', [row('Serve the overlay page', tog(s.countdown.enabled, (v) => void set({ countdown: { ...s.countdown, enabled: v } }).then(later)), sv.countdown), row('Port', num(s.countdown.port, 1024, 65535, (v) => void set({ countdown: { ...s.countdown, port: v } }).then(later))),
        row('Amber at (seconds left)', num(s.countdown.caution, 0, 3600, (v) => void set({ countdown: { ...s.countdown, caution: v } }))), row('Red at (seconds left)', num(s.countdown.warn, 0, 3600, (v) => void set({ countdown: { ...s.countdown, warn: v } }))), row('Flash at (seconds left, overlay only)', num(s.countdown.flash, 0, 3600, (v) => void set({ countdown: { ...s.countdown, flash: v } })))], 'The playback overlay is a bar with the clip and the time left that CasparCG draws over the picture of a channel. Turn it on for a channel with its Overlay button in the Channels tab. CasparCG loads the page from this computer on the port above. The times are how long before the end of a clip its time changes colour, in the overlay and in this client.'),
    ];
  } },
  osc: { label: 'OSC Targets', icon: 'ndiSource', build: () => [section('OSC targets', [
    ...s.oscOutputs.map((o, n) => {
      const put = (p: Partial<typeof o>) => { const l = structuredClone(s.oscOutputs); Object.assign(l[n], p); void set({ oscOutputs: l }); };
      return h('div.s-row', field(o.name, (v) => put({ name: v })), field(o.host, (v) => put({ host: v })), num(o.port, 1, 65535, (v) => put({ port: v })), iconButton('trash', () => void set({ oscOutputs: s.oscOutputs.filter((_, k) => k !== n) }).then(render), 'Remove', 'plain'));
    }),
    h('div.s-row', sbtn('Add target', () => void set({ oscOutputs: [...s.oscOutputs, { name: `Target ${s.oscOutputs.length + 1}`, host: '127.0.0.1', port: 7250 }] }).then(render))),
  ], 'Where OSC Output items can send to.')] },
  updates: { label: 'Updates', icon: 'download', build: async () => {
    const u = await call<UpdateState>('update');
    const at = new Date(u.checked).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    const state = !u.installed ? 'This copy was not installed, so it cannot update itself'
      : u.activity === 'checking' ? 'Checking…' : u.activity === 'downloading' ? `Downloading… ${u.percent}%`
      : u.error || (u.ready ? `Version ${u.ready} is ready${s.autoUpdate ? '. It is installed when you quit' : ''}` : u.checked ? `Up to date, checked ${at}` : 'Not checked yet');
    const check = sbtn('Check for updates', () => void call('updateCheck'));
    check.disabled = !!u.activity;
    const page = sbtn(u.installed ? 'What’s new' : 'Get the installer', () => void call('updatePage'));
    return [section('Updates', [
      row(`CasparCG Advanced Client ${u.version}`, u.installed ? [page, check, u.ready && !u.activity ? sbtn('Update now', () => void call('updateAsk')) : null] : page, state),
      u.installed ? row('Update automatically', tog(s.autoUpdate, (v) => void set({ autoUpdate: v }).then(render)), 'Downloads new versions in the background and installs them when you quit') : null,
    ], 'The app never updates while it is running or as it starts, only when you quit or press Update.')];
  } },
  keys: { label: 'Shortcuts', icon: 'bolt', build: () => [['Playing', [['F1', 'Stop'], ['F2', 'Play'], ['Shift+F2', 'Play now'], ['F3', 'Load'], ['F4', 'Pause / resume'], ['F5', 'Next'], ['Shift+F5', 'Previous (playlists)'], ['F6', 'Update'], ['F7', 'Invoke'], ['F8', 'Preview'], ['F10', 'Clear'], ['F11', 'Clear layer'], ['F12', 'Clear channel'], ['U', 'Mark as used / unused (Show)']]],
    ['Clips', [['Space', 'Play / pause the local preview'], ['I / O', 'Set the in / out point'], ['Shift+I / O', 'Go to the in / out point'], ['Left / Right', 'Step one frame (Shift: ten)'], ['Alt+Left / Right', 'Back / forward on the server']]],
    ['Editing', [['Ctrl+Z / Ctrl+Y', 'Undo / redo'], ['Ctrl+C / X / V', 'Copy / cut / paste'], ['Ctrl+E', 'Switch between Edit and Show'], ['Ctrl+D', 'Duplicate'], ['Ctrl+Shift+C / V', 'Copy / apply template'], ['Ctrl+G', 'Group'], ['Ctrl+Shift+G', 'Ungroup'], ['Ctrl+P', 'Make playlist'], ['Ctrl+[ / ]', 'Collapse / expand all'], ['Delete', 'Delete']]],
    ['Files', [['Ctrl+N', 'New'], ['Ctrl+O', 'Open'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+W', 'Close tab'], ['Ctrl+Tab', 'Next tab'], ['Ctrl+F', 'Search library']]]].map(([t, r]) => section(t as string, (r as string[][]).map(([k, l]) => row(l, h('kbd', k))))) },
};

// ---- activity: what was sent to the servers and what came back, and anything that went wrong ----
let logs: LogLine[] = [];
let addLog: ((l: LogLine) => void) | null = null;
vt.on('log', ((l: LogLine) => { logs.push(l); if (logs.length > 2000) logs.splice(0, 500); addLog?.(l); }) as never);

function activity(): HTMLElement[] {
  const list = h('div.s-log-list');
  let only = false;
  let follow = true;
  const time = (t: number) => new Date(t).toLocaleTimeString('en-GB') + '.' + String(t % 1000).padStart(3, '0');
  const add = (l: LogLine) => {
    if (only && l.dir !== 'err') return;
    list.append(h(`div.s-log-row.lv-${l.dir === 'err' ? 'error' : l.dir === 'in' ? 'verbose' : 'info'}`, h('span.t', time(l.t)), h('span.g', l.device), h('span.l', { out: 'Sent', in: 'Reply', info: 'Info', err: 'Problem' }[l.dir]), h('span.m', l.text)));
    while (list.children.length > 800) list.firstElementChild!.remove();
    if (follow) list.scrollTop = list.scrollHeight;
  };
  const all = () => { list.textContent = ''; follow = false; logs.forEach(add); follow = true; list.scrollTop = list.scrollHeight; };
  // Stay on the newest line unless scrolled back; a hidden or resized list loses its place, so put it back.
  let height = 0;
  list.addEventListener('scroll', () => { if (list.clientHeight && list.clientHeight === height) follow = list.scrollTop + height > list.scrollHeight - 40; });
  new ResizeObserver(() => { height = list.clientHeight; if (height && follow) list.scrollTop = list.scrollHeight; }).observe(list);
  const hist: string[] = [];
  let hi = 0;
  const cmd = textField('', () => undefined, { placeholder: 'Send a command to the server, e.g. INFO 1', cls: 'cmd' });
  cmd.el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' && hist.length) { hi = Math.max(0, hi - 1); cmd.el.value = hist[hi]; e.preventDefault(); }
    if (e.key === 'ArrowDown' && hist.length) { hi = Math.min(hist.length, hi + 1); cmd.el.value = hist[hi] ?? ''; e.preventDefault(); }
    if (e.key !== 'Enter' || !cmd.el.value.trim()) return;
    e.stopImmediatePropagation();
    const c = cmd.el.value.trim();
    hist.push(c);
    hi = hist.length;
    cmd.el.value = '';
    void call<string[]>('raw', s.devices[0]?.name ?? '', c).then((r) => { for (const l of (r ?? []).slice(0, 200)) add({ t: Date.now(), dir: 'in', device: '', text: l }); });
  });
  addLog = add;
  void call<LogLine[]>('logs').then((l) => { logs = l ?? []; all(); });
  return [h('section.s-logs', list, h('div.s-log-bar', locked ? null : cmd.el, h('span.spacer'), h('span.s-log-group', 'Problems only', toggle(false, (v) => { only = v; all(); }, { cls: 'sm' }).el), button('Clear', () => { logs = []; all(); }, 'sm')))];
}
PANES.activity = { label: 'Activity', icon: 'list', build: activity };

if (away) delete PANES.updates;
else vt.on('update', (() => { if (pane === 'updates') void render(); }) as never);

let timer = 0;
/** Service status settles a moment after a port changes. */
const later = () => { clearTimeout(timer); timer = window.setTimeout(render, 300); };
const side = h('div.s-sidebar');
const scroll = h('div.s-scroll');
async function render(): Promise<void> {
  side.textContent = '';
  for (const [k, p] of Object.entries(PANES)) {
    const b = h('button.s-tab' + (k === pane ? '.active' : ''), icon(p.icon), p.label);
    b.addEventListener('click', () => { pane = k; void render(); });
    side.append(b);
  }
  const top = scroll.scrollTop;
  if (pane !== 'activity') addLog = null;
  const els = await PANES[pane].build();
  // The activity log fills the pane and scrolls itself.
  scroll.classList.toggle('fill', pane === 'activity');
  scroll.replaceChildren(h('div.s-pane', ...els));
  scroll.scrollTop = top;
}
void (async () => {
  s = await call<Settings>('getSettings');
  document.getElementById('app')!.append(h('div.titlebar', h('span.title', 'Settings')), h('div.s-window', side, h('div.s-content', scroll)));
  await render();
})();
