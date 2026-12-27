// Scratch (Mach E35, #3365; not on main; copy into tools/perf/): in one city flight on phone settings, GL draws skipped, switch every 3 s
// between live window.innerWidth/innerHeight (A) and cached ones (B), and compare main-thread time a frame. npx tsx tools/perf/sizeArms.ts <dist> [cpu slowdown] [pairs] [extra query]
import { launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { serveDir } from '../visual/serve.ts';
import { noCard } from '../visual/noCard.ts';
import { waitForFrames } from '../release/frames.ts';
const [dist, cpu = '1', pairs = '6', extra = ''] = process.argv.slice(2);
const served = await serveDir(dist!), browser = await launchChromium();
const ctx = await browser.newContext({ ...PHONE, viewport: { width: 842, height: 1567 }, deviceScaleFactor: 1 });
const page = await ctx.newPage(); page.setDefaultTimeout(60_000);
const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(`(() => { const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear']) { const r = P[k]; P[k] = function (...a) { if (!window.__mute) return r.apply(this, a); }; } window.__mute = true;
Object.defineProperty(Object.prototype, "getActiveMeshCandidates", { configurable: true, set(v) { (window.__scenes ??= []).push(this); Object.defineProperty(this, "getActiveMeshCandidates", { value: v, writable: true, configurable: true, enumerable: true }); } });
 window.__n = 0; const t = () => { window.__n++; requestAnimationFrame(t); }; requestAnimationFrame(t); })()`);
await page.goto(`${served.url}?${noCard(`biome=city&at=chase&cityseed=5&intro=0&perf=on${extra}`)}`, { waitUntil: 'load' });
const bad = await waitForFrames(page, 60, 60_000); if (bad) errors.push(bad);
await page.waitForTimeout(5000); await page.locator('#scene').focus();
const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
await page.keyboard.down('KeyA'); await page.waitForTimeout(2000);
console.log(await page.evaluate(`JSON.stringify(window.__scenes.filter((x) => Array.isArray(x.meshes) && x.meshes.length).map((sc) => { const m = sc.meshes, by = {}; let off = 0, invis = 0, noSub = 0, layer = 0, never = 0;
 const cam = sc.activeCamera; for (const x of m) { if (!x.isEnabled()) { off++; const k = (x.name || '?').replace(/[0-9]+/g, '#').slice(0, 28); by[k] = (by[k] ?? 0) + 1; } else if (!x.isVisible || !x.visibility) invis++; else if (!x.subMeshes?.length) noSub++; else if (cam && !(x.layerMask & cam.layerMask)) layer++; if (x.alwaysSelectAsActiveMesh) never++; }
 return { meshes: m.length, transformNodes: sc.transformNodes.length, off, invis, noSub, layer, always: never, active: sc.getActiveMeshes().length, materials: sc.materials.length, topOff: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 25) }; }))`));
await browser.close(); await served.close(); process.exit(0);
