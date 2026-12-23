// Scratch (Mach E17): per-burst time of one mapped function: contiguous samples grouped by gaps. npx tsx burst.ts <json> <fn substring> <map file regexp unused>
import { readFileSync } from 'node:fs';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const { profile, rows } = JSON.parse(readFileSync(process.argv[2]!, 'utf8')); const want = process.argv[3]!;
const maps = new Map<string, any>(); const by = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n]));
const parent = new Map<number, number>(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const lab = (c: any) => { if (!c.url) return c.functionName; const f = c.url.split('/').pop(); if (!maps.has(f)) { try { maps.set(f, new TraceMap(readFileSync(`${process.env.DIST ?? "dist"}/bundle/${f}.map`, 'utf8') as any)); } catch { maps.set(f, null); } } const m = maps.get(f); if (!m) return ''; const o = originalPositionFor(m, { line: c.lineNumber + 1, column: c.columnNumber }); return `${o.source}:${o.line}`; };
const isIn = new Map<number, boolean>(); const loop = new Map<number, boolean>();
const chain = (id: number, memo: Map<number, boolean>, w: string): boolean => { if (memo.has(id)) return memo.get(id)!; const r = lab(by.get(id).callFrame).includes(w) || (parent.has(id) && chain(parent.get(id)!, memo, w)); memo.set(id, r); return r; };
// a frame = a run of samples under runRenderLoop
const frames: { t: number; w: number }[] = []; let cur: { t: number; w: number } | null = null;
profile.samples.forEach((s: number, i: number) => { const dt = profile.timeDeltas[i] / 1000; const nm = by.get(s).callFrame.functionName; if (chain(s, loop, 'src/main.ts:4009')) { cur ??= { t: 0, w: 0 }; cur.t += dt; if (chain(s, isIn, want)) cur.w += dt; } else if (cur && nm !== '(garbage collector)' && nm !== '(program)') { if (cur.t > 3) frames.push(cur); cur = null; } });
const q = (x: number[], p: number) => [...x].sort((a, b) => a - b)[Math.floor(x.length * p)]!.toFixed(1);
const hit = frames.filter((f) => f.w > 1.5), miss = frames.filter((f) => f.w <= 1.5);
console.log(process.argv[2]!.split('/').pop(), `frames ${frames.length}/${rows.length}; with ${want} >1.5 ms: ${hit.length}; its ms p50 ${q(hit.map((f) => f.w), .5)} p95 ${q(hit.map((f) => f.w), .95)}; frame p50 with ${q(hit.map((f) => f.t), .5)} without ${q(miss.map((f) => f.t), .5)}; all p50 ${q(frames.map((f) => f.t), .5)} p95 ${q(frames.map((f) => f.t), .95)}`);
