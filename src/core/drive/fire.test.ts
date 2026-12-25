import { describe, expect, it } from 'vitest';
import * as code from '.';
import { aimAtCars, CAR_FIRE, distanceToCar, landStrikes, type MovedCar, type ParkedCar } from '.';
import { gunOnMoved, movedStruck, type Run, type RunRules, type RunStep } from '../run';
import { VERITECH } from '../combat/damage';

const parked = (id: number, x: number, z: number): ParkedCar => ({
	id,
	item: { kit: 'rivercars', name: 'car' } as unknown as NonNullable<ParkedCar['item']>,
	cls: 'car',
	x,
	y: 0,
	z,
	heading: 0,
	hw: 0.9,
	hd: 2.1,
	h: 1.4
});
// Car 0 was parked at the origin and moved to (40, 0, 0); car 1 never moved.
const cars = [parked(0, 0, 0), parked(1, 0, 20)];
const moved = (over: Partial<MovedCar> = {}): MovedCar => ({
	id: 0,
	x: 40,
	y: 0,
	z: 0,
	heading: Math.PI / 2,
	health: 3,
	dead: false,
	...over
});
const across = (damage: number, travelMs = 0) => ({
	from: { x: 40, y: 0.7, z: -50 },
	to: { x: 40, y: 0.7, z: 50 },
	travelMs,
	damage
});

describe('fire on a car the player moved (#810)', () => {
	it('books a round on the car on its line, landing that share of its flight on', () => {
		const [s, ...rest] = aimAtCars(cars, [moved()], null, [across(1, 1000)], [], 500);
		expect(rest).toEqual([]);
		expect(s!.id).toBe(0);
		// Turned a quarter, its 2.1 m half-length lies along x: the line meets its 0.9 m side, padded.
		expect(s!.point.z).toBeCloseTo(-(0.9 + CAR_FIRE.pad), 5);
		expect(s!.due).toBeCloseTo(500 + 1000 * ((50 - 0.9 - CAR_FIRE.pad) / 100), 5);
	});

	it('misses where the car is no longer: at its old spot, or with the line passing it', () => {
		const old = { ...across(1), from: { x: 0, y: 0.7, z: -50 }, to: { x: 0, y: 0.7, z: 50 } };
		expect(aimAtCars(cars, [moved()], null, [old], [], 0)).toEqual([]);
		const high = { ...across(1), from: { x: 40, y: 5, z: -50 }, to: { x: 40, y: 5, z: 50 } };
		expect(aimAtCars(cars, [moved()], null, [high], [], 0)).toEqual([]);
	});

	it('leaves the car the pilot sits in to its own hits', () => {
		expect(aimAtCars(cars, [moved()], 0, [across(1)], [], 0)).toEqual([]);
	});

	it('takes the nearest car on a line through two', () => {
		const behind = { ...moved(), id: 1, z: 10 };
		const [s] = aimAtCars(cars, [behind, moved()], null, [across(1)], [], 0);
		expect(s!.id).toBe(0);
	});

	it('hurts every car in a burst’s reach, height counting', () => {
		const near = { at: { x: 40, y: 1, z: 3 }, reach: 3, damage: 10 };
		const far = { at: { x: 40, y: 6, z: 0 }, reach: 3, damage: 10 };
		expect(distanceToCar(cars[0]!, moved(), near.at)).toBeCloseTo(3 - 0.9, 5);
		expect(aimAtCars(cars, [moved()], null, [], [near, far], 7)).toEqual([
			{ id: 0, due: 7, damage: 10, point: near.at }
		]);
	});

	it('wears a car down as rounds land, and the one that empties it kills it', () => {
		const strikes = [0, 1, 2].map((i) => ({
			id: 0,
			due: 100 * i,
			damage: 1,
			point: { x: 40, y: 1, z: i }
		}));
		const first = landStrikes([moved()], strikes, 150, null);
		expect(first.cars).toEqual([moved({ health: 1 })]);
		expect(first.pending).toEqual([strikes[2]]);
		expect(first.struck.map((s) => s.died)).toEqual([undefined, undefined]);
		const last = landStrikes(first.cars, first.pending, 200, null);
		expect(last.cars).toEqual([moved({ health: 0, dead: true })]);
		expect(last.struck).toEqual([{ id: 0, at: { x: 40, y: 1, z: 2 }, died: true }]);
		// Dead, it still sparks, and dies only once.
		const again = landStrikes(last.cars, [{ ...strikes[0]!, due: 300 }], 300, null);
		expect(again.struck).toEqual([{ id: 0, at: strikes[0]!.point }]);
		expect(again.cars).toEqual(last.cars);
	});

	it('lands nothing on a car the pilot has since got into', () => {
		const out = landStrikes([moved()], [{ id: 0, due: 0, damage: 5, point: moved() }], 0, 0);
		expect(out.struck).toEqual([]);
		expect(out.cars).toEqual([moved()]);
	});
});

