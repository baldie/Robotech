// Scratch (Mach E24; not on main; copy into tools/perf/): a multiplayer join from the title, then form changes, on the real clock with draws muted.
// Names every program linked once flying (frame, shader, who asked), and the longest frames. npx tsx tools/perf/joinRun.ts <dist> <out.json> [shared|relay] [extra query]
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';
import { startMpServer } from '../../src/server/host.ts';
const [dist, out, kind = 'relay', extra = ''] = process.argv.slice(2);
const t0 = Date.now(), served = await serveDir(dist!), origin = new URL(served.url).origin;
const server = await startMpServer({ port: 0, origins: [origin] } as never), browser = await launchChromium();
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage(); page.setDefaultTimeout(70_000);
const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.addInitScript(`performance.setResourceTimingBufferSize(3000); (() => { window.__f = []; const F = window.fetch; window.fetch = function (...a) { window.__f.push([performance.now(), String(a[0]?.url ?? a[0]), new Error().stack]); return F.apply(this, a); }; const O = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (...a) { window.__f.push([performance.now(), String(a[1]), new Error().stack]); return O.apply(this, a); }; Error.stackTraceLimit = 40; const P = WebGL2RenderingContext.prototype, now = () => performance.now();
 for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','generateMipmap']) { const r = P[k]; P[k] = function (...a) { if (!window.__draw) return r.apply(this, a); }; }
 window.__draw = true; const g = window.__g = { links: [], frames: [], marks: [], dels: [] }; const ids = new WeakMap(); const D = P.deleteProgram; P.deleteProgram = function (p) { g.dels.push({ t: now(), id: ids.get(p), at: new Error().stack.split('\\n').slice(2).map((x) => x.trim().replace(/https?:[^ ]*\\//, '')).join(' < ') }); return D.call(this, p); };
 const L = P.linkProgram; P.linkProgram = function (p) { const s = (this.getAttachedShaders(p) ?? []).map((x) => this.getShaderSource(x) ?? ''); const src = s.join('\\n'); const t = now(); L.call(this, p); ids.set(p, g.links.length); let h = 0; for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) | 0; g.links.push({ t, h, src: s, name: (src.match(/#define SHADER_NAME (\\S+)/g) ?? []).map((x) => x.split(' ')[2]).join('|'), len: s.map((x) => x.length).join('+'), defs: [...new Set(src.match(/^#define \\w+( \\S+)?$/gm) ?? [])].map((x) => x.slice(8)), at: new Error().stack.split('\\n').slice(2).map((x) => x.trim().replace(/https?:[^ ]*\\//, '')).join(' < ') }); };
 let last = now(); const tick = () => { const t = now(); g.frames.push([t, t - last]); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
 new MutationObserver((ms) => { for (const m of ms) if (m.target.id === 'biome-card' && m.attributeName === 'hidden') g.marks.push([now(), 'cover', m.target.hidden ? 'down' : 'up']); else if (/data-(form|biome-ready)/.test(m.attributeName)) g.marks.push([now(), m.attributeName, m.target.getAttribute(m.attributeName)]); }).observe(document, { subtree: true, attributes: true }); })()`);
