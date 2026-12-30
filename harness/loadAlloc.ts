// Scratch (Mach): what loading allocates. npx tsx tools/perf/loadAlloc.ts <dist> <out> [extra query]
// Heap sampler from navigation to play-ready behind the card, garbage included, plus the count of major and minor collections.
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const [dist, out, extra = ''] = process.argv.slice(2);
const served = await serveDir(dist!), browser = await launchChromium();
const ctx = await browser.newContext({ ...PHONE, deviceScaleFactor: 0.5 });
const page = await ctx.newPage(); page.setDefaultTimeout(120_000);
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','generateMipmap']) P[k] = function () {}; })()`);
await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
const cdp = await ctx.newCDPSession(page); await cdp.send('HeapProfiler.enable');
const heap = async () => (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6;
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32768, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as any);
await page.goto(`${served.url}?${noCard(`biome=earth&cityseed=5&intro=0&perf=on&biomecard=on${extra}`)}`, { waitUntil: 'load' });
const ok = [await waitForBackdrop(page), await waitForFlag(page, CITY_PROPS_SETTLED, 30_000)];
let n = 0; while (n < 600 && !(await page.evaluate('document.body.dataset.biomeReady'))) { await page.clock.fastForward(33); n++; }
const at = await heap(); const { profile } = await cdp.send('HeapProfiler.stopSampling');
await cdp.send('HeapProfiler.collectGarbage'); const live = await heap();
const self = new Map<string, number>(), inc = new Map<string, number>(); let total = 0;
const walk = (x: any, seen: string[]): number => { const k = `${x.callFrame.functionName || '(anon)'} ${x.callFrame.url.split('/').pop()}:${x.callFrame.lineNumber + 1}:${x.callFrame.columnNumber + 1}`; let s = x.selfSize; total += s; self.set(k, (self.get(k) ?? 0) + s); const fresh = !seen.includes(k); if (fresh) seen = [...seen, k]; for (const c of x.children) s += walk(c, seen); if (fresh) inc.set(k, (inc.get(k) ?? 0) + s); return s; };
walk(profile.head, []);
const top = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n, v]) => [n, +(v / 1e6).toFixed(1)]);
writeFileSync(out!, JSON.stringify({ total: total / 1e6, at, live, frames: n, ok, self: top(self, 60), inc: top(inc, 200) }));
console.log(out!.split('/').pop(), 'allocated', (total / 1e6).toFixed(0), 'MB heap at ready', at.toFixed(0), 'live after collection', live.toFixed(0), 'garbage', (at - live).toFixed(0), 'frames', n, ok.join());
await browser.close(); await served.close(); process.exit(0);
