// Headless Chromium e2e: clean UI, meds, a11y sync, 3 views, mobile, screenshots.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = process.env.SHOTS || '/opt/cursor/artifacts';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
await mkdir(SHOTS, { recursive: true });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(root, p === '/' ? 'index.html' : p);
  if (!f.startsWith(root)) {
    res.writeHead(403);
    return res.end();
  }
  try {
    const b = await readFile(f);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(b);
  } catch {
    res.writeHead(404);
    res.end('nf');
  }
}).listen(0);

const BASE = 'http://127.0.0.1:' + server.address().port + '/';
const dbgPort = 9222 + Math.floor(Math.random() * 200);
const chrome = spawn(
  CHROME,
  ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', `--remote-debugging-port=${dbgPort}`, '--user-data-dir=/tmp/elderly-bot-chrome-' + dbgPort, 'about:blank'],
  { stdio: ['ignore', 'pipe', 'pipe'] }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDebugger() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${dbgPort}/json/version`);
      if (res.ok) return res.json();
    } catch { /* retry */ }
    await sleep(100);
  }
  throw new Error('Chrome debugger did not start');
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else for (const fn of this.listeners) fn(msg);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

async function connectPage() {
  await waitForDebugger();
  let pageInfo;
  for (let i = 0; i < 30; i++) {
    const list = await fetch(`http://127.0.0.1:${dbgPort}/json/list`).then((r) => r.json());
    pageInfo = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (pageInfo) break;
    await sleep(100);
  }
  if (!pageInfo) throw new Error('geen Chrome-pagina gevonden');
  const pageWs = new WebSocket(pageInfo.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    pageWs.addEventListener('open', resolve);
    pageWs.addEventListener('error', reject);
  });
  return { page: new Cdp(pageWs) };
}

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n); } };
const errors = [];

