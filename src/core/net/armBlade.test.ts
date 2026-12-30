// The arm blade (#3817, Experimental): gliding flat out in the Cyclone's armour, Fire cuts
// down a Scout close in front, and costs no speed.
import { describe, expect, it } from 'vitest';
import { ARM_BLADE, bladeTarget, createArmour, DRIVE, pickArmBlade } from '../drive';
import { riding, rulesOf, speedOf, steps } from '../earth/armourSkid.checks';
import { scoutAt, scoutUp, type Scout } from '../earth/scout';
import { townOf } from '../earth/scout.checks';
import { royalAt } from '../earth/royal';
import { trooperAt } from '../earth/trooper';
import { EXPERIMENTS } from '../experiments';
import * as onFoot from '../onfoot';
import { hands } from '../players/hands.checks';
import type { Run, RunInput, RunRules, RunStep } from '../run';

const SEED = 5;
const EAST = Math.PI / 2;
/** Open flat ground past the town's end. */
const X = 270;
const ON = rulesOf(SEED, '&armblade=on');
const OFF = rulesOf(SEED, '');
const { world } = townOf(SEED);
const TICK = 1000 / 60;

const going = (sprint: boolean, fire: boolean): RunInput =>
	hands({
		foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint }),
		...(fire ? { fire: () => true } : {})
	});
const GLIDE = going(true, false);
const SLASH = going(true, true);
const SHOOT = hands({ fire: () => true });

/** In armour, gliding east at a sprint from `X` (or stood there), `scouts` about. */
function gliding(rules: RunRules, scouts: readonly Scout[], speed = 16): Run {
	const run = riding(rules, X, 0, EAST, speed);
	const armour = { ...createArmour(), k: 1, up: true, ...(speed ? { hover: true as const } : {}) };
	return { ...run, drive: { ...run.drive!, armour }, scouts };
}
const scout = (ahead: number, side: number, id = 1) =>
	scoutAt(world, { x: X + ahead, z: side }, -EAST, id);
const slashes = (seen: readonly RunStep[]) => seen.flatMap((s, t) => (s.armour?.slash ? [t] : []));
const shots = (seen: readonly RunStep[]) => seen.filter((s) => s.armour?.shot).length;

