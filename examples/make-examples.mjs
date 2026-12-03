// AI Wrapped by @zack.sta: rebuilds the example stills in this folder from the demo data.
//   node examples/make-examples.mjs
// Needs Chrome installed (set CHROME to its path if it is somewhere unusual) and Node 22+.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
if (!CHROME) { console.error('Chrome not found. Set CHROME to its path.'); process.exit(1); }
fs.copyFileSync(path.join(HERE, '..', 'assets', 'template.html'), path.join(HERE, 'demo.html'));
const page = pathToFileURL(path.join(HERE, 'demo.html')).href + '?demo=1&mute=1';
const outDir = path.join(HERE, 'slides'); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
const PORT = 9333, sleep = ms => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aiw-'));
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--window-size=540,960', '--force-device-scale-factor=2', 'about:blank'], { stdio: 'ignore' });

let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(500); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page'); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const waiting = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async file => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

await send('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: page }); await sleep(3000);
await js('document.fonts.ready.then(() => 1)');
await shot(path.join(outDir, '01-cover.png'));
const ids = (await js('__wrapped.ids.join(",")')).split(',');
// How long each slide needs before everything on it has landed.
const HOLD = { model: 7500, quiz: 2500, prompts: 5500, hours: 5000, receipts: 6000, persona: 7000, summary: 5000, first: 5000 };
for (let i = 1; i < ids.length; i++) {
  await js(`__wrapped.go(${i}); __wrapped.resumeAfter(1e9); 1`);
  await sleep(HOLD[ids[i]] || 4500);
  await shot(path.join(outDir, `${String(i + 1).padStart(2, '0')}-${ids[i]}.png`));
  if (ids[i] === 'model') { await sleep(1); }
  console.log(ids[i]);
}
await send('Page.navigate', { url: page + '&slide=card' }); await sleep(5000);
await shot(path.join(HERE, 'share-card.png'));
ws.close(); proc.kill(); await sleep(500);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
console.log('done');
