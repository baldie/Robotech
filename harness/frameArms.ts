// Scratch (Mach E35, #3365; not on main; copy into tools/perf/): in-page arms switched every 2 frames in a shuffled order, one city flight on phone
// settings, GL draws skipped. Times each frame twice: the frame callback, and callback start to a task after layout and paint. A 45 s run gives about
// 2,600 frames, so effects of 0.1 ms show. Arms: base, size (cached innerWidth/innerHeight), cand (only enabled meshes offered to Babylon), both.
// npx tsx tools/perf/frameArms.ts <dist> [seconds] [seed] [extra query]
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { noCard } from '../visual/noCard.ts';
import { waitForFrames } from '../release/frames.ts';
const [dist, seconds = '45', seed = '1', extra = ''] = process.argv.slice(2);
const served = await serveDir(dist!), browser = await launchChromium();
const ctx = await browser.newContext({ ...PHONE, viewport: { width: 842, height: 1567 }, deviceScaleFactor: 1 });
const page = await ctx.newPage(); page.setDefaultTimeout(60_000);
const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear']) { const r = P[k]; P[k] = function (...a) { if (!window.__mute) return r.apply(this, a); }; } window.__mute = true;
 let arm = 0, on = false; const rows = window.__rows = []; window.__go = () => { on = true; };
 for (const k of ['innerWidth','innerHeight']) { const d = Object.getOwnPropertyDescriptor(window, k); let c; Object.defineProperty(window, k, { configurable: true, get() { return arm & 1 ? (c ??= d.get.call(window)) : d.get.call(window); } }); }
 const list = { data: [], length: 0 };
 Object.defineProperty(Object.prototype, 'getActiveMeshCandidates', { configurable: true, set(v) { const sc = this; Object.defineProperty(sc, 'getActiveMeshCandidates', { writable: true, configurable: true, enumerable: true, value: () => { if (!(arm & 2)) return v(); const m = sc.meshes, d = list.data; let n = 0; for (let i = 0; i < m.length; i++) { const x = m[i]; if (x.isEnabled()) d[n++] = x; } d.length = n; list.length = n; return list; } }); } });
 let s = ${Number(seed)} >>> 0; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); let bag = [];
 const real = window.requestAnimationFrame.bind(window), ch = new MessageChannel(); let start = 0, cbEnd = 0, last = -1, n = 0;
 ch.port1.onmessage = () => { if (on) rows.push([arm, cbEnd - start, performance.now() - start]); };
 window.requestAnimationFrame = (cb) => real((t) => { if (t !== last) { last = t; if (n++ % 2 === 0) { if (!bag.length) { bag = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } } arm = bag.pop(); } start = performance.now(); ch.port2.postMessage(0); } cb(t); cbEnd = performance.now(); });
})()`);
await page.goto(`${served.url}?${noCard(`biome=city&at=chase&cityseed=5&intro=0&perf=on${extra}`)}`, { waitUntil: 'load' });
const bad = await waitForFrames(page, 60, 60_000); if (bad) errors.push(bad);
await page.waitForTimeout(4000); await page.locator('#scene').focus(); await page.keyboard.down('KeyA'); await page.waitForTimeout(500);
await page.evaluate('window.__go()'); await page.waitForTimeout(+seconds * 1000);
const rows = await page.evaluate('window.__rows') as [number, number, number][];
const pct = (x: number[], p: number) => [...x].sort((a, b) => a - b)[Math.floor(x.length * p)]!, mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
console.log('frames', rows.length, 'errors', errors.slice(0, 3));
// Paired by block of 8 frames (each arm twice), so slow drift cancels; mean difference with a 95% interval.
for (const [c, name] of [[1, 'frame callback'], [2, 'whole, after paint']] as const) {
  console.log(`-- ${name}`); const blocks: number[][] = [];
  for (let i = 0; i + 8 <= rows.length; i += 8) { const b = [0, 1, 2, 3].map((a) => rows.slice(i, i + 8).filter((r) => r[0] === a).map((r) => r[c])); if (b.every((x) => x.length === 2)) blocks.push(b.map(mean)); }
  for (const [a, label] of ['base', 'size', 'cand', 'both'].entries()) { const x = rows.filter((r) => r[0] === a).map((r) => r[c]), d = blocks.map((b) => b[a]! - b[0]!).sort((p, q) => p - q), t = d.slice(Math.floor(d.length * .05), Math.ceil(d.length * .95)), m = mean(t), se = Math.sqrt(mean(t.map((v) => (v - m) ** 2)) / t.length);
    console.log(label.padEnd(5), 'p50', pct(x, .5).toFixed(2), 'p95', pct(x, .95).toFixed(2), a ? `diff ${m.toFixed(3)} ± ${(1.96 * se).toFixed(3)} (${t.length} blocks, trimmed 5%)` : ''); }
}
await browser.close(); await served.close(); process.exit(0);
