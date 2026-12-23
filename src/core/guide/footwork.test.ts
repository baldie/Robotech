import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { strideFall } from '../body/gait';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import type { Lead } from './lead';
import {
	FOOTWORK,
	KERB,
	createFooting,
	footOf,
	footworkEnabled,
	freeHalf,
	keepShot,
	markOf,
	stepFooting,
	type FootInput
} from './footwork';
import {
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** #411's rules: it always knows where you are, so a Veritech is charged at once. Its footwork alone: the corner is guide/corner's. */
const standard: RoamRules = { ...roamRules(world), learned: null, corners: null };
const off: RoamRules = { ...standard, footwork: null };

const I = 3;
const J = 3;
const at = { x: world.xs[I]!, y: REGULT.stand, z: world.zs[J]! };
const half = freeHalf(world.xw[I]!);

function foe(role: Role, rules: RoamRules, seed = 0): Lead {
	const walks = role !== 'boss';
	const start = walks ? at : { ...at, y: ROAM.height.hunt };
	return startRoam(
		{
			travelled: 0,
			position: start,
			before: start,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
			role,
			...(walks
				? {
						walker: {
							stand: REGULT.stand,
							grounded: true,
							stride: 0,
							hopMs: 0,
							...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
						}
					}
				: {})
		},
		rules,
		seed
	);
}

/** A Veritech on its legs `d` m up the foe's street, its nose on the foe. */
const machine = (d: number): Quarry => ({
	position: { x: at.x, y: 8, z: at.z + d },
	afoot: false,
	forward: { x: 0, y: 0, z: -1 }
});
const pilot = (d: number): Quarry => ({
	position: { x: at.x, y: 0, z: at.z + d },
	afoot: true,
	forward: null
});

/** `seconds` of steps: the foe after, and what it did on the way. */
function run(lead: Lead, rules: RoamRules, quarry: Quarry, seconds: number) {
	let l = lead;
	let widest = 0;
	let fastest = 0;
	let shots = 0;
	let facing = 1;
	let steps = 0;
	let reversed = 0;
	for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
		const was = l;
		const out = stepRoam(l, rules, quarry, STEP_MS);
		l = out.lead;
		shots += out.shots.length;
		widest = Math.max(widest, Math.abs(l.position.x - at.x));
		const v = l.roam!.velocity;
		fastest = Math.max(fastest, Math.hypot(v.x, v.z));
		if (k * STEP_MS > 1500) {
			const f = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
			const to = { x: quarry.position.x - l.position.x, z: quarry.position.z - l.position.z };
			const d = Math.hypot(to.x, to.z) * Math.hypot(f.x, f.z);
			facing = Math.min(facing, (f.x * to.x + f.z * to.z) / d);
		}
		if (strideFall(was.walker, l.walker) === 'step') steps++;
		if (l.walker?.reverse) reversed++;
	}
	const gap = Math.hypot(l.position.x - quarry.position.x, l.position.z - quarry.position.z);
	return { lead: l, widest, fastest, shots, facing, gap, steps, reversed };
}

