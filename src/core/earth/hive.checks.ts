// What the hive's tests share (#4365): what every seed's must keep to. A few seeds in
// hive.test.ts, ten in hive.sweep.test.ts.
import { expect } from 'vitest';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { groundTop } from '../city/ground';
import { atHive, fromHive, HIVE, UNBROKEN, type Hive } from './hive';
import { landTop, outwards, RINGS } from './land';
import type { Patch } from './flowers';
import { dataOf, townOf } from './scout.checks';
import { townSpawn } from './town';

const ON = '&alphahives=on';
export const hiveTown = (seed: number) => townOf(seed, ON);

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

/** The flowers by way in `k`, from the outermost in to the dome. */
export function laneOf(hive: Hive, flowers: readonly Patch[], k: number): Patch[] {
	const a = hive.gaps[k]!;
	const [s, c] = [Math.sin(a), Math.cos(a)];
	return flowers
		.filter((p) => p.kind === 'hive')
		.filter((p) => {
			const [x, z] = [p.x - hive.x, p.z - hive.z];
			return x * s + z * c > 0 && Math.abs(x * c - z * s) < 2;
		})
		.sort((p, q) => fromHive(hive, q) - fromHive(hive, p));
}

/** It stands among the ruins, off everything else, with cover outside and a way in. */
export function checkHive(seed: number): void {
	const { sim, ground } = hiveTown(seed);
	const { layout } = sim;
	const { hive } = layout;
	expect(hive, `seed ${seed} has a hive`).toBeDefined();
	if (!hive) return;

	// Inside the ruined city: past its green middle, short of the bare sand, with ruins round it.
	const out = outwards(hive.x, hive.z);
	expect(out).toBeGreaterThan(RINGS.green[0]);
	expect(out).toBeLessThan(RINGS.sand[0]);
	const middle = ({ lot: l }: (typeof layout.buildings)[number]) => ({
		x: (l.x0 + l.x1) / 2,
		z: (l.z0 + l.z1) / 2
	});
	const round = layout.buildings.filter((b) => fromHive(hive, middle(b)) < HIVE.reach + 75);
	expect(round.length, `seed ${seed}: ruins round it`).toBeGreaterThanOrEqual(3);
	expect(fromHive(hive, townSpawn().position)).toBeGreaterThan(HIVE.start);

	// Nothing else of the town's in its crater.
	const inside = (p: { x: number; z: number }) => atHive(hive, p.x, p.z, -HIVE.clear);
	for (const { lot: l } of layout.buildings) {
		const near = {
			x: Math.min(Math.max(hive.x, l.x0), l.x1),
			z: Math.min(Math.max(hive.z, l.z0), l.z1)
		};
		expect(inside(near), `seed ${seed}: a building in the crater`).toBe(false);
	}
	const things = [
		...sim.dressing.filter((p) => p.y < 1).map((p) => ({ what: p.item as string, ...p })),
		...(layout.garages ?? []).map((g) => ({ what: 'garage', x: g.x, z: g.z })),
		...(layout.trucks ?? []).map((t) => ({ what: 'truck', x: t.x, z: t.z })),
		...(layout.alpha ? [{ what: 'wreck', ...layout.alpha }] : []),
		...layout.flowers!.filter((p) => p.kind !== 'hive').map((p) => ({ what: 'flower', ...p })),
		...layout
			.land!.filter((m) => m.kind !== 'crater')
			.map((m) => ({ what: m.kind as string, ...m.box.center }))
	];
	expect(things.filter(inside).map((t) => t.what)).toEqual([]);

	// Every way in: flowers from outside the crater up to the dome, near enough one to the
	// next to be hidden all along, on the flat, with nothing in the way.
	expect(hive.gaps).toHaveLength(HIVE.gaps);
	hive.gaps.forEach((_, k) => {
		const lane = laneOf(hive, layout.flowers!, k);
		expect(fromHive(hive, lane[0]!)).toBeGreaterThan(HIVE.reach + 15);
		expect(fromHive(hive, lane.at(-1)!)).toBeLessThan(HIVE.dome.half + 5);
		lane.slice(1).forEach((p, i) => expect(gap(p, lane[i]!)).toBeLessThan(UNBROKEN));
		for (const p of lane) {
			expect(landTop(layout, p.x, p.z), `seed ${seed}: a flower up on the rim`).toBe(0);
			// The dome itself is no nearer than an Invid's own width.
			const free = ground.free(p);
			if (fromHive(hive, p) > HIVE.roots.out) expect(gap(free, p)).toBeLessThan(1e-6);
		}
	});
}

const rules = new Map<number, ReturnType<typeof make>>();
const make = (seed: number) => buildCityRules(dataOf(seed, ON), code, { sim: hiveTown(seed).sim });
export function hiveRulesOf(seed: number) {
	let r = rules.get(seed);
	if (!r) rules.set(seed, (r = make(seed)));
	return r;
}

/** The pilot walks straight at the dome from outside, `a` round it, for `sec`: where they got to, and how high they were. */
export function walkIn(seed: number, a: number, sec: number): { run: Run; high: number } {
	const r = hiveRulesOf(seed);
	const hive = r.hive!.at;
	const from = HIVE.reach + 6;
	const at = { x: hive.x + Math.sin(a) * from, z: hive.z + Math.cos(a) * from };
	const y = groundTop(hiveTown(seed).sim.layout, at.x, at.z);
	const start = startRun(r, { from: 'deck', speed: 0, stages: [] });
	let run: Run = { ...placePilot(start, r, { ...at, y }, a + Math.PI), scouts: [] };
	const ahead = hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) });
	let high = 0;
	for (let t = 0; t < (sec * 1000) / STEP_MS; t++) {
		run = stepRun(run, ahead, r).run;
		high = Math.max(high, run.foot!.position.y);
	}
	return { run, high };
}

/** The rim can be climbed anywhere, and walked through at a way in; the dome is solid. */
export function checkWalks(seed: number): void {
	const { hive } = hiveTown(seed).sim.layout;
	if (!hive) return;
	// Half a length on from a way in there is a length of rim.
	const over = walkIn(seed, hive.gaps[0]! + (2 * 2 * Math.PI) / HIVE.lengths, 14);
	expect(over.high, `seed ${seed}: over the rim`).toBeGreaterThan(HIVE.rim.tall * 0.7);
	expect(fromHive(hive, over.run.foot!.position)).toBeLessThan(HIVE.rim.inner);
	const through = walkIn(seed, hive.gaps[0]! + 0.04, 30);
	expect(through.high, `seed ${seed}: in by the gap`).toBeLessThan(2);
	const off = fromHive(hive, through.run.foot!.position);
	expect(off).toBeLessThan(HIVE.rim.inner);
	expect(off).toBeGreaterThan(HIVE.dome.half - 1);
}
