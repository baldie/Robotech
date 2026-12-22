// Scratch (Mach E16; not on main): the raid cutscene on the emulated phone, query arms in lockstep on the fake clock.
// Every arm steps the same frame before any arm steps the next, order rotating, so machine drift hits all alike.
// Each frame is timed as tools/perf/route.ts does (clock step to a 1-pixel read).
// Copy into tools/perf/ and run: npx tsx tools/perf/raidArms.ts <out.json> <last frame> [name=query ...]
import { writeFileSync } from 'node:fs';
import { launchChromium } from '../release/chromium.ts';
import { PHONE_LANDSCAPE as PHONE_LANDSCAPE_OPTS } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { noCard } from '../visual/noCard.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const [out, lastArg, ...armArgs] = process.argv.slice(2);
const last = Number(lastArg), t0 = Date.now(), FRAME = 100;
const QUERY = 'biome=city&cityseed=3&intro=0&at=chase&wave=2&perf=on';
const SYNC = `(() => { const c = document.querySelector('#scene'); const gl = c.getContext('webgl2'); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)); })()`;
const served = await serveDir('dist');
const browser = await launchChromium();
const arms = await Promise.all(armArgs.map(async (a) => {
  const i = a.indexOf('='), name = a.slice(0, i), q = a.slice(i + 1);
  const ctx = await browser.newContext({ ...PHONE_LANDSCAPE_OPTS, reducedMotion: 'no-preference' });
  const page = await ctx.newPage(); page.setDefaultTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
  await page.goto(`${served.url}?${noCard([QUERY, q].filter(Boolean).join('&'))}`, { waitUntil: 'load', timeout: 180_000 });
  if (!(await waitForBackdrop(page))) errors.push('backdrop not settled');
  if (!(await waitForFlag(page, CITY_PROPS_SETTLED, 30_000))) errors.push('props not settled');
  return { name, page, errors, frames: [] as any[] };
}));
console.log(`loaded ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (let f = 1; f <= last; f++) for (let k = 0; k < arms.length; k++) {
  const arm = arms[(k + f) % arms.length]!;
  await arm.page.evaluate('globalThis.__robotechPerf && globalThis.__robotechPerf.reset()');
  const a = performance.now();
  await arm.page.clock.fastForward(FRAME); await arm.page.evaluate(SYNC);
  const ms = performance.now() - a;
  const s: any = await arm.page.evaluate(`(() => { const p = globalThis.__robotechPerf?.sample(); return { n: globalThis.__robotechFrames ?? 0, d: p?.drawCalls, t: p?.triangles, m: p?.activeMeshes, air: document.body.dataset.airRush ?? null }; })()`);
  arm.frames.push({ f, ms: +ms.toFixed(1), ...s });
  if (process.env.SNAP && process.env.SNAP.split(',').includes(String(f))) await arm.page.screenshot({ path: `${out}-${arm.name}-${f}.png` });
}
writeFileSync(out!, JSON.stringify(arms.map((a) => ({ name: a.name, errors: a.errors, frames: a.frames }))));
for (const a of arms) console.log(a.name, 'last n', a.frames.at(-1).n, 'air on frames', a.frames.filter((x) => x.air === 'on').map((x) => x.f).join(' '), 'errors', a.errors.slice(0, 3));
console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close(); await served.close(); process.exit(0);
