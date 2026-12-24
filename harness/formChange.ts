// Scratch (Mach E21; not on main; copy into tools/perf/): hitchRun.ts cut down to one or more form changes (KEYS=KeyX,KeyX), naming who uploads what on each frame over 1 MB. About 30 s a load. An unminified dist names the callers.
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
await page.addInitScript(`window.__realNow = performance.now.bind(performance);`);
const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; Error.stackTraceLimit = 14; const g = window.__gl = { ups: [], link: 0, buf: 0, tex: 0, texN: 0 };
 for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','generateMipmap']) { const r = P[k]; P[k] = function (...a) { if (!window.__mute) return r.apply(this, a); }; }
 const wrap = (k, f) => { const r = P[k]; P[k] = function (...a) { f(a); return r.apply(this, a); }; };
 g.progs = []; const L = P.linkProgram; P.linkProgram = function (p) { g.link++; const src = (this.getAttachedShaders(p) ?? []).map((x) => this.getShaderSource(x) ?? ''); const t = window.__realNow(); const r = L.call(this, p); g.progs.push({ name: (src.join(' ').match(/#define SHADER_NAME (\\S+)/g) ?? []).map((x) => x.split(' ')[2]).join('|'), len: src.map((x) => x.length).join('+'), defs: [...new Set(src.join('\\n').match(/^#define \\w+( \\S+)?$/gm) ?? [])].map((x) => x.slice(8)), unis: [...new Set((src.join('\\n').match(/uniform [^;]+;/g) ?? []))].map((x) => x.split(' ').pop()).join(''), ms: window.__realNow() - t }); return r; };
 const GP = P.getProgramParameter; P.getProgramParameter = function (p, q) { const t = window.__realNow(); const r = GP.call(this, p, q); g.wait = (g.wait ?? 0) + window.__realNow() - t; return r; }; const up = (k, n) => { g.buf += n; if (window.__trace && n > 20000) g.ups.push([k, n, new Error().stack.split('\\n').slice(3).map((x) => x.trim().replace(/https?:[^ ]*\\//, '')).join(' < ')]); }; wrap('bufferData', (a) => up('data', typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0)); wrap('bufferSubData', (a) => up('sub', a[2]?.byteLength ?? 0));
 wrap('texImage2D', () => g.texN++); wrap('texSubImage2D', () => g.texN++); })()`);
await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
// The clock moves inside a frame, as in play (#2704): work under a time budget must be able to run out.
if (!process.env.FROZEN) await page.addInitScript(`(() => { const fake = performance.now.bind(performance); let base = -1, at = 0; performance.now = () => { const b = fake(); if (b !== base) { base = b; at = window.__realNow(); } return b + Math.min(window.__realNow() - at, 32.9); }; })()`);
await page.goto(`${served.url}?${noCard(`biome=city&cityseed=5&intro=0&perf=on${extra}`)}`, { waitUntil: 'load', timeout: 120_000 });
if (!(await waitForBackdrop(page))) errors.push('backdrop');
if (!(await waitForFlag(page, CITY_PROPS_SETTLED, 30_000))) errors.push('props');
// With `&biomecard=on` in the extra query: run the readiness pass behind the card first, and time it.
if (extra.includes('biomecard=on')) { const w0 = Date.now(); let n = 0; const links = () => page.evaluate('window.__gl.link') as Promise<number>; const l0 = await links();
  while (n < 600 && !(await page.evaluate("document.body.dataset.biomeReady"))) { await page.clock.fastForward(33); n++; }
  console.log('biomeReady', await page.evaluate("document.body.dataset.biomeReady"), 'frames', n, 'ms', Date.now() - w0, 'links', (await links()) - l0); }
const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
const met = async () => { const m = (await cdp.send('Performance.getMetrics')).metrics; const g = (n: string) => m.find((x) => x.name === n)!.value; return { cpu: g('TaskDuration') * 1000, ts: g('Timestamp') * 1e6, heap: g('JSHeapUsedSize') / 1e6 }; };
const READ = `(() => { const o = {...window.__gl}, d = {...document.body.dataset}; const p = globalThis.__robotechPerf.sample(); window.__gl.progs = []; window.__gl.ups = []; window.__gl.wait = 0; window.__gl.link = window.__gl.buf = window.__gl.texN = 0; globalThis.__robotechPerf.reset(); return { gl: o, d, draws: p.drawCalls }; })()`;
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
const died = false; await run('fly', 60); await page.evaluate('window.__trace = true');
for (const k of (process.env.KEYS ?? 'KeyX').split(',')) { await page.keyboard.press(k); await run('form', 75); }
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
const err = await page.evaluate(`[performance.now(), !!document.createElement('canvas').getContext('webgl2').getExtension('KHR_parallel_shader_compile')]`); console.log('parallel compile', err);
for (const r of rows.filter((r) => r.f > 20 && r.link)) console.log(`link f${r.f} ${r.phase} cpu ${r.cpu.toFixed(0)} n ${r.link} wait ${(r.wait ?? 0).toFixed(0)} ${[...new Set(r.progs.map((p: any) => p.name))].join(',')}`);
for (const r of slow) console.log(`f${r.f} ${r.phase} ${r.cpu.toFixed(0)} ms link ${r.link} buf ${(r.buf / 1e6).toFixed(2)}MB tex ${r.texN} draws ${r.draws} | ${r.ch.join(' ').slice(0, 260)}`);
for (const r of rows.filter((r) => r.phase === 'form' && r.buf > 1e6)) { const m = new Map(); for (const [k, n, st] of r.ups) { const e = m.get(k + ' ' + st) ?? [0, 0]; e[0]++; e[1] += n; m.set(k + ' ' + st, e); }
 console.log(`UP f${r.f} ${(r.buf/1e6).toFixed(2)}MB cpu ${r.cpu.toFixed(0)}`); for (const [k, [c, n]] of [...m].sort((a, b) => b[1][1] - a[1][1]).slice(0, 8)) console.log('   ', c, (n/1e6).toFixed(2), k.slice(0, 900)); }
for (const r of slow.slice(0, 3)) console.log('SLOW', r.f, r.cpu.toFixed(0), '\n  self', r.self.join('\n       '), '\n  inc', r.inc.join('\n      '));
await browser.close(); await served.close(); process.exit(0);
