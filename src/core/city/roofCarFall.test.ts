/**
 * The parking garage comes down with the cars standing in it (#3969): the roof
 * car nobody has touched, which the run has no record of, and any car left on a
 * deck. They used to hang where the deck had been.
 */
import { describe, expect, it } from 'vitest';
import { floorBelow } from '../collision/floor';
import type { MovedCar } from '../drive';
import { leftWhere } from '../drive/runOver.checks';
import { afoot, calm, go, hands, kinds, sim, two } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { RUIN, RUIN_STAGES, rubbleShape, toughness } from './ruin';
import type { StreetSim } from './street';

const { layout } = sim;
const kit = calm.drive!;
const garage = layout.buildings.findIndex((b) => b.prefab?.id === 'parking_garage');
const roof = kit.cars.find((c) => c.topScale)!;
/** Some other car of the street's, for the player to have left up there. */
const other = kit.cars.find((c) => c.id !== roof.id && c.cls === roof.cls && Math.abs(c.y) < 0.5)!;
const pile = rubbleShape(layout, garage);
const TICKS = Math.ceil((RUIN_STAGES.floorS + RUIN.rumbleS + RUIN.sinkS + 3) * 60);

/** `run`, the garage finished off by foes' rounds. */
function finished(run: Run): Run {
	const b = layout.buildings[garage]!;
	const p = b.parts[0]!;
	const to = { x: p.x0 + 0.5, y: p.y0 + 0.05, z: (p.z0 + p.z1) / 2 };
	const round = { kind: 'pulse', from: { ...to, y: 150 }, to, travelMs: 0, lands: 'world' };
	const shots = Array.from({ length: toughness(b, { mul: RUIN_STAGES.hpMul }) + 1 }, () => round);
	const said = { run, contact: null, hit: null, intruderFire: { shots, blasts: [] } };
	calm.ruins!.stand(run.ruins, run.clock);
	return calm.ruins!.step(run, said as unknown as RunStep, calm).run;
}

/** Every step from there until it has long settled. */
function felled(run: Run): RunStep[] {
	const steps: RunStep[] = [];
	run = finished(run);
	for (let t = 0; t < TICKS; t++) {
		steps.push(stepRun(run, hands(), calm));
		run = steps.at(-1)!.run;
	}
	expect(run.ruins!.buildings.hurt[garage]!.settled).toBe(true);
	return steps;
}

const carIn = (run: { readonly cars?: Run['cars'] | undefined }, id: number) =>
	run.cars?.find((c) => c.id === id);

/** `car` stands still on the rubble of the garage, as `run` left the city. */
function onPile(run: Pick<Run, 'ruins' | 'clock'>, car: MovedCar | undefined) {
	expect(car).toBeDefined();
	const { x, y, z, vy, vx } = car!;
	expect([vx, vy]).toEqual([undefined, undefined]);
	calm.ruins!.stand(run.ruins, run.clock);
	const near = calm.foot!.world.near(x, z, 3, y - 30, y + 3);
	expect(y).toBeCloseTo(floorBelow(near, x, y + kit.tuning.kerb, z), 3);
	expect(y).toBeLessThan(pile.ground + pile.height + 0.3);
}

const base = afoot(calm);
/** `other`, left in the roof car's bay, or `by` m along the deck, `up` m from it. */
const left = (by = 4, up = 0): MovedCar => ({
	...leftWhere(calm, other.id),
	x: roof.x,
	y: roof.y + up,
	z: roof.z + by,
	heading: roof.heading
});

