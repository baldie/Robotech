// The arm blade (#3817; on for everyone, and with a longer reach, since #4298): gliding flat
// out in the Cyclone's armour, Fire cuts down a Scout in front, and costs no speed.
import { describe, expect, it } from 'vitest';
import { ARM_BLADE, bladeTarget, createArmour, DRIVE } from '../drive';
import { riding, rulesOf, speedOf, steps } from '../earth/armourSkid.checks';
import { SCOUT, scoutAt, scoutUp, type Scout } from '../earth/scout';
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
const ON = rulesOf(SEED);
const { world, sim } = townOf(SEED);
const { layout } = sim;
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
function gliding(rules: RunRules, scouts: readonly Scout[], speed = 16, at = { x: X, z: 0 }): Run {
	const run = riding(rules, at.x, at.z, EAST, speed);
	const armour = { ...createArmour(), k: 1, up: true, ...(speed ? { hover: true as const } : {}) };
	return { ...run, drive: { ...run.drive!, armour }, scouts };
}
const scout = (ahead: number, side: number, id = 1) =>
	scoutAt(world, { x: X + ahead, z: side }, -EAST, id);
/** One dead ahead, the nearest of it this far (m) from its chest after a step at 16 m/s. */
const ahead = (far: number) => scout(far + SCOUT.size.z / 2 + 16 / 60, 0);
/** As far from a Scout's middle as its claw comes down (m). */
const CLAW = SCOUT.claw.reach + SCOUT.claw.slack;
/** From it to the Scout's middle, on plan (m). */
const middle = ({ drive, scouts }: Run) =>
	Math.hypot(drive!.x - scouts![0]!.position.x, drive!.z - scouts![0]!.position.z);
const slashes = (seen: readonly RunStep[]) => seen.flatMap((s, t) => (s.armour?.slash ? [t] : []));
const shots = (seen: readonly RunStep[]) => seen.filter((s) => s.armour?.shot).length;

describe('the arm blade (#3817)', () => {
	it('is on for everyone on Earth, and its switch is gone (#4298)', () => {
		expect(ON.drive!.tuning.blade).toEqual(ARM_BLADE);
		// Out in space, or in a car, there is none.
		expect(DRIVE).not.toHaveProperty('blade');
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('armblade');
		// An old link changes nothing.
		expect(rulesOf(SEED, '&armblade=off').drive!.tuning).toEqual(ON.drive!.tuning);
	});

	it('cuts down a Scout it glides past, once, and is not slowed', () => {
		const seen = steps(gliding(ON, [scout(8, 2.8)]), [[45, SLASH]], ON);
		expect(slashes(seen)).toHaveLength(1);
		const at = slashes(seen)[0]!;
		expect(scoutUp(seen[at]!.run.scouts![0]!)).toBe(false);
		expect(seen.flatMap((s) => s.scouts?.down ?? [])).toHaveLength(1);
		for (const s of seen) expect(speedOf(s.run)).toBeGreaterThan(15.5);
	});

	it('cuts down one it passes wide of its claw (#4298)', () => {
		const seen = steps(gliding(ON, [scout(9, CLAW + 0.4)]), [[45, SLASH]], ON);
		expect(slashes(seen)).toHaveLength(1);
		for (const { run } of seen) expect(middle(run)).toBeGreaterThan(CLAW);
		expect(scoutUp(seen.at(-1)!.run.scouts![0]!)).toBe(false);
	});

	it('cuts just inside its reach, further off than a claw comes, and shoots just outside it (#4298)', () => {
		// Dead ahead, so far from its chest to the nearest of it once the step is done.
		const [inside, outside] = [-0.1, 0.1].map((past) => {
			const [step] = steps(gliding(ON, [ahead(ARM_BLADE.reach + past)]), [[1, SLASH]], ON);
			return step!;
		}) as [RunStep, RunStep];
		expect(middle(inside.run)).toBeGreaterThan(CLAW + 0.3);
		expect(inside.armour?.slash).toBeDefined();
		expect(inside.armour?.shot).toBeUndefined();
		expect(scoutUp(inside.run.scouts![0]!)).toBe(false);
		expect(outside.armour?.slash).toBeUndefined();
		expect(outside.armour?.shot).toBeDefined();
	});

	it('shoots, for all its reach, with a wall between (#4298)', () => {
		// It glides along the front of a house, and the Scout is round the corner, against its side.
		const off = { ahead: 4.25, side: 3.7 };
		const cutsIt = (at: { x: number; z: number }) => {
			const spot = { x: at.x + off.ahead, z: at.z + off.side };
			const run = gliding(ON, [scoutAt(world, spot, -EAST, 1)], 16, at);
			const [step] = steps(run, [[1, SLASH]], ON);
			const [one] = step!.run.scouts!;
			// Something else stood in the way of one of them there.
			const moved = Math.hypot(one!.position.x - spot.x, one!.position.z - spot.z) > 0.05;
			if (moved || speedOf(step!.run) < 15 || Math.abs(step!.run.drive!.z - at.z) > 0.05)
				return null;
			expect(!!step!.armour?.shot).toBe(!step!.armour?.slash);
			return !!step!.armour?.slash;
		};
		expect(cutsIt({ x: X, z: 0 }), 'the same in the open').toBe(true);
		// Only a house whose walls come right out to the corner of its lot: past the rest there is a clear way.
		const flush = ({ x1, z0 }: { x1: number; z0: number }) =>
			ON.foot!.world.near(x1, z0, 0.5, 1, 1.5).some(
				({ center: c, half: h }) =>
					Math.abs(c.x + h.x - x1) < 0.05 &&
					Math.abs(c.z - h.z - z0) < 0.05 &&
					Math.abs(c.y - 1.2) < h.y
			);
		const corners = layout.buildings
			.filter(({ lot }) => flush(lot))
			.map(({ lot }) => cutsIt({ x: lot.x1 - 2, z: lot.z0 - 0.8 }))
			.filter((cut) => cut !== null);
		expect(corners.length).toBeGreaterThan(10);
		expect(corners.filter(Boolean)).toEqual([]);
	});

	it('reaches further only ahead: one off to the side it still shoots past (#4298)', () => {
		const at = { x: X, y: 0, z: 0 };
		const far = ARM_BLADE.reach - 0.1;
		const round = (deg: number) => {
			// Its body turned square to the way it lies, so its nearest is that far off.
			const way = EAST - (deg * Math.PI) / 180;
			const off = far + SCOUT.size.z / 2;
			const spot = { x: X + Math.sin(way) * off, z: Math.cos(way) * off };
			const one = scoutAt(world, spot, way + Math.PI, 1);
			return bladeTarget(at, EAST, [one], ARM_BLADE, () => true) !== null;
		};
		expect([0, 30, -30, 45, -45].map(round)).toEqual([true, true, true, true, true]);
		expect([75, -75, 90, -90, 180].map(round)).toEqual([false, false, false, false, false]);
	});

	it('shoots what is out of reach, and is quiet only while the arm swings', () => {
		const seen = steps(gliding(ON, [scout(12, 2.8)]), [[60, SLASH]], ON);
		expect(slashes(seen)).toHaveLength(1);
		const [at] = slashes(seen);
		expect(at).toBeGreaterThan(5);
		// Its reach from where it stood the step it swung.
		const far = middle(seen[at!]!.run);
		expect(far).toBeGreaterThan(2.8);
		expect(far).toBeLessThan(ARM_BLADE.reach + Math.hypot(SCOUT.size.x, SCOUT.size.z) / 2);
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
		expect(near([scout(6, 0)])).toBeNull();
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
