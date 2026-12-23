import { describe, expect, it } from 'vitest';
import { stepPlayer, type Run } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import { flyer, OPEN_AIR } from '../predict.checks';
import type { Screen } from './messages';
import { cleanScreen, fromWire, PLAIN_SCREEN, withSight } from './roomSight';
import { record } from './script.checks';
import { toWire } from './wire';

/** The sight is the room's (#2434; multiplayer spec section 4.4): a record says where the cursor is, no more. */
const guardian = (): Run => {
	let run = flyer(0);
	const pending = createLatch();
	for (let t = 0; t < 180; t++) {
		const r = record(t, { presses: t === 5 ? ['transform', 'transformUp'] : [] });
		latch(pending, r);
		run = stepPlayer(run, replayInput(pending, r), OPEN_AIR).run;
	}
	expect(run.mode).toMatchObject({ form: 'guardian', progress: 1 });
	return run;
};
const aimed = (x: number, y: number) => {
	const wire = toWire(record(0));
	return fromWire({ ...wire, held: { ...wire.held, aim: { x, y } } });
};
const sight = (x: number, y: number, run: Run, screen: Screen = PLAIN_SCREEN) =>
	withSight(aimed(x, y), screen, run, OPEN_AIR).held.aim;

describe('the room’s own sight (#2434)', () => {
	it('holds the point to the cone, whatever the record says', () => {
		const run = guardian();
		const far = sight(8, 0, run)!;
		expect(far).not.toBeNull();
		expect(far.point.x).toBeCloseTo(far.limits.x, 6);
		expect(far.limits.x).toBeLessThanOrEqual(Math.tan((35 * Math.PI) / 180) + 1e-9);
		expect(far.reach!.right).toBeCloseTo(far.limits.x, 6);
	});

	it('takes nothing but the point from it: no limits, no reach, no cone', () => {
		const run = guardian();
		const honest = aimed(0.2, 0);
		const point = { x: 0.2, y: 0 };
		const aim = {
			point,
			limits: { x: 0.2, y: 0.01 },
			reach: { left: 0.2, right: 0.2, up: 0.01, down: 0.01 },
			cone: { yawDeg: 90, pitchDeg: 90, edgeStart: 0, edgeTurn: 9, bodyYawDeg: 90, bodyTau: 1 }
		};
		const forged = { ...honest, held: { ...honest.held, aim } };
		const [a, b] = [honest, forged].map((r) => withSight(r, PLAIN_SCREEN, run, OPEN_AIR).held.aim);
		expect(a?.reach).toBeDefined();
		expect(b).toEqual(a);
		expect(b!.cone).toBeUndefined();
	});

	it('a play area held up off the HUD holds the reticle, and its reach, there', () => {
		const run = guardian();
		expect(sight(0, -0.4, run)).not.toBeNull();
		const whole = sight(0, -0.4, run)!;
		const held = sight(0, -0.4, run, { ...PLAIN_SCREEN, bottom: 0.2 })!;
		expect(held.reach!.down).toBeLessThan(whole.reach!.down);
		expect(held.point.y).toBeGreaterThan(whole.point.y);
	});

	it('holding what is held already changes nothing: the page and the room make one sight', () => {
		const run = guardian();
		expect(sight(0.9, -0.5, run)).not.toBeNull();
		const once = sight(0.9, -0.5, run)!;
		const twice = sight(once.point.x, once.point.y, run)!;
		expect(once.reach).toBeDefined();
		expect(twice.point.x).toBeCloseTo(once.point.x, 9);
		expect(twice.point.y).toBeCloseTo(once.point.y, 6);
	});

	it('there is none in a fighter, or with no cursor', () => {
		const run = guardian();
		expect(sight(0.1, 0, flyer(0))).toBeNull();
		expect(withSight(fromWire(toWire(record(0))), PLAIN_SCREEN, run, OPEN_AIR).held.aim).toBeNull();
		expect(aimed(0.1, 0).held.aim?.point).toEqual({ x: 0.1, y: 0 });
	});

	it('no screen is wider than a real one, nor its play area inside out', () => {
		const wild = { fov: 3, aspect: 900, left: 0.5, right: -0.5, top: -9, bottom: 9 };
		const s = cleanScreen(wild);
		expect(s.aspect).toBeLessThanOrEqual(4);
		expect(s.fov).toBeLessThan(2);
		expect(s.left).toBeLessThanOrEqual(s.right);
		expect([s.top, s.bottom]).toEqual([-1, 1]);
		expect(cleanScreen(PLAIN_SCREEN)).toEqual(PLAIN_SCREEN);
	});

	it('the hands are the record’s, clamped, with nothing derived', () => {
		const wire = toWire(
			record(4, { fire: true, presses: ['missile'], intent: { ...wild, pitch: 7, roll: -0 } })
		);
		const r = fromWire(wire);
		expect(r).toMatchObject({ tick: 4, presses: ['missile'], held: { fire: true } });
		expect(r.stick!.intent.pitch).toBe(1);
		// As it is once through JSON, so the page steps on what the room will.
		expect(Object.is(r.stick!.intent.roll, 0)).toBe(true);
		expect(r.stick!.intent).not.toHaveProperty('speedBonus');
	});
});
const wild = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false, speedBonus: 9 };
