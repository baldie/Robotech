// Scratch soak harness (Mach E8, not committed): 600 sim seconds on the city
// route's start, wandering (alternate held turns, boost), sampling the probe,
// the JS heap after a forced GC, and DOM/listener counts every 30 sim seconds.
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';
import { BACKDROP_WAIT_MS, waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
import { ROUTE_QUERY } from './route.ts';

const SIM_S = Number(process.argv[2] ?? 600);
const FRAME_MS = Number(process.argv[3] ?? 50);
const WINDOW_S = 30;
const OUT = process.argv[4] ?? 'soak.json';
const SYNC = `(() => { const c = document.querySelector('#scene'); const gl = c && (c.getContext('webgl2') || c.getContext('webgl')); if (gl) gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)); return true; })()`;

const served = await serveDir('dist');
const browser = await launchChromium();
const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
const page = await context.newPage();
const errors: string[] = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(180_000);
const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
await page.clock.install({ time: 0 });
await page.clock.pauseAt(1000);
await page.goto(`${served.url}?${noCard(ROUTE_QUERY)}`, { waitUntil: 'load', timeout: 180_000 });
await waitForBackdrop(page); await waitForFlag(page, CITY_PROPS_SETTLED);
await page.locator('#scene').focus();
await page.mouse.move(480, 270);
const step = async () => { const t0 = performance.now(); await page.clock.fastForward(FRAME_MS); await page.evaluate(SYNC); return performance.now() - t0; };
for (let i = 0; i < 20; i++) await step();
for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -100);
const heap = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  const u = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number; totalSize: number };
  const m = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
  const g = (n: string) => m.metrics.find((x) => x.name === n)?.value ?? NaN;
  return { usedMB: +(u.usedSize / 1048576).toFixed(2), totalMB: +(u.totalSize / 1048576).toFixed(2), nodes: g('Nodes'), listeners: g('JSEventListeners'), docs: g('Documents') };
};
const rows: unknown[] = [];
rows.push({ simS: 0, ...(await heap()) });
console.log(JSON.stringify(rows[0]));
const perWindow = Math.round((WINDOW_S * 1000) / FRAME_MS);
let key = 'KeyA';
await page.keyboard.down(key); await page.keyboard.down('ShiftLeft');
const allMs: number[] = [];
for (let w = 1; w * WINDOW_S <= SIM_S; w++) {
  await page.evaluate('globalThis.__robotechPerf.reset()');
  const ms: number[] = [];
  for (let i = 0; i < perWindow; i++) {
    if (i === Math.round(perWindow / 2)) { await page.keyboard.up(key); key = key === 'KeyA' ? 'KeyD' : 'KeyA'; await page.keyboard.down(key); }
    ms.push(await step());
  }
  allMs.push(...ms);
  const s = (await page.evaluate('globalThis.__robotechPerf.sample()')) as Record<string, number>;
  const sorted = [...ms].sort((a, b) => a - b);
  const row = { simS: w * WINDOW_S, p50: +sorted[Math.floor(sorted.length / 2)].toFixed(1), max: +sorted.at(-1)!.toFixed(1), loopMs: s.loopMs, stepMs: s.stepMs, renderMs: s.renderMs, draws: s.drawCalls, active: s.activeMeshes, meshes: s.meshes, materials: s.materials, rts: s.renderTargets, ...(await heap()) };
  rows.push(row); console.log(JSON.stringify(row));
}
writeFileSync(OUT, JSON.stringify({ simS: SIM_S, frameMs: FRAME_MS, rows, errors: errors.slice(0, 20), frameMsAll: allMs }, null, 1));
console.log('errors', errors.length, errors.slice(0, 5));
await context.close(); await browser.close(); await served.close();
