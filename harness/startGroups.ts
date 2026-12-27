// Scratch (Mach, #3265; not on main; copy into tools/perf/): a start-up profile's busy time, grouped by cause.
// DIST=<dist> npx tsx tools/perf/startGroups.ts <file.cpuprofile>
import { readFileSync, existsSync } from 'node:fs';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const p = JSON.parse(readFileSync(process.argv[2]!, 'utf8')); const maps = new Map<string, TraceMap | null>();
const map = (u: string) => { const n = u.split('/').pop()!.split('?')[0]!; if (!maps.has(n)) { const f = `${process.env.DIST}/bundle/${n}.map`; maps.set(n, existsSync(f) ? new TraceMap(readFileSync(f, 'utf8') as any) : null); } return maps.get(n)!; };
const N = new Map<number, any>(p.nodes.map((n: any) => [n.id, n])), par = new Map<number, number>(); for (const n of p.nodes) for (const c of n.children ?? []) par.set(c, n.id);
const src = new Map<number, string>(); for (const n of p.nodes) { const c = n.callFrame, m = c.url && map(c.url), o = m && originalPositionFor(m, { line: c.lineNumber + 1, column: c.columnNumber }); src.set(n.id, o?.source ? o.source.replace(/^(\.\.\/)+/, '').replace('node_modules/', '') + (o.source.includes('/src/') || o.source.startsWith('src/') ? '' : '') : ''); }
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
const game = new Map<string, number>(), self = new Map<string, number>(), kind = new Map<string, number>(); let busy = 0;
p.samples.forEach((s: number, i: number) => { const d = p.timeDeltas[i] / 1000, leaf = N.get(s).callFrame.functionName; if (leaf === '(idle)') return; busy += d;
  add(self, `${leaf} ${src.get(s)}`, d); let g = '', k = leaf === '(program)' || leaf === '(garbage collector)' ? leaf : 'other';
  for (let id: number | undefined = s; id !== undefined; id = par.get(id)) { const f = N.get(id).callFrame.functionName, w = src.get(id)!; if (!g && w.startsWith('src/')) g = w;
    if (k === 'other') { if (f === '_processShaderCodeAsync' || /effect\.functions|shaderProcessor/i.test(w)) k = 'shader text'; else if (/^(compileShader|linkProgram|getProgramParameter|getUniformLocation|getShaderParameter)$/.test(f)) k = 'shader GL'; else if (/^texImage|^texSub|^compressedTex|^generateMip/.test(f)) k = 'texture upload'; else if (/^buffer(Sub)?Data$/.test(f)) k = 'buffer upload'; } }
  if (k === 'other') k = g ? 'game code' : 'engine/other'; add(kind, k, d); add(game, g || '(none)', d); });
const show = (t: string, m: Map<string, number>, n: number) => { console.log(`-- ${t}`); for (const [k, v] of [...m].sort((a, b) => b[1] - a[1]).slice(0, n)) console.log(`${v.toFixed(0).padStart(6)} ms ${(100 * v / busy).toFixed(1).padStart(5)}% ${k}`); };
console.log('busy', busy.toFixed(0)); show('by kind', kind, 10); show('nearest game file', game, 24); show('self', self, 14);
