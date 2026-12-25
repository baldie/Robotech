// npx tsx tools/perf/machReady.ts <dist> <query>: real clock, phone, GPU draws skipped; the card's readiness wait.
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
const [dist, q] = process.argv.slice(2);
const served = await serveDir(dist!), browser = await launchChromium();
const ctx = await browser.newContext({ ...PHONE, deviceScaleFactor: 0.5 }); const page = await ctx.newPage();
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','generateMipmap']) P[k] = function () {}; })()`);
page.on('console', (m) => { if (m.text().startsWith('WHY')) console.log(m.text().slice(0, 900)); });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(`${served.url}?${q}`, { waitUntil: 'load' });
const r = await page.waitForFunction(`document.body.dataset.biomeReady && [document.body.dataset.biomeReady, Math.round(performance.now())].join(' ')`, null, { timeout: 60000 }).then((h) => h.jsonValue(), (e) => 'TIMEOUT');
console.log(q, r); await browser.close(); await served.close(); process.exit(0);
