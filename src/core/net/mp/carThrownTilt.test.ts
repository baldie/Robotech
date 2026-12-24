/**
 * A thrown car on the other players' screens in an ordinary room (#2992): two
 * pages, each stepping its own run, the room telling each of the other's cars
 * (#2489). It spirals about its middle, `CarTilt.mid` over its floor (#2886),
 * so the page that only watches has to be told that height as well.
 */
import { describe, expect, it } from 'vitest';
import * as driveCode from '../../drive';
import { DRIVE, rollShift, type MovedCar, type ParkedCar } from '../../drive/drive';
import { CAR_THROW, releaseMs } from '../../guardian/carThrow';
import { defaultCarryTuning } from '../../guardian/carry';
import { defaultGrappleTuning } from '../../guardian/grapple';
import { STEP_MS } from '../../loop';
import type { Vec3 } from '../../math';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { applyAct } from '../acts';
import { OPEN_AIR } from '../predict.checks';
import type { CarWorld } from './cars';
import { createHarness } from './harness';
import { record } from './script.checks';
import { seatPose } from './seat';
import type { SimOptions } from './sim';

const plain: RunRules = {
	...OPEN_AIR,
	guardian: {
		...OPEN_AIR.guardian!,
		tuning: {
			...OPEN_AIR.guardian!.tuning,
			grapple: defaultGrappleTuning,
			carry: defaultCarryTuning
		}
	}
};
const hands = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	...over
});

/** A Battloid stood on the street. */
const stood = (() => {
	let run = createRun(plain, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands({ hold: () => i === 0 }), plain).run;
	expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	return run;
})();
const { position: spot } = stood.craft;
const car: ParkedCar = {
	id: 0,
	item: 'rivercars/sedan',
	cls: 'sedan',
	x: spot.x,
	y: 0,
	z: spot.z + 8,
	heading: 0,
	hw: 0.9,
	hd: 2.3,
	h: 1.5
};
const rules: RunRules = {
	...plain,
	drive: { cars: [car], condition: () => 'whole', tuning: DRIVE, code: driveCode }
};

const LIFT = 30;
const PULL = LIFT + Math.ceil(CAR_THROW.liftMs / STEP_MS) + 20;
const DOWN = PULL + Math.ceil((releaseMs() + defaultCarryTuning.flightMs) / STEP_MS);

const carIn = (run: Run) => run.cars?.find((c) => c.id === car.id);
const mm = (n: number) => Math.round(n * 1000) / 1000 || 0;
const tenk = (n: number) => Math.round(n * 10000) / 10000 || 0;
/** Where a car is, to the millimetre: what a page is told of it. */
const place = ({ x, y, z }: Vec3) => [x, y, z].map(mm).join();

/** `up` m up the car's own height from its floor's middle, for a body rolled, pitched, then turned. */
function upFrom(at: Vec3, up: number, heading: number, pitch: number, roll: number): Vec3 {
	const right = -Math.sin(roll) * up;
	const ahead = Math.cos(roll) * Math.sin(pitch) * up;
	const [s, c] = [Math.sin(heading), Math.cos(heading)];
	return {
		x: at.x + right * c + ahead * s,
		y: at.y + Math.cos(roll) * Math.cos(pitch) * up,
		z: at.z + ahead * c - right * s
	};
}
/** How far the car's drawn middle is from its flight path: the middle of one that does not roll. */
function offPath(c: MovedCar): number {
	const { pitch, roll } = c.tilt!;
	const by = rollShift(c.heading, c.tilt!);
	const floor = { x: c.x + by.x, y: c.y + by.y, z: c.z + by.z };
	const middle = upFrom(floor, car.h / 2, c.heading, pitch, roll);
	const path = upFrom(c, car.h / 2, c.heading, pitch, 0);
	return Math.hypot(middle.x - path.x, middle.y - path.y, middle.z - path.z);
}

/** Two pages in one room, the first pitching the car: each car it had in the air, and each the other did. */
function thrown(pipes: SimOptions) {
	const runs: Run[] = [0, 1].map((i) => {
		const craft = { ...stood.craft, position: { ...spot, x: spot.x + i * 40 } };
		return { ...stood, craft, craftBefore: craft };
	});
	const threw: MovedCar[] = [];
	const watched: MovedCar[] = [];
	const world = (i: number): CarWorld => ({ cars: runs[i]!.cars, stock: rules.drive!.cars });
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 3,
		pipes,
		script: (i, tick) => {
			const act = h.clients[i]!.carsAct(world(i));
			if (act) runs[i] = applyAct(runs[i]!, rules, act);
			const input = i ? hands() : hands({ exit: () => tick === LIFT, fire: () => tick === PULL });
			const run = (runs[i] = stepRun(runs[i]!, input, rules).run);
			const now = carIn(run);
			if (now && !i) threw.push(now);
			if (now && i) watched.push(now);
			return { record: record(tick), pose: seatPose(run, tick, rules.drive!.cars), cars: world(i) };
		}
	});
	h.run((DOWN + 60) * STEP_MS);
	const flown = new Map(threw.filter((c) => c.tilt?.mid).map((c) => [place(c), c]));
	// Where it also stood or lay (the flight's end is where it lands) says nothing of the flight.
	for (const c of threw) if (!c.tilt?.mid) flown.delete(place(c));
	/** The cars the watcher had in the air, each with the thrower's own at that place. */
	const pairs = watched.flatMap((c) => {
		const own = flown.get(place(c));
		return own ? [{ seen: c, own }] : [];
	});
	return { runs, pairs };
}

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }]
];

describe.each(PIPES)('a car one player throws, on the other page, on %s (#2992)', (_, pipe) => {
	it('is tilted as the thrower has it, the height it rolls about included', () => {
		const { pairs, runs } = thrown(pipe);
		expect(pairs.length).toBeGreaterThan(20);
		for (const { seen, own } of pairs) {
			const { pitch, roll, lift, mid } = own.tilt!;
			expect(mid).toBe(car.h / 2);
			expect(seen.tilt).toEqual({ pitch: tenk(pitch), roll: tenk(roll), lift: mm(lift), mid });
		}
		// Down, it lies where the thrower has it, with nothing left of the spiral on either page.
		const [mine, theirs] = runs.map((run) => carIn(run)!);
		expect(place(theirs!)).toBe(place(mine!));
		expect([mine!.tilt, theirs!.tilt]).toEqual([undefined, undefined]);
	});

	it('keeps its middle on the flight path on both pages', () => {
		const { pairs } = thrown(pipe);
		// It is seen well over on its side and upside down, where a roll about the floor shows most.
		expect(pairs.some(({ seen }) => Math.cos(seen.tilt!.roll) < -0.5)).toBe(true);
		expect(Math.max(...pairs.map(({ own }) => offPath(own)))).toBeLessThan(1e-6);
		expect(Math.max(...pairs.map(({ seen }) => offPath(seen)))).toBeLessThan(1e-6);
	});
});
