// Drop a mine off the back of the Cyclone (#4017, Experimental): in a run's rules, with
// the Use as its own button says it, and in a shared world.
import { describe, expect, it } from 'vitest';
import { CHANGE, riding, rulesOf, steps, STILL } from '../earth/armourSkid.checks';
import { MINE } from '../earth/mines';
import { mineRideNow, pickMineRide } from '../earth/mineSaddle';
import { scoutAt, scoutUp } from '../earth/scout';
import { townOf } from '../earth/scout.checks';
import { EXPERIMENTS } from '../experiments';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { activeHold, driveOffer, heldBy, useOffer } from '../run';
import type { Run, RunInput, RunRules, RunStep } from '../run';
import { startRun } from './start';

const SEED = 5;
const STREET = '&saddlegun=off';
const ON = rulesOf(SEED, `${STREET}&ridemine=on`);
const OFF = rulesOf(SEED, STREET);
const EAST = Math.PI / 2;
const GAS = { ...onFoot.STAND_STILL, gas: true };
const HOLD_TICKS = Math.ceil(HOLDS.mine / STEP_MS);

/** East down the main street at `speed`, a mine in hand. */
function armed(rules: RunRules, speed: number, x = -120): Run {
	const run = riding(rules, x, 0, EAST, speed);
	return { ...run, mines: { ...run.mines!, held: true } };
}

/** The Use's own button, down for `ticks` and let go, as a device says it: the run times it. */
const button = (ticks: number, gas = false) =>
	[...Array(ticks + 1).keys()].map((t) => [
		1,
		hands({
			exit: () => t === 0,
			exitDown: () => t < ticks,
			exitUp: () => t === ticks,
			...(gas ? { foot: () => GAS } : {})
		})
	]) as (readonly [number, RunInput])[];
const TAP = button(6);
const HOLD = button(HOLD_TICKS + 10);

const planted = (seen: readonly RunStep[]) => seen.filter((s) => s.mines?.planted);
const end = (seen: readonly RunStep[]) => seen.at(-1)!.run;

