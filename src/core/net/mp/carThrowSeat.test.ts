/**
 * A car held overhead and pitched in a shared world (#2843): two pages in one
 * hosted room that steps one world. Seat 1 lifts a car, pulls the trigger once
 * and is done; seat 2 only watches. The hold, the release and the push on the
 * Battloid are the room's own step, so the watcher's page is told each of them.
 */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../../combat/damage';
import * as driveCode from '../../drive';
import { DRIVE, type ParkedCar } from '../../drive/drive';
import { CAR_THROW, HEAD_TOP, releaseMs } from '../../guardian/carThrow';
import { defaultCarryTuning } from '../../guardian/carry';
import { defaultGrappleTuning } from '../../guardian/grapple';
import { STEP_MS } from '../../loop';
import * as onFootCode from '../../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import { createPredictClient } from '../predictClient';
import { byHand } from '../predictClient.checks';
import { createLatch, latch, replayInput } from '../input';
import type { View } from '../view';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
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
	},
	foot: {
		tuning: onFootCode.PILOT,
		world: { near: () => OPEN_AIR.guardian!.ground },
		code: onFootCode
	}
};

/** A Battloid stood on the street. */
const stood = (() => {
	const hands = (hold: boolean): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		hold: () => hold
	});
	let run = createRun(plain, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), plain).run;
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

/** Seat `i`'s Battloid, 40 m along from the last: the car is in front of the `thrower` alone. */
function placed(i: number, thrower = 0): Run {
	const craft = { ...stood.craft, position: { ...spot, x: spot.x + (i - thrower) * 40 } };
	return { ...stood, craft, craftBefore: craft };
}

const LIFT = 30;
const PULL = LIFT + Math.ceil(CAR_THROW.liftMs / STEP_MS) + 20;
const GONE = PULL + Math.ceil(releaseMs() / STEP_MS);

function room(pipe: SimOptions, thrower = 0, start: (run: Run) => Run = (run) => run) {
	let seated = 0;
	return createSharedRoom({
		rules,
		pipe,
		world: { start: () => start(placed(seated++, thrower)) },
		alive: false,
		script: (i, tick) =>
			record(tick, {
				presses: i === thrower && tick === LIFT ? ['exit'] : [],
				fire: i === thrower && tick === PULL
			})
	});
}

/** The first seat's car and craft, as the page `run` has them. */
const carIn = (run: View | null) => run?.cars?.find((c) => c.id === 0);
const throwerIn = (run: View | null) =>
	Object.values(run?.machines ?? {}).find((m) => Math.abs(m.craft.position.x - spot.x) < 5)?.craft
		.position;

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }]
];

describe('a car pitched in a shared world (#2843)', () => {
	it.each(PIPES)('on %s the watcher is told the hold, the release and the push', (_, pipe) => {
		const h = room(pipe);
		const watcher = () => h.pages[1]!.run;
		let overhead = 0;
		let furthest = -Infinity;
		let back = Infinity;
		for (let t = 0; t < GONE + 150; t++) {
			h.run(1);
			const c = carIn(watcher());
			const p = throwerIn(watcher());
			if (!c || !p) continue;
			if (c.y > p.y + HEAD_TOP && Math.abs(c.z - p.z) < 1) overhead++;
			furthest = Math.max(furthest, c.z - spot.z);
			back = Math.min(back, p.z - spot.z);
		}
		// Seen over the thrower's head for the wait before the pull, then far down the street.
		expect(overhead).toBeGreaterThan(10);
		expect(furthest).toBeGreaterThan(defaultCarryTuning.range);
		expect(back).toBeCloseTo(-CAR_THROW.recoil, 2);
		// One car in one world: where it came down is the same on both pages.
		const [a, b] = h.pages.map((p) => carIn(p.run)!);
		expect(b!.x).toBeCloseTo(a!.x, 3);
		expect(b!.z).toBeCloseTo(a!.z, 3);
		// And the thrower's own page predicted its push as the room stepped it.
		expect(h.pages[0]!.run!.craft.position.z).toBeCloseTo(spot.z - CAR_THROW.recoil, 2);
		expect(h.pages.map((p) => p.wrong)).toEqual([0, 0]);
	});
});

