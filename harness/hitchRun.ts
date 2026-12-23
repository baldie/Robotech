// Scratch (Mach E18; not on main; copy into tools/perf/): David's #2670 sequence on the fake clock.
// Fly inverted, crash until the run ends, fly again, change form at 18.6 s of the new run, 3 s more.
// Per frame: main-thread CPU (CDP), GL work (programs linked, bytes uploaded), page words that changed; one V8 profile, split per slow frame.
// npx tsx tools/perf/hitchRun.ts <dist> <out> <phone|desktop> [extra query]
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const [dist, out, dev, extra = ''] = process.argv.slice(2);
const t0 = Date.now(), served = await serveDir(dist!), browser = await launchChromium();
const ctx = await browser.newContext(dev === 'phone' ? { ...PHONE, deviceScaleFactor: 0.5 } : { viewport: { width: 640, height: 360 } });
const page = await ctx.newPage(); page.setDefaultTimeout(120_000);
const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; const g = window.__gl = { link: 0, buf: 0, tex: 0, texN: 0 };
 for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','generateMipmap']) { const r = P[k]; P[k] = function (...a) { if (!window.__mute) return r.apply(this, a); }; }
 const wrap = (k, f) => { const r = P[k]; P[k] = function (...a) { f(a); return r.apply(this, a); }; };
 wrap('linkProgram', () => g.link++); wrap('bufferData', (a) => g.buf += typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0); wrap('bufferSubData', (a) => g.buf += a[2]?.byteLength ?? 0);
 wrap('texImage2D', () => g.texN++); wrap('texSubImage2D', () => g.texN++); })()`);
await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
await page.goto(`${served.url}?${noCard(`biome=city&cityseed=5&intro=0&perf=on${extra}`)}`, { waitUntil: 'load', timeout: 120_000 });
if (!(await waitForBackdrop(page))) errors.push('backdrop');
if (!(await waitForFlag(page, CITY_PROPS_SETTLED, 30_000))) errors.push('props');
const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
const met = async () => { const m = (await cdp.send('Performance.getMetrics')).metrics; const g = (n: string) => m.find((x) => x.name === n)!.value; return { cpu: g('TaskDuration') * 1000, ts: g('Timestamp') * 1e6, heap: g('JSHeapUsedSize') / 1e6 }; };
const READ = `(() => { const o = {...window.__gl}, d = {...document.body.dataset}; const p = globalThis.__robotechPerf.sample(); window.__gl.link = window.__gl.buf = window.__gl.texN = 0; globalThis.__robotechPerf.reset(); return { gl: o, d, draws: p.drawCalls }; })()`;
const rows: any[] = []; let phase = 'warm', last: any = {}, f = 0;
const frame = async () => {
  const b = await met(); await page.clock.fastForward(33); const a = await met(); const s: any = await page.evaluate(READ);
  const ch = Object.keys(s.d).filter((k) => s.d[k] !== last[k]).map((k) => `${k}=${String(s.d[k]).slice(0, 40)}`); last = s.d;
  rows.push({ f: ++f, phase, cpu: a.cpu - b.cpu, from: b.ts, to: a.ts, heap: a.heap, ...s.gl, draws: s.draws, ch });
};
const run = async (p: string, n: number) => { phase = p; for (let i = 0; i < n; i++) await frame(); };
await page.locator('#scene').focus(); await run('warm', 10);
await page.evaluate('window.__mute = true'); await run('mute', 10);
await cdp.send('Profiler.start');
await page.keyboard.down('KeyD'); await run('roll', 25); await page.keyboard.up('KeyD');
await page.keyboard.down('KeyS'); phase = 'dive';
for (let i = 0; i < 900 && !last.runOver; i++) await frame();
await page.keyboard.up('KeyS'); const died = !!last.runOver;
await run('over', 120);
await page.keyboard.press('KeyR'); await run('again', 560); // 18.5 s
await page.keyboard.press('KeyX'); await run('form', 100);
const { profile } = await cdp.send('Profiler.stop'); await page.evaluate('window.__mute = false'); await frame();
await page.screenshot({ path: `${out}.png` });
// Split the profile per slow frame: self time by function, and the heaviest named callers (inclusive).
const N = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n])); const par = new Map<number, number>(); for (const n of profile.nodes) for (const c of n.children ?? []) par.set(c, n.id);
const nm = (n: any) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber + 1}`;
let t = profile.startTime; const st = (profile.samples ?? []).map((s: number, i: number) => ({ s, t: (t += profile.timeDeltas![i]!), d: profile.timeDeltas![i]! }));
const slow = [...rows.filter((r) => !['warm', 'mute'].includes(r.phase))].sort((a, b) => b.cpu - a.cpu).slice(0, 14);
for (const r of slow) { const self = new Map<string, number>(), inc = new Map<string, number>(); for (const x of st) if (x.t >= r.from && x.t <= r.to) { let n: any = N.get(x.s); self.set(nm(n), (self.get(nm(n)) ?? 0) + x.d / 1000); const seen = new Set(); while (n) { const k = nm(n); if (!seen.has(k)) { seen.add(k); inc.set(k, (inc.get(k) ?? 0) + x.d / 1000); } n = N.get(par.get(n.id)!); } }
  const top = (m: Map<string, number>, k: number) => [...m].filter(([n]) => !n.startsWith('(root')).sort((a, b) => b[1] - a[1]).slice(0, k).map(([n, v]) => `${v.toFixed(1)} ${n}`); r.self = top(self, 10); r.inc = top(inc, 45); }
writeFileSync(`${out}.json`, JSON.stringify({ rows, slow, errors, died, profile }));
const c = rows.slice(20).map((r) => r.cpu).sort((a, b) => a - b);
console.log(`${dev} died ${died} frames ${rows.length} cpu p50 ${c[c.length >> 1]!.toFixed(1)} p95 ${c[Math.floor(c.length * .95)]!.toFixed(1)} err ${errors.length} ${errors[0] ?? ''} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const r of slow) console.log(`f${r.f} ${r.phase} ${r.cpu.toFixed(0)} ms link ${r.link} buf ${(r.buf / 1e6).toFixed(2)}MB tex ${r.texN} draws ${r.draws} | ${r.ch.join(' ').slice(0, 260)}`);
await browser.close(); await served.close(); process.exit(0);