const mark = (s: string) => page.evaluate(`__g.marks.push([performance.now(), 'did', ${JSON.stringify(s)}])`);
await page.goto(`${served.url}?mpserver=ws://localhost:${server.port}&perf=on${kind === 'shared' ? '&mpworld=on' : ''}${extra}`, { waitUntil: 'load' });
await page.locator('.mp-row button').first().click();
await page.locator('#mp-join-name').fill('Mach'); const cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); await page.evaluate(`console.timeStamp('x'); __g.p0 = performance.now()`); await mark('join'); await page.locator('#mp-join button.primary').click();
await page.waitForFunction(`(() => { const j = __g.marks.find((m) => m[2] === 'join')[0]; const r = __g.marks.filter((m) => m[1] === 'data-biome-ready' && m[0] > j); return r.length > 1 && r.at(-1)[2]; })()`, undefined, { timeout: 90_000 });
await page.waitForTimeout(3600); const prof: any = await cdp.send('Profiler.stop'); writeFileSync(out + '.cpuprofile', JSON.stringify(prof.profile)); await page.waitForTimeout(2400); await page.keyboard.down('KeyW');
for (const k of (process.env.KEYS ?? 'KeyX').split(',')) { await mark(k); await page.keyboard.press(k, { delay: 80 }); await page.waitForTimeout(4000); }
const f0 = await page.evaluate('window.__f'); const g: any = await page.evaluate('__g'), body = await page.evaluate('({...document.body.dataset})');
const res: any = await page.evaluate(`performance.getEntriesByType('resource').map((r) => [r.startTime, r.responseEnd, r.name.replace(/^.*\\/\\/[^/]*/, ''), r.decodedBodySize, r.initiatorType])`);
await page.evaluate('window.__draw = false'); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}.png` }).catch(() => {});
writeFileSync(out!, JSON.stringify({ g, body, errors }));
const ready = g.marks.filter((m: any) => m[1] === 'data-biome-ready' && m[2]).at(-1)?.[0] ?? 0, up = (t: number) => ((t - ready) / 1000).toFixed(2);
console.log(`${dist!.split('/').slice(-2).join('/')} ${kind} ready after ${((ready - g.marks.find((m: any) => m[2] === 'join')[0]) / 1000).toFixed(1)} s; ${((Date.now() - t0) / 1000).toFixed(0)} s; errors ${errors.length} ${errors.slice(0, 2)}`);
for (const m of g.marks) if (m[0] >= ready) console.log('mark', up(m[0]), m[1], m[2]);
console.log('LATE files', res.filter((r: any) => r[0] > ready && r[0] < ready + 6000).map((r: any) => `\n  file ${up(r[0])}-${up(r[1])} ${(r[3] / 1024).toFixed(0)}kB ${r[4]} ${r[2]}`).join(''));
const after = g.links.filter((l: any) => l.t > ready); console.log('links before', g.links.length - after.length, 'after', after.length);
for (const l of after) console.log('link', up(l.t), l.name, l.len, '|', l.at.split(' < ').filter((x: string) => !/shaderProcessor|_createShaderProgram|createShaderProgram|PipelineContext|Engine|_processShader|_useFinalCode/.test(x)).join(' < ').slice(0, 600));
for (const l of after) { const same = g.links.map((x: any, i: number) => [x, i]).filter(([x]: any) => x.h === l.h && x.t < l.t); console.log('again', up(l.t), l.len, 'linked before at', same.map(([x, i]: any) => `${up(x.t)} deleted ${g.dels.filter((d: any) => d.id === i).map((d: any) => up(d.t) + ' ' + d.at.split(' < ').filter((q: string) => /src|main|scene|craft|snapshot|dispose|swap|fit/i.test(q)).slice(0, 14).join(' < '))}`).join(' ; ') || 'never'); }
const down = g.marks.filter((m: any) => m[1] === 'cover' && m[2] === 'down').at(-1)?.[0] ?? 0; const key = g.marks.find((m: any) => m[1] === 'did' && m[2].startsWith('Key'))[0];
console.log('COVER down', up(down), 'links after it', g.links.filter((l: any) => l.t > down).length, 'before key', g.links.filter((l: any) => l.t > down && l.t < key).length);
console.log('FIRST12 after cover', g.frames.filter((f: any) => f[0] > down).slice(0, 12).map((f: any) => f[1].toFixed(0)).join(' '));
console.log('LONGEST cover..key', g.frames.filter((f: any) => f[0] > down && f[0] < key).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8).map((f: any) => `${f[1].toFixed(0)}@${((f[0] - down) / 1000).toFixed(2)}`).join(' '));
console.log('longest', g.frames.filter((f: any) => f[0] > ready).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8).map((f: any) => `${f[1].toFixed(0)}@${up(f[0])}`).join(' '));
const ff: any = f0; for (const x of ff.filter((x: any) => x[0] > ready && x[0] < ready + 6000)) console.log('ASK', up(x[0]), x[1].replace(/^.*\/\/[^/]*/, ''), x[2].split('\n').slice(2).map((q: string) => q.trim().replace(/https?:[^ ]*\//, '')).join(' < ').slice(0, 500)); await browser.close(); await server.close(); await served.close(); process.exit(0);
