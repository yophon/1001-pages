// 无头 Edge 的小驱动：一页一个浏览器进程，自带端口和用户目录，用完只杀自己这棵进程树。
// 用法见 tools/README.md。按 Windows 上的 Edge 写的；别的浏览器或系统，用环境变量 BROWSER 指到 Chromium 系浏览器的可执行文件
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EDGE = process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch({ port, width = 1440, height = 900, dpr = 1 } = {}) {
  if (!port) throw new Error('launch 需要 port（同时跑几个就各用各的端口）');
  const dir = join(tmpdir(), '1001-pages', 'edge-profiles', String(port));
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
  mkdirSync(dir, { recursive: true });
  const proc = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`,
    `--window-size=${width},${height}`, '--no-first-run', '--lang=zh-CN', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', 'about:blank',
  ], { stdio: 'ignore', detached: false });
  let ver;
  for (let i = 0; i < 100; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!ver) { kill(proc.pid); throw new Error(`Edge 没在端口 ${port} 起来`); }
  const pages = [];
  return {
    pid: proc.pid,
    async open(url, opts = {}) {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
      const p = await connectPage(t.webSocketDebuggerUrl, { width: opts.width ?? width, height: opts.height ?? height, dpr: opts.dpr ?? dpr });
      pages.push(p);
      await p.goto(url);
      return p;
    },
    async close() { for (const p of pages) p._stop(); kill(proc.pid); await sleep(300); },
  };
}

function kill(pid) {
  if (process.platform !== 'win32') { try { process.kill(pid, 'SIGKILL'); } catch {} return; }
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
}

async function connectPage(wsUrl, vp) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map(), listeners = [];
  const logs = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) {
      const { res, rej } = waiting.get(m.id); waiting.delete(m.id);
      m.error ? rej(new Error(m.error.message + (m.error.data ? ' ' + m.error.data : ''))) : res(m.result);
      return;
    }
    if (m.method === 'Runtime.consoleAPICalled') logs.push({ type: m.params.type, text: m.params.args.map(a => a.value ?? a.description ?? '').join(' ') });
    if (m.method === 'Runtime.exceptionThrown') logs.push({ type: 'exception', text: m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text });
    if (m.method === 'Log.entryAdded') logs.push({ type: 'log-' + m.params.entry.level, text: m.params.entry.text + (m.params.entry.url ? ' @ ' + m.params.entry.url : '') });
    for (const l of listeners) l(m);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; waiting.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  let cur = { ...vp };
  const setViewport = async (width, height, dpr = cur.dpr) => {
    cur = { width, height, dpr };
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: width < 600 });
    if (width < 600) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    else await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  };
  await setViewport(vp.width, vp.height, vp.dpr);
  // 显示器休眠后页面会被判成 hidden，rAF 停掉：每秒拉一次前台
  const front = setInterval(() => { send('Page.bringToFront').catch(() => {}); }, 1000);
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', pointerType: 'mouse', ...extra });
  return {
    send, logs, evaluate, setViewport,
    get viewport() { return cur; },
    async goto(url) {
      const loaded = new Promise(res => { const l = m => { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); res(); } }; listeners.push(l); });
      await send('Page.navigate', { url });
      await Promise.race([loaded, sleep(20000)]);
    },
    wait: sleep,
    // 截当前视口（WebGL 用带 clip 的截图可能是黑的，所以只截整个视口；要局部就截完再裁）
    async shot(path, { full = false } = {}) {
      const params = { format: 'png', captureBeyondViewport: full };
      if (full) {
        const h = await evaluate('Math.ceil(document.documentElement.scrollHeight)');
        await send('Emulation.setDeviceMetricsOverride', { width: cur.width, height: h, deviceScaleFactor: cur.dpr, mobile: cur.width < 600 });
        await sleep(400);
      }
      const r = await send('Page.captureScreenshot', params);
      if (full) await setViewport(cur.width, cur.height, cur.dpr);
      writeFileSync(path, Buffer.from(r.data, 'base64'));
      return path;
    },
    async scrollTo(y) { await evaluate(`window.scrollTo(0, ${y})`); await sleep(120); },
    async scrollToSelector(sel) { await evaluate(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'start'})`); await sleep(200); },
    move: (x, y) => mouse('mouseMoved', x, y, { button: 'none' }),
    async click(x, y) { await mouse('mouseMoved', x, y, { button: 'none' }); await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 }); await mouse('mouseReleased', x, y, { clickCount: 1 }); },
    // 按住从 (x0,y0) 拖到 (x1,y1)，分 steps 步，每步间隔 ms
    async drag(x0, y0, x1, y1, steps = 20, ms = 16) {
      await mouse('mouseMoved', x0, y0, { button: 'none' });
      await mouse('mousePressed', x0, y0, { clickCount: 1, buttons: 1 });
      for (let i = 1; i <= steps; i++) { const t = i / steps; await mouse('mouseMoved', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, { buttons: 1 }); await sleep(ms); }
      await mouse('mouseReleased', x1, y1, { clickCount: 1 });
    },
    down: (x, y) => mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 }),
    up: (x, y) => mouse('mouseReleased', x, y, { clickCount: 1 }),
    async key(key, text) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    },
    async type(str) { for (const ch of str) await send('Input.insertText', { text: ch }); },
    _stop() { clearInterval(front); try { ws.close(); } catch {} },
  };
}
