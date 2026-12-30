// What armourJump.test.ts (one town) and armourJump.*.sweep.test.ts (many) share (#3299).
import { expect } from 'vitest';
import type { Building, Prop, Rect } from '../city/layout';
import { floorBelow } from '../collision/floor';
import type { Drive } from '../drive';
import { createArmour, inArmour, standsArmoured } from '../drive/armour';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { pushClear } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { homeOpening } from './homeInterior';
import { isHomeId } from './homePrefabs';
import { isRuinId } from './ruinPlans';
import { dataOf, townOf } from './scout.checks';
import { TOWN } from './town';

const OPEN = '&saddlegun=off';
const made = new Map<number, RunRules>();
/** The rules of a run of `seed`'s town, nothing across its streets. */
export function rulesOf(seed: number): RunRules {
	let r = made.get(seed);
	if (!r)
		made.set(seed, (r = buildCityRules(dataOf(seed, OPEN), code, { sim: townOf(seed, OPEN).sim })));
	return r;
}
export const layoutOf = (seed: number) => townOf(seed, OPEN).sim.layout;

export const STILL = hands();
interface Going {
	readonly forward?: number;
	readonly right?: number;
	readonly turn?: number;
	readonly sprint?: boolean;
	readonly jump?: boolean;
	readonly up?: boolean;
}
export const go = (at: Going, more: Partial<RunInput> = {}): RunInput =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, ...at }), ...more });
export const JUMP = go({ jump: true });
export const CHANGE = hands({ transform: () => true });

export function play(rules: RunRules, run: Run, ticks: number, input: RunInput): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		steps.push(stepRun(steps.at(-1)?.run ?? run, input, rules));
		if (steps.at(-1)!.run.death.mia) break;
	}
	return steps;
}

/** `run` after `ticks` of `input`, as `play` ends, its steps let go as they are made (#4032). */
function after(rules: RunRules, run: Run, ticks: number, input: RunInput): Run {
	for (let t = 0; t < ticks && !(t && run.death.mia); t++) run = stepRun(run, input, rules).run;
	return run;
}

