// Scratch (Mach E15, from E11's interleave.ts; phone page, paired differences against the first arm; not on main): several builds/queries of one held city pose, loaded together in one browser,
// requestAnimationFrame gated so only one page renders at a time, sampled in interleaved rounds of an even frame count.
// Copy into tools/perf/ and run: npx tsx tools/perf/interleave.ts <pose query> <rounds> <frames> name=<dist>[?query] ...
import { serveDir } from '../visual/serve.ts';
import { waitForFrames } from '../release/frames.ts';
import { noCard } from '../visual/noCard.ts';
import { launchBench } from './city.ts';
import { devices } from 'playwright';
const [pose, roundsArg, framesArg, ...armArgs] = process.argv.slice(2);
const rounds = Number(roundsArg), frames = Number(framesArg), t0 = Date.now();
const gate = `(() => {
  const real = window.requestAnimationFrame.bind(window); let held = []; let open = true, last = -1, stamps = [];
  const wrap = (cb) => (t) => { if (!open) { held.push(cb); return; } if (t !== last) { last = t; stamps.push(performance.now()); } cb(t); };
  window.requestAnimationFrame = (cb) => { if (open) return real(wrap(cb)); held.push(cb); return -1; };
  window.__gate = { close() { open = false; }, open() { open = true; stamps = []; const h = held; held = []; for (const cb of h) real(wrap(cb)); }, stamps: () => stamps };
})()`;
const browser = await launchBench();
const arms = await Promise.all(armArgs.map(async (a) => {
  const [, name, dist, query = ''] = /^([^=]+)=([^?]+)\??(.*)$/.exec(a)!;
  const served = await serveDir(dist!);
  const ctx = await browser.newContext({ ...devices['Pixel 7 landscape'] });
  const page = await ctx.newPage(); page.setDefaultTimeout(300_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(gate);
  const q = ['biome=city', 'cityseed=5', 'intro=0', 'perf=hold', pose, query].filter(Boolean).join('&');
  await page.goto(`${served.url}?${noCard(q)}`, { waitUntil: 'load', timeout: 300_000 });
  const bad = await waitForFrames(page, 30, 300_000); if (bad) throw new Error(`${name}: ${bad}`);
  await page.waitForTimeout(6000);
  await page.evaluate('window.__gate.close()');
  return { name: name!, page, errors, ms: [] as number[], served };
}));
console.log(`loaded ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (let r = 0; r < rounds; r++) for (let k = 0; k < arms.length; k++) {
  const arm = arms[(k + r) % arms.length]!;
  await arm.page.evaluate('window.__gate.open()');
  await arm.page.waitForFunction(`window.__gate.stamps().length > ${frames + 2}`, undefined, { polling: 50 });
  const ms = await arm.page.evaluate<number>(`(() => { window.__gate.close(); const s = window.__gate.stamps(); return (s[${frames + 2}] - s[2]) / ${frames}; })()`);
  arm.ms.push(ms);
}
const med = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)]!;
const groups: Record<string, any[]> = {};
for (const a of arms) {
  await a.page.evaluate('window.__gate.open()');
  const s: any = await a.page.evaluate('window.__robotechPerf.sample()');
  groups[a.name] = await a.page.evaluate('window.__robotechPerf.breakdown()') as any[];
  console.log(`${a.name.padEnd(8)} mean-frame ms median ${med(a.ms).toFixed(1)} range ${Math.min(...a.ms).toFixed(1)}-${Math.max(...a.ms).toFixed(1)} [${a.ms.map((x) => x.toFixed(0)).join(' ')}] camera ${s.cameraDraws} active ${s.activeMeshes} mats ${s.materials} all ${JSON.stringify({d:s.drawCalls,t:s.triangles,targets:s.targets})} step ${s.stepMs.toFixed(1)} errors ${a.errors.length}`);
  await a.page.evaluate('window.__gate.close()');
}
for (const a of arms.slice(1)) {
  const d = a.ms.map((x, i) => 100 * (x / arms[0]!.ms[i]! - 1));
  console.log(`paired ${a.name.padEnd(8)} vs ${arms[0]!.name}: median ${med(d).toFixed(1)}% range ${Math.min(...d).toFixed(1)}..${Math.max(...d).toFixed(1)}% [${d.map((x) => x.toFixed(1)).join(' ')}]`);
}
const key = (g: any) => `${g.material}|${g.drawCalls}|${g.triangles}`;
const first = arms[0]!.name;
for (const a of arms.slice(1)) {
  const A = new Set(groups[first]!.map(key)), B = new Set(groups[a.name]!.map(key));
  for (const g of groups[a.name]!) if (!A.has(key(g))) console.log(`  + ${a.name}: ${key(g)} ${g.names.slice(0, 4)}`);
  for (const g of groups[first]!) if (!B.has(key(g))) console.log(`  - ${a.name}: ${key(g)} ${g.names.slice(0, 4)}`);
}
console.log(`total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close(); process.exit(0);
