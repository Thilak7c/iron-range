// Headless Chrome check for Iron Range (dev tool — not part of the game).
// Needs `puppeteer-core` resolvable (e.g. NODE_PATH pointing at a folder where it is installed)
// and a local Chrome. Usage:
//   node tests/browser.cjs --out shot.png [--w 1280] [--h 720] [--script tests/steps/x.cjs] [--wait 2500] [--query ?foo]
// It starts a tiny static server for the project folder, opens index.html, collects console
// errors, runs the optional step script (module exporting async (page, ctx) => result), takes
// a screenshot, prints a JSON summary and shuts everything down.
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(__dirname, '..');
const OUT = opt('out', path.join(ROOT, 'shot.png'));
const W = +opt('w', 1280), H = +opt('h', 720);
const WAIT = +opt('wait', 2500);
const SCRIPT = opt('script', null);
const QUERY = opt('query', '');
const GPU = opt('gpu', 'swiftshader');
const START = opt('start', 'challenge');   // 'challenge' | 'free' | 'menu' (stay on the main menu)
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const flags = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, '--ignore-gpu-blocklist'];
  if (GPU === 'swiftshader') flags.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  else flags.push('--use-angle=' + GPU, '--enable-gpu');
  if (args.includes('--uncapped')) flags.push('--disable-gpu-vsync', '--disable-frame-rate-limit');   // measure real frame cost, not the 60 Hz cap
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: flags, protocolTimeout: 900000 });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H });
  // --noaa: force antialias off in every WebGL context (performance experiments only)
  if (args.includes('--noaa')) await page.evaluateOnNewDocument(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { if (/webgl/.test(t)) o = Object.assign({}, o, { antialias: false }); return g.call(this, t, o); }; });
  const errors = [], logs = [];
  page.on('console', m => { const t = m.type(); const s = m.text(); if (t === 'error') errors.push(s); else if (t === 'warning') logs.push('warn: ' + s); else logs.push(s); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', r => errors.push('requestfailed: ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));
  const t0 = Date.now();
  await page.goto(`http://localhost:${port}/index.html${QUERY}`, { waitUntil: 'load', timeout: 120000 });
  let ready = false;
  try { await page.waitForFunction('window.__IR && window.__IR.ready', { timeout: 120000 }); ready = true; } catch (e) { errors.push('never became ready'); }
  const loadMs = Date.now() - t0;
  if (ready && START !== 'menu') await page.evaluate(m => window.__IR.startRound(m), START).catch(e => errors.push('startRound: ' + e.message));
  await new Promise(r => setTimeout(r, WAIT));
  let result = null;
  if (SCRIPT && ready) {
    try { result = await require(path.resolve(SCRIPT))(page, { W, H, ROOT, OUT }); }
    catch (e) { errors.push('step script: ' + (e.stack || e.message)); }
  }
  const gl = await page.evaluate(() => window.__IR && window.__IR.glInfo ? window.__IR.glInfo() : null).catch(() => null);
  await page.screenshot({ path: OUT });
  console.log(JSON.stringify({ ready, loadMs, errors, gl, result, logs: logs.slice(-15) }, null, 2));
  await browser.close();
  server.close();
  process.exit(errors.length ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(2); });