describe('the run steps fire onto moved cars (#810)', () => {
	const rules = {
		drive: { cars, condition: () => 'whole', tuning: code.DRIVE, code }
	} as unknown as RunRules;
	const runAt = (clock: number, over: Partial<Run> = {}) =>
		({ clock, drive: null, cars: [moved()], ...over }) as unknown as Run;
	const step = (run: Run, extra: Partial<RunStep> = {}): RunStep =>
		({ run, contact: null, hit: null, ...extra }) as RunStep;

	it('a foe’s shell bursting beside it kills a small car at once, as it dents a parked one', () => {
		const out = movedStruck(
			step(runAt(1000), { intruderFire: { shots: [], blasts: [{ x: 41, y: 0.5, z: 1 }] } }),
			rules
		);
		expect(out.run.cars).toEqual([moved({ health: 0, dead: true })]);
		expect(out.cars).toEqual([{ id: 0, at: { x: 41, y: 0.5, z: 1 }, died: true }]);
		expect(out.run.carStrikes).toEqual([]);
	});

	it('the foe’s rounds land when they arrive, one hit each', () => {
		const shot = { ...across(0, 600), kind: 'pulse' as const, lands: 'world' as const };
		const fired = movedStruck(
			step(runAt(1000), { intruderFire: { shots: [shot, shot], blasts: [] } }),
			rules
		);
		expect(fired.cars).toBeUndefined();
		expect(fired.run.carStrikes).toHaveLength(2);
		const later = movedStruck(step({ ...fired.run, clock: 1300 } as Run), rules);
		expect(later.run.cars).toEqual([moved({ health: 1 })]);
		expect(later.cars).toHaveLength(2);
		expect(later.run.carStrikes).toEqual([]);
	});

	it('the player’s rounds count at their share, from the gun’s line; on the foe they miss the car', () => {
		const shots = Array.from({ length: 8 }, () => ({
			to: across(0).to,
			travelMs: 0,
			lands: 'world' as const
		}));
		const fired = gunOnMoved(
			step(runAt(0), {
				gun: {
					shots: [...shots, { to: across(0).to, travelMs: 0, lands: 'target' }],
					from: across(0).from,
					events: []
				}
			}),
			rules
		);
		expect(fired.run.carStrikes).toHaveLength(8);
		const out = movedStruck(step(fired.run), rules);
		expect(out.run.cars![0]!.health).toBeCloseTo(3 - 8 * VERITECH.round, 9);
		expect(out.cars).toHaveLength(8);
	});

	it('the dumbfire finishes it; the player’s missile wears it', () => {
		const burst = (dumb: boolean) =>
			movedStruck(
				step(runAt(0), {
					missiles: {
						launched: 0,
						salvo: false,
						load: 'salvo',
						bursts: [{ at: { x: 44, y: 1, z: 0 }, onTarget: false, dumb }],
						events: []
					} as unknown as NonNullable<RunStep['missiles']>
				}),
				rules
			);
		expect(burst(true).run.cars![0]!.dead).toBe(true);
		// 1.9 m off its nose, inside a missile's 3 m: its 5 hits empty a small car's 3.
		expect(burst(false).run.cars![0]!.health).toBe(0);
	});

	it('leaves a step with nothing moved, or no fire, alone', () => {
		const none = step({ clock: 0, drive: null } as unknown as Run);
		expect(movedStruck(none, rules)).toBe(none);
		const quiet = step(runAt(0));
		expect(movedStruck(quiet, rules)).toBe(quiet);
		const off = step(runAt(0), { intruderFire: { shots: [], blasts: [{ x: 40, y: 0, z: 0 }] } });
		expect(movedStruck(off, { ...rules, drive: null })).toBe(off);
	});
});
