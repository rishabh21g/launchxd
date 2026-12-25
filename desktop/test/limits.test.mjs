import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { applyLimits, createLimits } from '../src/limits.mjs';

const editor = 'http://127.0.0.1:4117';
const stage = 'http://127.0.0.1:50001';
let open = { editor, stage };
const limits = createLimits(() => open);

test('the window shows the editor and the app’s own screens, and nothing else', () => {
  for (const ok of [`${editor}/`, `${editor}/?token=x`, 'launchxd://app/']) assert.ok(limits.page(ok), ok);
  for (const no of [stage, 'http://127.0.0.1:4118/', 'http://localhost:4117/', 'https://127.0.0.1:4117/', 'http://127.0.0.1:4117@evil.test/', 'https://example.com/', 'file:///etc/passwd', 'launchxd://other/', 'data:text/html,x', 'javascript:1', 'not a url', 'null']) assert.ok(!limits.page(no), no);
});

test('a frame shows the film, and nothing else', () => {
  assert.ok(limits.frame(`${stage}/stage/`));
  assert.ok(limits.frame('about:blank'));
  for (const no of [`${editor}/`, 'launchxd://app/', 'https://example.com/', 'file:///x']) assert.ok(!limits.frame(no), no);
});

test('with nothing open, nothing of an earlier server is let in', () => {
  open = { editor: null, stage: null };
  assert.ok(!limits.page(`${editor}/`) && !limits.frame(`${stage}/`) && !limits.page('data:,x') && !limits.permission('clipboard-sanitized-write', editor, true));
  open = { editor, stage };
});

test('links go to the browser when they are web pages elsewhere', () => {
  for (const ok of ['https://claude.com/claude-code', 'http://example.com/a?b']) assert.ok(limits.outside(ok), ok);
  for (const no of ['http://127.0.0.1:631/', 'http://localhost:3000', 'http://a.localhost', 'http://[::1]/', 'http://0.0.0.0/', 'http://2130706433/', 'file:///Applications/Calculator.app', 'vscode://x', 'https://user:pw@example.com', 'smb://x', '']) assert.ok(!limits.outside(no), no);
});

test('only copying is allowed, and not to the film', () => {
  assert.ok(limits.permission('clipboard-sanitized-write', `${editor}/`, true));
  assert.ok(limits.permission('clipboard-sanitized-write', 'launchxd://app/', true));
  assert.ok(!limits.permission('clipboard-sanitized-write', stage, false));
  assert.ok(!limits.permission('clipboard-sanitized-write', editor, false));
  for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'fullscreen']) assert.ok(!limits.permission(p, editor, true), p);
});

test('only the app’s own screens are listened to', () => {
  assert.ok(limits.speaker({ url: 'launchxd://app/', parent: null }));
  assert.ok(!limits.speaker({ url: `${editor}/`, parent: null }));
  assert.ok(!limits.speaker({ url: 'launchxd://app/', parent: {} }));
  assert.ok(!limits.speaker(null));
});

test('a page that breaks a limit is stopped, and only the editor’s own links reach the browser', () => {
  const app = new EventEmitter();
  const opened = [];
  let onWindow;
  const page = Object.assign(new EventEmitter(), { focusedFrame: { parent: null }, setWindowOpenHandler: (f) => (onWindow = f) });
  const session = Object.assign(new EventEmitter(), { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, setDevicePermissionHandler() {} });
  applyLimits({ app, session, shell: { openExternal: (u) => opened.push(u) } }, limits);
  app.emit('web-contents-created', {}, page);
  const goes = (name, e) => {
    let stopped = false;
    page.emit(name, { preventDefault: () => (stopped = true), initiator: { parent: null }, ...e });
    return !stopped;
  };
  assert.ok(goes('will-frame-navigate', { url: `${editor}/`, isMainFrame: true }));
  assert.ok(goes('will-frame-navigate', { url: `${stage}/stage/`, isMainFrame: false }));
  assert.ok(!goes('will-frame-navigate', { url: `${stage}/stage/`, isMainFrame: true }));
  assert.ok(!goes('will-redirect', { url: 'https://example.com/', isMainFrame: true }));
  assert.ok(!goes('will-frame-navigate', { url: 'https://film.test/', isMainFrame: true, initiator: { parent: {} } }), 'the film sends the page away');
  assert.deepEqual(opened, []);
  assert.ok(!goes('will-frame-navigate', { url: 'https://example.com/', isMainFrame: true }));
  assert.deepEqual(onWindow({ url: 'https://claude.com/' }), { action: 'deny' });
  page.focusedFrame = { parent: {} };
  assert.deepEqual(onWindow({ url: 'https://film.test/' }), { action: 'deny' });
  assert.deepEqual(opened, ['https://example.com/', 'https://claude.com/']);
  assert.ok(!goes('will-attach-webview', {}));
});