describe('footwork (#1150): a foe backs up and side-steps at its stand-off', () => {
	it('is standard, and `?footwork=off` is its kill switch', () => {
		expect(footworkEnabled('')).toBe(true);
		expect(footworkEnabled('?footwork=off')).toBe(false);
		expect(roamRules(world).footwork).toBe(FOOTWORK);
	});

	it('gives each unit type its own: the grunt worst, the boss never a step back', () => {
		const { tactical, officer, boss } = FOOTWORK;
		expect(tactical.back).toBeLessThan(officer.back);
		expect(tactical.backSpeed).toBeLessThan(officer.backSpeed);
		expect(tactical.lateral).toBeLessThan(officer.lateral);
		expect(tactical.restMs[0]).toBeGreaterThan(officer.restMs[1]);
		expect(tactical.chance).toBeLessThan(1);
		expect(boss.back).toBe(0);
		expect(boss.restMs[1]).toBeLessThan(officer.restMs[0]);
		// No role (a run without waves): the power armour's, the boss's.
		expect(footOf(FOOTWORK, undefined)).toBe(boss);
		// Every backing speed is under that unit's walk.
		expect(officer.backSpeed).toBeLessThan(ROAM.legs.speed.wander);
	});

	describe('stepFooting', () => {
		const base: FootInput = {
			foot: FOOTWORK.officer,
			holding: true,
			gap: 150,
			standoff: 170,
			half: 10,
			off: 0,
			threat: 0,
			mark: 0,
			dtMs: STEP_MS,
			r: () => 0.25
		};
		it('backs up inside its share of the stand-off, and holds that till it is back out', () => {
			const near = stepFooting(createFooting(), { ...base, gap: 100 });
			expect(near.backing).toBe(true);
			// Between `back` and `backOut`: it keeps doing what it was doing.
			const between = { ...base, gap: 170 * 0.72 };
			expect(stepFooting(near, between).backing).toBe(true);
			expect(stepFooting(createFooting(), between).backing).toBe(false);
			expect(stepFooting(near, { ...base, gap: 150 }).backing).toBe(false);
			// The boss never does.
			expect(stepFooting(createFooting(), { ...base, foot: FOOTWORK.boss, gap: 20 }).backing).toBe(
				false
			);
		});
		it('steps to one side, then the other, inside the free width', () => {
			let f = stepFooting(createFooting(), base);
			expect(Math.abs(f.lat)).toBeGreaterThan(1);
			expect(Math.abs(f.lat)).toBeLessThanOrEqual(10);
			const first = f.lat;
			// On its way there it does not pick again.
			expect(stepFooting(f, base).lat).toBe(first);
			// There, and rested: the other side.
			for (let k = 0; k < 200 && f.lat === first; k++) f = stepFooting(f, { ...base, off: f.lat });
			expect(Math.sign(f.lat)).toBe(-Math.sign(first));
		});
		it('a hit hurries the next step, and so does the machine’s nose', () => {
			const rested = { ...createFooting(), lat: 5, restMs: 1500 };
			const there = { ...base, off: 5 };
			expect(stepFooting(rested, there).restMs).toBeCloseTo(1500 - STEP_MS);
			expect(stepFooting(rested, { ...there, threat: 1 }).restMs).toBeCloseTo(1500 - 2 * STEP_MS);
			expect(stepFooting(rested, { ...there, mark: 7 }).restMs).toBe(FOOTWORK.officer.flinchMs);
			expect(markOf(5, 100)).not.toBe(markOf(4, 100));
			expect(markOf(5, 100)).not.toBe(markOf(5, 200));
			expect(markOf(5, -Infinity)).toBe(markOf(5, undefined));
		});
		it('off its stand-off it holds nothing, and rolls nothing', () => {
			const r = () => {
				throw new Error('rolled');
			};
			const f = stepFooting(
				{ ...createFooting(), backing: true, lat: 6 },
				{ ...base, holding: false, r }
			);
			expect(f.backing).toBe(false);
			expect(f.lat).toBe(0);
		});
		it('a street with no free width has no side-step', () => {
			expect(freeHalf(2 * KERB - 4)).toBe(0);
			expect(stepFooting(createFooting(), { ...base, half: 0 }).lat).toBe(0);
		});
	});

	describe('keepShot: a foe owed a burst keeps its line (#2671)', () => {
		const at = { x: 0, z: 0 };
		const back = { x: 9, z: 0 };
		/** In the open west of `x`, behind a corner east of it. */
		const edge = (x: number) => (p: { x: number }) => p.x < x;
		it('backs up while the line holds, and stands at the last place it does', () => {
			expect(keepShot(at, back, ROAM.accel, edge(10))).toEqual(back);
			expect(keepShot(at, back, ROAM.accel, edge(2))).toEqual({ x: 0, z: 0 });
		});
		it('steps the other way for a line it does not have, only if that opens one', () => {
			expect(keepShot(at, back, ROAM.accel, edge(-3))).toEqual({ x: -9, z: -0 });
			expect(keepShot(at, back, ROAM.accel, edge(-50))).toEqual(back);
		});
		it('goes on through a blocked place when the line opens ahead', () => {
			expect(keepShot(at, back, ROAM.accel, (p) => p.x > 1)).toEqual(back);
		});
		it('asks nothing of a foe that stands', () => {
			const clear = () => {
				throw new Error('asked');
			};
			expect(keepShot(at, at, ROAM.accel, clear)).toEqual(at);
		});
	});

	it('without it, a foe at its stand-off stands dead still and shoots', () => {
		const out = run(foe('officer', off), off, machine(100), 12);
		expect(out.gap).toBeCloseTo(100, 0);
		expect(out.widest).toBeLessThan(0.5);
		expect(out.shots).toBeGreaterThan(0);
	});

	it('the officer backs away from a machine that is close, facing it and firing, its legs in reverse', () => {
		const out = run(foe('officer', standard), standard, machine(80), 6);
		// It has opened the gap, toward its stand-off.
		expect(out.gap).toBeGreaterThan(105);
		expect(out.gap).toBeLessThan(ROAM.charge.stalk);
		expect(out.fastest).toBeLessThanOrEqual(
			FOOTWORK.officer.backSpeed + FOOTWORK.officer.sideSpeed
		);
		// Its nose stayed on the machine, and its guns went on.
		expect(out.facing).toBeGreaterThan(0.9);
		expect(out.shots).toBeGreaterThan(0);
		// Walking backwards: its stride ran down, and its feet still fell.
		expect(out.reversed).toBeGreaterThan(30);
		expect(out.steps).toBeGreaterThan(1);
	});

	it('the officer side-steps across its street while it holds, and stays on it', () => {
		const out = run(foe('officer', standard), standard, machine(150), 12);
		expect(out.widest).toBeGreaterThan(half * 0.5);
		expect(out.widest).toBeLessThanOrEqual(half + 2);
		expect(out.gap).toBeGreaterThan(140);
		expect(out.facing).toBeGreaterThan(0.9);
		expect(out.shots).toBeGreaterThan(0);
	});

	it('the grunt holds its ground where the officer backs up, and backs up slowly when it must', () => {
		// 100 m: inside the officer's share, outside the grunt's.
		const held = run(foe('tactical', standard), standard, machine(100), 6);
		expect(held.lead.roam!.footing!.backing).toBe(false);
		expect(held.gap).toBeLessThan(104);
		const near = run(foe('tactical', standard), standard, machine(50), 4);
		expect(near.gap).toBeGreaterThan(60);
		expect(near.gap).toBeLessThan(50 + FOOTWORK.tactical.backSpeed * 4 + 1);
	});

	it('the boss never gives ground, and is never still for long', () => {
		const out = run(foe('boss', standard), standard, machine(60), 12);
		expect(out.gap).toBeLessThan(60 + half + 1);
		expect(out.lead.roam!.footing!.backing).toBe(false);
		expect(out.widest).toBeGreaterThan(half * 0.5);
		expect(out.widest).toBeLessThanOrEqual(half + 2);
	});

	it('a pilot on foot it does not fear: it stands square on, as before', () => {
		const a = run(foe('officer', standard), standard, pilot(80), 10);
		const b = run(foe('officer', off), off, pilot(80), 10);
		expect(a.lead.position).toEqual(b.lead.position);
		expect(a.shots).toBe(b.shots);
	});

	it('is deterministic', () => {
		const a = run(foe('officer', standard, 3), standard, machine(90), 10);
		const b = run(foe('officer', standard, 3), standard, machine(90), 10);
		expect(a.lead).toEqual(b.lead);
	});
});