try {
  const { page } = await connectPage();
  page.listeners.push((msg) => {
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      errors.push((msg.params.args || []).map((a) => a.value || a.description).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params?.exceptionDetails?.text || 'exception');
  });
  await page.send('Runtime.enable');
  await page.send('Page.enable');

  async function evaluate(expression) {
    const r = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result?.value;
  }
  async function goto(url) {
    await page.send('Page.navigate', { url });
    await sleep(500);
    for (let i = 0; i < 30; i++) {
      if (await evaluate('document.readyState === "complete" && !!document.querySelector(".viewbtn")')) return;
      await sleep(100);
    }
    throw new Error('page did not become ready');
  }
  async function shot(name) {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
  }
  async function setViewport(width, height, mobile = false) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  await setViewport(1280, 1024, false);
  await goto(BASE);
  await evaluate('localStorage.clear()');
  await goto(BASE);

  ok(await evaluate('document.documentElement.lang === "nl-BE"'), 'taal nl-BE');
  ok(await evaluate('!!document.getElementById("speechBtn")'), 'spraakknop');
  ok(await evaluate('document.getElementById("sosBtn")?.innerText.includes("Bel 112")'), 'noodknop 112');
  ok(await evaluate('document.body.innerText.includes("Demo")'), 'demo-pil');
  ok(await evaluate('!document.querySelector(".fictionbar") && !document.querySelector(".demobar")'), 'geen dubbele kop of gele balk');
  ok(await evaluate('!!document.getElementById("medPrompt")'), 'medicatieprompt op oudere-scherm');
  await shot('01_oudere_clean.png');

  await evaluate('document.getElementById("medTaken").click()');
  await sleep(150);
  ok(await evaluate('document.getElementById("subtitle").innerText.includes("pilletjes heeft genomen")'), 'pilletjes bevestigd');

  await evaluate('document.querySelector("[data-scenario=boodschappen]").click()');
  await sleep(150);
  ok(await evaluate('!!document.getElementById("btnJa") && !!document.getElementById("btnNee")'), 'Ja/Nee na boodschappen');
  ok(await evaluate('document.getElementById("subtitle").innerText.includes("zoutarm")'), 'dieet zichtbaar bij boodschappen');
  await evaluate('document.getElementById("btnJa").click()');
  await sleep(120);
  await evaluate('document.querySelector("[data-scenario=boodschappen]").click()');
  await sleep(120);
  ok(await evaluate('document.getElementById("subtitle").innerText.includes("staan vanochtend al op uw lijstje")'), 'anti-duplicaat');
  await evaluate('document.getElementById("btnNee").click()');

  await evaluate('document.querySelector("[data-scenario=vergeten]").click()');
  await sleep(80);
  const a1 = await evaluate('document.getElementById("subtitle").innerText');
  await evaluate('document.querySelector("[data-scenario=vergeten]").click()');
  await sleep(80);
  const a2 = await evaluate('document.getElementById("subtitle").innerText');
  ok(a1 === a2 && /Sofie komt/.test(a1), 'zelfde geduldige antwoord');

  await evaluate('document.getElementById("sosBtn").click()');
  await sleep(80);
  ok(await evaluate('document.getElementById("bel112")?.textContent.includes("Bel 112")'), 'noodmodal');
  await evaluate('document.querySelector("[data-close-em]").click()');

  await evaluate('document.querySelector("[data-view=family]").click()');
  await sleep(150);
  ok(await evaluate('document.body.innerText.includes("Goedkeuren")'), 'familieportaal');
  ok(await evaluate('document.getElementById("medToday")?.innerText.includes("Genomen")'), 'medicatie vandaag genomen');
  ok(await evaluate('document.body.innerText.includes("€ 64,00") || document.body.innerText.includes("€ 64")'), 'goedkeuring > €40');
  await shot('02_familie_clean.png');

  await evaluate('document.querySelector("[data-view=setup]").click()');
  await sleep(150);
  ok(await evaluate('document.body.innerText.includes("Leefprofiel")'), 'setup');
  await evaluate('document.querySelector("[data-step=\\"2\\"]").click()');
  await sleep(120);
  ok(await evaluate('document.body.innerText.includes("Pilletjes") && [...document.querySelectorAll("input")].some(i => (i.value||"").includes("Lisinopril"))'), 'setup pilletjes');
  await evaluate('document.querySelector("[data-step=\\"3\\"]").click()');
  await sleep(80);
  ok(await evaluate('document.body.innerText.includes("vergeetachtig")'), 'setup geheugen');
  await evaluate('document.querySelector("[data-step=\\"2\\"]").click()');
  await sleep(120);
  await setViewport(1280, 1400, false);
  await evaluate('document.getElementById("setup-step-2")?.scrollIntoView({block:"start"})');
  await sleep(80);
  await shot('03_setup_pilletjes_geheugen.png');
  await setViewport(1280, 1024, false);

  await evaluate('document.querySelector("[data-step=\\"1\\"]").click()');
  await sleep(80);
  await evaluate(`
    document.querySelector('input[name=greeting]').value = 'Maria';
    document.getElementById('visionSelect').value = 'groot';
    document.getElementById('hearingSelect').value = 'slechthorend';
    document.getElementById('setupForm').requestSubmit();
  `);
  await sleep(120);
  await evaluate('document.querySelector("[data-step=\\"5\\"]").click()');
  await sleep(80);
  await evaluate(`
    const kapper = [...document.querySelectorAll('#trustedList .trusted-row')].find(r => r.querySelector('select').value === 'kapper');
    kapper.querySelector('input[name^=name-]').value = 'Salon An';
    document.getElementById('setupForm').requestSubmit();
  `);
  await sleep(120);
  await evaluate('document.querySelector("[data-view=senior]").click()');
  await sleep(120);
  ok(await evaluate('document.querySelector(".hello")?.innerText.includes("Maria")'), 'aanspreekvorm live');
  ok(await evaluate('document.body.classList.contains("type-xl")'), 'extra groot lettertype live');
  await evaluate('document.querySelector("[data-scenario=afspraak]").click()');
  await sleep(120);
  ok(await evaluate('document.getElementById("subtitle").innerText.includes("Salon An")'), 'kapper live');

  await setViewport(390, 844, true);
  await evaluate('document.getElementById("resetBtn").click()');
  await sleep(2600);
  await evaluate('document.querySelector("[data-view=senior]").click()');
  await sleep(100);
  ok(await evaluate('!!document.getElementById("sosBtn") && !!document.getElementById("speechBtn")'), 'mobiele oudere-weergave');
  ok(await evaluate('!!document.getElementById("medPrompt") && document.getElementById("sosBtn").innerText.includes("Bel 112")'), 'mobiel medicatie en 112');
  await shot('04_mobiel_clean.png');

  ok(errors.length === 0, 'geen consolefouten (' + errors.join(' | ') + ')');
} catch (err) {
  fail++;
  console.error(err);
} finally {
  chrome.kill('SIGKILL');
  server.close();
}

console.log(`\n${pass} geslaagd, ${fail} mislukt`);
if (fail) process.exit(1);
