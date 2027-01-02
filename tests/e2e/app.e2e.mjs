// Headless Chromium e2e: onboarding gate, persistence, profile, mobile.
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
      if (res.ok) return;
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

const FILL = `
window.setVal = (name, value) => {
  const el = document.querySelector('[name="' + name + '"]');
  if (!el) return;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
window.pick = (name, value) => {
  const el = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
  if (!el) return;
  el.checked = true;
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
`;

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
    for (let i = 0; i < 40; i++) {
      if (await evaluate('document.readyState === "complete" && (!!document.getElementById("onboardForm") || !!document.querySelector(".viewbtn"))')) return;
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
  async function next() {
    await evaluate('document.getElementById("onboardForm").requestSubmit()');
    await sleep(120);
  }

  await setViewport(1280, 1024, false);
  await goto(BASE);
  await evaluate('localStorage.clear()');
  await goto(BASE);

  ok(await evaluate('document.documentElement.lang === "nl-BE"'), 'taal nl-BE');
  ok(await evaluate('!!document.getElementById("onboardForm")'), 'vragenlijst zichtbaar');
  ok(await evaluate('!document.getElementById("speechBtn") && !document.querySelector("[data-view=family]")'), 'app blijft dicht');
  ok(await evaluate('document.body.innerText.includes("alleen in deze browser")'), 'privacyzin');
  ok(await evaluate('document.querySelector("input[name=fullName]")?.value === ""'), 'geen vooringevulde naam');
  ok(await evaluate('![...document.querySelectorAll("input[type=radio]")].some(i => i.checked)'), 'geen voorselectie');
  ok(await evaluate('!!document.getElementById("startDemoPersona")'), 'testdemo-knop');
  ok(await evaluate('document.body.innerText.includes("Welkom bij Eldy")'), 'Eldy-merk');
  await shot('01_eldy_start.png');
  await shot('01_eldy_start_of_demo.png');

  await next();
  ok(await evaluate('!!document.getElementById("formErrors")'), 'validatie blokkeert lege stap');

  await evaluate(`${FILL}
    setVal('fullName', 'Maria Peeters');
    setVal('greeting', 'mevrouw Peeters');
    setVal('age', '81');
    setVal('city', 'Berchem, Antwerpen');
    setVal('address', 'Gitschotellei 12');
  `);
  await next();
  ok(await evaluate('document.body.innerText.includes("Stem")'), 'stap zintuigen');

  await evaluate(`${FILL}
    pick('tone', 'warm'); pick('speechRate', 'rustig'); pick('hearing', 'slechthorend'); pick('vision', 'normaal');
  `);
  await sleep(80);
  await next();

  await evaluate(`${FILL} pick('takesMedication', 'ja'); `);
  await sleep(100);
  await evaluate(`${FILL}
    setVal('med-name-0', 'Bloeddruk');
    setVal('med-dose-0', '1 tablet');
    setVal('med-time-0', '08:00');
    pick('medReminderOn', 'ja');
    pick('notifyFamilyIfUnconfirmed', 'ja');
  `);
  await shot('02_onboarding_medicatie.png');
  await next();

  await evaluate(`${FILL}
    pick('forgetfulness', 'licht');
    pick('antiDuplicate', 'ja');
    pick('dayOverviewRepeat', 'ja');
    pick('familySignalRepeats', 'ja');
  `);
  await next();

  await evaluate(`${FILL}
    pick('gpMode', 'ja');
  `);
  await sleep(80);
  await evaluate(`${FILL}
    setVal('gpName', 'Dr. De Smet');
    pick('pharmacyMode', 'nvt');
  `);
  await sleep(80);
  await next();

  await evaluate(`${FILL}
    setVal('familyName', 'Sofie Peeters');
    setVal('familyRelation', 'dochter');
    setVal('familyPhone', '0470 00 00 01');
    setVal('emergencyName', 'Rita Vermeulen');
    setVal('emergencyRelation', 'buurvrouw');
    setVal('emergencyPhone', '0470 00 00 02');
  `);
  await next();

  await evaluate(`${FILL}
    pick('hairdresserMode', 'ja');
    pick('supermarketMode', 'ja');
    pick('handymanMode', 'nvt');
    pick('neighborMode', 'nvt');
  `);
  await sleep(100);
  await evaluate(`${FILL}
    setVal('hairdresserName', 'Salon Lut');
    setVal('supermarketName', 'Buurtwinkel');
    setVal('favoriteProducts', 'brood, melk');
  `);
  await next();

  await evaluate(`${FILL}
    setVal('wakeTime', '07:30');
    setVal('sleepTime', '22:00');
    setVal('napStart', '13:30');
    setVal('napEnd', '15:00');
    setVal('hobbies', 'tuinieren');
    pick('dietChoice', 'ja');
  `);
  await sleep(80);
  await evaluate(`
    const zout = document.querySelector('input[name=diet][value=zoutarm]');
    if (zout) { zout.checked = true; zout.dispatchEvent(new Event('change', { bubbles: true })); }
    window.setVal('allergies', 'geen');
    const mob = document.querySelector('input[name=mobility][value=rollator]');
    if (mob) { mob.checked = true; mob.dispatchEvent(new Event('change', { bubbles: true })); }
    window.setVal('homeNotes', 'geen');
  `);
  await next();

  await evaluate(`${FILL}
    setVal('approvalThreshold', '40');
    setVal('monthlyBudget', '250');
    setVal('approverName', 'Sofie Peeters');
    pick('familySeesMeds', 'ja');
    pick('familySeesAgenda', 'ja');
    pick('familySeesSpending', 'ja');
    pick('familySeesMemory', 'ja');
  `);
  await next();
  ok(await evaluate('!!document.getElementById("reviewCard")'), 'eindoverzicht');
  await shot('03_onboarding_overzicht.png');

  await evaluate('location.reload()');
  await sleep(500);
  ok(await evaluate('!!document.getElementById("reviewCard") || document.body.innerText.includes("Overzicht")'), 'voortgang blijft na herladen');

  await next();
  ok(await evaluate('!!document.getElementById("speechBtn")'), 'app opent na volledig profiel');
  ok(await evaluate('document.querySelector(".hello")?.innerText.includes("mevrouw Peeters")'), 'begroeting uit profiel');
  ok(await evaluate('!!document.getElementById("medPrompt")'), 'medicatie uit profiel');

  await evaluate('location.reload()');
  await sleep(500);
  ok(await evaluate('!!document.getElementById("speechBtn") && !document.getElementById("onboardForm")'), 'terugkerende bezoeker gaat meteen de app in');

  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=setup]").click()');
  await sleep(120);
  ok(await evaluate('document.getElementById("profileOverview")?.innerText.includes("Maria Peeters")'), 'profieloverzicht');
  await evaluate('document.getElementById("editProfile").click()');
  await sleep(120);
  await evaluate(`${FILL} setVal('greeting', 'Maria'); `);
  for (let i = 0; i < 9; i++) await next();
  await next();
  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=senior]").click()');
  await sleep(120);
  ok(await evaluate('document.querySelector(".hello")?.innerText.includes("Maria")'), 'profielwijziging zichtbaar in app');

  await evaluate('document.getElementById("appointmentsBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-scenario=afspraak]").click()');
  await sleep(120);
  ok(await evaluate('document.getElementById("subtitle").innerText.includes("Salon Lut")'), 'kapper uit profiel');

  await evaluate('localStorage.setItem("elderly_bot_demo_v2", JSON.stringify({ version: 2, profile: { fullName: "Oud" } }))');
  await evaluate('localStorage.removeItem("elderly_bot_demo_v3")');
  await goto(BASE);
  ok(await evaluate('!!document.getElementById("onboardForm")'), 'oude demo moet opnieuw de vragenlijst invullen');

  await setViewport(390, 844, true);
  await evaluate('localStorage.clear()');
  await goto(BASE);
  ok(await evaluate('!!document.getElementById("onboardForm") && !!document.getElementById("sosBtn")'), 'mobiele vragenlijst');
  await shot('04_onboarding_mobiel.png');

  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.getElementById("resetBtn").click()');
  await sleep(80);
  ok(await evaluate('!!document.getElementById("confirmReset")'), 'reset vraagt bevestiging');
  await evaluate('document.querySelector("[data-close-reset]").click()');

  await setViewport(1280, 1024, false);
  await evaluate('localStorage.clear()');
  await goto(BASE);
  await evaluate('document.getElementById("startDemoPersona").click()');
  await sleep(200);
  ok(await evaluate('document.querySelector(".hello")?.innerText.includes("mevrouw Vermeulen")'), 'testdemo start zonder vragenlijst');
  ok(await evaluate('document.getElementById("subtitle")?.innerText.includes("taxi") && document.getElementById("subtitle")?.innerText.includes("Lea")'), 'agenda-voorstel');
  ok(await evaluate('!document.getElementById("subtitle")?.innerText.includes("Lea vragen of ze komt")'), 'voorstel is een gewone vraag');
  ok(await evaluate('!document.body.innerText.includes("AI-tokens") && !document.body.innerText.includes("simulatie")'), 'geen technische tekst op het startscherm');
  ok(await evaluate('!!document.getElementById("btnJa") && !!document.getElementById("showTypeBtn")'), 'één vraag en typknop');
  await evaluate('document.getElementById("showTypeBtn").click()');
  await sleep(80);
  ok(await evaluate('!!document.getElementById("typeFallback")'), 'typveld opent');
  await shot('02_eldy_senior.png');
  await shot('02_eldy_oudere_spraak.png');

  await evaluate(`
    const input = document.getElementById('typeFallback');
    input.value = 'Hoeveel pillen moet ik nemen?';
    document.getElementById('typeForm').requestSubmit();
  `);
  await sleep(150);
  ok(await evaluate('document.getElementById("subtitle").innerText.includes("geen medisch advies")'), 'medisch advies geweigerd');

  await evaluate('document.getElementById("friendsBtn").click()');
  await sleep(100);
  ok(await evaluate('document.getElementById("friendsPanel")?.innerText.includes("Lea Peeters")'), 'vriendenlijst');
  await evaluate('document.querySelector("[data-accept-friend]").click()');
  await sleep(80);
  ok(await evaluate('document.getElementById("friendsPanel")?.innerText.includes("Marc Willems")'), 'vriend aanvaard');
  await evaluate('document.getElementById("homeBtn").click()');
  await sleep(80);
  await evaluate('document.getElementById("friendsBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-person=fr-lea]")?.click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-invite-friend]")?.click()');
  await sleep(80);
  ok(await evaluate('document.getElementById("mailTitle")?.innerText.includes("klaarzetten")'), 'vrienduitnodiging vraagt bevestiging');
  await shot('04_eldy_vrienden_en_email.png');
  await evaluate('document.querySelector("[data-close-mail]").click()');
  await sleep(60);

  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=family]").click()');
  await sleep(120);
  await evaluate(`
    const reply = document.querySelector('#familyReplyForm input[name=reply]');
    reply.value = 'Ik bel je vanavond.';
    document.getElementById('familyReplyForm').requestSubmit();
  `);
  await sleep(100);
  ok(await evaluate('document.getElementById("familyChat")?.innerText.includes("Ik bel je vanavond.")'), 'familiebericht');
  await evaluate('document.getElementById("familyEmailBtn").click()');
  await sleep(80);
  ok(await evaluate('document.getElementById("mailTitle")?.innerText.includes("klaarzetten")'), 'e-mail vraagt bevestiging');
  ok(await evaluate('document.body.innerText.includes("Nog niet verzonden") || document.body.innerText.includes("nog niet")'), 'niet als verzonden gemeld');
  await evaluate('document.querySelector("[data-close-mail]").click()');
  await shot('03_eldy_familie.png');
  await shot('03_eldy_familie_en_berichten.png');

  await setViewport(390, 844, true);
  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=senior]").click()');
  await sleep(100);
  ok(await evaluate('!!document.getElementById("speechBtn") && !!document.getElementById("sosBtn")'), 'mobiele senior');
  await shot('04_eldy_mobiel.png');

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