const mounts = new Map<RunRules, Run>();
/** A run just got onto the Cyclone: the same for every start. */
function mountedOf(rules: RunRules): Run {
	let on = mounts.get(rules);
	if (!on) {
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		const left = run.cars![0]!;
		const beside = placePilot(run, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
		mounts.set(rules, (on = stepRun(beside, use, rules).run));
	}
	return on;
}

/** Stood in armour at `x`, `z`, its soles at `y`, looking along `heading`, nobody else about. */
export function armoured(rules: RunRules, x: number, z: number, heading: number, y = 0): Run {
	const on = mountedOf(rules);
	const armour = { ...createArmour(), k: 1, up: true };
	const drive: Drive = { ...on.drive!, x, y, z, heading, vx: 0, vz: 0, vy: 0, armour };
	const foot = {
		...on.foot!,
		position: { x, y, z },
		yaw: heading,
		facing: heading,
		pitch: 0
	};
	const stood = { ...on, drive, foot, tank: { level: 10, max: 10 }, scouts: [] };
	expect(standsArmoured(stood.drive)).toBe(true);
	return stood;
}

export const storeysOf = (b: Building) => Math.round(b.parts.at(-1)!.y1 / TOWN.storey);
/** What kind of roof it has. */
export const roofKind = (b: Building) =>
	b.parapet ? 'parapet' : b.parts.at(-1)!.shape === 'wedge' ? 'slanted' : 'flat';

/** Where one stands to jump onto it from each side: a pace off the middle of its wall, facing it, with room to. */
export function besides(seed: number, b: Building, off = 1) {
	const { x0, x1, z0, z1 } = b.lot;
	const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
	const world = rulesOf(seed).foot!.world;
	return [
		{ x: x0 - off, z, heading: Math.PI / 2 },
		{ x: x1 + off, z, heading: -Math.PI / 2 },
		{ x, z: z0 - off, heading: 0 },
		{ x, z: z1 + off, heading: Math.PI }
	].filter((p) => {
		// Nothing over the ground there but the house itself.
		const spot = { x: p.x, z: p.z };
		pushClear(world.near(p.x, p.z, 3, 0, 16), spot, 0.45, 15, 0.6);
		return Math.hypot(spot.x - p.x, spot.z - p.z) < 1e-6;
	});
}

/** Whether (x, z) is over the house, on plan. */
export const over = (b: Building, { x, z }: { x: number; z: number }) =>
	x > b.lot.x0 && x < b.lot.x1 && z > b.lot.z0 && z < b.lot.z1;

/** What is open to the sky over a hurt home (#2912), or null. The ruin's rafters still bear: nothing falls through them. */
export const openingOf = (b: Building): Rect | null => {
	const id = b.prefab?.id;
	return id && isHomeId(id) && id !== 'ruin' ? homeOpening(b, id) : null;
};
/** A home's outer wall (m), beside its opening: a bike may come down over it. */
const OUTER = 0.45;
const within = (r: Rect | null, { x, z }: { x: number; z: number }, by = 0) =>
	!!r && x > r.x0 - by && x < r.x1 + by && z > r.z0 - by && z < r.z1 + by;

/** The lowest its roof is anywhere. */
export const eaves = (b: Building) => {
	const top = b.parts.at(-1)!;
	return top.y1 - (top.slope?.drop ?? 0);
};

/**
 * `run` jumps with the stick ahead, over `b`'s roof or for a second and a quarter: then it
 * is pulled back till it goes no further, as anybody would to come down there.
 */
export function jumpAhead(rules: RunRules, run: Run, b?: Building): RunStep[] {
	const steps = [stepRun(run, go({ forward: 1, jump: true, up: true }), rules)];
	const { yaw } = run.foot!;
	for (let t = 0; t < 240; t++) {
		const last = steps.at(-1)!.run;
		const { x, z, vx, vz } = last.drive!;
		const ahead = vx * Math.sin(yaw) + vz * Math.cos(yaw);
		const [dx, dz] = [Math.sin(yaw) * 2, Math.cos(yaw) * 2];
		const there = b ? over(b, { x: x - dx, z: z - dz }) : t >= 75;
		steps.push(
			stepRun(last, go({ forward: !there ? 1 : ahead > 0.3 ? -1 : 0, up: t < 35 }), rules)
		);
		if (steps.at(-1)!.run.foot!.grounded) break;
	}
	return [...steps, ...play(rules, steps.at(-1)!.run, 150, STILL)];
}

/** This near an edge (m) is on it. */
const EDGE = 0.02;
/** It stands on what is under it, in nothing, and is still in the armour. */
export function checkStands(seed: number, run: Run, it: string): void {
	const d = run.drive!;
	const near = rulesOf(seed).foot!.world.near(d.x, d.z, 3, d.y - 3, d.y + 5);
	// By the edge of a slab (a home's eaves, where its loft's floor ends in the slope), on either side of it.
	const under = [
		[0, 0],
		[EDGE, 0],
		[-EDGE, 0],
		[0, EDGE],
		[0, -EDGE]
	].map(([x, z]) => floorBelow(near, d.x + x!, d.y + 0.1, d.z + z!));
	const floor = under.reduce((a, b) => (Math.abs(b - d.y) < Math.abs(a - d.y) ? b : a));
	expect(d.y, `${it}: on what is under it`).toBeCloseTo(floor, 2);
	const spot = { x: d.x, z: d.z };
	pushClear(near, spot, d.y + 0.46, d.y + 1.9, 0.44);
	expect(Math.hypot(spot.x - d.x, spot.z - d.z), `${it}: in no wall`).toBeLessThan(0.05);
}

/** Every house of `seed`'s town (or those `which` says), from every side with room to stand: one jump, and it is up on the roof. */
export function checkRoofs(
	seed: number,
	which: (b: Building, i: number) => boolean = () => true
): Map<string, number> {
	const rules = rulesOf(seed);
	const seen = new Map<string, number>();
	for (const [i, b] of layoutOf(seed).buildings.entries()) {
		if (!which(b, i)) continue;
		// Standing ruins (#3405) include open shells and the 17.3 m water tower (above jump height);
		// taller downtown blocks (#3815, 4–6 storeys) sit above single-jump reach too.
		if (b.prefab && isRuinId(b.prefab.id)) continue;
		if (!b.prefab && storeysOf(b) > 3) continue;
		// A home (#2912) has porches and holes about its roof: from one side or another it is
		// up there, and from every side it stands on what is drawn there, in nothing.
		if (b.prefab) {
			const ends = besides(seed, b).map(
				(p) => jumpAhead(rules, armoured(rules, p.x, p.z, p.heading), b).at(-1)!.run
			);
			const it = `seed ${seed}, ${b.prefab.id}`;
			for (const end of ends) {
				expect(end.death.mia, it).toBeNull();
				expect(end.foot!.grounded, it).toBe(true);
				checkStands(seed, end, it);
			}
			// (The ruin's eaves hang low and wide; standing ruins include roofless shells and the 17 m water tower.)
			if (ends.length > 2 && !openingOf(b) && b.prefab.id !== 'ruin' && !isRuinId(b.prefab.id))
				expect(Math.max(...ends.map((e) => e.drive!.y)), it).toBeGreaterThan(3);
			continue;
		}
		for (const p of besides(seed, b)) {
			const it = `seed ${seed}, house ${i} (${storeysOf(b)}, ${roofKind(b)}) from ${p.x}, ${p.z}`;
			const end = jumpAhead(rules, armoured(rules, p.x, p.z, p.heading), b).at(-1)!.run;
			expect(end.death.mia, it).toBeNull();
			expect(over(b, end.drive!), `${it}: over it`).toBe(true);
			expect(end.drive!.y, `${it}: on it`).toBeGreaterThan(eaves(b) - 0.01);
			expect(end.foot!.grounded, it).toBe(true);
			checkStands(seed, end, it);
			const kind = `${storeysOf(b)} ${roofKind(b)}`;
			seen.set(kind, (seen.get(kind) ?? 0) + 1);
		}
	}
	return seen;
}

/**
 * Transform pressed `at` ticks into a jump onto or over each house: a second and a half
 * later it is a motorcycle, on the ground or on a roof, and in nothing; and it can get
 * down to the street from there.
 */
export function checkFolds(
	seed: number,
	which: (b: Building, i: number) => boolean,
	ats: readonly number[]
): void {
	const rules = rulesOf(seed);
	for (const [i, b] of layoutOf(seed).buildings.entries()) {
		if (!which(b, i)) continue;
		// Standing ruins (#3405) include open shells and the 17.3 m water tower (above jump height);
		// taller downtown blocks (#3815, 4–6 storeys) sit above single-jump reach too.
		if (b.prefab && isRuinId(b.prefab.id)) continue;
		if (!b.prefab && storeysOf(b) > 3) continue;
		for (const p of besides(seed, b).slice(0, 2))
			for (const at of ats) {
				const it = `seed ${seed}, house ${i}, folded ${at} ticks up`;
				const ahead = go({ forward: 1, up: true });
				const first = stepRun(
					armoured(rules, p.x, p.z, p.heading),
					go({ forward: 1, jump: true, up: true }),
					rules
				);
				const up = play(rules, first.run, at, ahead).at(-1)!.run;
				const folds = [stepRun(up, CHANGE, rules)];
				folds.push(...play(rules, folds[0]!.run, 240, STILL));
				// Rolling off the end of a roof just then, it is seen down: each step of that held to the same.
				for (let t = 0; t < 60 && folds.at(-1)!.run.drive!.air; t++)
					folds.push(stepRun(folds.at(-1)!.run, STILL, rules));
				let was = up.drive!;
				for (const { run } of folds) {
					const d = run.drive!;
					// Put out of whatever it touches a little at a time, never across a house.
					expect(Math.hypot(d.x - was.x, d.z - was.z), `${it}: no leap`).toBeLessThan(1.5);
					if (within(b.prefab ? b.parts.at(-1)! : b.lot, d) && !within(openingOf(b), d, OUTER))
						expect(d.y, `${it}: never in it`).toBeGreaterThan(eaves(b) - 0.45);
					was = d;
				}
				const end = folds.at(-1)!.run;
				expect(end.death.mia, it).toBeNull();
				expect(end.drive!.air, `${it}: down`).toBeUndefined();
				expect(end.drive!.armour!.k, it).toBe(0);
				if (end.drive!.y < 2) continue;
				// Up there it stands up again, and one jump the way it came takes it down.
				const stood = play(rules, stepRun(end, CHANGE, rules).run, 60, STILL).at(-1)!.run;
				expect(standsArmoured(stood.drive), it).toBe(true);
				const turned = { ...stood, foot: { ...stood.foot!, yaw: p.heading + Math.PI } };
				const down = [
					stepRun(turned, go({ forward: 1, sprint: true, jump: true, up: true }), rules)
				];
				down.push(...play(rules, down[0]!.run, 35, go({ forward: 1, sprint: true, up: true })));
				down.push(...play(rules, down.at(-1)!.run, 265, go({ forward: 1, sprint: true })));
				const street = down.at(-1)!.run;
				expect(street.death.mia, it).toBeNull();
				expect(over(b, street.drive!), `${it}: off it`).toBe(false);
			}
	}
}

/** Down through the opened roof of each hurt home (or the first `most`) in armour (#2912): on the floor in there, and one jump out again. */
export function checkOpened(seed: number, most = Infinity): number {
	const rules = rulesOf(seed);
	let homes = 0;
	for (const b of layoutOf(seed).buildings) {
		const hole = openingOf(b);
		if (!hole || homes >= most) continue;
		homes++;
		const it = `seed ${seed}, ${b.prefab!.id}`;
		const top = b.parts.at(-1)!.y1;
		const [x, z] = [(hole.x0 + hole.x1) / 2, (hole.z0 + hole.z1) / 2];
		const in_ = play(rules, armoured(rules, x, z, 0, top + 3), 150, STILL).at(-1)!.run;
		expect(in_.drive!.y, `${it}: in it`).toBeLessThan(top - 1);
		checkStands(seed, in_, it);
		// Folded in there, it is put out of what it touches a little at a time, and stands up again.
		const folds = [stepRun(in_, CHANGE, rules)];
		folds.push(...play(rules, folds[0]!.run, 120, STILL));
		let was = in_.drive!;
		for (const { run } of folds) {
			const d = run.drive!;
			expect(Math.hypot(d.x - was.x, d.z - was.z), `${it}: no leap`).toBeLessThan(1.5);
			was = d;
		}
		const stood = play(rules, stepRun(folds.at(-1)!.run, CHANGE, rules).run, 60, STILL).at(-1)!.run;
		expect(standsArmoured(stood.drive), it).toBe(true);
		const outs = [0, 1, 2, 3].map((k) => {
			const foot = { ...stood.foot!, yaw: (k * Math.PI) / 2 };
			const up = stepRun({ ...stood, foot }, go({ jump: true, up: true }), rules).run;
			const rising = play(rules, up, 35, go({ up: true }));
			return rising
				.concat(play(rules, rising.at(-1)!.run, 300, go({ forward: 1, sprint: true })))
				.at(-1)!.run;
		});
		expect(
			outs.some((o) => !o.death.mia && !over(b, o.drive!)),
			`${it}: out again`
		).toBe(true);
	}
	return homes;
}

/** What stands alone with a top one could come down on (#3387): the trees, the lamp posts and the water tanks. */
const TOPS: ReadonlySet<Prop['kind']> = new Set(['tree', 'lamp', 'tank', 'stilt']);

/** The towns gone over for them, a list to each armourJump.tops*.sweep.test.ts, so CI's jobs share them (#4032). */
export const TOP_TOWNS = [
	[1, 2, 3],
	[5, 6, 7],
	[10, 11, 19]
] as const;

/** Every one of those in `seed`'s town that is solid, and how high its top is. */
export function topsOf(seed: number): { readonly p: Prop; readonly y: number }[] {
	const { world } = rulesOf(seed).foot!;
	return layoutOf(seed)
		.props.filter((p) => TOPS.has(p.kind))
		.map((p) => ({
			p,
			y: floorBelow(world.near(p.x, p.z, 1, p.y, p.y + 14), p.x, p.y + 14, p.z)
		}))
		.filter(({ p, y }) => y > p.y + 0.5);
}

/** In armour in the air over (x, z), Transform pressed: the steps of it folding and coming down there. */
export function foldsOver(rules: RunRules, x: number, y: number, z: number, heading = 0) {
	const up = armoured(rules, x, z, heading, y + 4);
	const run = { ...up, drive: { ...up.drive!, air: true as const } };
	const first = stepRun(run, CHANGE, rules);
	return [first, ...play(rules, first.run, 90, STILL)];
}

/**
 * On its feet or on its wheels, whichever way it faces, it does not stay on `top`; and it
 * comes down in nothing, its rider alive.
 */
export function checkLeaves(seed: number, { p, y }: ReturnType<typeof topsOf>[number]): void {
	const rules = rulesOf(seed);
	for (const heading of [0, 1, Math.PI / 2, -2]) {
		const it = `seed ${seed}, ${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, facing ${heading}`;
		const feet = after(rules, armoured(rules, p.x, p.z, heading, y), 300, STILL);
		expect(feet.death.mia, it).toBeNull();
		expect(feet.drive!.y, `${it}: on its feet`).toBeLessThan(y - 0.45);
		checkStands(seed, feet, it);
		const down = foldsOver(rules, p.x, y, p.z, heading).at(-1)!.run;
		const wheels = after(rules, down, 240, STILL);
		expect(wheels.death.mia, it).toBeNull();
		expect(inArmour(wheels.drive), it).toBe(false);
		expect(wheels.drive!.y, `${it}: on its wheels`).toBeLessThan(y - 0.45);
		expect(wheels.drive!.air, `${it}: down`).toBeUndefined();
	}
}

/** Use pressed all the way, its rider never gets off it on the water tank `top`, wherever on it they come down. */
export function checkNoWayOff(seed: number, { p, y }: ReturnType<typeof topsOf>[number]): void {
	const rules = rulesOf(seed);
	for (const [dx, dz] of [
		[0, 0],
		[0.8, 0],
		[-1, 1]
	] as const) {
		let { run } = foldsOver(rules, p.x + dx, y, p.z + dz)[0]!;
		for (let t = 0; t < 300 && run.drive; t++) run = stepRun(run, use, rules).run;
		const at = run.drive ?? run.foot!.position;
		const it = `seed ${seed}, tank at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
		if (!run.drive) expect(at.y, `${it}: got off up there`).toBeLessThan(1.6);
		else expect(at.y, `${it}: still up there`).toBeLessThan(y - 0.45);
	}
}

/** Every one of them in `seed`'s town, come down on every way. */
export function checkTops(seed: number): void {
	for (const top of topsOf(seed)) {
		checkLeaves(seed, top);
		if (top.p.kind === 'tank' || top.p.kind === 'stilt') checkNoWayOff(seed, top);
	}
}
