// Free look in the car (#1496). David (2026-12-14): "the mouse look always
// returns to center when driving. allow free mouse look in the cars similar to
// when walking". The look is held relative to the car: it stays where the
// mouse, the look thumb or the right stick put it, turns with the car, and
// never swings back on its own. The look never steers.
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { createPilot, PILOT, STAND_STILL, type FootIntent, type Pilot } from '../onfoot/pilot';
import { footLook, FOOT_INPUT } from '../input/foot';
import { STEP_MS } from '../loop';
import { stepReads, stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { boardCar, drivableCars, seatedPilot, stepDrive, type Drive } from './drive';
import type { Placement } from '../city/dressing';
import { box } from '../collision/proxy';
import type { FootSurroundings } from '../onfoot/exit';

/** The look off the car's nose, wrapped to (-pi, pi]. */
const off = (p: Pilot, d: Pick<Drive, 'heading'>) =>
	Math.atan2(Math.sin(p.yaw - d.heading), Math.cos(p.yaw - d.heading));

/** Two seconds of fixed steps. */
const TWO_S = Math.round(2000 / STEP_MS);

const look = (turn: number, tilt = 0): FootIntent => ({ ...STAND_STILL, turn, tilt });

const parked: Placement = {
	item: 'rivercars/sedan',
	x: 0,
	y: 0,
	z: 0,
	yaw: 0.4,
	scale: 1,
	prop: 0
};
const sedan = drivableCars([parked])[0]!;
const street = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const world: FootSurroundings = { near: () => [street] };

/** Just sat in the car, the look on its nose. */
function seat(): { pilot: Pilot; d: Drive } {
	const d = boardCar({ car: sedan, runs: true }, []);
	const onFoot = createPilot({ x: 2, y: 0, z: 0 }, 2);
	const pilot = seatedPilot({ ...onFoot, yaw: d.heading, facing: d.heading }, d, STAND_STILL);
	return { pilot, d };
}

describe('free look in the car (#1496)', () => {
	it('starts on the car’s nose', () => {
		const { pilot, d } = seat();
		expect(off(pilot, d)).toBeCloseTo(0, 6);
	});

	it('a 90° mouse turn is still 90° off the heading two seconds later', () => {
		const seated = seat();
		const { d } = seated;
		let { pilot } = seated;
		const px = Math.PI / 2 / FOOT_INPUT.lookSensitivity;
		const turned = footLook(
			{
				thumb: { x: 0, y: 0 },
				stick: { x: 0, y: 0 },
				keys: { x: 0, y: 0 },
				mouse: { x: px, y: 0 }
			},
			STEP_MS
		);
		pilot = seatedPilot(pilot, d, look(turned.turn));
		expect(off(pilot, d)).toBeCloseTo(Math.PI / 2, 4);
		for (let i = 0; i < TWO_S; i++) pilot = seatedPilot(pilot, d, STAND_STILL);
		expect(off(pilot, d)).toBeCloseTo(Math.PI / 2, 4);
	});

	it('a turning car carries the look round with it', () => {
		let { pilot, d } = seat();
		pilot = seatedPilot(pilot, d, look(-0.7));
		const wheel = { ...STAND_STILL, forward: 1, right: 1 };
		const from = d.heading;
		for (let i = 0; i < TWO_S; i++) {
			d = stepDrive(d, sedan, wheel, world, STEP_MS).drive;
			pilot = seatedPilot(pilot, d, STAND_STILL);
		}
		// The car turned well round, and the look stayed 0.7 left of its nose.
		expect(Math.abs(d.heading - from)).toBeGreaterThan(0.5);
		expect(off(pilot, d)).toBeCloseTo(-0.7, 4);
	});

	it('pitch is clamped as on foot, and held', () => {
		const seated = seat();
		const { d } = seated;
		let { pilot } = seated;
		pilot = seatedPilot(pilot, d, look(0, 5));
		expect(pilot.pitch).toBeCloseTo(PILOT.pitchMax, 6);
		pilot = seatedPilot(pilot, d, look(0, -10));
		expect(pilot.pitch).toBeCloseTo(PILOT.pitchMin, 6);
		pilot = seatedPilot(pilot, d, look(0, 1));
		const held = pilot.pitch;
		for (let i = 0; i < TWO_S; i++) pilot = seatedPilot(pilot, d, STAND_STILL);
		expect(pilot.pitch).toBeCloseTo(held, 6);
	});

	it('the look thumb and the right stick hold the look the same as the mouse', () => {
		const none = { x: 0, y: 0 };
		const sources = {
			thumb: footLook(
				{ thumb: { x: 1 / FOOT_INPUT.thumb, y: 0 }, stick: none, keys: none },
				STEP_MS
			),
			stick: footLook({ thumb: none, stick: { x: 1, y: 0 }, keys: none }, STEP_MS),
			mouse: footLook({ thumb: none, stick: none, keys: none, mouse: { x: 100, y: 0 } }, STEP_MS)
		};
		for (const [name, step] of Object.entries(sources)) {
			const seated = seat();
			const { d } = seated;
			let { pilot } = seated;
			pilot = seatedPilot(pilot, d, look(step.turn));
			const turned = off(pilot, d);
			expect(Math.abs(turned), name).toBeGreaterThan(0.01);
			for (let i = 0; i < TWO_S; i++) pilot = seatedPilot(pilot, d, STAND_STILL);
			expect(off(pilot, d), name).toBeCloseTo(turned, 6);
		}
	});
});

// The same, through the records and `stepRun` as the game runs it.
const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);
const kit = rules.drive!;
const car = kit.cars.find((c) => kit.condition(c.id) === 'whole')!;

