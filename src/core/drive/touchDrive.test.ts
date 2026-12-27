// A car driven from a phone (#1474): "on mobile touch screen controls are not
// being recognized in the cars". The car reads the on-foot stick (`foot`), so a
// phone steers and brakes it with the left thumb's drag (core/input/foot
// `footStick`), its Accelerate button held in the thumb column (#3294), whichever touch scheme is chosen: tilt steers only the fighter (#931).
//
// What broke it: getting out of the machine asked for the mouse's pointer lock
// on a phone too (`lockOnFoot`). While the canvas holds it, Chromium reports
// every finger at (0, 0) and refuses the buttons' pointer capture: the thumb's
// drag reads no travel, so the car takes no brake and no steering, and the
// Use's Get in throws before it presses. Here the phone is a device that reads
// fingers where they land only while no lock is held, run through the same
// records (`sampleInput`, `replayInput`) and `stepRun` as the game.
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { footStick, lockOnFoot, unlockOnTouch } from '../input/foot';
import { formScheme, type TouchScheme } from '../input/touch';
import { stepReads, stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { forwardSpeed } from './drive';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);
const kit = rules.drive!;
const car = kit.cars.find((c) => kit.condition(c.id) === 'whole')!;

/** The thumb's reach on a phone held upright: the drag's full travel. */
const RADIUS = 90;

/**
 * A phone as the page reads it: the pilot got out of the machine (the lock
 * asked for or not, by `lockOnFoot`), then one finger down on the move half
 * and dragged by `drag`, the other thumb on Accelerate if `gas`. Under the lock the finger reads at (0, 0) where it
 * lands and as it moves. `use` taps the Use button on that step.
 */
function phone(drag: { dx: number; dy: number }, gas = false) {
	const locked = lockOnFoot(false, true, true, 'touch') === 'request';
	// The finger that lands under a lock reads (0, 0) (it lets the lock go only
	// for the fingers after it, `unlockOnTouch`); with no lock, where it lands.
	const travel = locked ? { dx: 0, dy: 0 } : drag;
	const stick = footStick(travel.dx, travel.dy, RADIUS);
	return (use = false): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => use,
		foot: () => ({ ...onFoot.STAND_STILL, ...stick, gas })
	});
}

/** The run stepped as the game steps it: the page's record, the server's latch. */
function step(run: Run, input: RunInput, tick: number): Run {
	const record = sampleInput(input, tick, stepReads(run, rules));
	const into = createLatch();
	latch(into, record);
	return stepRun(run, replayInput(into, record), rules).run;
}

/** On foot beside the car's driver's door, settled on the street. */
function beside(): Run {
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
	const still = phone({ dx: 0, dy: 0 });
	for (let i = 0; i < 10; i++) run = step(run, still(), i);
	return run;
}

describe('a car driven from a phone (#1474)', () => {
	it('never asks a phone for the mouse’s lock, and a touch lets a held one go', () => {
		expect(lockOnFoot(false, true, true, 'touch')).toBeNull();
		// Back in the machine, a lock held is still let go.
		expect(lockOnFoot(true, false, true, 'touch')).toBe('release');
		// The mouse keeps its lock on getting out (#397).
		expect(lockOnFoot(false, true, true, 'mouse')).toBe('request');
		expect(unlockOnTouch('touch', true)).toBe(true);
		expect(unlockOnTouch('touch', false)).toBe(false);
		expect(unlockOnTouch('mouse', true)).toBe(false);
	});

	for (const scheme of ['drag', 'tilt'] as const satisfies readonly TouchScheme[]) {
		it(`gets in on the touch Use, drives on Accelerate, steers on the thumb's drag and gets out again (${scheme})`, () => {
			// The pilot is no fighter: the fingers drag whatever scheme is chosen (#931).
			expect(formScheme(scheme, false, false)).toBe('drag');
			const up = phone({ dx: 0, dy: -RADIUS * 1.8 });
			// The left thumb hard over to the right, the button held.
			const right = phone({ dx: RADIUS, dy: 0 }, true);
			let run = beside();
			// Get in on the Use button, the thumb still sprinting up to it: that drives nothing.
			run = step(run, up(true), 10);
			expect(run.drive).toMatchObject({ id: car.id });
			const from = run.drive!;
			for (let i = 0; i < 90; i++) run = step(run, up(), 11 + i);
			expect(forwardSpeed(run.drive!)).toBe(0);
			for (let i = 0; i < 90; i++) run = step(run, right(), 101 + i);
			const d = run.drive!;
			// The throttle: it rolls forward.
			expect(forwardSpeed(d)).toBeGreaterThan(3);
			expect(Math.hypot(d.x - from.x, d.z - from.z)).toBeGreaterThan(2);
			// The wheel: turned right, and the car with it.
			expect(d.steer).toBeGreaterThan(0.3);
			expect(Math.abs(d.heading - from.heading)).toBeGreaterThan(0.05);
			// Pulled back, it brakes to a stop, and the Use gets out.
			const back = phone({ dx: 0, dy: RADIUS });
			for (let i = 0; i < 240 && forwardSpeed(run.drive!) > 0.5; i++)
				run = step(run, back(), 200 + i);
			const stop = phone({ dx: 0, dy: 0 });
			for (let i = 0; i < 60; i++) run = step(run, stop(), 500 + i);
			run = step(run, stop(true), 600);
			expect(run.drive ?? null).toBeNull();
			expect(run.foot).toBeTruthy();
		});
	}
});
