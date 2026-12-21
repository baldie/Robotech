// Scratch (Mach E10, not committed): Guardian walks at carside, W held, real clock, ?perf=on; carhop on vs off.
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const REPS = Number(process.argv[2] ?? 3), SECS = Number(process.argv[3] ?? 10);
const phone = process.argv.includes('--phone');
const served = await serveDir('dist');
const browser = await launchChromium();
const out: Record<string, unknown[]> = { on: [], off: [] };
for (let r = 0; r < REPS; r++) for (const mode of r % 2 ? ['off', 'on'] : ['on', 'off']) {
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(180_000);
  if (phone) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  const q = `biome=city&cityseed=5&intro=0&at=carside&death=off&perf=on${mode === 'on' ? '&carhop=on' : ''}`;
  await page.goto(`${served.url}?${noCard(q)}`, { waitUntil: 'load', timeout: 180_000 });
  await waitForBackdrop(page); await waitForFlag(page, CITY_PROPS_SETTLED);
  await page.locator('#scene').focus();
  await page.waitForFunction(() => (globalThis as any).__robotechPerf);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.evaluate(() => (globalThis as any).__robotechPerf.reset());
  await page.waitForTimeout(SECS * 1000);
  const s = await page.evaluate(() => (globalThis as any).__robotechPerf.sample());
  await page.keyboard.up('KeyW');
  const hopCount = await page.evaluate(() => document.body.dataset.carHops ?? null);
  out[mode]!.push({ frames: s.frames, p50: s.intervalMs.p50, p95: s.intervalMs.p95, loop: s.loopMs, step: s.stepMs, render: s.renderMs, draws: s.drawCalls, active: s.activeMeshes, hops: hopCount });
  console.log(mode, JSON.stringify(out[mode]!.at(-1)));
  await context.close();
}
await browser.close(); await served.close?.();
console.log(JSON.stringify(out));
