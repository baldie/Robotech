// Scratch (Mach E29): the CPU profile between "city ready" and "card down", mapped to source. node profGap.mjs <dist> <run.json>
import { readFileSync, existsSync } from 'node:fs'; import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const [dist, file, from = '0', to = '99'] = process.argv.slice(2);
const { g } = JSON.parse(readFileSync(file)), P = JSON.parse(readFileSync(file + '.cpuprofile'));
const r = g.marks.filter((m) => m[1] === 'data-biome-ready' && m[2]).at(-1)[0], c = g.marks.filter((m) => m[1] === 'cover' && m[2] === 'down').at(-1)[0];
const maps = new Map(), nodes = new Map(P.nodes.map((n) => [n.id, n])), par = new Map(); for (const n of P.nodes) for (const k of n.children ?? []) par.set(k, n.id);
const names = new Map(); const name = (id) => { if (names.has(id)) return names.get(id); const f = nodes.get(id).callFrame, u = f.url.split('/').pop(); let s = f.functionName || 'anon';
 if (u) { if (!maps.has(u)) { const p = `${dist}/bundle/${u}.map`; maps.set(u, existsSync(p) ? new TraceMap(readFileSync(p, 'utf8')) : null); } const m = maps.get(u); if (m) { const o = originalPositionFor(m, { line: f.lineNumber + 1, column: f.columnNumber }); if (o.source) s = `${o.name ?? f.functionName}@${o.source.replace(/^.*(src|core|node_modules)\//, '')}:${o.line}`; } } names.set(id, s); return s; };
let t = P.startTime, T = 0; const self = new Map(), tot = new Map(), add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
P.samples.forEach((id, i) => { t += P.timeDeltas[i]; const w = g.p0 + (t - P.startTime) / 1000; if (w < r + from * 1000 || w > (to === '99' ? c : r + to * 1000)) return; const d = P.timeDeltas[i] / 1000; T += d; add(self, name(id), d); const seen = new Set(); for (let j = id; j !== undefined && nodes.has(j); j = par.get(j)) { const n = name(j); if (!seen.has(n)) { seen.add(n); add(tot, n, d); } } });
const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n, v]) => `${v.toFixed(0)} ${n}`).join('\n'); console.log('ms', T.toFixed(0), '\nSELF\n' + top(self, 14), '\nTOTAL\n' + top(tot, 70));
console.log(g.frames.filter((f) => f[0] > r && f[0] < c + 1500).map((f) => `${((f[0] - r) / 1000).toFixed(2)}:${f[1].toFixed(0)}`).join(' '));