describe('a mine dropped off the back of the Cyclone (#4017)', () => {
	it('is an Experimental switch, off by default, on Earth', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'ridemine');
		expect(entry).toMatchObject({ label: 'Drop mines while riding', issue: 4017, kind: 'switch' });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'on']);
		expect(['', '?ridemine=off', '?ridemine=on'].map(pickMineRide)).toEqual([false, false, true]);
		expect(ON.mines!.saddle).toBe(true);
		expect(OFF.mines).not.toHaveProperty('saddle');
	});

	it('goes down behind the back wheel on a short hold, at any speed, and the ride goes on', () => {
		for (const speed of [0, 12, 34]) {
			const seen = steps(armed(ON, speed), HOLD, ON);
			expect(planted(seen), `${speed} m/s`).toHaveLength(1);
			const at = seen.findIndex((s) => s.mines?.planted);
			expect(at * STEP_MS).toBeGreaterThan(HOLDS.mine - 3 * STEP_MS);
			const { run } = seen[at]!;
			const [mine] = run.mines!.set;
			const behind = run.drive!.x - mine!.at.x;
			expect(behind).toBeGreaterThan(1);
			expect(behind).toBeLessThan(2.5);
			expect(mine!.at.z).toBeCloseTo(run.drive!.z, 1);
			expect(mine!.at.y).toBeCloseTo(run.drive!.y, 1);
			expect(mine!.setAt).toBe(run.clock);
			// Still riding once it is let go, the hand empty, and its tank still drunk from.
			const after = end(seen);
			expect(after.drive?.cls).toBe('cyclone');
			expect(heldBy(after, ON)).toBeNull();
			expect(after.mines!.set).toHaveLength(1);
			expect(run.tank!.level).toBeLessThan(seen[at - 1]!.run.tank!.level);
			expect(JSON.parse(JSON.stringify(after.mines))).toEqual(after.mines);
		}
	});

	it('leaves the tap to Get off, standing and at speed, on the release, the mine still in hand', () => {
		for (const speed of [0, 34]) {
			const seen = steps(armed(ON, speed), TAP, ON);
			expect(seen.findIndex((s) => s.drive?.out)).toBe(seen.length - 1);
			const after = end(steps(end(seen), [[40, STILL]], ON));
			expect(after.drive ?? null).toBeNull();
			expect(after.mines).toEqual({ held: true, set: [], next: 0 });
		}
		// With nothing in hand, or switched off, the press itself gets off, as ever.
		const first = (run: Run, rules: RunRules) =>
			!!steps(run, TAP.slice(0, 1), rules)[0]!.drive?.out;
		expect(first(riding(ON, -120, 0, EAST, 12), ON)).toBe(true);
		expect(first(armed(OFF, 12), OFF)).toBe(true);
	});

	it('takes nothing from the press that got on: let go or held on, they ride, the mine in hand', () => {
		const start = startRun(ON, { from: 'deck', speed: 0, stages: [] });
		const bike = start.cars![0]!;
		const beside = placePilot(start, ON, { x: bike.x, y: 0, z: bike.z - 0.9 }, 0);
		const run: Run = { ...beside, scouts: [], mines: { ...beside.mines!, held: true } };
		for (const presses of [TAP, HOLD]) {
			const after = end(steps(run, presses, ON));
			expect(after.drive?.cls).toBe('cyclone');
			expect(after.mines).toEqual({ held: true, set: [], next: 0 });
			expect(mineRideNow(after, ON)).toBe(true);
		}
	});

	it('shows its hold while the Use is down, and Get off all the while', () => {
		const run = armed(ON, 20);
		expect(useOffer(run, ON)).toBeNull();
		expect(driveOffer(run, ON)).toBe('out');
		const down = end(steps(run, HOLD.slice(0, 5), ON));
		expect(useOffer(down, ON)).toBe('dropMine');
		expect(activeHold(down, ON)?.action).toBe('mine');
		expect(driveOffer(down, ON)).toBe('out');
		expect(useOffer(end(steps(run, HOLD, ON)), ON)).toBeNull();
		// A device that lets go without saying so (the page lost its focus) does neither.
		const lost = end(steps(down, [[1, hands({ exitDown: () => false })]], ON));
		expect(useOffer(lost, ON)).toBeNull();
		expect(lost.drive).toBeTruthy();
		expect(lost.mines).toEqual(run.mines);
	});

	it('is the bike’s alone: not in its armour, nor folding into it', () => {
		const run = armed(ON, 0);
		expect(mineRideNow(run, ON)).toBe(true);
		const folding = end(
			steps(
				run,
				[
					[1, CHANGE],
					[3, STILL]
				],
				ON
			)
		);
		expect(mineRideNow(folding, ON)).toBe(false);
		const stood = end(steps(folding, [[150, STILL]], ON));
		const seen = steps(stood, HOLD, ON);
		expect(planted(seen)).toEqual([]);
		expect(end(seen).mines).toEqual(run.mines);
	});

	it('leaves the old Use key, which never taps, as it was', () => {
		const old = { ...ON, useAtOnce: true };
		expect(mineRideNow(armed(ON, 12), ON)).toBe(true);
		expect(mineRideNow(armed(ON, 12), old)).toBe(false);
		expect(steps(armed(ON, 12), HOLD.slice(0, 1), old)[0]!.drive?.out).toBe(true);
	});

	it('does not put the rider who then gets off down on a knee', () => {
		const dropped = end(steps(armed(ON, 0), HOLD, ON));
		expect(dropped.mines!.set).toHaveLength(1);
		const off = end(steps(dropped, [...TAP, [12, STILL]], ON));
		expect(off.drive ?? null).toBeNull();
		expect(off.clock - off.mines!.set[0]!.setAt).toBeLessThan(MINE.crouchMs);
		expect(off.foot!.crouch ?? 0).toBe(0);
	});

	it('blows up under the Scout chasing 15 m behind, the rider away', () => {
		const { world } = townOf(SEED);
		const run = armed(ON, 20, -90);
		const scout = scoutAt(world, { x: -105, y: 0, z: 0 }, EAST);
		const chased: Run = {
			...run,
			scouts: [
				{ ...scout, alert: { ...scout.alert, state: 'seen', at: { ...run.foot!.position } } }
			]
		};
		const gas = hands({ foot: () => GAS });
		const seen = steps(chased, [...button(HOLD_TICKS + 2, true), [300, gas]], ON);
		expect(planted(seen)).toHaveLength(1);
		expect(seen.flatMap((s) => s.mines?.blew ?? [])).toHaveLength(1);
		const after = end(seen);
		expect(scoutUp(after.scouts![0]!)).toBe(false);
		expect(after.death.mia).toBeNull();
		expect(after.drive?.cls).toBe('cyclone');
	});

	it('goes the very same in a shared world', () => {
		let alone = armed(ON, 20);
		const other = startRun(ON, { from: 'deck', speed: 0, stages: [] });
		let world = joinWorld(createWorld(alone, SOLO), 'ben', other);
		for (const [, input] of HOLD) {
			alone = end(steps(alone, [[1, input]], ON));
			world = stepWorld(world, { [SOLO]: input, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
		}
		expect(alone.mines!.set).toHaveLength(1);
		expect(seatOf(world, SOLO).mines!.set).toEqual(alone.mines!.set);
		expect(seatOf(world, 'ben').mines!.held).toBe(false);
	});
});