function input(foot: FootIntent, use = false): RunInput {
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => use,
		foot: () => foot
	};
}

function step(run: Run, i: RunInput, tick: number): Run {
	const record = sampleInput(i, tick, stepReads(run, rules));
	const into = createLatch();
	latch(into, record);
	return stepRun(run, replayInput(into, record), rules).run;
}

describe('free look in the car, run by stepRun (#1496)', () => {
	it('a mouse turn of 90° holds while the car sits and while it drives', () => {
		const out = car.hw + 0.6;
		const side = kit.code.DRIVER_SIDE;
		let run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [
				{
					kind: 'pilot',
					at: {
						x: car.x + Math.cos(car.heading) * side * out,
						y: car.y,
						z: car.z - Math.sin(car.heading) * side * out
					},
					yaw: car.heading
				}
			]
		});
		let tick = 0;
		for (let i = 0; i < 10; i++) run = step(run, input(STAND_STILL), tick++);
		run = step(run, input(STAND_STILL, true), tick++);
		expect(run.drive).toMatchObject({ id: car.id });
		const mouse = footLook(
			{
				thumb: { x: 0, y: 0 },
				stick: { x: 0, y: 0 },
				keys: { x: 0, y: 0 },
				mouse: { x: Math.PI / 2 / FOOT_INPUT.lookSensitivity, y: 0 }
			},
			STEP_MS
		);
		run = step(run, input({ ...STAND_STILL, ...mouse }), tick++);
		expect(off(run.foot!, run.drive!)).toBeCloseTo(Math.PI / 2, 3);
		for (let i = 0; i < TWO_S; i++) run = step(run, input(STAND_STILL), tick++);
		expect(off(run.foot!, run.drive!)).toBeCloseTo(Math.PI / 2, 3);
		// Driving and steering: the look rides round with the car, and never steers it.
		const from = run.drive!.heading;
		for (let i = 0; i < TWO_S; i++)
			run = step(run, input({ ...STAND_STILL, forward: 1, right: 0.6 }), tick++);
		expect(Math.abs(run.drive!.heading - from)).toBeGreaterThan(0.2);
		expect(off(run.foot!, run.drive!)).toBeCloseTo(Math.PI / 2, 3);
	});
});