describe('the arm blade (#3817)', () => {
	it('is an Experimental switch, off by default, on Earth only', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'armblade');
		expect(entry).toMatchObject({ label: 'Arm blade', issue: 3817, kind: 'switch' });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'on']);
		expect(['', '?armblade=off', '?armblade=on'].map(pickArmBlade)).toEqual([false, false, true]);
		expect(OFF.drive!.tuning).not.toHaveProperty('blade');
		expect(DRIVE).not.toHaveProperty('blade');
		expect(ON.drive!.tuning).toEqual({ ...OFF.drive!.tuning, blade: ARM_BLADE });
	});

	it('cuts down a Scout it glides past, not slowed; switched off, the same press only shoots', () => {
		const [on, off] = [ON, OFF].map((rules) =>
			steps(gliding(rules, [scout(8, 2.8)]), [[45, SLASH]], rules)
		) as [RunStep[], RunStep[]];
		expect(slashes(on)).toHaveLength(1);
		const at = slashes(on)[0]!;
		expect(scoutUp(on[at]!.run.scouts![0]!)).toBe(false);
		expect(on.flatMap((s) => s.scouts?.down ?? [])).toHaveLength(1);
		for (const s of on) expect(speedOf(s.run)).toBeGreaterThan(15.5);
		expect(slashes(off)).toEqual([]);
		expect(off.some((s) => s.run.drive!.armour!.slash)).toBe(false);
		expect(shots(off)).toBeGreaterThan(5);
		expect(scoutUp(off.at(-1)!.run.scouts![0]!)).toBe(true);
	});

	it('shoots what is out of reach, and is quiet only while the arm swings', () => {
		const seen = steps(gliding(ON, [scout(12, 2.8)]), [[60, SLASH]], ON);
		expect(slashes(seen)).toHaveLength(1);
		const [at] = slashes(seen);
		expect(at).toBeGreaterThan(5);
		// Its reach from where it stood the step it swung.
		const { drive, scouts } = seen[at!]!.run;
		const far = Math.hypot(drive!.x - scouts![0]!.position.x, drive!.z - scouts![0]!.position.z);
		expect(far).toBeGreaterThan(2.8);
		expect(far).toBeLessThan(4.2);
		expect(shots(seen.slice(0, at))).toBeGreaterThan(0);
		const swing = Math.floor(ARM_BLADE.swingMs / TICK);
		expect(shots(seen.slice(at, at! + swing))).toBe(0);
		expect(shots(seen.slice(at! + swing))).toBeGreaterThan(0);
	});

	it('shoots standing and at a jog, however near the Scout, and slashes at a sprint', () => {
		const stood = steps(gliding(ON, [scout(3, 0)], 0), [[6, SHOOT]], ON);
		expect(slashes(stood)).toEqual([]);
		expect(shots(stood)).toBeGreaterThan(0);
		const jogs = steps(gliding(ON, [scout(5, 2.8)], 9), [[12, going(false, true)]], ON);
		expect(slashes(jogs)).toEqual([]);
		expect(shots(jogs)).toBeGreaterThan(0);
		const flat = steps(gliding(ON, [scout(3, 2.8)]), [[6, SLASH]], ON);
		expect(slashes(flat)).toEqual([0]);
	});

	it('takes one of two close together, and needs half a second for the next', () => {
		const seen = steps(gliding(ON, [scout(3, 2.8), scout(3, -2.8, 2)]), [[4, SLASH]], ON);
		expect(slashes(seen)).toEqual([0]);
		expect(seen.at(-1)!.run.scouts!.filter(scoutUp)).toHaveLength(1);

		// A row of them all down one side: there is always another in reach.
		const row = Array.from({ length: 6 }, (_, k) => scout(3 + k * 3.7, 2.9, k + 1));
		const all = slashes(steps(gliding(ON, row), [[70, SLASH]], ON));
		expect(all.length).toBeGreaterThan(1);
		expect(all[1]! - all[0]!).toBe(Math.round(ARM_BLADE.gapMs / TICK));
	});

	it('cuts a bigger Invid without ever killing it', () => {
		for (const big of [
			trooperAt(world, { x: X + 3, z: 2.8 }, -EAST, 1, true),
			royalAt(world, { x: X + 3, z: 3.5 }, -EAST, 1, 1)
		]) {
			const [cut] = steps(gliding(ON, [big]), [[1, SLASH]], ON);
			expect(cut!.armour?.slash, big.kind).toBeDefined();
			const { left, max } = cut!.run.scouts![0]!.health;
			expect(left, big.kind).toBeLessThan(max);
			expect(left, big.kind).toBeGreaterThan(max / 2);

			const weak = { ...big, health: { max, left: 0.5 } };
			const [last] = steps(gliding(ON, [weak]), [[1, SLASH]], ON);
			expect(last!.armour?.slash, big.kind).toBeDefined();
			expect(scoutUp(last!.run.scouts![0]!), big.kind).toBe(true);
			expect(last!.run.scouts![0]!.health.left).toBeLessThan(0.5);
		}
	});

	it('reaches what is in front with nothing between, the nearest first', () => {
		const at = { x: X, y: 0, z: 0 };
		const near = (scouts: Scout[], open = () => true) =>
			bladeTarget(at, EAST, scouts, ARM_BLADE, open)?.scout.id ?? null;
		expect(near([scout(3.5, 0)])).toBe(1);
		expect(near([scout(3.8, 0)])).toBeNull();
		expect(near([scout(-3, 0)])).toBeNull();
		expect(near([scout(3.4, 0, 1), scout(0.5, 2.8, 2)])).toBe(2);
		expect(near([scout(3, 0)], () => false)).toBeNull();
		const dead = { ...scout(3, 0), health: { max: 6, left: 0 } };
		expect(near([dead])).toBeNull();
	});

	it('does not go on with the arm when it lets go of Fire, and folds away with the armour', () => {
		const seen = steps(
			gliding(ON, [scout(3, 2.8)]),
			[
				[1, SLASH],
				[40, GLIDE]
			],
			ON
		);
		expect(slashes(seen)).toEqual([0]);
		expect(seen[0]!.run.drive!.armour!.slash).toEqual({ ms: 0 });
		expect(seen.at(-1)!.run.drive!.armour).not.toHaveProperty('slash');
	});
});
