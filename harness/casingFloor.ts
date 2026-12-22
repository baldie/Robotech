// Scratch (Mach E11, not on main): the brass casings' floor query, main.ts floorUnder (a scan of every
// building part), against the same query bucketed on a grid. Copy into tools/perf/, run with npx tsx. No renderer.
import { buildingParts } from '../../src/core/city/surface';
import { groundTop } from '../../src/core/city/ground';
import { wallTopAt } from '../../src/core/city/stairFrame';
import { cityLayout } from '../../src/core/city/simCity';
import { createCasingPool, drawn, ejectCasing, stepCasings } from '../../src/core/gun/casings';
import { seeded } from '../../src/core/breach/random';

const layout = cityLayout('', 5);
const parts = buildingParts(layout);
type P = (typeof parts)[number];
let ground = true;
const best = (ps: readonly P[], x: number, z: number, y: number) => {
  let f = ground ? groundTop(layout, x, z) : 0;
  for (const p of ps) { if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue; const t = wallTopAt(p, x, z); if (t <= y + 0.5 && t > f) f = t; }
  return f;
};
const CELL = 16, grid = new Map<string, P[]>();
for (const p of parts) for (let a = Math.floor(p.x0 / CELL); a <= Math.floor(p.x1 / CELL); a++) for (let b = Math.floor(p.z0 / CELL); b <= Math.floor(p.z1 / CELL); b++) { const k = a + ',' + b; (grid.get(k) ?? grid.set(k, []).get(k)!).push(p); }
const scan = (x: number, z: number, y: number) => best(parts, x, z, y);
const cell = (x: number, z: number, y: number) => best(grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) ?? [], x, z, y);
console.log(`parts ${parts.length}`);
const run = (floor: (x: number, z: number, y: number) => number, port: { x: number; y: number; z: number }, cap: number) => {
  const pool = createCasingPool(cap), r = seeded(2310); let ms = 0, n = 0, moving = 0; const per: number[] = [];
  for (let f = 0; f < 900; f++) {
    const t = performance.now();
    if (f % 3 === 0) ejectCasing(pool, port, { x: 1, y: 0, z: 0 }, floor(port.x, port.z, port.y), r);
    stepCasings(pool, 1 / 60, [], floor);
    const d = performance.now() - t; if (f >= 300) { per.push(d); ms += d; n++; for (const c of pool.casings) if (c.live && !c.resting) moving++; }
  }
  per.sort((a, b) => a - b); return { mean: ms / n, p95: per[Math.floor(per.length * 0.95)]!, moving: moving / n, live: drawn(pool) };
};
const b0 = parts[0]!;
const port = { x: b0.x1 + 4, y: groundTop(layout, b0.x1 + 4, b0.z0) + 9, z: b0.z0 };
let bad = 0; const rr = seeded(1);
for (let i = 0; i < 20000; i++) { const p = parts[Math.floor(rr() * parts.length)]!; const x = p.x0 + (rr() * 1.4 - 0.2) * (p.x1 - p.x0), z = p.z0 + (rr() * 1.4 - 0.2) * (p.z1 - p.z0), y = rr() * 80; if (scan(x, z, y) !== cell(x, z, y)) bad++; }
console.log(`grid answers differing from the scan: ${bad} / 20000`);
for (const cap of [64, 32]) for (let i = 0; i < 3; i++) for (const [n, f] of [['scan', scan], ['grid', cell]] as const) { const r = run(f, port, cap); console.log(`cap ${cap} ${n} mean ${(r.mean * 1000).toFixed(1)} us p95 ${(r.p95 * 1000).toFixed(1)} us moving ${r.moving.toFixed(1)} live ${r.live}`); }