describe("a pitched car on its thrower's own page (#2857)", () => {
	/** What the page of seat `thrower` drew of the car, a tick at a time from its release on, and the room. */
	function drawn(pipe: SimOptions, thrower: number, start?: (run: Run) => Run) {
		const h = room(pipe, thrower, start);
		const page = h.pages[thrower]!;
		const cars: ParkedSpot[] = [];
		for (let t = 0; t < GONE + 150; t++) {
			h.run(1);
			if (page.run?.mode?.threw || cars.length) cars.push(carIn(page.run)!);
		}
		return { h, page, cars, lands: carIn(h.inside.truth(page.mp.you!))! };
	}
	type ParkedSpot = NonNullable<ReturnType<typeof carIn>>;
	/** How far down the street it went on each tick. */
	const strides = (cars: readonly ParkedSpot[]) => cars.slice(1).map((c, i) => c.z - cars[i]!.z);
	/** The flight's own pace, a tick. */
	const PACE = (defaultCarryTuning.range * STEP_MS) / defaultCarryTuning.flightMs;
	const TICKS = Math.round(defaultCarryTuning.flightMs / STEP_MS);

	describe.each(PIPES)('on %s', (_, pipe) => {
		it.each([0, 1])('flies on every tick from the release to the landing, seat %i', (thrower) => {
			const { h, page, cars, lands } = drawn(pipe, thrower);
			const went = strides(cars);
			expect(went.slice(0, TICKS).map((d) => +d.toFixed(3))).toEqual(
				Array<number>(TICKS).fill(+PACE.toFixed(3))
			);
			// Down, it lies where the room has it, and nothing moves it after.
			expect(Math.max(...went.slice(TICKS).map(Math.abs))).toBeLessThan(1e-6);
			expect(cars.at(-1)).toEqual(lands);
			expect(lands.dead).toBe(true);
			expect(page.run!.hurled).toBeUndefined();
			expect(page.client.drift).toMatchObject({ corrections: 0, desyncs: 0 });
			expect(h.pages.map((p) => p.wrong)).toEqual([0, 0]);
		});

		it('flies on every tick until a foe in its way stops it, where the room says', () => {
			const at = { x: spot.x, y: spot.y + 3, z: spot.z + 40 };
			const foe = (run: Run): Run => ({
				...run,
				foeSerial: 7,
				lead: {
					id: 7,
					travelled: 0,
					position: at,
					before: at,
					orientation: { x: 0, y: 1, z: 0, w: 0 },
					moving: false,
					health: createHealth('heavy'),
					role: 'armour'
				}
			});
			const { page, cars, lands } = drawn(pipe, 0, foe);
			expect(lands.z).toBeLessThan(at.z);
			expect(page.run!.lead!.grappled?.phase).toBe('stunned');
			const went = strides(cars);
			const stop = went.findIndex((d) => Math.abs(d - PACE) > 1e-3);
			// Every tick at the flight's pace, up to the one it meets the foe on, then still.
			expect(stop).toBeGreaterThan(20);
			expect(went[stop]).toBeGreaterThan(-1e-6);
			expect(Math.max(...went.slice(stop + 1).map(Math.abs))).toBeLessThan(1e-6);
			expect(Math.max(...cars.map((c) => c.z))).toBeCloseTo(lands.z, 6);
			expect(cars.at(-1)).toEqual(lands);
		});
	});
});

it("a pitched car flies on every tick on a player's own page alone too, the server ticks behind (#2857)", () => {
	const { transport, replies, deliver } = byHand();
	const client = createPredictClient(transport, {
		rulesMessage: (r) => ({ kind: 'rules', rules: r })
	});
	let run = client.start({ from: 'deck', speed: 0, stages: [] }, rules);
	const device = createLatch();
	const STAND = 480;
	const strides: number[] = [];
	let z: number | null = null;
	for (let t = 0; t < STAND + GONE + 100; t++) {
		const hands = record(t, {
			presses: t === 0 ? ['battloid'] : t === STAND + LIFT ? ['exit'] : [],
			fire: t === STAND + PULL
		});
		latch(device, hands);
		run = client.step(run, replayInput(device, hands), rules).run;
		// Eight answers at a time, as a slow Worker's come.
		if (replies.length >= 8) deliver();
		const c = carIn(run);
		if (c && z !== null) strides.push(c.z - z);
		z = c && (run.mode?.threw || z !== null) ? c.z : null;
	}
	const flight = Math.round(defaultCarryTuning.flightMs / STEP_MS);
	const pace = (defaultCarryTuning.range * STEP_MS) / defaultCarryTuning.flightMs;
	expect(strides.slice(0, flight).map((d) => +d.toFixed(3))).toEqual(
		Array<number>(flight).fill(+pace.toFixed(3))
	);
	expect(carIn(run)!.dead).toBe(true);
});
