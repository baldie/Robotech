// Scratch (Mach E35, #3365; tierRun.ts with a V8 profile of the captured stretch, written to $OUT for profMap.ts; not on main; copy into tools/perf/): the on-device frame capture in real time, GL draws
// skipped, for one device tier and size. Counts compare across arms run together; ms only between arms run alone.
// npx tsx tools/perf/tierRun.ts <dist> <width> <height> <dpr> <touch|mouse> [cpu slowdown] [extra query]
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { noCard } from '../visual/noCard.ts';
import { waitForFrames } from '../release/frames.ts';
const [dist, w, h, dpr, tier, cpu = '1', extra = ''] = process.argv.slice(2);
const served = await serveDir(dist!), browser = await launchChromium();
const size = { viewport: { width: +w!, height: +h! }, deviceScaleFactor: +dpr! };
const ctx = await browser.newContext(tier === 'touch' ? { ...PHONE, ...size } : size);
const page = await ctx.newPage(); page.setDefaultTimeout(120_000);
const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear']) { const r = P[k]; P[k] = function (...a) { if (!window.__mute) return r.apply(this, a); }; } window.__mute = true; })()`);
await page.goto(`${served.url}?${noCard(`biome=city&at=chase&cityseed=5&intro=0&perf=on&mpcoop=on&hitring=on&regultlab=patient${extra}`)}`, { waitUntil: 'load' });
const bad = await waitForFrames(page, 60, 120_000); if (bad) errors.push(bad);
await page.waitForTimeout(6000); await page.locator('#scene').focus();
const cdp = await ctx.newCDPSession(page); if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
if (process.env.OUT) await cdp.send('Profiler.start');
await page.evaluate('globalThis.__robotechCapture.start()');
await page.keyboard.down('KeyA'); await page.waitForTimeout(9000); await page.keyboard.up('KeyA'); await page.waitForTimeout(6000);
const c: any = await page.evaluate('globalThis.__robotechCapture.stop()');
if (process.env.OUT) { const p: any = await cdp.send('Profiler.stop'); writeFileSync(process.env.OUT, JSON.stringify({ profile: p.profile, rows: Array(c.frames).fill(0) })); }
const live = Number(await page.evaluate('performance.memory.usedJSHeapSize')) / 1048576;
await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage');
console.log(JSON.stringify({ tier, lowPower: await page.evaluate("matchMedia('(pointer: coarse)').matches"), profile: c.profile, counts: c.counts, frames: c.frames, interval: c.intervalMs, work: c.workMs, liveHeapMB: Math.round(live), heapAfterGC: Math.round(usedSize / 1048576), errors: errors.slice(0, 3) }));
await browser.close(); await served.close(); process.exit(0);
