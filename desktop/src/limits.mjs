// What the window may do. It shows the editor and the app's own screens; a film's code runs inside the editor, in a frame.
export const HOME = 'launchxd://app';
const LOOPBACK = /^(localhost|.*\.localhost|0\.0\.0\.0|127\..*|\[.*\])$/i;

const read = (url) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};
/** `origin` of a custom scheme is "null" in a URL object. */
const originOf = (url) => {
  const u = read(url);
  return u && (u.protocol === 'launchxd:' ? `launchxd://${u.host}` : u.origin);
};

/**
 * `now()` says what is open: { editor, stage }, two origins that change with every start of the server.
 * The film's own origin is for a frame only: as the page itself it could draw a false editor.
 */
export function createLimits(now) {
  return {
    page: (url) => [HOME, now().editor].includes(originOf(url)),
    frame: (url) => ['about:blank', 'about:srcdoc'].includes(url) || (Boolean(now().stage) && originOf(url) === now().stage),
    /** Links go to the browser: web pages only, and none on this computer, where a click could reach another local server. */
    outside: (url) => {
      const u = read(url);
      return Boolean(u) && ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password && !LOOPBACK.test(u.hostname);
    },
    /** Copying text is all the editor and the app's screens ask leave for. The film gets nothing. */
    permission: (name, url, topFrame) => name === 'clipboard-sanitized-write' && topFrame && [HOME, now().editor].includes(originOf(url)),
    /** Only the app's own screens may talk to the app; the editor's page and the film may not. */
    speaker: (frame) => Boolean(frame) && !frame.parent && originOf(frame.url) === HOME,
  };
}

/** Puts the limits on a session and on every page there will ever be. */
export function applyLimits({ app, session, shell }, limits) {
  session.setPermissionRequestHandler((_, name, done, d) => done(limits.permission(name, d.requestingUrl, d.isMainFrame)));
  session.setPermissionCheckHandler((_, name, origin, d) => limits.permission(name, origin, d.isMainFrame));
  session.setDevicePermissionHandler(() => false);
  session.on('will-download', (e) => e.preventDefault());

  app.on('web-contents-created', (_, page) => {
    const open = (url) => limits.outside(url) && void shell.openExternal(url);
    page.on('will-frame-navigate', (e) => {
      if (e.isMainFrame ? limits.page(e.url) : limits.frame(e.url)) return;
      e.preventDefault();
      // a link in the editor's own page; the film may not send the person anywhere
      if (e.isMainFrame && e.initiator && !e.initiator.parent) open(e.url);
    });
    page.on('will-redirect', (e) => {
      if (!(e.isMainFrame ? limits.page(e.url) : limits.frame(e.url))) e.preventDefault();
    });
    page.on('will-attach-webview', (e) => e.preventDefault());
    // Electron does not say which frame asks for a window. The one with the keyboard is the one that was pressed.
    page.setWindowOpenHandler(({ url }) => {
      if (page.focusedFrame && !page.focusedFrame.parent) open(url);
      return { action: 'deny' };
    });
  });
}
