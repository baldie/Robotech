// Scratch (Mach E34, #3365; not on main; copy into tools/perf/): one page size, really drawn on the fake clock, arms in turn.
// Skips GL draws while warming, then times <n> drawn frames (readPixels as the end of each) and takes a picture.
// npx tsx tools/perf/drawCap.ts <dist> <out prefix> <width> <height> <n> <query a> <query b> [...]
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const [dist, out, w, h, n, ...arms] = process.argv.slice(2);
const served = await serveDir(dist!), browser = await launchChromium(); let k = 0;
for (const arm of arms) {
  const ctx = await browser.newContext({ ...PHONE, viewport: { width: +w!, height: +h! }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await ctx.newPage(); page.setDefaultTimeout(120_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(`(() => { window.__real = performance.now.bind(performance); const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear']) { const r = P[k]; P[k] = function (...a) { if (!window.__mute) return r.apply(this, a); }; } window.__mute = true; })()`);
  await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
  await page.goto(`${served.url}?${noCard(`biome=city&at=chase&cityseed=5&intro=0&perf=on${arm === '-' ? '' : `&${arm}`}`)}`, { waitUntil: 'load' });
  if (!(await waitForBackdrop(page))) errors.push('backdrop'); if (!(await waitForFlag(page, CITY_PROPS_SETTLED, 30_000))) errors.push('props');
  for (let i = 0; i < 40; i++) await page.clock.fastForward(33);
  await page.evaluate('window.__mute = false'); for (let i = 0; i < 2; i++) await page.clock.fastForward(33);
  const SYNC = `(() => { const c = document.querySelector('#scene'), g = c.getContext('webgl2'); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); return [c.width, c.height]; })()`;
  let size: any = await page.evaluate(SYNC); const ms: number[] = [];
  for (let i = 0; i < +n!; i++) { const t = performance.now(); await page.clock.fastForward(33); size = await page.evaluate(SYNC); ms.push(Math.round(performance.now() - t)); }
  const s: any = await page.evaluate('globalThis.__robotechPerf.sample()'); await page.screenshot({ path: `${out}-${k++}.png` });
  console.log(arm, 'drawn', size.join('x'), (size[0] * size[1] / 1e6).toFixed(2), 'Mpx; frame ms', [...ms].sort((a, b) => a - b)[ms.length >> 1], JSON.stringify(ms), 'draws', s.drawCalls, 'errors', errors.slice(0, 3)); await ctx.close();
}
await browser.close(); await served.close(); process.exit(0);
