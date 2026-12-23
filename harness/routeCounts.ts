// Scratch (Mach E17; not on main): fight arms on the fake clock; main-thread CPU per frame (CDP) and a V8 profile.
// npx tsx tools/perf/combatArms.ts <dist> <out> <phone|desktop> <warm> <frames> name=[keys@]query ...
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { PHONE_LANDSCAPE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const [dist, out, dev, warmA, framesA, ...armArgs] = process.argv.slice(2);
const warm = Number(warmA), frames = Number(framesA), t0 = Date.now();
const SYNC = `(() => { const c = document.querySelector('#scene'); const gl = c.getContext('webgl2'); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)); })()`;
const served = await serveDir(dist!);
const browser = await launchChromium();
const q50 = (x: number[], p: number) => [...x].sort((a, b) => a - b)[Math.min(x.length - 1, Math.floor(x.length * p))]!;
for (const a of armArgs) {
  const i = a.indexOf('='), name = a.slice(0, i); let q = a.slice(i + 1), keys: string[] = [];
  if (q.includes('@')) { const [k, r] = q.split('@'); keys = k!.split(','); q = r!; }
  const ctx = await browser.newContext(dev === 'phone' ? { ...PHONE_LANDSCAPE, deviceScaleFactor: 0.5 } : { viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage(); page.setDefaultTimeout(120_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  // After warm-up the GPU draws are skipped (window.__mute): software raster would swamp the page's own CPU. Babylon still counts them.
  await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','generateMipmap']) { const real = P[k]; P[k] = function (...a) { if (!window.__mute) return real.apply(this, a); }; } })()`);
  await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
  await page.goto(`${served.url}?${noCard(`biome=city&cityseed=5&intro=0&perf=on&${q}`)}`, { waitUntil: 'load', timeout: 120_000 });
  if (!(await waitForBackdrop(page))) errors.push('backdrop');
  if (!(await waitForFlag(page, CITY_PROPS_SETTLED, 30_000))) errors.push('props');
  const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  const task = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!.value * 1000;
  const rows: any[] = [];
  for (let f = 1; f <= warm + frames; f++) {
    if (f === 11) { await page.mouse.move(320, 180); for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -100); await page.keyboard.down('KeyA'); } if (f === 51) await page.keyboard.down('ShiftLeft');
    if (f === warm - 20) await page.evaluate('window.__mute = true');
    if (f === warm + 1) await cdp.send('Profiler.start');
    await page.evaluate('globalThis.__robotechPerf.reset()');
    const b = await task(); await page.clock.fastForward(50); const cpu = (await task()) - b;
    await page.evaluate(SYNC);
    const s: any = await page.evaluate(`(() => { const p = globalThis.__robotechPerf.sample(); return { d: p.drawCalls, m: p.activeMeshes, t: p.triangles, targets: p.targets }; })()`);
    if (f > warm) rows.push({ f, cpu, ...s });
  }
  const { profile } = await cdp.send('Profiler.stop');
  await page.evaluate('window.__mute = false'); await page.clock.fastForward(50);
  await page.screenshot({ path: `${out}-${name}.png` });
  const data: any = await page.evaluate('({...document.body.dataset})');
  writeFileSync(`${out}-${name}.json`, JSON.stringify({ rows, profile, data, errors }));
  const c = rows.map((r) => r.cpu), d = rows.map((r) => r.d);
  console.log(`${dev} ${name.padEnd(9)} cpu mean ${(c.reduce((x, y) => x + y) / c.length).toFixed(1)} p50 ${q50(c, .5).toFixed(1)} p95 ${q50(c, .95).toFixed(1)} max ${Math.max(...c).toFixed(0)} | draws ${q50(d, .5)} (${Math.min(...d)}-${Math.max(...d)}) tris ${q50(rows.map((r) => r.t), .5)} | err ${errors.length} ${errors[0] ?? ''} | ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await ctx.close();
}
await browser.close(); await served.close(); process.exit(0);