describe('the parking garage comes down with its cars (#3969)', () => {
	it('the roof car nobody has touched rides it down onto the rubble, whole', () => {
		const steps = felled(base);
		const { run } = steps.at(-1)!;
		const car = carIn(run, roof.id);
		onPile(run, car);
		expect(car).toMatchObject({ dead: false, health: kit.tuning.classes[roof.cls].health });
		// Down with the deck, not sideways off it, and nothing blew.
		expect(Math.hypot(car!.x - roof.x, car!.z - roof.z)).toBeLessThan(0.5);
		// (A jam's car across the city burns out by itself meanwhile.)
		const blew = steps.flatMap((s) => [...(s.carBlasts ?? []), ...(s.street?.blasts ?? [])]);
		expect(blew.filter((b) => Math.hypot(b.at.x - roof.x, b.at.z - roof.z) < 60)).toEqual([]);
		// It is the run's own car now: the street has it no more, and no other car was moved.
		calm.street!.stand(run.street, run.clock);
		expect(kit.condition(roof.id)).toBe('gone');
		expect(run.cars!.map((c) => c.id)).toEqual([roof.id]);
	});

	it('it never leaves the deck on the way: no jump, no hop, no climb', () => {
		let was = roof.y;
		for (const { run } of felled(base)) {
			const y = carIn(run, roof.id)?.y ?? roof.y;
			expect(y).toBeLessThanOrEqual(was + 1e-6);
			expect(was - y).toBeLessThan(0.25);
			was = y;
		}
	});

	it('it stays put until the garage starts down', () => {
		const steps = felled(base);
		const fell = steps.findIndex((s) => s.ruins?.events?.some((e) => e.kind === 'fall'));
		expect(fell).toBeGreaterThan(0);
		for (const s of steps.slice(0, fell)) expect(s.run.cars ?? []).toEqual([]);
	});

	it('a car the player parked on the roof deck goes down with it', () => {
		const { run } = felled({ ...base, cars: [left()] }).at(-1)!;
		onPile(run, carIn(run, other.id));
		onPile(run, carIn(run, roof.id));
	});

	it('so does one on the deck below, under the roof, and is not thrown out of the garage', () => {
		const was = left(4, -3.3);
		const { run } = felled({ ...base, cars: [was] }).at(-1)!;
		const car = carIn(run, other.id)!;
		onPile(run, car);
		expect(Math.hypot(car.x - was.x, car.z - was.z)).toBeLessThan(2.5);
	});

	it('a wreck left up there too, and a car in the street beside it stays as it was', () => {
		const wreck = { ...left(), health: 0, dead: true, blown: true as const };
		const { run } = felled({ ...base, cars: [wreck] }).at(-1)!;
		onPile(run, carIn(run, other.id));
		expect(carIn(run, other.id)).toMatchObject({ dead: true, blown: true });
		const street = leftWhere(calm, other.id);
		expect(carIn(felled({ ...base, cars: [street] }).at(-1)!.run, other.id)).toEqual(street);
	});

	/** The roof car hit by `blows` shells, a second apart, and the street given `s` more seconds. */
	const shelled = (blows: number, s = 0): Run => {
		const street = calm.street as StreetSim;
		const at = { x: roof.x, y: roof.y + 1, z: roof.z };
		let run = base;
		for (let n = 0; n < blows; n++) {
			street.stand(run.street, run.clock);
			const said = { run, contact: null, hit: null, intruderFire: { shots: [], blasts: [at] } };
			run = street.step(run, said as unknown as RunStep, calm).run;
			for (let t = 0; t < 60; t++) run = stepRun(run, hands(), calm).run;
		}
		for (let t = 0; t < s * 60; t++) run = stepRun(run, hands(), calm).run;
		street.stand(run.street, run.clock);
		return run;
	};

	it('the roof car, dented up there, comes down dented', () => {
		const run = shelled(1);
		expect(kit.condition(roof.id)).toBe('dented');
		expect(carIn(felled(run).at(-1)!.run, roof.id)).toMatchObject({ dead: true });
	});

	it('blown up there before the garage falls, it does not come back', () => {
		const run = shelled(4, 15);
		expect(kit.condition(roof.id)).toBe('gone');
		expect(carIn(felled(run).at(-1)!.run, roof.id)).toBeUndefined();
	});

	it('in a world of two it goes down once, for both', () => {
		const world = two(finished(base), base);
		const out = go(world, TICKS, { ada: hands(), ben: hands() }, calm);
		expect(kinds(out.events, 'ruins').length).toBeGreaterThan(0);
		onPile(out.world as unknown as Run, carIn(out.world, roof.id));
	});
});
