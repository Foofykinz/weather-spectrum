// Minimal Chrome DevTools Protocol driver for Studio tests.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// tour: show Studio's first-visit tour (otherwise it's marked as seen, so it doesn't cover what a test clicks).
// home: show Studio's home screen on arrival (otherwise Studio opens straight into the editor, as before the home screen).
export async function launch({ port = 9333, width = 1400, height = 1000, profile, mobile = false, tour = false, home = false } = {}) {
  mkdirSync(profile, { recursive: true });
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--mute-audio', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 60; i++) {
    try {
      list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      if (list.some((t) => t.type === 'page')) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  const target = list.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const { res, rej } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    } else if (msg.method) listeners.forEach((l) => l(msg));
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id;
      waiting.set(i, { res, rej });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  await send('Page.enable');
  await send('Runtime.enable');
  if (!tour) await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('ws.studio.tour.v1')) localStorage.setItem('ws.studio.tour.v1', 'true'); } catch (e) {}" });
  if (!home) await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('ws.studio.home.skip')) localStorage.setItem('ws.studio.home.skip', 'true'); } catch (e) {}" });
  if (mobile) {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  } else await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const errors = [];
  // "Leave site?" (Studio asks before unsaved work is left): a test navigating away
  // confirms it, as a person choosing to leave would. Other dialogs are left alone.
  listeners.push((m) => {
    if (m.method === 'Page.javascriptDialogOpening' && m.params.type === 'beforeunload') send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  });
  listeners.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  const api = {
    send,
    errors,
    // Listen to protocol events (for example Fetch.requestPaused): fn(message).
    on(fn) {
      listeners.push(fn);
    },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async goto(url) {
      await send('Page.navigate', { url });
      await new Promise((r) => setTimeout(r, 1200));
      // No cookie banner over the page (it's fixed at the bottom).
      const first = await send('Runtime.evaluate', { expression: "localStorage.getItem('cookieConsent')", returnByValue: true });
      if (!first.result.value) {
        await send('Runtime.evaluate', { expression: "localStorage.setItem('cookieConsent', 'declined')" });
        await send('Page.navigate', { url });
        await new Promise((r) => setTimeout(r, 1200));
      }
    },
    async waitFor(expr, ms = 20000) {
      const t0 = Date.now();
      for (;;) {
        try {
          if (await api.eval(expr)) return true;
        } catch {}
        if (Date.now() - t0 > ms) throw new Error(`Timed out waiting for ${expr}`);
        await new Promise((r) => setTimeout(r, 200));
      }
    },
    async shot(path) {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(path, Buffer.from(r.data, 'base64'));
    },
    async mouse(type, x, y, opts = {}) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: opts.button ?? 'left', buttons: type === 'mouseReleased' ? 0 : opts.buttons ?? 1, clickCount: opts.clickCount ?? 1, modifiers: opts.modifiers ?? 0, deltaX: opts.deltaX, deltaY: opts.deltaY });
    },
    async click(x, y, opts) {
      await api.mouse('mouseMoved', x, y, { buttons: 0 });
      await api.mouse('mousePressed', x, y, opts);
      await api.mouse('mouseReleased', x, y, opts);
    },
    async drag(pts, opts) {
      await api.mouse('mouseMoved', pts[0][0], pts[0][1], { buttons: 0 });
      await api.mouse('mousePressed', pts[0][0], pts[0][1], opts);
      for (const p of pts.slice(1)) await api.mouse('mouseMoved', p[0], p[1], { buttons: 1 });
      const l = pts[pts.length - 1];
      await api.mouse('mouseReleased', l[0], l[1], opts);
    },
    async key(key, opts = {}) {
      const code = opts.code || key;
      const map = { Enter: 13, Escape: 27, Delete: 46, Backspace: 8, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
      const kc = map[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: kc, modifiers: opts.modifiers || 0, text: key.length === 1 && !opts.modifiers ? key : undefined });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: kc, modifiers: opts.modifiers || 0 });
    },
    async touch(type, points) {
      await send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i })) });
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    close() {
      ws.close();
      proc.kill();
    },
  };
  return api;
}
