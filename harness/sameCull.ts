// Scratch (Mach E53, #4028; not on main; copy into tools/perf/): one page, held still; picture with the cull, without, with again.
// npx tsx tools/perf/sameCull.ts <dist> <out dir> [first,count]   Any pixel that differs between A and B, and not between A and C, is the cull's.
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';
import { noCard } from '../visual/noCard.ts';
import { waitForBackdrop, waitForFlag } from '../visual/capture.ts';
import { CITY_PROPS_SETTLED } from '../../src/render/settle.ts';
const [dist, out, part = '0,99'] = process.argv.slice(2);
const E = 'biome=earth&saddlegun=off&death=off&scout=off';
const spot = (x: number, z: number, yaw: number) => `${E}&shotpilot=${x}:0:${z}:${yaw}`;
const POSES = ['biome=city&at=street', 'biome=city&at=roofs', 'biome=city&at=canyon', 'biome=city&at=breakables', `${E}&at=chase`, `${E}&shotdrive=whole`,
 spot(-22.93, 9.6, 0), spot(-22.93, 9.6, 90), spot(-22.93, 9.6, 180), spot(-184.2, 1.9, 90), spot(-184.2, 1.9, 200), spot(40, 60, 300)];
const [first, count] = part.split(',').map(Number);
mkdirSync(out!, { recursive: true });
const served = await serveDir(dist!), browser = await launchChromium();
for (const [k, q] of POSES.entries()) { if (k < first! || k >= first! + count!) continue;
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 }); const page = await ctx.newPage(); page.setDefaultTimeout(120_000);
  await page.addInitScript(`for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) { const r = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { window.__d = (window.__d ?? 0) + 1; return r.apply(this, a); }; } Object.defineProperty(Object.prototype, 'getActiveMeshCandidates', { configurable: true, set(v) { (window.__scenes ??= []).push(this); Object.defineProperty(this, 'getActiveMeshCandidates', { value: v, writable: true, configurable: true, enumerable: true }); } });`);
  await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000);
  await page.goto(`${served.url}?${noCard(`${q}&cityseed=5&intro=0&fps=off&perf=on`)}`, { waitUntil: 'load' });
  const ready = [await waitForBackdrop(page), await waitForFlag(page, CITY_PROPS_SETTLED, 60_000)];
  for (let i = 0; i < 45; i++) await page.clock.fastForward(33);
  // Whole frames with the clock stopped: nothing steps, so only the cull can change the picture. Two each, for passes drawn every other frame.
  // A few things move all the same (a pixel that differs between two draws in one state is left out): five of each, in turns.
  const { shots, n, d } = (await page.evaluate(`(() => { const ss = window.__scenes.filter((s) => Array.isArray(s.meshes)); const e = ss[0].getEngine(); const cv = e.getRenderingCanvas();
    const mine = ss.flatMap((s) => s.meshes).filter((m) => Object.hasOwn(m, 'isInFrustum')); const force = (on) => { for (const m of mine) m.alwaysSelectAsActiveMesh = on; };
    const take = () => { window.__d = 0; e._renderFrame(); e._renderFrame(); return cv.toDataURL('image/png').split(',')[1]; };
    take(); const shots = [], d = []; for (let i = 0; i < 10; i++) { force(i % 2 === 1); shots.push(take()); d.push(window.__d / 2); } force(false); return { shots, n: mine.length, d }; })()`)) as { shots: string[]; n: number; d: number[] };
  const px = await Promise.all(shots.map((x) => sharp(Buffer.from(x, 'base64')).removeAlpha().raw().toBuffer()));
  let still = 0, moving = 0, changed = 0, worst = 0; const at = (b: Buffer, i: number) => (b[i]! << 16) | (b[i + 1]! << 8) | b[i + 2]!;
  for (let i = 0; i < px[0]!.length; i += 3) { const [A, B] = [0, 1].map((s) => px.filter((_, j) => j % 2 === s).map((b) => at(b, i))) as [number[], number[]]; if (A.some((v) => v !== A[0]) || B.some((v) => v !== B[0])) { moving++; continue; } still++; if (A[0] !== B[0]) { changed++; for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(px[0]![i + c]! - px[1]![i + c]!)); } }
  console.log(k, q.replace(E, 'earth'), ready.join(), 'meshes', n, 'draws', d[0], '->', d[1], '| changed by the cull', changed, 'px, max', worst, '| compared', still, 'left out', moving);
  const a = shots[0]!, b = shots[1]!; writeFileSync(`${out}/${k}-b.png`, Buffer.from(b, 'base64'));
  writeFileSync(`${out}/${k}-a.png`, Buffer.from(a, 'base64')); await ctx.close(); }
await browser.close(); await served.close(); process.exit(0);
