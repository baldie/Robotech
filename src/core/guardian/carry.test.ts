/**
 * Battloid carries a car and hurls it (#2356): the pure parts, guardian/carry.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrappleTuning } from './grapple';
import {
	burdened,
	defaultCarryTuning,
	heldCar,
	hurl,
	liftCar,
	soaks,
	stepHurled,
	strikeDamage,
	struckBy
} from './carry';

const t = defaultCarryTuning;
const g = defaultGrappleTuning;
const at = { x: 0, y: 11, z: 0 };
const soles = 0;

describe('the lift (#2356)', () => {
	it('takes the nearest car in front within reach, on the street it stands on', () => {
		const cars = [
			{ id: 1, x: 0, y: 0, z: 10 },
			{ id: 2, x: 1, y: 0, z: 7 },
			// Behind, too far, up on a roof: none of them.
			{ id: 3, x: 0, y: 0, z: -5 },
			{ id: 4, x: 0, y: 0, z: t.reach + 1 },
			{ id: 5, x: 0, y: 20, z: 4 }
		];
		expect(liftCar(at, soles, 0, cars, t)).toBe(2);
		expect(liftCar(at, soles, 0, cars.slice(2), t)).toBeNull();
		// Turned round, the one behind is in front.
		expect(liftCar(at, soles, Math.PI, cars, t)).toBe(3);
	});

	it('holds it in front of the cockpit, crosswise, short of a wall', () => {
		const held = heldCar(at, 0, t);
		expect(held).toMatchObject({ x: 0, y: at.y + t.lift, z: t.hold });
		expect(held.heading).toBeCloseTo(Math.PI / 2);
		const walled = heldCar(at, 0, t, () => 3);
		expect(walled.z).toBeCloseTo(2);
	});
});

describe('the shield (#2356)', () => {
	it('soaks what comes from the cone ahead, not from the side or behind', () => {
		expect(soaks(at, 0, { x: 0, y: 0, z: 80 }, t)).toBe(true);
		expect(soaks(at, 0, { x: 40, y: 0, z: 60 }, t)).toBe(true);
		expect(soaks(at, 0, { x: 80, y: 0, z: 0 }, t)).toBe(false);
		expect(soaks(at, 0, { x: 0, y: 0, z: -80 }, t)).toBe(false);
	});

	it('slows the walk under it and takes the dash and the hop', () => {
		const intent = {
			pitch: -1,
			yaw: 0,
			roll: 0,
			throttle: 0,
			boost: true,
			hop: true,
			ground: { turn: 0.5, strafe: 1 }
		};
		expect(burdened(intent, t)).toEqual({
			...intent,
			pitch: -t.walk,
			boost: false,
			hop: false,
			ground: { turn: 0.5, strafe: t.walk }
		});
	});
});

describe('the hurl (#2356)', () => {
	it('flies its range ahead and comes down on the street', () => {
		let h = hurl(4, { x: 0, y: 12, z: 6 }, 0, g, t, null, 0);
		expect(h.flight.to).toEqual({ x: 0, y: 0, z: 6 + t.range });
		let landed = false;
		let top = 0;
		let p = h.flight.from;
		for (let ms = 0; !landed && ms < 5000; ms += 1000 / 60) {
			const s = stepHurled(h, 1000 / 60, g, t);
			p = s.position;
			top = Math.max(top, p.y);
			landed = s.landed;
			if (s.hurled) h = s.hurled;
		}
		expect(landed).toBe(true);
		expect(p).toEqual({ x: 0, y: 0, z: 6 + t.range });
		expect(top).toBeGreaterThan(12);
	});

	it('stops short of a wall in its way', () => {
		const h = hurl(4, { x: 0, y: 12, z: 0 }, 0, g, t, () => 20, 0);
		expect(h.flight.wall).toBe(true);
		expect(h.flight.to.z).toBeCloseTo(20 - g.wallStop);
		expect(h.flight.face?.z).toBeCloseTo(20);
	});

	it('strikes the first foe in its way: a grunt dies, the rest take a heavy share', () => {
		const foes = [
			{ slot: 0, position: { x: 0, y: 0, z: 30 } },
			{ slot: 1, position: { x: 3, y: 0, z: 20 } }
		];
		expect(struckBy({ x: 0, y: 4, z: 20 }, foes, g, t)?.slot).toBe(1);
		expect(struckBy({ x: 0, y: 4, z: 10 }, foes, g, t)).toBeNull();
		expect(strikeDamage('tactical', 10, t, 18)).toBe(18);
		expect(strikeDamage('officer', 10, t)).toBeCloseTo(10 * t.blow);
		// The boss can't be held (#2400): a lighter blow.
		expect(strikeDamage('boss', 10, t, 10, false)).toBeCloseTo(10 * t.heavy);
	});
});
