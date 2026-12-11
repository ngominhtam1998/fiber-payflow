/**
 * Live Headless Chrome QA Driver (Zero external dependencies — uses Node 24 built-in WebSocket + CDP)
 * Verifies:
 *   - 0 console errors, 0 uncaught page exceptions
 *   - 0 unexpected HTTP >= 400 responses (explicitly verifies intentional HTTP 402 on /api/meter/*)
 *   - 0 horizontal overflow on desktop (1440x900) and mobile (390x844)
 *   - Live CKB Pudge Testnet block tip rendered in DOM
 *   - Real click flows: Pay-Per-Prompt, 5x Burst, Pay-Per-Second Stream, CCH Swap, Cooperative Close
 *   - Captures 4 screenshots for mandatory visual inspection via read_file
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFiberPayflowServer } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'qa_screenshots');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 4750;
const CDP_PORT = 9475;

await fs.mkdir(OUT_DIR, { recursive: true });

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }
  async screenshot(filename, { fullPage = true } = {}) {
    let clip;
    if (fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const rect = metrics.cssContentSize || metrics.contentSize;
      clip = { x: 0, y: 0, width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 };
    }
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: fullPage,
      ...(clip ? { clip } : {}),
    });
    const outPath = path.join(OUT_DIR, filename);
    await fs.writeFile(outPath, Buffer.from(data, 'base64'));
    return outPath;
  }
  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

const { server } = createFiberPayflowServer();
await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
console.log(`[QA] Local server started on http://127.0.0.1:${PORT}`);

const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fiber-qa-chrome-'));
const chrome = spawn(CHROME_PATH, [
  '--headless=new',
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${userDataDir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--window-size=1440,900',
  `http://127.0.0.1:${PORT}/`,
], { stdio: 'ignore' });

const consoleErrors = [];
const pageExceptions = [];
const badResponses = [];
let http402Observed = 0;

try {
  // Wait for CDP endpoint
  let target = null;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const list = await res.json();
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!target) throw new Error('Headless Chrome CDP target did not become ready');

  const cdp = new CdpClient(target.webSocketDebuggerUrl);
  await cdp.connect();

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
  });

  cdp.on('Runtime.consoleAPICalled', (ev) => {
    if (ev.type === 'error') {
      consoleErrors.push(ev.args.map((a) => a.value || a.description).join(' '));
    }
  });
  cdp.on('Runtime.exceptionThrown', (ev) => {
    pageExceptions.push(ev.exceptionDetails?.text || 'Uncaught exception');
  });
  cdp.on('Network.responseReceived', (ev) => {
    const { status, url } = ev.response;
    if (status === 402 && url.includes('/api/meter/')) {
      http402Observed += 1;
      return;
    }
    if (status >= 400) {
      badResponses.push(`${status} ${url}`);
    }
  });

  // Reload cleanly so we capture all network/console events from t=0
  await cdp.send('Page.reload', { ignoreCache: true });

  // Wait for LIVE CKB Pudge block tip to appear in DOM
  for (let i = 0; i < 40; i++) {
    const tipText = await cdp.evalJs(`document.getElementById('ckbTipText')?.textContent || ''`);
    if (tipText.includes('CKB Pudge #')) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await new Promise((r) => setTimeout(r, 500));

  const initialTip = await cdp.evalJs(`document.getElementById('ckbTipText').textContent`);
  const desktopOverflow1 = await cdp.evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
  console.log(`[QA] Initial CKB Tip Banner: ${initialTip} | Desktop overflow: ${desktopOverflow1}`);

  const shot1 = await cdp.screenshot('qa_01_initial_desktop.png', { fullPage: true });
  console.log(`[QA] Saved ${shot1}`);

  // Flow 1: Test SUSD & cWBTC selectors, then Pay & Stream Prompt + 5x Burst Benchmark
  await cdp.evalJs(`document.querySelector('[data-asset="SUSD"]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await cdp.evalJs(`document.getElementById('payPromptBtn').click()`);
  await new Promise((r) => setTimeout(r, 1500));
  await cdp.evalJs(`document.querySelector('[data-asset="cWBTC"]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await cdp.evalJs(`document.getElementById('payPromptBtn').click()`);
  await new Promise((r) => setTimeout(r, 1500));
  await cdp.evalJs(`document.querySelector('[data-asset="USDI"]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await cdp.evalJs(`document.getElementById('burstBtn').click()`);
  await new Promise((r) => setTimeout(r, 1400));

  // Switch to Pay-Per-Second Feed and capture 2 live metered ticks
  await cdp.evalJs(`document.querySelector('[data-product-tab="stream"]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await cdp.evalJs(`document.getElementById('toggleStreamBtn').click()`);
  await new Promise((r) => setTimeout(r, 2000));
  await cdp.evalJs(`document.getElementById('toggleStreamBtn').click()`); // pause cleanly
  await new Promise((r) => setTimeout(r, 300));

  // Switch back to Prompt tab & cooperatively close primary channel to show L1 Net Settlement receipt
  await cdp.evalJs(`document.querySelector('[data-product-tab="prompt"]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await cdp.evalJs(`document.querySelector('.close-ch-btn')?.click()`);
  await new Promise((r) => setTimeout(r, 500));

  const kpiPaymentsAfter = await cdp.evalJs(`document.getElementById('kpiPayments').textContent`);
  const kpiSavedAfter = await cdp.evalJs(`document.getElementById('kpiSaved').textContent`);
  const settlementVisible = await cdp.evalJs(`document.getElementById('settlementBox').style.display !== 'none'`);
  console.log(`[QA] After interactive flow -> Payments: ${kpiPaymentsAfter} | Saved: ${kpiSavedAfter} | L1 Settlement Visible: ${settlementVisible} | Wire HTTP-402 observed: ${http402Observed}`);

  const shot2 = await cdp.screenshot('qa_02_after_burst_and_close.png', { fullPage: true });
  console.log(`[QA] Saved ${shot2}`);

  // Flow 2: Switch to BTC-LN <-> Fiber CCH tab + JSON-RPC Audit Log tab
  await cdp.evalJs(`document.querySelector('[data-product-tab="cch"]').click()`);
  await new Promise((r) => setTimeout(r, 200));
  await cdp.evalJs(`document.getElementById('runReceiveBtcBtn').click()`);
  await new Promise((r) => setTimeout(r, 400));
  await cdp.evalJs(`document.querySelector('[data-bottom-tab="gtm"]').click()`);
  await new Promise((r) => setTimeout(r, 300));

  const shot3 = await cdp.screenshot('qa_03_cch_and_gtm_brief.png', { fullPage: true });
  console.log(`[QA] Saved ${shot3}`);

  // Flow 2b: Open Connect fnn v0.11.0-rc2 / Hosted LSP modal, click preset + simulator probe
  await cdp.evalJs(`document.getElementById('openRpcModalBtn').click()`);
  await new Promise((r) => setTimeout(r, 250));
  await cdp.evalJs(`document.getElementById('presetHostedLspBtn').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const shotLsp = await cdp.screenshot('qa_03b_v011_lsp_modal.png', { fullPage: false });
  console.log(`[QA] Saved ${shotLsp}`);
  await cdp.evalJs(`document.getElementById('closeRpcModalBtn').click()`);
  await new Promise((r) => setTimeout(r, 200));
  const brokenImages = await cdp.evalJs(`[...document.querySelectorAll('img')].filter(i => !i.complete || i.naturalWidth === 0).length`);
  console.log(`[QA] Broken images: ${brokenImages}`);

  // Flow 3: Mobile 390x844 responsive check
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
  });
  await cdp.evalJs(`document.querySelector('[data-product-tab="prompt"]').click()`);
  await new Promise((r) => setTimeout(r, 400));
  const mobileOverflow = await cdp.evalJs(`document.documentElement.scrollWidth > window.innerWidth`);
  console.log(`[QA] Mobile 390px overflow: ${mobileOverflow}`);
  const shot4 = await cdp.screenshot('qa_04_mobile_390.png', { fullPage: false });
  console.log(`[QA] Saved ${shot4}`);

  cdp.close();

  // Strict Assertions
  console.log(`[QA] Summary -> Console Errors: ${consoleErrors.length} | Page Exceptions: ${pageExceptions.length} | Bad HTTP Responses: ${badResponses.length} | Intentional Wire HTTP 402s: ${http402Observed}`);
  if (consoleErrors.length) console.error('Console errors:', consoleErrors);
  if (pageExceptions.length) console.error('Page exceptions:', pageExceptions);
  if (badResponses.length) console.error('Bad responses:', badResponses);

  if (
    consoleErrors.length > 0 ||
    pageExceptions.length > 0 ||
    badResponses.length > 0 ||
    desktopOverflow1 ||
    mobileOverflow ||
    !initialTip.includes('CKB Pudge #') ||
    http402Observed < 5 ||
    !settlementVisible
  ) {
    process.exitCode = 1;
  }
} finally {
  chrome.kill('SIGKILL');
  server.close();
  await new Promise((r) => setTimeout(r, 400));
  await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
}
