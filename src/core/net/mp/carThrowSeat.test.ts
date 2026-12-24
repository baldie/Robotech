/**
 * A car held overhead and pitched in a shared world (#2843): two pages in one
 * hosted room that steps one world. Seat 1 lifts a car, pulls the trigger once
 * and is done; seat 2 only watches. The hold, the release and the push on the
 * Battloid are the room's own step, so the watcher's page is told each of them.
 */
import { describe, expect, it } from 'vitest';
import * as driveCode from '../../drive';
import { DRIVE, type ParkedCar } from '../../drive/drive';
import { CAR_THROW, HEAD_TOP, releaseMs } from '../../guardian/carThrow';
import { defaultCarryTuning } from '../../guardian/carry';
import { defaultGrappleTuning } from '../../guardian/grapple';
import { STEP_MS } from '../../loop';
import * as onFootCode from '../../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { OPEN_AIR } from '../predict.checks';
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

/** Seat `i`'s Battloid, 40 m along from the last: the car is in front of the first alone. */
function placed(i: number): Run {
	const craft = { ...stood.craft, position: { ...spot, x: spot.x + i * 40 } };
	return { ...stood, craft, craftBefore: craft };
}

const LIFT = 30;
const PULL = LIFT + Math.ceil(CAR_THROW.liftMs / STEP_MS) + 20;
const GONE = PULL + Math.ceil(releaseMs() / STEP_MS);

function room(pipe: SimOptions) {
	let seated = 0;
	return createSharedRoom({
		rules,
		pipe,
		world: { start: () => placed(seated++) },
		alive: false,
		script: (i, tick) =>
			record(tick, {
				presses: i === 0 && tick === LIFT ? ['exit'] : [],
				fire: i === 0 && tick === PULL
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
