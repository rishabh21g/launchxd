// The menus. The editor's own keys are not shown beside their items: a Mac takes any key a menu shows, also while it is being typed,
// and `registerAccelerator: false` only works elsewhere. The page has those keys, and lists them under Keyboard Shortcuts.
import path from 'node:path';

const SITE = 'https://launchxd-landing.vercel.app/';

/** Presses one of the editor's keys in its page, as if at the keyboard, whatever part of the page has the focus. */
export const press = (key, more = {}) => `document.body.dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ key, bubbles: true, cancelable: true, ...more })}))`;
const TYPING = "Boolean(document.activeElement?.matches('input:not([type=range]), textarea, [contenteditable=true]'))";

/** `film`: is one open. `editor`: does the window show the editor. `go` holds what the items do. */
export function menuTemplate({ film, editor, recent, dev = false, go }) {
  // the page has had the key already when it comes from the keyboard: then it is for the text being typed
  const change = (role, key, shiftKey) => async (_, win, e) => {
    if (!win) return;
    const typing = e.triggeredByAccelerator || !film || (await win.webContents.executeJavaScript(TYPING));
    if (typing) win.webContents[role]();
    else go.run(press(key, { metaKey: true, shiftKey }));
  };
  const item = (label, key, enabled) => ({ label, enabled, click: () => go.run(press(key)) });
  const line = { type: 'separator' };
  return [
    {
      label: 'LaunchXd',
      submenu: [{ role: 'about' }, line, { label: 'Setup…', accelerator: 'Cmd+,', click: go.setup }, line, { role: 'services' }, line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }],
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Film', accelerator: 'Cmd+N', click: go.fresh },
        { label: 'Open…', accelerator: 'Cmd+O', click: go.open },
        {
          label: 'Open Recent',
          enabled: recent.length > 0,
          submenu: [...recent.map((f) => ({ label: path.basename(f), sublabel: path.dirname(f), click: () => go.film(f) })), line, { label: 'Clear Menu', click: go.forget }],
        },
        line,
        item('Export…', 'e', film),
        { label: 'Show in Finder', accelerator: 'Cmd+Shift+R', enabled: film, click: go.reveal },
        line,
        { role: 'close' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'Cmd+Z', click: change('undo', 'z', false) },
        { label: 'Redo', accelerator: 'Shift+Cmd+Z', click: change('redo', 'z', true) },
        line,
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        line,
        item('Type a Change', '/', film),
        item('Keep Newest Change', 'k', film),
      ],
    },
    { label: 'Film', submenu: [item('Play or Pause', ' ', film), item('Go to Start', 'Home', film), item('Go to End', 'End', film), line, item('Sound On or Off', 'm', film)] },
    {
      label: 'View',
      submenu: [
        item('Show or Hide Chat', '[', film),
        item('Show or Hide Controls', ']', film),
        line,
        { label: 'Reload', accelerator: 'Cmd+R', enabled: editor, click: go.reload },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        line,
        { role: 'togglefullscreen' },
        ...(dev ? [{ role: 'toggleDevTools' }] : []),
      ],
    },
    { role: 'windowMenu' },
    { role: 'help', submenu: [item('Keyboard Shortcuts', '?', film), { label: 'LaunchXd Website', click: () => go.site(SITE) }] },
  ];
}
