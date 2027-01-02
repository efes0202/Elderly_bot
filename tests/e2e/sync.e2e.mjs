import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalRpc } from '../helpers/local-rpc-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = process.env.SHOTS || '/opt/cursor/artifacts';
await mkdir(SHOTS, { recursive: true });
const server = await startLocalRpc(root);
const BASE = 'http://127.0.0.1:' + server.address().port + '/';
const dbgPort = 9333 + Math.floor(Math.random() * 200);
const chrome = spawn(process.env.CHROME || '/usr/bin/google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
  `--remote-debugging-port=${dbgPort}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const pages = await fetch(`http://127.0.0.1:${dbgPort}/json/list`).then((r) => r.json());
      const page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* chrome starting */ }
    await sleep(150);
  }
  throw new Error('chrome debug port not ready');
}

let id = 0;
const pending = new Map();
let ws;
function send(method, params = {}) {
  const msgId = ++id;
  ws.send(JSON.stringify({ id: msgId, method, params }));
  return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }));
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'eval failed');
  return result.result?.value;
}
async function goto(url) {
  await send('Page.navigate', { url });
  await sleep(500);
}
async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}

let failed = 0;
function ok(cond, label) {
  if (cond) console.log('  ✓ ' + label);
  else {
    failed++;
    console.log('  ✗ ' + label);
  }
}

try {
  ws = new WebSocket(await getWsUrl());
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    }
  });
  await new Promise((resolve) => ws.addEventListener('open', resolve));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: true });

  await goto(BASE);
  await evaluate('localStorage.clear()');
  await goto(BASE);
  await evaluate('document.getElementById("startDemoPersona").click()');
  await sleep(800);
  ok(await evaluate('document.querySelector(".hello")?.innerText.includes("Vermeulen")'), 'eigenaar start testdemo');
  await shot('05_eldy_tablet.png');

  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=family]").click()');
  await sleep(400);
  ok(await evaluate('!!document.getElementById("makeFamilyLink")'), 'familielink knop zonder technische sleutelvelden');
  ok(await evaluate('!document.body.innerText.includes("Anon public key")'), 'geen databasesleutel op familiescherm');
  await evaluate('document.getElementById("makeFamilyLink").click()');
  await sleep(700);
  const familyUrl = await evaluate('document.getElementById("lastLink")?.innerText || ""');
  ok(familyUrl.includes('familie='), 'familielink aangemaakt');

  await goto(familyUrl);
  await sleep(700);
  ok(await evaluate('document.body.innerText.includes("Jeanne") || document.body.innerText.includes("Els")'), 'familielink opent eenvoudig scherm');
  ok(await evaluate('!document.body.innerText.includes("Lisinopril") || document.body.innerText.includes("Medicatie")'), 'familie ziet alleen toegestane info');
  await evaluate(`
    const input = document.querySelector('#guestFamilyForm input[name=reply]');
    input.value = 'Ik kom morgen langs.';
    document.getElementById('guestFamilyForm').requestSubmit();
  `);
  await sleep(600);
  ok(await evaluate('document.body.innerText.includes("Ik kom morgen langs.")'), 'familiebericht bewaard zonder herladen van eigenaar');
  await shot('06_eldy_familie_link.png');

  await goto(BASE);
  await sleep(500);
  await evaluate('document.getElementById("menuBtn")?.click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=family]")?.click()');
  await sleep(9000);
  ok(await evaluate('document.body.innerText.includes("Ik kom morgen langs.")'), 'eigenaar ziet familieberichten zonder zelf te herladen');

  await evaluate('document.getElementById("menuBtn").click()');
  await sleep(80);
  await evaluate('document.querySelector("[data-view=senior]").click()');
  await sleep(200);
  await evaluate('document.getElementById("friendsBtn").click()');
  await sleep(200);
  await evaluate('document.querySelector("[data-accept-friend]")?.click()');
  await sleep(400);
  await evaluate('document.querySelector("[data-person=fr-marc]")?.click()');
  await sleep(200);
  await evaluate('document.querySelector("[data-friend-link]")?.click()');
  await sleep(700);
  const friendUrl = await evaluate('document.getElementById("lastLink")?.innerText || ""');
  ok(friendUrl.includes('vriend='), 'vriendenlink aangemaakt');
  await goto(friendUrl);
  await sleep(700);
  const friendText = await evaluate('document.body.innerText');
  ok(friendText.includes('geen medische'), 'vriend ziet privacyzin');
  ok(!friendText.includes('Lisinopril') && !friendText.includes('Bloeddruk'), 'vriend ziet geen medicatie');
  await shot('07_eldy_vriend_link.png');
} catch (err) {
  failed++;
  console.error(err);
} finally {
  chrome.kill('SIGKILL');
  server.close();
}

console.log(failed ? `\n${failed} mislukt` : '\nsync geslaagd');
if (failed) process.exit(1);
