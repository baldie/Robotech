// Scratch (Mach E67; not on main; copy into tools/perf/): what one prop breaking costs each kind of Invid's map, in Node.
// npx tsx tools/perf/groundBench.ts [seed]
import { citySim } from '../../src/core/city/simCity';
import { cityRulesData } from '../../src/core/net';
import { openGroundOf } from '../../src/core/earth/openGround';
import { skyOf } from '../../src/core/earth/scoutFly';
import { soldierGround } from '../../src/core/earth/soldier';
import { trooperSky, trooperSoft } from '../../src/core/earth/trooperGround';
import { ROYAL } from '../../src/core/earth/royal';
const seed = Number(process.argv[2] ?? 5);
const search = `?biome=earth&cityseed=${seed}`;
const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
const sim = citySim(search, seed, { lowPower: false, graze: data.graze });
const { layout, world } = sim;
const props = world.boxes.filter((b) => b.placement);
const kinds: Record<string, () => unknown> = {
	'scout ground': () => openGroundOf(layout, world),
	'scout sky': () => skyOf(layout, world),
	'soldier ground': () => soldierGround(layout, world),
	'trooper sky': () => trooperSky({ layout, world }),
	'trooper soft': () => trooperSoft({ layout, world }),
	'royal sky': () => skyOf(layout, world, undefined, ROYAL.reach)
};
const out: Record<string, number[]> = { all: [] };
const gone = world.gone as Set<unknown>;
for (let n = 0; n < 60; n++) {
	gone.add(props[(n * 37) % props.length]!.placement);
	let sum = 0;
	for (const [k, f] of Object.entries(kinds)) { const t = performance.now(); f(); const d = performance.now() - t; (out[k] ??= []).push(d); sum += d; }
	out.all!.push(sum);
}
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)]!.toFixed(2);
console.log('boxes', world.boxes.length, 'props', props.length);
for (const [k, a] of Object.entries(out)) console.log(k.padEnd(15), '1st', a[0]!.toFixed(1), '2nd', a[1]!.toFixed(1), '5th', a[4]!.toFixed(1), '| warm (20 on) p50', q(a.slice(20), .5), 'max', q(a.slice(20), .999));
