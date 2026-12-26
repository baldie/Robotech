// Scratch (Mach E28; not on main; copy into tools/perf/): the Earth town's Scouts through stepRun in Node.
// Per wave size: step ms, `way` ms and calls a step, and how often the open ground is made again.
// npx tsx tools/perf/scoutBench.ts [wave,...] [seconds] [ride|walk|still]
import { citySim } from '../../src/core/city/simCity';
import { cityRulesData } from '../../src/core/net';
import { buildCityRules } from '../../src/core/net/cityRules';
import { startRun } from '../../src/core/net/start';
import * as onFoot from '../../src/core/onfoot';
import { code, hands } from '../../src/core/players/stepWorld.checks';
import { stepRun } from '../../src/core/run';
import { openGroundOf } from '../../src/core/earth/openGround';
const [ws = '1,4,12,30', secs = '20', how = 'ride'] = process.argv.slice(2);
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return (s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(2); };
for (const w of ws.split(',')) {
  const search = `?biome=earth&cityseed=5&at=chase${w === '1' ? '' : `&wave=${w}`}`;
  const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
  const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
  const rules = buildCityRules(data, code, { sim });
  let run = startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 0 });
  const seen = new WeakSet(); let made = 0, ways = 0, wayMs = 0; const perWay: number[] = [];
  const hook = () => { const g: any = openGroundOf(sim.layout, sim.world, () => false); if (!seen.has(g)) { seen.add(g); made++; const r = g.way; g.way = (a: any, b: any) => { const t = performance.now(); const o = r(a, b); const d = performance.now() - t; wayMs += d; ways++; perWay.push(d); return o; }; } return g; };
  const input = hands(how === 'still' ? {} : { foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
  const step: number[] = [], sorts: any[] = []; let hash = 0;
  for (let t = 0; t < Number(secs) * 60 && !run.death.mia; t++) {
    hook(); ways = 0; wayMs = 0; const t0 = performance.now(); run = stepRun(run, input, rules).run; const d = performance.now() - t0;
    step.push(d); sorts.push({ t, ms: d, ways, wayMs });
    for (const s of run.scouts ?? []) hash = (Math.imul(hash, 31) + Math.round(s.position.x * 1e6) + Math.round(s.position.z * 1e6)) | 0;
  }
  const late = step.slice(120);
  console.log(`wave ${w} scouts ${run.scouts?.length} ticks ${step.length} | step p50 ${q(late, .5)} p95 ${q(late, .95)} p99 ${q(late, .99)} max ${q(late, 1)} | way n ${perWay.length} p50 ${q(perWay, .5)} p95 ${q(perWay, .95)} max ${q(perWay, 1)} | ways in one step max ${Math.max(...sorts.map((s) => s.ways))} | ground made ${made} | hash ${hash}`);
  console.log('   worst', sorts.slice(120).sort((a, b) => b.ms - a.ms).slice(0, 5).map((s) => `t${s.t} ${s.ms.toFixed(1)}ms ways ${s.ways} ${s.wayMs.toFixed(1)}ms`).join(' ; '));
}
