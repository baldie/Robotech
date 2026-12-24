// Scratch (Mach E22; not on main; copy into tools/perf/): one frame of a harness profile as a source-mapped call tree.
// DIST=<dist> npx tsx tools/perf/frameMap.ts <json> <frame> [min ms]
import { readFileSync, existsSync } from 'node:fs';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const [file, frame, min = '2'] = process.argv.slice(2);
const { profile, rows } = JSON.parse(readFileSync(file!, 'utf8'));
const maps = new Map<string, TraceMap | null>();
const map = (u: string) => { const n = u.split('/').pop()!.split('?')[0]!; if (!maps.has(n)) { const p = `${process.env.DIST}/bundle/${n}.map`; maps.set(n, existsSync(p) ? new TraceMap(readFileSync(p, 'utf8') as any) : null); } return maps.get(n)!; };
const label = (c: any) => { if (!c.url) return c.functionName || '(native)'; const m = map(c.url); const o = m && originalPositionFor(m, { line: c.lineNumber + 1, column: c.columnNumber }); return o?.source ? `${o.source.replace(/^(\.\.\/)+/, '').replace('node_modules/@babylonjs/core', 'bjs')}:${o.line} ${o.name ?? c.functionName}` : c.functionName; };
const N = new Map<number, any>(profile.nodes.map((n: any) => [n.id, { ...n, t: 0 }])), par = new Map<number, number>();
for (const n of profile.nodes) for (const c of n.children ?? []) par.set(c, n.id);
const r = rows.find((x: any) => x.f === Number(frame)); let t = profile.startTime;
profile.samples.forEach((s: number, i: number) => { t += profile.timeDeltas[i]; if (t < r.from || t > r.to) return; for (let id: number | undefined = s; id !== undefined; id = par.get(id)) N.get(id).t += profile.timeDeltas[i] / 1000; });
const show = (id: number, d: number) => { const n = N.get(id); if (n.t < Number(min) || d > 24) return; console.log(`${n.t.toFixed(1).padStart(6)} ${' '.repeat(d)}${label(n.callFrame)}`); for (const c of [...(n.children ?? [])].sort((a: number, b: number) => N.get(b).t - N.get(a).t)) show(c, d + 1); };
show(profile.nodes[0].id, 0);
